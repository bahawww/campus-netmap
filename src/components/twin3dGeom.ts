import { MercatorCoordinate } from 'maplibre-gl'
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { open, pointInRing, type Pt } from '../geo'
import type { DeviceMount, DeviceType } from '../types'
import { DEVICE_SIZE } from './deviceModels3d'
import { SLAB_H, type RoomHealth, type StoreyFeature, type TwinRoomFloor } from './storeys3d'
import type { WallPose } from './wallMount'
import { clipRayToPlanes, type PlaneSpec, type SectionBounds } from './twin3dSection'

// Kerangka lokal RTC gedung: x timur, y utara, z atas (meter skala jangkar) relatif jangkar, supaya float32 tidak bergetar di zoom dekat.
// Lewat Mercator (bukan mPerDeg) agar persis menempel peta & kabel: model = translate(jangkar)·scale(s, −s, s), s = mercator/meter.
export type ToLocal = (p: Pt) => Pt
export function localFrame(anchor: Pt): ToLocal {
  const o = MercatorCoordinate.fromLngLat(anchor, 0), s = o.meterInMercatorCoordinateUnits()
  return (p) => { const m = MercatorCoordinate.fromLngLat(p, 0); return [(m.x - o.x) / s, (o.y - m.y) / s] }
}
export function fromLocal(anchor: Pt): ToLocal {
  const o = MercatorCoordinate.fromLngLat(anchor, 0), s = o.meterInMercatorCoordinateUnits()
  return ([x, y]) => { const ll = new MercatorCoordinate(o.x + x * s, o.y - y * s, 0).toLngLat(); return [ll.lng, ll.lat] }
}

// Sama dengan localFrame tanpa alokasi (rumus Mercator MapLibre langsung), untuk jalur per frame seret
export function localInto(anchor: Pt): (p: Pt, out: Pt) => Pt {
  const o = MercatorCoordinate.fromLngLat(anchor, 0), s = o.meterInMercatorCoordinateUnits()
  return (p, out) => {
    const mx = (180 + p[0]) / 360, my = (180 - (180 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (p[1] * Math.PI) / 360))) / 360
    out[0] = (mx - o.x) / s
    out[1] = (o.y - my) / s
    return out
  }
}
// Garis lng/lat → ruas xyz (6 angka/ruas) di buffer prealokasi mulai ruas `n`, maksimal `max` ruas. Mengembalikan jumlah ruas baru.
const _wa: Pt = [0, 0], _wb: Pt = [0, 0]
export function writeLine(line: readonly Pt[], to: (p: Pt, out: Pt) => Pt, z: number, buf: Float32Array, n: number, max: number): number {
  for (let i = 0; i + 1 < line.length && n < max; i++, n++) {
    to(line[i], _wa); to(line[i + 1], _wb)
    buf[n * 6] = _wa[0]; buf[n * 6 + 1] = _wa[1]; buf[n * 6 + 2] = z
    buf[n * 6 + 3] = _wb[0]; buf[n * 6 + 4] = _wb[1]; buf[n * 6 + 5] = z
  }
  return n
}

type Exp = StoreyFeature['properties']
// Tinggi verteks pada faktor terurai f: rumus SAMA dengan BASE_EXPR/TOP_EXPR (twin3d.ts); EXPLODE_GLSL = versi shader-nya
export const zAt = (p: Pick<Exp, 'z0' | 'off' | 'offTop' | 'fh'>, top: boolean, f: number) => p.z0 * f + (top ? p.offTop + p.fh * f : p.off)
export const EXPLODE_GLSL = 'aExp.x * uF + (aMeta.y > 0.5 ? aExp.z + aExp.w * uF : aExp.y)'

const rings = (ft: StoreyFeature, toLocal: ToLocal) => ft.geometry.coordinates.map((r) => open(r as Pt[]).map(toLocal)).filter((r) => r.length >= 3)
const v2 = (r: Pt[]) => r.map(([x, y]) => new THREE.Vector2(x, y))
function expAttrs(g: THREE.BufferGeometry, n: number, p: Exp, top: (i: number) => boolean) {
  const exp = new Float32Array(n * 4), meta = new Float32Array(n * 2)
  for (let i = 0; i < n; i++) { exp.set([p.z0, p.off, p.offTop, p.fh], i * 4); meta[i * 2] = p.level; meta[i * 2 + 1] = top(i) ? 1 : 0 }
  g.setAttribute('aExp', new THREE.BufferAttribute(exp, 4))
  g.setAttribute('aMeta', new THREE.BufferAttribute(meta, 2))
}

