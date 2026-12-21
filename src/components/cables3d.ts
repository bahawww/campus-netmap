import { MercatorCoordinate, type CustomLayerInterface, type Map as MaplibreMap } from 'maplibre-gl'
import * as THREE from 'three'
import { unit } from '../format'
import { LINK_KIND_LABEL } from '../labels'
import { linkPath, mPerDeg, type Pt } from '../geo'
import { EXPLODE_DEFAULT, elevation, explodeFactor, floorH, linkMeta, linkScope } from '../links'
import type { LiveState } from '../live'
import type { MapPalette } from '../mapPalette'
import { EMPTY_TELEMETRY, linkTelemetry, type ColorMode, type TelemetrySnapshot } from '../telemetry'
import type { DeviceProps, Devices, Link } from '../types'
import { acquireRenderer, beginFrame, releaseRenderer } from './twin3dRenderer'
import { clipSegmentToPlanes, type PlaneSpec } from './twin3dSection'

export const CABLES_3D_LAYER_ID = 'cables-3d'
export const CABLE_CEIL_Z = 2.5 // m di atas alas lantai, dekat plafon
export const CABLE_CEIL_RATIO = 0.72
export const cableCeilZ = (building: string, level: number) => Math.min(CABLE_CEIL_Z, floorH(building, level) * CABLE_CEIL_RATIO)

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
  const ca = cableCeilZ(a.properties.building, a.properties.level)
  const cb = cableCeilZ(b.properties.building, b.properties.level)
  const mk = (xy: Pt[], z0: number[], off: number[]) => ({ xy, z0, off })
  if (scope === 'floor') return mk(path, path.map(() => za), path.map(() => ca))
  if (scope === 'backbone') {
    const first = path[0], last = path[path.length - 1]
    return mk([first, ...path, last], [za, ...path.map(() => 0), zb], [ca, ...path.map(() => 0), cb])
  }
  if (path.length === 2) {
    const [p0, p1] = path
    const mid: Pt = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2]
    return mk([p0, mid, mid, p1], [za, za, zb, zb], [ca, ca, cb, cb])
  }
  const k = Math.floor(path.length / 2)
  const lo = path.slice(0, k + 1), hi = path.slice(k)
  return mk([...lo, ...hi], [...lo.map(() => za), ...hi.map(() => zb)], [...lo.map(() => ca), ...hi.map(() => cb)])
}

// Jalur kabel 3D (lng, lat, meter) pada faktor terurai k
export function cablePath3d(l: Pick<Link, 'via' | 'route'>, a: Dev, b: Dev, k = EXPLODE_DEFAULT): Pt3[] | null {
  const p = cableParts(l, a, b)
  if (!p) return null
  const f = explodeFactor(k)
  return p.xy.map(([x, y], i): Pt3 => [x, y, p.z0[i] * f + p.off[i]])
}

export interface BuildCables3dOptions {
  k?: number
  hidden?: (building: string, level: number) => boolean
  /** Gedung yang kabel interiornya ditampilkan; bila diisi null (overview) atau id gedung lain, kabel non-backbone gedung tersembunyi tidak digambar maupun di-pick. */
  visibleBuilding?: string | null
  mode?: ColorMode
  telemetry?: TelemetrySnapshot
}

