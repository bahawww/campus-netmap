import { MercatorCoordinate, type CustomLayerInterface, type Map as MaplibreMap } from 'maplibre-gl'
import * as THREE from 'three'
import { unit } from '../format'
import { linkPath, type Pt } from '../geo'
import { elevation3d, linkMeta, linkScope } from '../links'
import { effStatus, type LiveState } from '../live'
import type { MapPalette } from '../mapPalette'
import type { DeviceProps, Devices, Link } from '../types'

export const CABLES_3D_LAYER_ID = 'cables-3d'
export const CABLE_CEIL_Z = 2.5 // m di atas alas lantai, dekat plafon

const KIND_LABEL: Record<Link['kind'], string> = { utp: 'UTP', fiber: 'Fiber', wireless: 'Wireless' }
const CLIP_W_EPS = 1e-6

export type Pt3 = [number, number, number]

export interface ScreenPt {
  x: number
  y: number
}

export interface Cable3d {
  id: string
  label: string
  down: boolean
  points: Pt3[]
  color: string
}

export interface Cables3dLayer extends CustomLayerInterface {
  update: (cables: Cable3d[]) => void
  pick: (point: ScreenPt, tolerancePx?: number) => string | null
  meta: (id: string) => { label: string; down: boolean } | null
}

type Dev = { geometry: { coordinates: number[] }; properties: Pick<DeviceProps, 'building' | 'level'> }

// Jalur kabel 3D (lng, lat, meter): antar lantai naik vertikal di tengah jalur; backbone turun ke tanah di kedua ujung
export function cablePath3d(l: Pick<Link, 'via' | 'route'>, a: Dev, b: Dev): Pt3[] | null {
  if (a.properties.level < 0 || b.properties.level < 0) return null
  const path = linkPath(l, a.geometry.coordinates as Pt, b.geometry.coordinates as Pt)
  const za = elevation3d(a.properties.building, a.properties.level) + CABLE_CEIL_Z
  const zb = elevation3d(b.properties.building, b.properties.level) + CABLE_CEIL_Z
  const scope = linkScope(a, b)
  if (scope === 'floor') return path.map(([x, y]): Pt3 => [x, y, za])
  if (scope === 'backbone') {
    const first = path[0], last = path[path.length - 1]
    return [[first[0], first[1], za], ...path.map(([x, y]): Pt3 => [x, y, 0]), [last[0], last[1], zb]]
  }
  if (path.length === 2) {
    const [p0, p1] = path
    const mid: Pt = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2]
    return [[p0[0], p0[1], za], [mid[0], mid[1], za], [mid[0], mid[1], zb], [p1[0], p1[1], zb]]
  }
  const k = Math.floor(path.length / 2)
  return [...path.slice(0, k + 1).map(([x, y]): Pt3 => [x, y, za]), ...path.slice(k).map(([x, y]): Pt3 => [x, y, zb])]
}

export function buildCables3d(
  links: Link[],
  devices: Devices,
  live: Record<string, LiveState>,
  pal: MapPalette,
): Cable3d[] {
  const byId = new Map(devices.features.map((f) => [f.properties.id, f]))
  const out: Cable3d[] = []
  for (const l of links) {
    const a = byId.get(l.a), b = byId.get(l.b)
    if (!a || !b) continue
    const points = cablePath3d(l, a, b)
    if (!points) continue
    const m = linkMeta(l, a, b)
    const down = effStatus(a.properties, live) === 'down' || effStatus(b.properties, live) === 'down'
    const color = down ? pal.sig.down : m.scope === 'backbone' ? pal.link.backbone : pal.link[l.kind]
    const label = `${l.label ? `${l.label} · ` : ''}${m.scope === 'backbone' ? 'Backbone · ' : ''}${KIND_LABEL[l.kind]} · ${unit(m.meters, 'm', 1)}`
    out.push({ id: l.id, label, down, points, color })
  }
  return out
}

export function pointToSegmentDist(p: ScreenPt, a: ScreenPt, b: ScreenPt): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lenSq = dx * dx + dy * dy
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y)
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq))
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

export function pickProjectedCable(
  cables: { id: string; points: ScreenPt[] }[],
  point: ScreenPt,
  tolerancePx = 8,
): string | null {
  let bestId: string | null = null
  let bestDist = Infinity
  for (const c of cables) {
    for (let i = 0; i < c.points.length - 1; i++) {
      const d = pointToSegmentDist(point, c.points[i], c.points[i + 1])
      if (d <= tolerancePx && d < bestDist) {
        bestDist = d
        bestId = c.id
      }
    }
  }
  return bestId
}