// Rentang w ruang-klip (near, far) dari 8 sudut kotak gedung untuk kabut kedalaman per frame; (0, 0) bila tak valid
export function depthFogRange(bounds: SectionBounds | null, m: THREE.Matrix4, out = new THREE.Vector2()): THREE.Vector2 {
  if (!bounds) return out.set(0, 0)
  const e = m.elements
  let lo = Infinity, hi = -Infinity
  const xs = [bounds.minX, bounds.maxX], ys = [bounds.minY, bounds.maxY], zs = [bounds.minZ, bounds.maxZ]
  for (const x of xs) for (const y of ys) for (const z of zs) {
    const w = e[3] * x + e[7] * y + e[11] * z + e[15]
    if (w < lo) lo = w
    if (w > hi) hi = w
  }
  if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi <= 0) return out.set(0, 0)
  const near = Math.max(lo, 1e-6)
  return hi > near + 1e-5 ? out.set(near, hi) : out.set(0, 0)
}

export type { RoomHealth, TwinRoomFloor }
export const ROOM_FLOOR_LIFT = 0.003 // m di atas pelat lantai, di bawah bayangan perangkat (0.005)
export const ROOM_ALPHA: Record<RoomHealth, number> = { down: 0.36, warn: 0.28, up: 0.14, unknown: 0.1 }
// Alpha per tier [biasa, aktif, hantu] untuk gedung terpilih di twin3dScene
export const A_SLAB: [number, number, number] = [1, 1, 0.24]
export const A_WALL: [number, number, number] = [1, 1, 0.36]
export const A_DOOR: [number, number, number] = [1, 1, 0.4]
export const A_STEP: [number, number, number] = [1, 1, 0.5]
export const A_EDGE: [number, number, number] = [0.38, 1, 0.22]
export const A_WALL_EDGE: [number, number, number] = [0.22, 0.36, 0.12]
export const A_ROOF: [number, number, number] = [0.94, 0.94, 0.28]
export const A_COLUMN: [number, number, number] = [1, 1, 0.38]

export interface RoomFloorSpan { start: number; count: number }

// Sama dengan roomFloorGeometry tetapi mengembalikan rentang verteks per ruangan agar status dapat diwarnai ulang di tempat
export function roomFloorGeometryWithSpans(list: TwinRoomFloor[], toLocal: ToLocal, colors: Record<RoomHealth, string>): { geometry: THREE.BufferGeometry; spans: RoomFloorSpan[] } | null {
  const colMap: Record<RoomHealth, THREE.Color> = {
    up: new THREE.Color(colors.up),
    warn: new THREE.Color(colors.warn),
    down: new THREE.Color(colors.down),
    unknown: new THREE.Color(colors.unknown),
  }
  const parts: THREE.BufferGeometry[] = []
  const spans: RoomFloorSpan[] = []
  let cursor = 0
  const off = SLAB_H + ROOM_FLOOR_LIFT
  for (const r of list) {
    const pts = r.ring.map(toLocal)
    if (pts.length < 3) { spans.push({ start: cursor, count: 0 }); continue }
    const g = new THREE.ShapeGeometry(new THREE.Shape(v2(pts)), 1)
    g.deleteAttribute('uv')
    const n = g.attributes.position.count
    const exp = new Float32Array(n * 4), meta = new Float32Array(n * 2), alpha = new Float32Array(n), col = new Float32Array(n * 3)
    const c = colMap[r.health], a = ROOM_ALPHA[r.health]
    for (let i = 0; i < n; i++) {
      exp.set([r.z0, off, off, 0], i * 4)
      meta[i * 2] = r.level
      meta[i * 2 + 1] = 1
      alpha[i] = a
      col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b
    }
    g.setAttribute('aExp', new THREE.BufferAttribute(exp, 4))
    g.setAttribute('aMeta', new THREE.BufferAttribute(meta, 2))
    g.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1))
    g.setAttribute('color', new THREE.BufferAttribute(col, 3))
    parts.push(g)
    spans.push({ start: cursor, count: n })
    cursor += n
  }
  if (!parts.length) return null
  const out = parts.length === 1 ? parts[0] : mergeGeometries(parts, false)
  if (parts.length > 1) for (const p of parts) p.dispose()
  return out ? { geometry: out, spans } : null
}