export function buildCables3d(
  links: Link[],
  devices: Devices,
  live: Record<string, LiveState>,
  pal: MapPalette,
  opts: BuildCables3dOptions = {},
): Cable3d[] {
  const byId = new Map(devices.features.map((f) => [f.properties.id, f]))
  const out: Cable3d[] = []
  const mode = opts.mode ?? 'status'
  const telemetry = opts.telemetry ?? EMPTY_TELEMETRY
  for (const l of links) {
    const a = byId.get(l.a), b = byId.get(l.b)
    if (!a || !b) continue
    const scope = linkScope(a, b)
    if (opts.visibleBuilding !== undefined && scope !== 'backbone') {
      if (opts.visibleBuilding === null || a.properties.building !== opts.visibleBuilding) continue
    }
    if (opts.hidden?.(a.properties.building, a.properties.level) || opts.hidden?.(b.properties.building, b.properties.level)) continue
    const parts = cableParts(l, a, b)
    if (!parts) continue
    const f = explodeFactor(opts.k ?? EXPLODE_DEFAULT)
    const points = parts.xy.map(([x, y], i): Pt3 => [x, y, parts.z0[i] * f + parts.off[i]])
    const m = linkMeta(l, a, b)
    const tm = linkTelemetry(mode, l, a.properties, b.properties, m.scope === 'backbone', live, telemetry, pal)
    const utilSuffix = tm.utilPct !== null ? `, ${Math.round(tm.utilPct)}%` : ''
    const label = `${l.label ? `${l.label}, ` : ''}${m.scope === 'backbone' ? 'Backbone, ' : ''}${KIND_LABEL[l.kind]}, ${unit(m.meters, 'm', 1)}${utilSuffix}`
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

// Kabel digambar sebagai satu BufferGeometry gabungan pita berlebar tetap dalam piksel (1 draw call):
// tiap titik diduplikasi ±side lalu digeser tegak lurus dengan proteksi w <= 0 dan batas miter sudut tajam.
export const CABLE_VERT = `
attribute vec3 prevP; attribute vec3 nextP; attribute float side; attribute float dist;
attribute vec3 aColor; attribute vec3 aHl; attribute vec3 aRippleCol;
attribute float aWidthScale; attribute float aMode; attribute float aDir;
attribute float aHop; attribute float aMaxHop;
uniform vec2 res; uniform float width;
uniform vec2 uBldOff; uniform float uInvMerc;
varying float vD; varying vec3 vBldPos;
varying vec3 vColor; varying vec3 vHl; varying vec3 vRippleCol;
varying float vMode; varying float vDir; varying float vHop; varying float vMaxHop;
const float W_EPS = 1e-5;
const float MAX_MITER = 2.5;
vec4 clipToward(vec4 inside, vec4 outside) {
  if (outside.w > W_EPS) return outside;
  float denom = inside.w - outside.w;
  float t = abs(denom) < 1e-7 ? 0.0 : clamp((inside.w - W_EPS) / denom, 0.0, 1.0);
  return mix(inside, outside, t);
}
void main() {
  vD = dist;
  vBldPos = vec3((position.x + uBldOff.x) * uInvMerc, (uBldOff.y - position.y) * uInvMerc, position.z * uInvMerc);
  vColor = aColor; vHl = aHl; vRippleCol = aRippleCol;
  vMode = aMode; vDir = aDir; vHop = aHop; vMaxHop = aMaxHop;
  vec4 c = projectionMatrix * vec4(position, 1.0);
  if (c.w <= 0.0) {
    gl_Position = c.w < 0.0 ? c : vec4(0.0, 0.0, 2.0, 1.0);
    return;
  }
  float safeW = max(c.w, W_EPS);
  vec4 cn = clipToward(c, projectionMatrix * vec4(nextP, 1.0));
  vec4 cp = clipToward(c, projectionMatrix * vec4(prevP, 1.0));
  vec2 halfRes = max(res * 0.5, vec2(0.5));
  vec2 s = c.xy / safeW * halfRes;
  vec2 sn = cn.xy / max(cn.w, W_EPS) * halfRes;
  vec2 sp = cp.xy / max(cp.w, W_EPS) * halfRes;
  vec2 dIn = s - sp;
  vec2 dOut = sn - s;
  bool hasIn = length(dIn) > 1e-4;
  bool hasOut = length(dOut) > 1e-4;
  vec2 tIn = hasIn ? normalize(dIn) : vec2(0.0);
  vec2 tOut = hasOut ? normalize(dOut) : vec2(0.0);
  vec2 nrm;
  float miterLen = 1.0;
  if (hasIn && hasOut) {
    vec2 nIn = vec2(-tIn.y, tIn.x);
    vec2 nOut = vec2(-tOut.y, tOut.x);
    vec2 m = nIn + nOut;
    float mLen = length(m);
    if (mLen < 1e-4) {
      nrm = nOut;
    } else {
      nrm = m / mLen;
      float proj = dot(nrm, nOut);
      miterLen = proj > 1e-3 ? clamp(1.0 / proj, 1.0, MAX_MITER) : MAX_MITER;
    }
  } else if (hasOut) {
    nrm = vec2(-tOut.y, tOut.x);
  } else if (hasIn) {
    nrm = vec2(-tIn.y, tIn.x);
  } else {
    nrm = vec2(0.0, 1.0);
  }
  float w = ((aMode > 0.5 && aMode < 1.5) || aMode > 2.5 ? width * 1.8 : width) * aWidthScale;
  c.xy += nrm * side * (w * 0.5 * miterLen) / halfRes * safeW;
  gl_Position = c;
}`
// mode 0 biasa, 1 jejak (denyut mengalir sepanjang kabel), 2 diredupkan, 3 riak dampak
export const CABLE_FRAG = `
uniform float time;
uniform vec4 uClip[6]; uniform int uClipCount;
varying float vD; varying vec3 vBldPos;
varying vec3 vColor; varying vec3 vHl; varying vec3 vRippleCol;
varying float vMode; varying float vDir; varying float vHop; varying float vMaxHop;
void main() {
  for (int i = 0; i < 6; i++) {
    if (i >= uClipCount) break;
    if (dot(vBldPos, uClip[i].xyz) + uClip[i].w < 0.0) discard;
  }
  vec3 c = vColor; float a = 1.0;
  if (vMode > 2.5) {
    float phase = fract(time * 0.75 - vHop * 0.18 - (vD * vDir) * 0.035);
    float pulse = smoothstep(0.62, 1.0, phase) + smoothstep(0.32, 0.0, phase) * 0.35;
    c = mix(vRippleCol * 0.65, vHl, clamp(pulse, 0.0, 1.0));
    a = 0.96;
  } else if (vMode > 1.5) a = 0.12;
  else if (vMode > 0.5) { float on = step(fract((vD * vDir - time * 6.0) / 6.0), 0.45); c = mix(vHl * 0.55, vHl, on); }
  gl_FragColor = vec4(c, a);
}`
// Warna hex → nilai sRGB mentah (shader kustom tidak melewati konversi ruang warna three.js)
const rawColor = (hex: string, out = new THREE.Color()) => out.set(hex).convertLinearToSRGB()
const CABLE_PX = 2.4
const reducedMotion = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

export interface CableEntry {
  id: string
  pos: Float32Array
  z0: number[]
  off: number[]
  vertOffset: number
  vertCount: number
  a: string
  b: string
}

export interface MergedCableBatch {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  entries: CableEntry[]
  ox: number
  oy: number
  zScale: number
}

function writeAttrVec3Range(attr: THREE.BufferAttribute, startVert: number, count: number, r: number, g: number, b: number) {
  const arr = attr.array as Float32Array
  for (let i = 0; i < count; i++) {
    const o = (startVert + i) * 3
    arr[o] = r
    arr[o + 1] = g
    arr[o + 2] = b
  }
}

function writeAttrFloatRange(attr: THREE.BufferAttribute, startVert: number, count: number, val: number) {
  const arr = attr.array as Float32Array
  for (let i = 0; i < count; i++) arr[startVert + i] = val
}

// pos = n titik (x, y, z) per kabel; buffer pita = 2n titik di offset vertOffset. Dipanggil ulang tiap tinggi (z) berubah.
function fillRibbon(e: CableEntry, posAttr: THREE.BufferAttribute, prevAttr: THREE.BufferAttribute, nextAttr: THREE.BufferAttribute) {
  const n = e.pos.length / 3
  const pArr = posAttr.array as Float32Array
  const prArr = prevAttr.array as Float32Array
  const nxArr = nextAttr.array as Float32Array
  for (let i = 0; i < n; i++) {
    const pi = Math.max(i - 1, 0), ni = Math.min(i + 1, n - 1)
    for (let sd = 0; sd < 2; sd++) {
      const v = (e.vertOffset + 2 * i + sd) * 3
      for (let c = 0; c < 3; c++) {
        pArr[v + c] = e.pos[i * 3 + c]
        prArr[v + c] = e.pos[pi * 3 + c]
        nxArr[v + c] = e.pos[ni * 3 + c]
      }
    }
  }
}

/** Bangun satu BufferGeometry gabungan + satu ShaderMaterial (1 draw call) untuk semua kabel yang terlihat. */
export function buildMergedCableBatch(cables: readonly Cable3d[], k = EXPLODE_DEFAULT): MergedCableBatch | null {
  const valid = cables.filter((c) => c.points.length >= 2)
  if (!valid.length) return null
  const firstPt = valid[0].points[0]
  // Koordinat relatif ke titik asal lokal supaya posisi float32 tidak bergetar di zoom dekat
  const o = MercatorCoordinate.fromLngLat([firstPt[0], firstPt[1]], 0)
  const zScale = o.meterInMercatorCoordinateUnits()
  const mp = mPerDeg(firstPt[1])
  const f = explodeFactor(k)

  let totalVerts = 0
  let totalIdx = 0
  for (const c of valid) {
    totalVerts += c.points.length * 2
    totalIdx += (c.points.length - 1) * 6
  }

  const position = new Float32Array(totalVerts * 3)
  const prevP = new Float32Array(totalVerts * 3)
  const nextP = new Float32Array(totalVerts * 3)
  const side = new Float32Array(totalVerts)
  const dist = new Float32Array(totalVerts)
  const aColor = new Float32Array(totalVerts * 3)
  const aHl = new Float32Array(totalVerts * 3)
  const aRippleCol = new Float32Array(totalVerts * 3)
  const aWidthScale = new Float32Array(totalVerts)
  const aMode = new Float32Array(totalVerts)
  const aDir = new Float32Array(totalVerts)
  const aHop = new Float32Array(totalVerts)
  const aMaxHop = new Float32Array(totalVerts)
  const indices = totalVerts > 65535 ? new Uint32Array(totalIdx) : new Uint16Array(totalIdx)

  const posAttr = new THREE.BufferAttribute(position, 3)
  const prevAttr = new THREE.BufferAttribute(prevP, 3)
  const nextAttr = new THREE.BufferAttribute(nextP, 3)
  const colorAttr = new THREE.BufferAttribute(aColor, 3)
  const hlAttr = new THREE.BufferAttribute(aHl, 3)
  const rippleAttr = new THREE.BufferAttribute(aRippleCol, 3)
  const widthAttr = new THREE.BufferAttribute(aWidthScale, 1)
  const modeAttr = new THREE.BufferAttribute(aMode, 1)
  const dirAttr = new THREE.BufferAttribute(aDir, 1)
  const hopAttr = new THREE.BufferAttribute(aHop, 1)
  const maxHopAttr = new THREE.BufferAttribute(aMaxHop, 1)

  const entries: CableEntry[] = []
  const tmpColor = new THREE.Color()
  let vCursor = 0
  let iCursor = 0
  for (const { id: cableId, a, b, points, z0, off, color, widthScale } of valid) {
    const n = points.length
    const pos = new Float32Array(n * 3)
    let cumDist = 0
    for (let i = 0; i < n; i++) {
      const mc = MercatorCoordinate.fromLngLat([points[i][0], points[i][1]], 0)
      pos[i * 3] = mc.x - o.x
      pos[i * 3 + 1] = mc.y - o.y
      pos[i * 3 + 2] = (z0[i] * f + off[i]) * zScale
      if (i) {
        cumDist += Math.hypot(
          (points[i][0] - points[i - 1][0]) * mp.x,
          (points[i][1] - points[i - 1][1]) * mp.y,
          (z0[i] - z0[i - 1]) * f + off[i] - off[i - 1],
        )
      }
      side[vCursor + 2 * i] = -1
      side[vCursor + 2 * i + 1] = 1
      dist[vCursor + 2 * i] = cumDist
      dist[vCursor + 2 * i + 1] = cumDist
    }
    const vertCount = n * 2
    const entry: CableEntry = { id: cableId, pos, z0, off, vertOffset: vCursor, vertCount, a, b }
    fillRibbon(entry, posAttr, prevAttr, nextAttr)

    rawColor(color, tmpColor)
    writeAttrVec3Range(colorAttr, vCursor, vertCount, tmpColor.r, tmpColor.g, tmpColor.b)
    writeAttrVec3Range(hlAttr, vCursor, vertCount, tmpColor.r, tmpColor.g, tmpColor.b)
    writeAttrVec3Range(rippleAttr, vCursor, vertCount, tmpColor.r, tmpColor.g, tmpColor.b)
    writeAttrFloatRange(widthAttr, vCursor, vertCount, widthScale ?? 1)
    writeAttrFloatRange(modeAttr, vCursor, vertCount, 0)
    writeAttrFloatRange(dirAttr, vCursor, vertCount, 1)
    writeAttrFloatRange(hopAttr, vCursor, vertCount, 0)
    writeAttrFloatRange(maxHopAttr, vCursor, vertCount, 1)

    for (let i = 0; i < n - 1; i++) {
      const base = vCursor + 2 * i
      indices[iCursor++] = base
      indices[iCursor++] = base + 1
      indices[iCursor++] = base + 2
      indices[iCursor++] = base + 1
      indices[iCursor++] = base + 3
      indices[iCursor++] = base + 2
    }
    entries.push(entry)
    vCursor += vertCount
  }

  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', posAttr)
  geo.setAttribute('prevP', prevAttr)
  geo.setAttribute('nextP', nextAttr)
  geo.setAttribute('side', new THREE.BufferAttribute(side, 1))
  geo.setAttribute('dist', new THREE.BufferAttribute(dist, 1))
  geo.setAttribute('aColor', colorAttr)
  geo.setAttribute('aHl', hlAttr)
  geo.setAttribute('aRippleCol', rippleAttr)
  geo.setAttribute('aWidthScale', widthAttr)
  geo.setAttribute('aMode', modeAttr)
  geo.setAttribute('aDir', dirAttr)
  geo.setAttribute('aHop', hopAttr)
  geo.setAttribute('aMaxHop', maxHopAttr)
  geo.setIndex(new THREE.BufferAttribute(indices, 1))

  const mat = new THREE.ShaderMaterial({
    vertexShader: CABLE_VERT,
    fragmentShader: CABLE_FRAG,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      time: { value: 0 },
      res: { value: new THREE.Vector2(1, 1) },
      width: { value: CABLE_PX },
      uBldOff: { value: new THREE.Vector2(0, 0) },
      uInvMerc: { value: 1 },
      uClipCount: { value: 0 },
      uClip: { value: Array.from({ length: 6 }, () => new THREE.Vector4()) },
    },
  })
  const mesh = new THREE.Mesh(geo, mat)
  mesh.frustumCulled = false
  return { mesh, entries, ox: o.x, oy: o.y, zScale }
}

export function createCables3dLayer(id = CABLES_3D_LAYER_ID): Cables3dLayer {
  const camera = new THREE.Camera()
  const scene = new THREE.Scene()
  const group = new THREE.Group()
  scene.add(group)
  const origin = new THREE.Matrix4()
  const lastMainMatrix = new THREE.Matrix4()
  const pickMatrix = new THREE.Matrix4()
  const tmpColor = new THREE.Color()
  const tmpHl = new THREE.Color()
  let renderer: THREE.WebGLRenderer | null = null
  let map: MaplibreMap | null = null
  let pending: Cable3d[] = []
  let mergedMesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null
  let entries: CableEntry[] = []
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
    if (mergedMesh) {
      mergedMesh.geometry.dispose()
      mergedMesh.material.dispose()
      mergedMesh = null
    }
    group.clear()
    entries = []
    metaById = new Map()
    shapeKey = ''
  }

  // Polling telemetri / ganti mode warna tanpa bangun ulang geometri: hanya perbarui atribut warna & lebar di tempat
  const restyle = (cables: Cable3d[]) => {
    if (!mergedMesh) return
    const colorAttr = mergedMesh.geometry.getAttribute('aColor') as THREE.BufferAttribute
    const widthAttr = mergedMesh.geometry.getAttribute('aWidthScale') as THREE.BufferAttribute
    const byId = new Map(cables.map((c) => [c.id, c]))
    for (const e of entries) {
      const c = byId.get(e.id)
      if (!c) continue
      rawColor(c.color, tmpColor)
      writeAttrVec3Range(colorAttr, e.vertOffset, e.vertCount, tmpColor.r, tmpColor.g, tmpColor.b)
      writeAttrFloatRange(widthAttr, e.vertOffset, e.vertCount, c.widthScale ?? 1)
      metaById.set(c.id, { label: c.label, down: c.down, warn: c.warn })
    }
    colorAttr.needsUpdate = true
    widthAttr.needsUpdate = true
  }

  const applyHighlight = () => {
    if (!mergedMesh) return
    const g = mergedMesh.geometry
    const modeAttr = g.getAttribute('aMode') as THREE.BufferAttribute
    const dirAttr = g.getAttribute('aDir') as THREE.BufferAttribute
    const hlAttr = g.getAttribute('aHl') as THREE.BufferAttribute
    const rippleAttr = g.getAttribute('aRippleCol') as THREE.BufferAttribute
    const hopAttr = g.getAttribute('aHop') as THREE.BufferAttribute
    const maxHopAttr = g.getAttribute('aMaxHop') as THREE.BufferAttribute
    mergedMesh.material.depthTest = !(trace || ripple)
    if (ripple) {
      rawColor(ripple.color, tmpColor)
      rawColor(ripple.sourceColor, tmpHl)
      const maxHop = Math.max(1, ripple.maxHop)
      for (const e of entries) {
        const hop = ripple.hop.get(e.id)
        if (hop === undefined) {
          writeAttrFloatRange(modeAttr, e.vertOffset, e.vertCount, 2)
        } else {
          writeAttrFloatRange(modeAttr, e.vertOffset, e.vertCount, 3)
          writeAttrFloatRange(hopAttr, e.vertOffset, e.vertCount, hop)
          writeAttrFloatRange(maxHopAttr, e.vertOffset, e.vertCount, maxHop)
          writeAttrFloatRange(dirAttr, e.vertOffset, e.vertCount, ripple.dir.get(e.id) ? -1 : 1)
          writeAttrVec3Range(rippleAttr, e.vertOffset, e.vertCount, tmpColor.r, tmpColor.g, tmpColor.b)
          writeAttrVec3Range(hlAttr, e.vertOffset, e.vertCount, tmpHl.r, tmpHl.g, tmpHl.b)
        }
      }
    } else if (trace) {
      rawColor(trace.color, tmpHl)
      for (const e of entries) {
        const d = trace.dir.get(e.id)
        writeAttrFloatRange(modeAttr, e.vertOffset, e.vertCount, d === undefined ? 2 : 1)
        writeAttrFloatRange(dirAttr, e.vertOffset, e.vertCount, d ? -1 : 1)
        writeAttrVec3Range(hlAttr, e.vertOffset, e.vertCount, tmpHl.r, tmpHl.g, tmpHl.b)
      }
    } else {
      for (const e of entries) writeAttrFloatRange(modeAttr, e.vertOffset, e.vertCount, 0)
    }
    modeAttr.needsUpdate = dirAttr.needsUpdate = hlAttr.needsUpdate = rippleAttr.needsUpdate = hopAttr.needsUpdate = maxHopAttr.needsUpdate = true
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
    if (!mergedMesh) return
    const count = active ? Math.min(6, clipPlanes.length) : 0
    const u = mergedMesh.material.uniforms
    u.uBldOff.value.copy(bldOff)
    u.uInvMerc.value = invMerc
    u.uClipCount.value = count
    const arr = u.uClip.value as THREE.Vector4[]
    for (let i = 0; i < count; i++) {
      const p = clipPlanes[i]
      arr[i].set(p.nx, p.ny, p.nz, p.c)
    }
  }

  const writeZ = () => {
    frame++
    if (!mergedMesh) return
    const g = mergedMesh.geometry
    const posAttr = g.getAttribute('position') as THREE.BufferAttribute
    const prevAttr = g.getAttribute('prevP') as THREE.BufferAttribute
    const nextAttr = g.getAttribute('nextP') as THREE.BufferAttribute
    const f = explodeFactor(k)
    for (const e of entries) {
      for (let i = 0; i < e.z0.length; i++) e.pos[i * 3 + 2] = (e.z0[i] * f + e.off[i]) * zScale
      fillRibbon(e, posAttr, prevAttr, nextAttr)
    }
    posAttr.needsUpdate = prevAttr.needsUpdate = nextAttr.needsUpdate = true
  }

  const rebuild = (cables: Cable3d[]) => {
    frame++
    clearGeometry()
    const batch = buildMergedCableBatch(cables, k)
    if (!batch) return
    mergedMesh = batch.mesh
    entries = batch.entries
    cableOx = batch.ox
    cableOy = batch.oy
    zScale = batch.zScale
    origin.makeTranslation(batch.ox, batch.oy, 0)
    group.add(mergedMesh)
    for (const c of cables) {
      if (c.points.length >= 2) metaById.set(c.id, { label: c.label, down: c.down, warn: c.warn })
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
      if (!renderer || !mergedMesh) return
      lastMainMatrix.fromArray(args.defaultProjectionData.mainMatrix)
      camera.projectionMatrix.copy(lastMainMatrix).multiply(origin)
      hasMatrix = true
      frame++
      const reduced = reducedMotion()
      const t = reduced ? 0.35 : performance.now() / 1000
      const cv = map?.getCanvas()
      const dpr = typeof window !== 'undefined' && window.devicePixelRatio ? window.devicePixelRatio : 1
      const u = mergedMesh.material.uniforms
      u.time.value = t
      if (cv) { u.res.value.set(cv.width, cv.height); u.width.value = CABLE_PX * dpr }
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
      if (mergedMesh && nextKey === shapeKey) restyle(cables)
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
