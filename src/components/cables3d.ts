import { MercatorCoordinate, type CustomLayerInterface, type Map as MaplibreMap } from 'maplibre-gl'
import * as THREE from 'three'
import { unit } from '../format'
import { LINK_KIND_LABEL } from '../labels'
import { linkPath, mPerDeg, type Pt } from '../geo'
import { EXPLODE_DEFAULT, elevation, explodeFactor, linkMeta, linkScope } from '../links'
import type { LiveState } from '../live'
import type { MapPalette } from '../mapPalette'
import { EMPTY_TELEMETRY, linkTelemetry, type ColorMode, type TelemetrySnapshot } from '../telemetry'
import type { DeviceProps, Devices, Link } from '../types'
import { acquireRenderer, beginFrame, releaseRenderer } from './twin3dRenderer'
import { clipSegmentToPlanes, type PlaneSpec } from './twin3dSection'

export const CABLES_3D_LAYER_ID = 'cables-3d'
export const CABLE_CEIL_Z = 2.5 // m di atas alas lantai, dekat plafon

const KIND_LABEL: Record<Link['kind'], string> = LINK_KIND_LABEL
const CLIP_W_EPS = 1e-6

export type Pt3 = [number, number, number]

export interface ScreenPt {
  x: number
  y: number
}

export interface Cable3d {
  id: string
  a: string
  b: string
  label: string
  down: boolean
  warn?: boolean
  points: Pt3[]
  z0: number[] // tinggi lantai asli per titik (m); z = z0·f + off, f = explodeFactor(k)
  off: number[]
  color: string
  widthScale?: number
}

// Status jejak: kabel di jalur disorot dengan denyut mengalir; sisanya diredupkan. null = tanpa jejak.
export interface CableTrace { color: string; dir: Map<string, boolean> } // dir: id kabel → true bila aliran dari b ke a
// Riak dampak simulasi: kabel terdampak berdenyut merah keluar dari sumber sesuai hop
export interface CableRipple { color: string; sourceColor: string; hop: ReadonlyMap<string, number>; dir: ReadonlyMap<string, boolean>; maxHop: number }

export interface Cables3dLayer extends CustomLayerInterface {
  update: (cables: Cable3d[]) => void
  pick: (point: ScreenPt, tolerancePx?: number) => string | null
  meta: (id: string) => { label: string; down: boolean; warn?: boolean } | null
  setExplode: (k: number) => void
  setTrace: (t: CableTrace | null) => void
  setRipple: (r: CableRipple | null) => void
  setSection: (planes: readonly PlaneSpec[], anchor: Pt | null) => void
}

type Dev = { geometry: { coordinates: number[] }; properties: Pick<DeviceProps, 'building' | 'level'> }

// Jalur kabel 3D: titik (lng, lat) + tinggi lantai asli z0 + offset off (m). Antar lantai naik vertikal di tengah jalur; backbone turun ke tanah di kedua ujung
export function cableParts(l: Pick<Link, 'via' | 'route'>, a: Dev, b: Dev): { xy: Pt[]; z0: number[]; off: number[] } | null {
  if (a.properties.level < 0 || b.properties.level < 0) return null
  const path = linkPath(l, a.geometry.coordinates as Pt, b.geometry.coordinates as Pt)
  const za = elevation(a.properties.building, a.properties.level)
  const zb = elevation(b.properties.building, b.properties.level)
  const scope = linkScope(a, b)
  const C = CABLE_CEIL_Z
  const mk = (xy: Pt[], z0: number[], off: number[]) => ({ xy, z0, off })
  if (scope === 'floor') return mk(path, path.map(() => za), path.map(() => C))
  if (scope === 'backbone') {
    const first = path[0], last = path[path.length - 1]
    return mk([first, ...path, last], [za, ...path.map(() => 0), zb], [C, ...path.map(() => 0), C])
  }
  if (path.length === 2) {
    const [p0, p1] = path
    const mid: Pt = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2]
    return mk([p0, mid, mid, p1], [za, za, zb, zb], [C, C, C, C])
  }
  const k = Math.floor(path.length / 2)
  const lo = path.slice(0, k + 1), hi = path.slice(k)
  return mk([...lo, ...hi], [...lo.map(() => za), ...hi.map(() => zb)], [...lo.map(() => C), ...hi.map(() => C)])
}