// Lantai ruangan tipis di atas pelat: satu geometri gabungan dengan warna verteks + aAlpha + aExp/aMeta agar ikut terurai & kabut kedalaman
export function roomFloorGeometry(list: TwinRoomFloor[], toLocal: ToLocal, colors: Record<RoomHealth, string>): THREE.BufferGeometry | null {
  return roomFloorGeometryWithSpans(list, toLocal, colors)?.geometry ?? null
}

// Prisma pelat/dinding/anak tangga digabung jadi satu geometri. Lubang (void, halaman dalam) = Shape.holes, tanpa CSG.
// z di buffer hanya penanda alas (0) / puncak (1); tinggi sebenarnya dihitung shader dari aExp + aMeta.
export function prismGeometry(feats: StoreyFeature[], toLocal: ToLocal): THREE.BufferGeometry | null {
  const parts = feats.flatMap((ft) => {
    const [outer, ...holes] = rings(ft, toLocal)
    if (!outer) return []
    const shape = new THREE.Shape(v2(outer))
    shape.holes = holes.map((h) => new THREE.Path(v2(h)))
    const g = new THREE.ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false, curveSegments: 1 })
    g.deleteAttribute('uv')
    const pos = g.attributes.position.array
    expAttrs(g, g.attributes.position.count, ft.properties, (i) => pos[i * 3 + 2] > 0.5)
    return [g]
  })
  if (!parts.length) return null
  const out = mergeGeometries(parts, false)
  for (const p of parts) p.dispose()
  return out
}

// Garis tepi tipis (satu LineSegments): cincin atas+bawah pelat (luar & halaman dalam; lubang void dilewati), cincin atas dinding
export function edgeGeometry(feats: StoreyFeature[], toLocal: ToLocal): THREE.BufferGeometry | null {
  const xyz: number[] = [], exp: number[] = [], meta: number[] = []
  for (const ft of feats) {
    const p = ft.properties
    const rs = rings(ft, toLocal)
    const lim = p.kind === 'slab' ? Math.min(p.edgeRings ?? 1, rs.length) : rs.length
    for (let ri = 0; ri < lim; ri++) {
      const r = rs[ri]
      for (const top of p.kind === 'slab' ? [false, true] : [true]) {
        for (let i = 0; i < r.length; i++) {
          for (const q of [r[i], r[(i + 1) % r.length]]) { xyz.push(q[0], q[1], 0); exp.push(p.z0, p.off, p.offTop, p.fh); meta.push(p.level, top ? 1 : 0) }
        }
      }
    }
  }
  if (!xyz.length) return null
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(xyz, 3))
  g.setAttribute('aExp', new THREE.Float32BufferAttribute(exp, 4))
  g.setAttribute('aMeta', new THREE.Float32BufferAttribute(meta, 2))
  return g
}

// Segmen tepi atas pelat untuk garis tebal lantai aktif (lubang void dilewati): pos 6 angka/segmen, seg = (z0, offTop, level); fh pelat = 0
export function slabTopSegments(feats: StoreyFeature[], toLocal: ToLocal): { pos: Float32Array; seg: Float32Array } {
  const pos: number[] = [], seg: number[] = []
  for (const ft of feats) {
    if (ft.properties.kind !== 'slab') continue
    const rs = rings(ft, toLocal)
    const lim = Math.min(ft.properties.edgeRings ?? 1, rs.length)
    for (let ri = 0; ri < lim; ri++) {
      const r = rs[ri]
      for (let i = 0; i < r.length; i++) {
        const a = r[i], b = r[(i + 1) % r.length]
        pos.push(a[0], a[1], 0, b[0], b[1], 0)
        seg.push(ft.properties.z0, ft.properties.offTop, ft.properties.level)
      }
    }
  }
  return { pos: new Float32Array(pos), seg: new Float32Array(seg) }
}