// Proyeksi koordinat lokal (x, y, z) ke piksel layar; segmen yang menembus belakang kamera dipotong di w = eps
export function projectPolyline(
  localPos: ArrayLike<number>,
  matrix: ArrayLike<number>,
  width: number,
  height: number,
): ScreenPt[][] {
  const n = Math.floor(localPos.length / 3)
  if (n < 2) return []
  const toScreen = (cx: number, cy: number, cw: number): ScreenPt => ({
    x: (cx / cw + 1) * 0.5 * width,
    y: (1 - cy / cw) * 0.5 * height,
  })
  const clip = (i: number): [number, number, number] => {
    const x = localPos[i * 3], y = localPos[i * 3 + 1], z = localPos[i * 3 + 2]
    return [
      matrix[0] * x + matrix[4] * y + matrix[8] * z + matrix[12],
      matrix[1] * x + matrix[5] * y + matrix[9] * z + matrix[13],
      matrix[3] * x + matrix[7] * y + matrix[11] * z + matrix[15],
    ]
  }
  const out: ScreenPt[][] = []
  let cur: ScreenPt[] = []
  let prev = clip(0)
  for (let i = 1; i < n; i++) {
    const next = clip(i)
    const aIn = prev[2] > CLIP_W_EPS
    const bIn = next[2] > CLIP_W_EPS
    if (aIn && bIn) {
      if (!cur.length) cur.push(toScreen(prev[0], prev[1], prev[2]))
      cur.push(toScreen(next[0], next[1], next[2]))
    } else if (aIn || bIn) {
      const t = (CLIP_W_EPS - prev[2]) / (next[2] - prev[2])
      const mx = prev[0] + t * (next[0] - prev[0])
      const my = prev[1] + t * (next[1] - prev[1])
      if (aIn) {
        if (!cur.length) cur.push(toScreen(prev[0], prev[1], prev[2]))
        cur.push(toScreen(mx, my, CLIP_W_EPS))
        out.push(cur)
        cur = []
      } else {
        cur = [toScreen(mx, my, CLIP_W_EPS), toScreen(next[0], next[1], next[2])]
      }
    }
    prev = next
  }
  if (cur.length >= 2) out.push(cur)
  return out
}

export function createCables3dLayer(id = CABLES_3D_LAYER_ID): Cables3dLayer {
  const camera = new THREE.Camera()
  const scene = new THREE.Scene()
  const group = new THREE.Group()
  scene.add(group)
  const origin = new THREE.Matrix4()
  const lastMainMatrix = new THREE.Matrix4()
  const pickMatrix = new THREE.Matrix4()
  const materials = new Map<string, THREE.LineBasicMaterial>()
  let renderer: THREE.WebGLRenderer | null = null
  let map: MaplibreMap | null = null
  let pending: Cable3d[] = []
  let entries: { id: string; pos: Float32Array }[] = []
  let metaById = new Map<string, { label: string; down: boolean }>()
  let hasMatrix = false

  const clearGeometry = () => {
    for (const child of group.children) {
      if (child instanceof THREE.Line) child.geometry.dispose()
    }
    group.clear()
    entries = []
    metaById = new Map()
  }

  const materialFor = (color: string) => {
    let mat = materials.get(color)
    if (!mat) {
      mat = new THREE.LineBasicMaterial({ color })
      materials.set(color, mat)
    }
    return mat
  }

  const rebuild = (cables: Cable3d[]) => {
    clearGeometry()
    const firstPt = cables.find((c) => c.points.length > 0)?.points[0]
    if (!firstPt) return
    // Koordinat relatif ke titik asal lokal supaya posisi float32 tidak bergetar di zoom dekat
    const o = MercatorCoordinate.fromLngLat([firstPt[0], firstPt[1]], 0)
    origin.makeTranslation(o.x, o.y, 0)
    for (const { id: cableId, label, down, points, color } of cables) {
      if (points.length < 2) continue
      const pos = new Float32Array(points.length * 3)
      for (let i = 0; i < points.length; i++) {
        const mc = MercatorCoordinate.fromLngLat([points[i][0], points[i][1]], points[i][2])
        pos[i * 3] = mc.x - o.x
        pos[i * 3 + 1] = mc.y - o.y
        pos[i * 3 + 2] = mc.z
      }
      const geo = new THREE.BufferGeometry()
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
      const line = new THREE.Line(geo, materialFor(color))
      line.frustumCulled = false
      group.add(line)
      entries.push({ id: cableId, pos })
      metaById.set(cableId, { label, down })
    }
  }

  return {
    id,
    type: 'custom',
    renderingMode: '3d',
    onAdd(m, gl) {
      map = m
      renderer = new THREE.WebGLRenderer({ canvas: m.getCanvas(), context: gl, antialias: true })
      renderer.autoClear = false
      rebuild(pending)
    },
    render(_gl, args) {
      if (!renderer || !group.children.length) return
      lastMainMatrix.fromArray(args.defaultProjectionData.mainMatrix)
      camera.projectionMatrix.copy(lastMainMatrix).multiply(origin)
      hasMatrix = true
      renderer.resetState()
      renderer.render(scene, camera)
    },
    onRemove() {
      clearGeometry()
      for (const mat of materials.values()) mat.dispose()
      materials.clear()
      renderer?.dispose()
      renderer = null
      map = null
      hasMatrix = false
    },
    update(cables) {
      pending = cables
      rebuild(cables)
      map?.triggerRepaint()
    },
    pick(point, tolerancePx = 8) {
      if (!hasMatrix || !map || !entries.length) return null
      const canvas = map.getCanvas()
      const dpr = typeof window !== 'undefined' && window.devicePixelRatio ? window.devicePixelRatio : 1
      const width = canvas.clientWidth || canvas.width / dpr
      const height = canvas.clientHeight || canvas.height / dpr
      if (width <= 0 || height <= 0) return null
      pickMatrix.copy(lastMainMatrix).multiply(origin)
      const projected: { id: string; points: ScreenPt[] }[] = []
      for (const entry of entries) {
        for (const pts of projectPolyline(entry.pos, pickMatrix.elements, width, height)) {
          projected.push({ id: entry.id, points: pts })
        }
      }
      return pickProjectedCable(projected, point, tolerancePx)
    },
    meta(cableId) {
      return metaById.get(cableId) ?? null
    },
  }
}