// Jalur kabel 3D (lng, lat, meter) pada faktor terurai k
export function cablePath3d(l: Pick<Link, 'via' | 'route'>, a: Dev, b: Dev, k = EXPLODE_DEFAULT): Pt3[] | null {
  const p = cableParts(l, a, b)
  if (!p) return null
  const f = explodeFactor(k)
  return p.xy.map(([x, y], i): Pt3 => [x, y, p.z0[i] * f + p.off[i]])
}

export function buildCables3d(
  links: Link[],
  devices: Devices,
  live: Record<string, LiveState>,
  pal: MapPalette,
  opts: { k?: number; hidden?: (building: string, level: number) => boolean; mode?: ColorMode; telemetry?: TelemetrySnapshot } = {},
): Cable3d[] {
  const byId = new Map(devices.features.map((f) => [f.properties.id, f]))
  const out: Cable3d[] = []
  const mode = opts.mode ?? 'status'
  const telemetry = opts.telemetry ?? EMPTY_TELEMETRY
  for (const l of links) {
    const a = byId.get(l.a), b = byId.get(l.b)
    if (!a || !b) continue
    if (opts.hidden?.(a.properties.building, a.properties.level) || opts.hidden?.(b.properties.building, b.properties.level)) continue
    const parts = cableParts(l, a, b)
    if (!parts) continue
    const f = explodeFactor(opts.k ?? EXPLODE_DEFAULT)
    const points = parts.xy.map(([x, y], i): Pt3 => [x, y, parts.z0[i] * f + parts.off[i]])
    const m = linkMeta(l, a, b)
    const tm = linkTelemetry(mode, l, a.properties, b.properties, m.scope === 'backbone', live, telemetry, pal)
    const utilSuffix = tm.utilPct !== null ? ` · ${Math.round(tm.utilPct)}%` : ''
    const label = `${l.label ? `${l.label} · ` : ''}${m.scope === 'backbone' ? 'Backbone · ' : ''}${KIND_LABEL[l.kind]} · ${unit(m.meters, 'm', 1)}${utilSuffix}`
    out.push({ id: l.id, a: l.a, b: l.b, label, down: tm.down, warn: tm.warn, points, z0: parts.z0, off: parts.off, color: tm.color, widthScale: tm.widthScale })
  }
  return out
}

/** Kunci geometri kabel (tanpa warna/lebar): bila sama, update hanya mengganti uniform tanpa bangun ulang BufferGeometry. */
export function cableShapeKey(cables: readonly Cable3d[]): string {
  return cables.map((c) => `${c.id}|${c.points.map((p) => `${p[0]},${p[1]}`).join(',')}|${c.z0.join(',')}|${c.off.join(',')}`).join(';')
}

export function pointToSegmentDist(p: ScreenPt, a: ScreenPt, b: ScreenPt): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lenSq = dx * dx + dy * dy
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y)
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq))
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