// ── Perangkat: skala nyata, dijepit minimal DEV_MIN_PX piksel dan maksimal DEV_MAX_M meter ──────────
export const DEV_MIN_PX = 16
export const DEV_MAX_M = 2.4
export const WALL_MOUNT = 1.8 // m: tinggi tengah perangkat dinding di atas pelat
export const pxPerMeter = (zoom: number, mercPerM: number) => mercPerM * 512 * 2 ** zoom // dunia MapLibre = 512·2^zoom px
export function deviceScale(type: DeviceType, pxPerM: number) {
  const { w, d, h } = DEVICE_SIZE[type], dim = Math.max(w, d, h)
  return Math.min(Math.max(1, DEV_MIN_PX / (dim * pxPerM)), Math.max(1, DEV_MAX_M / dim))
}
// ceil = offTop deviceCube (jangkar label); wall = tembok tempat menempel untuk posisi p (hanya mount 'wall')
export interface TwinDevice { id: string; type: DeviceType; mount: DeviceMount; wall?: (p: Pt) => WallPose | null; level: number; pt: Pt; z0: number; ceil: number; body: string; led: string }
// Transform tunggal untuk render DAN pick: posisi alas model (meter lokal), skala, putaran di sumbu Z. flat = alas model rata ke tembok (AP)
export function deviceXform(d: TwinDevice, toLocal: ToLocal, f: number, pxPerM: number) {
  const { d: dp, h } = DEVICE_SIZE[d.type], s = deviceScale(d.type, pxPerM), base = d.z0 * f
  if (d.mount !== 'wall') {
    const [x, y] = toLocal(d.pt)
    return { x, y, z: d.mount === 'floor' ? base + SLAB_H : base + d.ceil - h * s, s, rot: 0, flat: false }
  }
  // Lantai pendek: tetap di bawah puncak tembok
  const mid = base + Math.min(SLAB_H + WALL_MOUNT, d.ceil * 0.65)
  const at = d.wall?.(d.pt), flat = !!at && d.type === 'ap'
  const z = flat ? mid : Math.max(base + SLAB_H, mid - (h * s) / 2)
  if (!at) { const [x, y] = toLocal(d.pt); return { x, y, z, s, rot: 0, flat } }
  const [wx, wy] = toLocal(at.pt), [nx, ny] = at.n, out = at.half + (flat ? 0 : (dp * s) / 2)
  // Muka depan model menghadap −y lokal (kubah AP rata tembok: +y); putar ke arah keluar tembok
  return { x: wx + nx * out, y: wy + ny * out, z, s, rot: Math.atan2(ny, nx) + (flat ? -Math.PI / 2 : Math.PI / 2), flat }
}
const Y_UP = new THREE.Matrix4().makeRotationX(Math.PI / 2) // model +Y ke atas → lokal +Z
const _dm = new THREE.Matrix4()
export function deviceMatrix({ x, y, z, s, rot, flat }: ReturnType<typeof deviceXform>, out = new THREE.Matrix4()): THREE.Matrix4 {
  out.makeTranslation(x, y, z).multiply(_dm.makeRotationZ(rot))
  if (!flat) out.multiply(Y_UP)
  return out.multiply(_dm.makeScale(s, s, s))
}
export function deviceBox(d: TwinDevice, toLocal: ToLocal, f: number, pxPerM: number) {
  const { w, d: dp, h } = DEVICE_SIZE[d.type]
  return new THREE.Box3(new THREE.Vector3(-w / 2, 0, -dp / 2), new THREE.Vector3(w / 2, h, dp / 2)).applyMatrix4(deviceMatrix(deviceXform(d, toLocal, f, pxPerM)))
}

