import { MercatorCoordinate, type CustomLayerInterface, type Map as MaplibreMap } from 'maplibre-gl'
import * as THREE from 'three'
import { linkPath, type Pt } from '../geo'
import { elevation, linkScope } from '../links'
import { effStatus, type LiveState } from '../live'
import type { MapPalette } from '../mapPalette'
import type { DeviceProps, Devices, Link } from '../types'

export const CABLES_3D_LAYER_ID = 'cables-3d'
export const CABLE_CEIL_Z = 2.5 // m di atas alas lantai, dekat plafon

export type Pt3 = [number, number, number]

export interface Cable3d {
  points: Pt3[]
  color: string
}

export interface Cables3dLayer extends CustomLayerInterface {
  update: (cables: Cable3d[]) => void
}

type Dev = { geometry: { coordinates: number[] }; properties: Pick<DeviceProps, 'building' | 'level'> }

// Jalur kabel 3D (lng, lat, meter): antar lantai naik vertikal di tengah jalur; backbone turun ke tanah di kedua ujung
export function cablePath3d(l: Pick<Link, 'via' | 'route'>, a: Dev, b: Dev): Pt3[] | null {
  if (a.properties.level < 0 || b.properties.level < 0) return null
  const path = linkPath(l, a.geometry.coordinates as Pt, b.geometry.coordinates as Pt)
  const za = elevation(a.properties.building, a.properties.level) + CABLE_CEIL_Z
  const zb = elevation(b.properties.building, b.properties.level) + CABLE_CEIL_Z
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
    const down = effStatus(a.properties, live) === 'down' || effStatus(b.properties, live) === 'down'
    const scope = linkScope(a, b)
    const color = down ? pal.sig.down : scope === 'backbone' ? pal.link.backbone : pal.link[l.kind]
    out.push({ points, color })
  }
  return out
}

export function createCables3dLayer(id = CABLES_3D_LAYER_ID): Cables3dLayer {
  const camera = new THREE.Camera()
  const scene = new THREE.Scene()
  const group = new THREE.Group()
  scene.add(group)
  const origin = new THREE.Matrix4()
  const materials = new Map<string, THREE.LineBasicMaterial>()
  let renderer: THREE.WebGLRenderer | null = null
  let map: MaplibreMap | null = null
  let pending: Cable3d[] = []

  const clearGeometry = () => {
    for (const child of group.children) {
      if (child instanceof THREE.Line) child.geometry.dispose()
    }
    group.clear()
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
    for (const { points, color } of cables) {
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
      camera.projectionMatrix.fromArray(args.defaultProjectionData.mainMatrix).multiply(origin)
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
    },
    update(cables) {
      pending = cables
      rebuild(cables)
      map?.triggerRepaint()
    },
  }
}