// Cache satu entri: proyeksi dihitung ulang hanya bila frame, lebar, atau tinggi kanvas berubah (pick beruntun dalam satu frame memakai ulang hasilnya)
export function memoProjection<T>(project: (width: number, height: number) => T): (frame: number, width: number, height: number) => T {
  let has = false
  let kf = 0, kw = 0, kh = 0
  let value: T
  return (frame, width, height) => {
    if (!has || frame !== kf || width !== kw || height !== kh) {
      value = project(width, height)
      has = true
      kf = frame; kw = width; kh = height
    }
    return value
  }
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

// Kabel digambar sebagai pita berlebar tetap dalam piksel (garis GL selalu 1 px): tiap titik diduplikasi ±side lalu digeser tegak lurus arah garis di ruang layar
const VERT = `
attribute vec3 prevP; attribute vec3 nextP; attribute float side; attribute float dist;
uniform vec2 res; uniform float width; uniform float widthScale; uniform float mode;
uniform vec2 uBldOff; uniform float uInvMerc;
varying float vD; varying vec3 vBldPos;
void main() {
  vD = dist;
  vBldPos = vec3((position.x + uBldOff.x) * uInvMerc, (uBldOff.y - position.y) * uInvMerc, position.z * uInvMerc);
  vec4 c = projectionMatrix * vec4(position, 1.0);
  vec4 cn = projectionMatrix * vec4(nextP, 1.0);
  vec4 cp = projectionMatrix * vec4(prevP, 1.0);
  vec2 s = c.xy / c.w * res * 0.5, sn = cn.xy / cn.w * res * 0.5, sp = cp.xy / cp.w * res * 0.5;
  vec2 d = sn - sp;
  d = length(d) < 1e-4 ? vec2(1.0, 0.0) : normalize(d);
  float w = ((mode > 0.5 && mode < 1.5) || mode > 2.5 ? width * 1.8 : width) * widthScale;
  c.xy += vec2(-d.y, d.x) * side * w * 0.5 / (res * 0.5) * c.w;
  gl_Position = c;
}`
// mode 0 biasa, 1 jejak (denyut mengalir sepanjang kabel), 2 diredupkan, 3 riak dampak
const FRAG = `
uniform vec3 color; uniform vec3 hl; uniform vec3 uRippleCol; uniform float time; uniform float mode; uniform float dir; uniform float uHop; uniform float uMaxHop;
uniform vec4 uClip[6]; uniform int uClipCount;
varying float vD; varying vec3 vBldPos;
void main() {
  for (int i = 0; i < 6; i++) {
    if (i >= uClipCount) break;
    if (dot(vBldPos, uClip[i].xyz) + uClip[i].w < 0.0) discard;
  }
  vec3 c = color; float a = 1.0;
  if (mode > 2.5) {
    float phase = fract(time * 0.75 - uHop * 0.18 - (vD * dir) * 0.035);
    float pulse = smoothstep(0.62, 1.0, phase) + smoothstep(0.32, 0.0, phase) * 0.35;
    c = mix(uRippleCol * 0.65, hl, clamp(pulse, 0.0, 1.0));
    a = 0.96;
  } else if (mode > 1.5) a = 0.12;
  else if (mode > 0.5) { float on = step(fract((vD * dir - time * 6.0) / 6.0), 0.45); c = mix(hl * 0.55, hl, on); }
  gl_FragColor = vec4(c, a);
}`
// Warna hex → nilai sRGB mentah (shader kustom tidak melewati konversi ruang warna three.js)
const rawColor = (hex: string) => new THREE.Color(hex).convertLinearToSRGB()
const CABLE_PX = 2.4
const reducedMotion = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

// pos = n titik (x, y, z) per kabel; buffer pita = 2n titik. Dipanggil ulang tiap tinggi (z) berubah.
function fillRibbon(e: { pos: Float32Array; geo: THREE.BufferGeometry }) {
  const n = e.pos.length / 3
  const g = e.geo.attributes
  for (let i = 0; i < n; i++) {
    const pi = Math.max(i - 1, 0), ni = Math.min(i + 1, n - 1)
    for (let sd = 0; sd < 2; sd++) {
      const v = (2 * i + sd) * 3
      for (let c = 0; c < 3; c++) {
        (g.position.array as Float32Array)[v + c] = e.pos[i * 3 + c];
        (g.prevP.array as Float32Array)[v + c] = e.pos[pi * 3 + c];
        (g.nextP.array as Float32Array)[v + c] = e.pos[ni * 3 + c]
      }
    }
  }
  g.position.needsUpdate = g.prevP.needsUpdate = g.nextP.needsUpdate = true
}

interface Entry { id: string; pos: Float32Array; z0: number[]; off: number[]; mat: THREE.ShaderMaterial; geo: THREE.BufferGeometry; a: string; b: string }

export function createCables3dLayer(id = CABLES_3D_LAYER_ID): Cables3dLayer {
  const camera = new THREE.Camera()
  const scene = new THREE.Scene()
  const group = new THREE.Group()
  scene.add(group)
  const origin = new THREE.Matrix4()
  const lastMainMatrix = new THREE.Matrix4()
  const pickMatrix = new THREE.Matrix4()
  let renderer: THREE.WebGLRenderer | null = null
  let map: MaplibreMap | null = null
  let pending: Cable3d[] = []
  let entries: Entry[] = []
  let metaById = new Map<string, { label: string; down: boolean; warn?: boolean }>()
  let shapeKey = ''
  let hasMatrix = false
  let k = EXPLODE_DEFAULT
  let trace: CableTrace | null = null
  let ripple: CableRipple | null = null
  let zScale = 0 // satuan mercator per meter di titik asal
  let cableOx = 0, cableOy = 0
  let clipPlanes: readonly PlaneSpec[] = []
  let sectionAnchor: Pt | null = null
  const bldOff = new THREE.Vector2(0, 0)
  let invMerc = 1
  // Naik di setiap perubahan posisi kabel atau matriks proyeksi (render, rebuild, writeZ, applySection); kunci cache proyeksi pick
  let frame = 0
  const projectAll = memoProjection((width: number, height: number) => {
    pickMatrix.copy(lastMainMatrix).multiply(origin)
    const projected: { id: string; points: ScreenPt[] }[] = []
    const hasClip = clipPlanes.length > 0 && sectionAnchor !== null && invMerc > 0
    const segBuf = hasClip ? new Float32Array(6) : null
    for (const entry of entries) {
      if (!hasClip) {
        for (const pts of projectPolyline(entry.pos, pickMatrix.elements, width, height)) {
          projected.push({ id: entry.id, points: pts })
        }
        continue
      }
      const n = Math.floor(entry.pos.length / 3)
      for (let i = 0; i < n - 1; i++) {
        const ax = (entry.pos[i * 3] + bldOff.x) * invMerc, ay = (bldOff.y - entry.pos[i * 3 + 1]) * invMerc, az = entry.pos[i * 3 + 2] * invMerc
        const bx = (entry.pos[(i + 1) * 3] + bldOff.x) * invMerc, by = (bldOff.y - entry.pos[(i + 1) * 3 + 1]) * invMerc, bz = entry.pos[(i + 1) * 3 + 2] * invMerc
        const clipped = clipSegmentToPlanes([ax, ay, az], [bx, by, bz], clipPlanes)
        if (!clipped) continue
        const [ca, cb] = clipped
        segBuf![0] = ca[0] / invMerc - bldOff.x; segBuf![1] = bldOff.y - ca[1] / invMerc; segBuf![2] = ca[2] / invMerc
        segBuf![3] = cb[0] / invMerc - bldOff.x; segBuf![4] = bldOff.y - cb[1] / invMerc; segBuf![5] = cb[2] / invMerc
        for (const pts of projectPolyline(segBuf!, pickMatrix.elements, width, height)) {
          projected.push({ id: entry.id, points: pts })
        }
      }
    }
    return projected
  })

  const clearGeometry = () => {
    for (const e of entries) { e.geo.dispose(); e.mat.dispose() }
    group.clear()
    entries = []
    metaById = new Map()
    shapeKey = ''
  }

  // Polling telemetri / ganti mode warna tanpa bangun ulang geometri: hanya ubah uniform warna, lebar, dan meta
  const restyle = (cables: Cable3d[]) => {
    const byId = new Map(cables.map((c) => [c.id, c]))
    for (const e of entries) {
      const c = byId.get(e.id)
      if (!c) continue
      ;(e.mat.uniforms.color.value as THREE.Color).set(c.color).convertLinearToSRGB()
      e.mat.uniforms.widthScale.value = c.widthScale ?? 1
      metaById.set(c.id, { label: c.label, down: c.down, warn: c.warn })
    }
  }

  const applyHighlight = () => {
    for (const e of entries) {
      const u = e.mat.uniforms
      if (ripple) {
        const hop = ripple.hop.get(e.id)
        if (hop === undefined) {
          u.mode.value = 2
          e.mat.depthTest = true
        } else {
          u.mode.value = 3
          e.mat.depthTest = false
          u.uHop.value = hop
          u.uMaxHop.value = Math.max(1, ripple.maxHop)
          u.dir.value = ripple.dir.get(e.id) ? -1 : 1
          u.uRippleCol.value = rawColor(ripple.color)
          u.hl.value = rawColor(ripple.sourceColor)
        }
        continue
      }
      if (!trace) { u.mode.value = 0; e.mat.depthTest = true; continue }
      const d = trace.dir.get(e.id)
      u.mode.value = d === undefined ? 2 : 1
      e.mat.depthTest = d === undefined // jalur jejak tembus dinding/pelat supaya selalu terlihat
      u.dir.value = d ? -1 : 1
      u.hl.value = rawColor(trace.color)
    }
  }
  const applySection = () => {
    frame++
    const active = clipPlanes.length > 0 && sectionAnchor !== null && zScale > 0
    if (active && sectionAnchor) {
      const b = MercatorCoordinate.fromLngLat(sectionAnchor, 0)
      const mercPerM = b.meterInMercatorCoordinateUnits()
      bldOff.set(cableOx - b.x, b.y - cableOy)
      invMerc = 1 / mercPerM
    } else {
      bldOff.set(0, 0)
      invMerc = 1
    }
    const count = active ? Math.min(6, clipPlanes.length) : 0
    for (const e of entries) {
      const u = e.mat.uniforms
      u.uBldOff.value.copy(bldOff)
      u.uInvMerc.value = invMerc
      u.uClipCount.value = count
      const arr = u.uClip.value as THREE.Vector4[]
      for (let i = 0; i < count; i++) {
        const p = clipPlanes[i]
        arr[i].set(p.nx, p.ny, p.nz, p.c)
      }
    }
  }

  const writeZ = () => {
    frame++
    const f = explodeFactor(k)
    for (const e of entries) {
      for (let i = 0; i < e.z0.length; i++) e.pos[i * 3 + 2] = (e.z0[i] * f + e.off[i]) * zScale
      fillRibbon(e)
    }
  }

  const rebuild = (cables: Cable3d[]) => {
    frame++
    clearGeometry()
    const firstPt = cables.find((c) => c.points.length > 0)?.points[0]
    if (!firstPt) return
    // Koordinat relatif ke titik asal lokal supaya posisi float32 tidak bergetar di zoom dekat
    const o = MercatorCoordinate.fromLngLat([firstPt[0], firstPt[1]], 0)
    cableOx = o.x
    cableOy = o.y
    zScale = o.meterInMercatorCoordinateUnits()
    origin.makeTranslation(o.x, o.y, 0)
    const mp = mPerDeg(firstPt[1])
    const f = explodeFactor(k)
    for (const { id: cableId, a, b, label, down, warn, points, z0, off, color, widthScale } of cables) {
      if (points.length < 2) continue
      const pos = new Float32Array(points.length * 3)
      const dist = new Float32Array(points.length)
      for (let i = 0; i < points.length; i++) {
        const mc = MercatorCoordinate.fromLngLat([points[i][0], points[i][1]], 0)
        pos[i * 3] = mc.x - o.x
        pos[i * 3 + 1] = mc.y - o.y
        pos[i * 3 + 2] = (z0[i] * f + off[i]) * zScale
        if (i) dist[i] = dist[i - 1] + Math.hypot((points[i][0] - points[i - 1][0]) * mp.x, (points[i][1] - points[i - 1][1]) * mp.y, (z0[i] - z0[i - 1]) * f + off[i] - off[i - 1])
      }
      const n = points.length
      const geo = new THREE.BufferGeometry()
      for (const name of ['position', 'prevP', 'nextP']) geo.setAttribute(name, new THREE.BufferAttribute(new Float32Array(n * 6), 3))
      geo.setAttribute('side', new THREE.BufferAttribute(Float32Array.from({ length: n * 2 }, (_, i) => (i % 2 ? 1 : -1)), 1))
      geo.setAttribute('dist', new THREE.BufferAttribute(Float32Array.from({ length: n * 2 }, (_, i) => dist[i >> 1]), 1))
      const idx: number[] = []
      for (let i = 0; i < n - 1; i++) idx.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2)
      geo.setIndex(idx)
      const mat = new THREE.ShaderMaterial({
        vertexShader: VERT, fragmentShader: FRAG, transparent: true, side: THREE.DoubleSide,
        uniforms: {
          color: { value: rawColor(color) }, hl: { value: rawColor(color) }, uRippleCol: { value: rawColor(color) }, time: { value: 0 }, mode: { value: 0 }, dir: { value: 1 }, uHop: { value: 0 }, uMaxHop: { value: 1 },
          res: { value: new THREE.Vector2(1, 1) }, width: { value: CABLE_PX }, widthScale: { value: widthScale ?? 1 },
          uBldOff: { value: new THREE.Vector2(0, 0) }, uInvMerc: { value: 1 },
          uClipCount: { value: 0 }, uClip: { value: Array.from({ length: 6 }, () => new THREE.Vector4()) },
        },
      })
      const mesh = new THREE.Mesh(geo, mat)
      mesh.frustumCulled = false
      const entry: Entry = { id: cableId, pos, z0, off, mat, geo, a, b }
      fillRibbon(entry)
      group.add(mesh)
      entries.push(entry)
      metaById.set(cableId, { label, down, warn })
    }
    shapeKey = cableShapeKey(cables)
    applyHighlight()
    applySection()
  }

  return {
    id,
    type: 'custom',
    renderingMode: '3d',
    onAdd(m, gl) {
      map = m
      renderer = acquireRenderer(m.getCanvas(), gl) // dibagi dengan layer gedung/perangkat (twin3dScene)
      rebuild(pending)
    },
    render(gl, args) {
      if (!renderer || !group.children.length) return
      lastMainMatrix.fromArray(args.defaultProjectionData.mainMatrix)
      camera.projectionMatrix.copy(lastMainMatrix).multiply(origin)
      hasMatrix = true
      frame++
      const reduced = reducedMotion()
      const t = reduced ? 0.35 : performance.now() / 1000
      const cv = map?.getCanvas()
      const dpr = typeof window !== 'undefined' && window.devicePixelRatio ? window.devicePixelRatio : 1
      for (const e of entries) {
        e.mat.uniforms.time.value = t
        if (cv) { e.mat.uniforms.res.value.set(cv.width, cv.height); e.mat.uniforms.width.value = CABLE_PX * dpr }
      }
      beginFrame(renderer, gl)
      renderer.render(scene, camera)
      if ((trace || ripple) && !reduced && !(typeof document !== 'undefined' && document.hidden)) map?.triggerRepaint() // frame loop hanya selama jejak/riak aktif
    },
    onRemove(_m, gl) {
      clearGeometry()
      if (renderer) releaseRenderer(gl)
      renderer = null
      map = null
      hasMatrix = false
    },
    update(cables) {
      pending = cables
      const nextKey = cableShapeKey(cables)
      if (entries.length && nextKey === shapeKey) restyle(cables)
      else rebuild(cables)
      map?.triggerRepaint()
    },
    setExplode(nk) {
      k = nk
      writeZ()
      map?.triggerRepaint()
    },
    setTrace(t) {
      trace = t
      applyHighlight()
      map?.triggerRepaint()
    },
    setRipple(r) {
      ripple = r
      applyHighlight()
      map?.triggerRepaint()
    },
    setSection(planes, anchor) {
      clipPlanes = planes
      sectionAnchor = anchor
      applySection()
      map?.triggerRepaint()
    },
    pick(point, tolerancePx = 8) {
      if (!hasMatrix || !map || !entries.length) return null
      const canvas = map.getCanvas()
      const dpr = typeof window !== 'undefined' && window.devicePixelRatio ? window.devicePixelRatio : 1
      const width = canvas.clientWidth || canvas.width / dpr
      const height = canvas.clientHeight || canvas.height / dpr
      if (width <= 0 || height <= 0) return null
      return pickProjectedCable(projectAll(frame, width, height), point, tolerancePx)
    },
    meta(cableId) {
      return metaById.get(cableId) ?? null
    },
  }
}