// ── Pick: sinar di ruang lokal (unproject invers matriks kamera), prioritas perangkat → tangga → pelat → pelat hantu ──
export type TwinHit = { kind: 'device'; id: string; level: number } | { kind: 'stair' | 'slab' | 'ghost'; level: number; at: Pt }
export interface PickPoly { kind: 'slab' | 'step'; level: number; p: Exp; rings: Pt[][] }
export const pickPolys = (feats: StoreyFeature[], toLocal: ToLocal): PickPoly[] =>
  feats.flatMap((ft) => (ft.properties.kind === 'slab' || ft.properties.kind === 'step' ? [{ kind: ft.properties.kind, level: ft.properties.level, p: ft.properties, rings: rings(ft, toLocal) }] : []))

export function pickTwin(ray: THREE.Ray, devs: { id: string; level: number; box: THREE.Box3 }[], polys: PickPoly[], tier: (lv: number) => number, f: number, planes: readonly PlaneSpec[] = []): TwinHit | null {
  return pickTwinAt(ray, devs, polys, tier, f, planes)?.hit ?? null
}

export interface TwinPickAt { hit: TwinHit; x: number; y: number; z0: number; off: number; fh: number }
export function pickTwinAt(ray: THREE.Ray, devs: { id: string; level: number; z0?: number; box: THREE.Box3 }[], polys: PickPoly[], tier: (lv: number) => number, f: number, planes: readonly PlaneSpec[] = []): TwinPickAt | null {
  const span = planes.length ? clipRayToPlanes(ray.origin.x, ray.origin.y, ray.origin.z, ray.direction.x, ray.direction.y, ray.direction.z, planes) : null
  if (planes.length && !span) return null
  const tMin = span ? span[0] : 0, tMax = span ? span[1] : Infinity
  // Muka atas tiap pelat/anak tangga: potong bidang datar lalu uji titik di dalam poligon (lubang = tidak kena)
  const cand: { rank: number; t: number; level: number; x: number; y: number; p: Exp }[] = []
  let minOpaqueSlabT = Infinity
  if (Math.abs(ray.direction.z) >= 1e-9) {
    for (const q of polys) {
      const tr = tier(q.level)
      if (tr === 3 || (q.kind === 'step' && tr === 2)) continue
      const z = zAt(q.p, true, f)
      const t = (z - ray.origin.z) / ray.direction.z
      if (t < 0 || (planes.length && (t < tMin - 1e-6 || t > tMax + 1e-6))) continue
      const at: Pt = [ray.origin.x + ray.direction.x * t, ray.origin.y + ray.direction.y * t]
      const [outer, ...holes] = q.rings
      if (!outer || !pointInRing(at, outer) || holes.some((h) => pointInRing(at, h))) continue
      const rank = q.kind === 'step' ? 0 : tr === 2 ? 2 : 1
      if (rank === 1 && t < minOpaqueSlabT) minOpaqueSlabT = t
      cand.push({ rank, t, level: q.level, x: at[0], y: at[1], p: q.p })
    }
  }
  const hit = new THREE.Vector3(), tmp = new THREE.Vector3()
  const dirLen = ray.direction.length() || 1
  let bestActive: { t: number; id: string; level: number; z0: number; x: number; y: number; z: number } | null = null
  let bestGhost: { t: number; id: string; level: number; z0: number; x: number; y: number; z: number } | null = null
  for (const d of devs) {
    const tr = tier(d.level)
    if (tr === 3) continue
    if (!ray.intersectBox(d.box, hit)) continue
    let t = hit.distanceTo(ray.origin) / dirLen, hx = hit.x, hy = hit.y, hz = hit.z
    if (planes.length) {
      if (t > tMax + 1e-6) continue
      if (t < tMin - 1e-6) {
        tmp.copy(ray.origin).addScaledVector(ray.direction, tMin)
        if (!d.box.containsPoint(tmp)) continue
        t = tMin; hx = tmp.x; hy = tmp.y; hz = tmp.z
      }
    }
    // Tolak perangkat yang tertutup pelat opak (tier 0|1) di depannya
    if (minOpaqueSlabT < t - 1e-6) continue
    if (tr === 2) {
      if (!bestGhost || t < bestGhost.t) bestGhost = { t, id: d.id, level: d.level, z0: d.z0 ?? 0, x: hx, y: hy, z: hz }
    } else if (!bestActive || t < bestActive.t) {
      bestActive = { t, id: d.id, level: d.level, z0: d.z0 ?? 0, x: hx, y: hy, z: hz }
    }
  }
  if (bestActive) return { hit: { kind: 'device', id: bestActive.id, level: bestActive.level }, x: bestActive.x, y: bestActive.y, z0: bestActive.z0, off: bestActive.z - bestActive.z0 * f, fh: 0 }
  // Perangkat lantai hantu (tier 2) mengalah pada hit lantai aktif; hanya menang bila tak ada pelat/tangga aktif
  const opaquePool = cand.filter((x) => x.rank < 2)
  if (opaquePool.length) {
    const near = opaquePool.reduce((m, x) => (x.t < m.t ? x : m))
    const c = opaquePool.find((x) => x.rank === 0 && x.t - near.t <= 0.05) ?? near
    return { hit: { kind: c.rank === 0 ? 'stair' : 'slab', level: c.level, at: [c.x, c.y] }, x: c.x, y: c.y, z0: c.p.z0, off: c.p.offTop, fh: c.p.fh }
  }
  if (bestGhost) return { hit: { kind: 'device', id: bestGhost.id, level: bestGhost.level }, x: bestGhost.x, y: bestGhost.y, z0: bestGhost.z0, off: bestGhost.z - bestGhost.z0 * f, fh: 0 }
  const c = cand.reduce<(typeof cand)[number] | undefined>((m, x) => (!m || x.t < m.t ? x : m), undefined)
  return c ? { hit: { kind: 'ghost', level: c.level, at: [c.x, c.y] }, x: c.x, y: c.y, z0: c.p.z0, off: c.p.offTop, fh: c.p.fh } : null
}

// Lantai yang pelatnya dikenai sinar (untuk seret pindah lantai). `prefer` (lantai asal) menang bila ikut kena;
// selain itu sama dengan pick: pelat hantu hanya bila tak ada pelat lain, lalu yang terdekat. Tanpa alokasi selain potong bidang.
const _sl: Pt = [0, 0]
export function slabLevelOnRay(ray: THREE.Ray, polys: readonly PickPoly[], tier: (lv: number) => number, f: number, planes: readonly PlaneSpec[], prefer: number): number | null {
  if (Math.abs(ray.direction.z) < 1e-9) return null
  const span = planes.length ? clipRayToPlanes(ray.origin.x, ray.origin.y, ray.origin.z, ray.direction.x, ray.direction.y, ray.direction.z, planes) : null
  if (planes.length && !span) return null
  let best: number | null = null, bt = Infinity, ghost: number | null = null, gt = Infinity
  for (const q of polys) {
    const tr = tier(q.level)
    if (q.kind !== 'slab' || tr === 3 || !q.rings[0]) continue
    const t = (zAt(q.p, true, f) - ray.origin.z) / ray.direction.z
    if (t < 0 || (span && (t < span[0] - 1e-6 || t > span[1] + 1e-6))) continue
    _sl[0] = ray.origin.x + ray.direction.x * t
    _sl[1] = ray.origin.y + ray.direction.y * t
    if (!pointInRing(_sl, q.rings[0])) continue
    let hole = false
    for (let i = 1; i < q.rings.length && !hole; i++) hole = pointInRing(_sl, q.rings[i])
    if (hole) continue
    if (q.level === prefer) return prefer
    if (tr === 2) { if (t < gt) { gt = t; ghost = q.level } } else if (t < bt) { bt = t; best = q.level }
  }
  return best ?? ghost
}

// Piringan radial lembut (alpha di kanal hijau untuk alphaMap): 1 di tengah, turun mulus ke 0 di tepi
export function softDisc(n = 64): THREE.DataTexture {
  const px = new Uint8Array(n * n * 4)
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const dx = (i + 0.5) / n * 2 - 1, dy = (j + 0.5) / n * 2 - 1, t = Math.max(0, 1 - (dx * dx + dy * dy))
    const v = Math.round(t * t * 255), o = (j * n + i) * 4
    px[o] = px[o + 1] = px[o + 2] = v
    px[o + 3] = 255
  }
  const tex = new THREE.DataTexture(px, n, n)
  tex.needsUpdate = true
  return tex
}
