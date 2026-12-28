import type { Building, ColumnMode, DeviceProps, Doors, RoomProps, Rooms } from '../types'
import { center, close, distM, floorShape, mPerDeg, open, pointInRing, polysOverlap, rectAround, ringNearRingM, subtractPolys, type Pt } from '../geo'
import { elevation, floorH, riseBetween } from '../links'
import { stairFootprint, stairGeo, stairInfo, type StairInfo } from '../stairs'

// Tampilan 3D per lantai (kopong): pelat berlubang (void + halaman dalam), dinding ruangan (padat & kaca), kusen pintu, kolom struktur, fasad kaca, dan atap+parapet
export const SLAB_H = 0.3 // m tebal pelat lantai
// Puncak dinding = pecahan tinggi lantai (offTop 0, fh = WALL_FRAC·H): selalu di bawah alas pelat berikut untuk semua H > 0 dan faktor terurai f > 0
export const WALL_FRAC = 0.72
const MIN_WALL_H = 0.15
export const WALL_T = 0.3 // m tebal dinding ruangan (tebal agar terbaca sebagai dinding 3D; tutup atas pal.b3d.wallTop)
export const GLASS_WALL_T = 0.08 // m tebal dinding ruangan bermaterial kaca
const JAMB_W = 0.07 // m lebar kusen pintu kiri/kanan
const JAMB_T = WALL_T + 0.04 // m tebal kusen lebih menonjol dari dinding ruangan
const DOOR_SWING_RAD = (55 * Math.PI) / 180
export const ROOF_H = 0.22
export const PARAPET_H = 0.55
const PARAPET_T = 0.28
const COL_SIDE = 0.34
const COL_MIN_GAP = 4.0 // m jarak minimal antar kolom struktur
const COL_TURN_MIN_DEG = 25 // sudut belok minimal agar simpul lurus tidak memicu kolom/bentang semu
const COL_MIN_EDGE = 3.0 // m panjang sisi minimal di sudut luar agar takik kecil tidak dipasangi kolom
const FACADE_T = 0.04
const MIN_FACADE_SEG = 2.8 // m panjang minimal segmen fasad kaca eksterior

export type StoreyKind = 'slab' | 'wall' | 'glassWall' | 'mass' | 'cap' | 'step' | 'rail' | 'door' | 'roof' | 'column' | 'facade'
// Untuk animasi slider, style memakai z0/off/offTop/fh:
//   base = z0*f + off,  top = z0*f + offTop + fh*f  (f = explodeFactor(k), lihat twin3d.ts)
export interface StoreyFeature { type: 'Feature'; properties: { id: string; level: number; kind: StoreyKind; z0: number; off: number; offTop: number; fh: number; odd?: boolean; edgeRings?: number }; geometry: GeoJSON.Polygon }
const RIM_T = 0.7 // m: lebar bingkai tutup atap massing
export const CAP_H = 0.9, CAP_UP = 0.3 // m: tutup atap massing (pembawa status kesehatan gedung) menjorok CAP_UP di atas atap supaya tidak z-fight
const STEP_MAX = 40 // batas kotak per lajur agar render 3D tetap ringan
const RAMP_SLICES_SINGLE = 8, RAMP_SLICES_SPLIT = 3 // landai dibatasi ≤ 8 irisan per tangga
const lerpPt = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]
export const hasWalls3d = (p: Pick<RoomProps, 'walls3d'>) => p.walls3d ?? true

// Segmen a→b jadi persegi panjang tipis (tebal t meter) supaya dinding bisa di-extrude tanpa lubang poligon
export function wallQuad(a: Pt, b: Pt, tM: number): Pt[] | null {
  const k = mPerDeg((a[1] + b[1]) / 2)
  const dx = (b[0] - a[0]) * k.x, dy = (b[1] - a[1]) * k.y
  const len = Math.hypot(dx, dy)
  if (len < 0.05) return null
  const nx = (-dy / len) * (tM / 2) / k.x, ny = (dx / len) * (tM / 2) / k.y
  return [[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny]]
}
const ringWalls = (ring: Pt[], tM: number) => ring.flatMap((p, i) => { const q = wallQuad(p, ring[(i + 1) % ring.length], tM); return q ? [q] : [] })

// Potong segmen [a, b] oleh penghalang sejajar yang menempel (jarak <= tolM, sejajar > 0,85)
function cutSegByParallel(a: Pt, b: Pt, blockers: readonly [Pt, Pt][], tolM = 0.28): [Pt, Pt][] {
  if (!blockers.length) return [[a, b]]
  const k = mPerDeg((a[1] + b[1]) / 2)
  const dx = (b[0] - a[0]) * k.x, dy = (b[1] - a[1]) * k.y
  const len = Math.hypot(dx, dy)
  if (len < 0.05) return []
  const ux = dx / len, uy = dy / len
  const cuts: [number, number][] = []
  for (const [p0, p1] of blockers) {
    const mx = (p0[0] + p1[0]) / 2, my = (p0[1] + p1[1]) / 2
    const rx = (mx - a[0]) * k.x, ry = (my - a[1]) * k.y
    if (Math.abs(rx * uy - ry * ux) > tolM) continue
    const pdx = (p1[0] - p0[0]) * k.x, pdy = (p1[1] - p0[1]) * k.y
    const plen = Math.hypot(pdx, pdy)
    if (plen < 0.05) continue
    if (Math.abs((pdx / plen) * ux + (pdy / plen) * uy) <= 0.85) continue
    const t0 = ((p0[0] - a[0]) * k.x * ux + (p0[1] - a[1]) * k.y * uy) / len
    const t1 = ((p1[0] - a[0]) * k.x * ux + (p1[1] - a[1]) * k.y * uy) / len
    const lo = Math.max(0, Math.min(t0, t1)), hi = Math.min(1, Math.max(t0, t1))
    if ((hi - lo) * len > 0.05) cuts.push([lo, hi])
  }
  if (!cuts.length) return [[a, b]]
  cuts.sort((c, d) => c[0] - d[0])
  const merged: [number, number][] = []
  for (const [lo, hi] of cuts) {
    const prev = merged[merged.length - 1]
    if (prev && lo <= prev[1] + 1e-4) prev[1] = Math.max(prev[1], hi)
    else merged.push([lo, hi])
  }
  const out: [Pt, Pt][] = []
  let cur = 0
  for (const [lo, hi] of merged) {
    if (lo > cur && (lo - cur) * len >= 0.05) out.push([lerpPt(a, b, cur), lerpPt(a, b, lo)])
    cur = Math.max(cur, hi)
  }
  if (cur < 1 && (1 - cur) * len >= 0.05) out.push([lerpPt(a, b, cur), b])
  return out
}

// Potong segmen dinding [a, b] pada bukaan pintu sejajar yang menempel (jarak <= 0,28 m, sejajar > 0,85)
export function splitWallByDoors(a: Pt, b: Pt, levelDoors: readonly [Pt, Pt][]): [Pt, Pt][] {
  return cutSegByParallel(a, b, levelDoors, 0.28)
}

// Bangun geometri 3D kusen + daun pintu untuk 1 lantai di dalam tinggi dinding (SLAB_H < leafFh < fh)
export function doorFeatures(
  bid: string,
  level: number,
  z0: number,
  fh: number,
  levelDoors: Doors['features'],
  roomCenters: ReadonlyMap<string, Pt>,
): StoreyFeature[] {
  if (fh <= SLAB_H + MIN_WALL_H || !levelDoors.length) return []
  const leafFh = Math.max(SLAB_H + 0.01, Math.min(fh - 0.01, fh * 0.88))
  const out: StoreyFeature[] = []
  const push = (ring: Pt[] | null, h: number) => {
    if (ring) out.push({ type: 'Feature', properties: { id: bid, level, kind: 'door', z0, off: SLAB_H, offTop: 0, fh: h }, geometry: { type: 'Polygon', coordinates: [close(ring)] } })
  }
  for (const d of levelDoors) {
    const coords = d.geometry.coordinates
    if (coords.length < 2) continue
    const p0 = coords[0] as Pt, p1 = coords[1] as Pt
    const k = mPerDeg((p0[1] + p1[1]) / 2)
    const dx = (p1[0] - p0[0]) * k.x, dy = (p1[1] - p0[1]) * k.y
    const dw = Math.hypot(dx, dy)
    if (dw < 0.15) continue
    const ux = dx / dw, uy = dy / dw
    const jt = Math.min(JAMB_W, dw * 0.18) / dw
    const j0 = lerpPt(p0, p1, jt), j1 = lerpPt(p0, p1, 1 - jt)
    push(wallQuad(p0, j0, JAMB_T), fh)
    push(wallQuad(j1, p1, JAMB_T), fh)
    const lw = Math.max(0.1, dw - 2 * JAMB_W)
    if (!d.properties.open) {
      push(wallQuad(j0, j1, 0.06), leafFh)
      continue
    }
    const flip = !!d.properties.flip
    const h = flip ? j1 : j0
    const tx = flip ? -ux : ux, ty = flip ? -uy : uy
    let nx = -uy, ny = ux
    const rc = roomCenters.get(d.properties.room)
    if (rc) {
      const mid = lerpPt(p0, p1, 0.5)
      if ((rc[0] - mid[0]) * k.x * nx + (rc[1] - mid[1]) * k.y * ny < 0) { nx = -nx; ny = -ny }
    }
    if (d.properties.out) { nx = -nx; ny = -ny }
    const cos = Math.cos(DOOR_SWING_RAD), sin = Math.sin(DOOR_SWING_RAD)
    const tip: Pt = [h[0] + ((tx * cos + nx * sin) * lw) / k.x, h[1] + ((ty * cos + ny * sin) * lw) / k.y]
    push(wallQuad(h, tip, 0.05), leafFh)
  }
  return out
}

// Tangga 3D sungguhan (beton) dari lantai L ke `above`, dari tata letak stairGeo (server/stairCalc.ts).
// Tinggi relatif muka atas pelat L (= elevation(L)·f + SLAB_H). Bagian dengan alas hb dan puncak ht dikodekan
//   z0 = elevation(L) + hb, off = offTop = SLAB_H, fh = ht − hb
// → alas = (elevation(L) + hb)·f + SLAB_H, puncak = (elevation(L) + ht)·f + SLAB_H: alas DAN puncak ikut faktor terurai f,
// sehingga injakan terakhir + tanjakan terakhir tepat sampai muka atas pelat lantai atas di semua f.
// - injakan: prisma per injakan, puncak zA + j·r, alas zA + (j−1)·r − WAIST (pelat miring bertangga di bawahnya)
// - bordes antara: pelat LANDING_T; sisa jejak rata lantai atas (top): pelat setebal & sejajar pelat lantai atas (mengisi lubangnya)
// - pagar: panel tipis RAIL_T di sisi lajur yang terbuka, dari alas injakan sampai puncak injakan + RAIL_H
const WAIST = 0.12 // m tebal pelat miring di bawah gigi tangga
const LANDING_T = 0.15 // m tebal bordes antara
export const RAIL_H = 0.9 // m tinggi pagar di atas puncak injakan / bordes
const RAIL_T = 0.05 // m tebal panel pagar
const RAIL_IN = 0.01 // m: pagar sedikit masuk dari tepi & dari alas supaya mukanya tidak berimpit (z-fight) dengan muka injakan
type StairPart = { t0: number; t1: number; w0: number; w1: number; hb: number; ht: number }
function stairStepFeatures(bid: string, r: Rooms['features'][number], it: StairInfo | undefined): StoreyFeature[] {
  const L = r.properties.level
  if (L < 0 || it?.above === undefined) return []
  const rise = riseBetween(bid, it.above, L)
  if (!(rise > 0)) return []
  if (it.absorbed) return [] // potongan yang dirakit ke tangga lain (server/stairMerge.ts): digambar oleh tangga itu
  const { ring, p: sp, well } = stairFootprint(r, it) // jejak semu bila lajur + bordes digambar terpisah
  if (ring.length < 3) return []
  const g = stairGeo(ring, sp, rise, well), lay = g.layout
  const zL = elevation(bid, L), ground = it.below === undefined
  const dw = (m: number) => m / lay.widthM, dt = (m: number) => m / lay.lenM
  const out: StoreyFeature[] = []
  const quad = (q: Pick<StairPart, 't0' | 't1' | 'w0' | 'w1'>): GeoJSON.Polygon => ({ type: 'Polygon', coordinates: [close([g.P(q.t0, q.w0), g.P(q.t1, q.w0), g.P(q.t1, q.w1), g.P(q.t0, q.w1)])] })
  const push = (kind: 'step' | 'rail', q: StairPart, odd?: boolean) => {
    const hb = ground ? Math.max(q.hb, 0) : q.hb
    if (q.ht - hb <= 1e-6) return
    if (!(Math.abs(q.t1 - q.t0) > 1e-6 && Math.abs(q.w1 - q.w0) > 1e-6)) return
    out.push({ type: 'Feature', properties: { id: bid, level: L, kind, z0: zL + hb, off: SLAB_H, offTop: SLAB_H, fh: q.ht - hb, ...(odd === undefined ? {} : { odd }) }, geometry: quad(q) })
  }
  // panel pagar sepanjang [t0, t1] di sisi w (masuk ke arah `into` = +1 / −1)
  const railW = (w: number, into: 1 | -1): [number, number] => {
    const a = w + into * dw(RAIL_IN), b = w + into * dw(RAIL_IN + RAIL_T)
    return into > 0 ? [a, b] : [b, a]
  }
  const rail = (q: StairPart, ws: [number, number]) => push('rail', { ...q, w0: ws[0], w1: ws[1], hb: q.hb + RAIL_IN, ht: q.ht + RAIL_H })
  const u = lay.shape === 'u'
  for (const { f } of g.flights) {
    const parts: StairPart[] = []
    const lo = Math.min(f.w0, f.w1), hi = Math.max(f.w0, f.w1)
    if (lay.ramp || f.risers === 0) {
      const n = g.flights.length > 1 ? RAMP_SLICES_SPLIT : RAMP_SLICES_SINGLE
      for (let i = 0; i < n; i++) {
        parts.push({ t0: f.tA + ((f.tB - f.tA) * i) / n, t1: f.tA + ((f.tB - f.tA) * (i + 1)) / n, w0: lo, w1: hi, hb: f.zA + ((f.zB - f.zA) * i) / n - WAIST, ht: f.zA + ((f.zB - f.zA) * (i + 1)) / n })
      }
    } else {
      const nt = f.risers - 1, s = Math.sign(f.tB - f.tA) || 1, r = lay.riser
      const gt = nt > 0 ? Math.abs(f.tB - f.tA) / nt : 0
      const m = Math.min(nt, STEP_MAX) // > STEP_MAX injakan: injakan berurutan digabung jadi satu prisma (tetap bertangga)
      for (let i = 0; i < m; i++) {
        const j0 = Math.floor((i * nt) / m) + 1, j1 = Math.floor(((i + 1) * nt) / m)
        parts.push({ t0: f.tA + s * (j0 - 1) * gt, t1: f.tA + s * j1 * gt, w0: lo, w1: hi, hb: f.zA + (j0 - 1) * r - WAIST, ht: f.zA + j1 * r })
      }
    }
    // sisi terbuka: U = sisi dalam (paling dekat celah tengah w = 0,5); lurus/bordes tengah = kedua sisi
    const laneM = (hi - lo) * lay.widthM
    const sides: [number, 1 | -1][] = laneM < 2 * (RAIL_IN + RAIL_T) + 0.1 ? [] : u ? [Math.abs(hi - 0.5) < Math.abs(lo - 0.5) ? [hi, -1] : [lo, 1]] : [[lo, 1], [hi, -1]]
    parts.forEach((q, i) => {
      push('step', q, i % 2 === 1)
      for (const [w, into] of sides) rail(q, railW(w, into))
    })
  }
  for (const { l } of g.landings) {
    const q: StairPart = { t0: l.t0, t1: l.t1, w0: l.w0, w1: l.w1, hb: l.z - LANDING_T, ht: l.z }
    if (l.kind === 'top') {
      if (!(Math.abs(q.t1 - q.t0) > 1e-6 && Math.abs(q.w1 - q.w0) > 1e-6)) continue
      // rata lantai atas: setebal & sejajar pelat lantai atas di semua f (alas elevation(above)·f, puncak + SLAB_H)
      out.push({ type: 'Feature', properties: { id: bid, level: L, kind: 'step', z0: zL + l.z, off: 0, offTop: SLAB_H, fh: 0 }, geometry: quad(q) })
      continue
    }
    push('step', q)
    if (Math.abs(l.t1 - l.t0) <= dt(2 * (RAIL_IN + RAIL_T))) continue
    if (u) {
      // tepi bordes yang menghadap celah: sisi t yang paling dekat ke lajur (lajur berakhir di l.t0 atau l.t1)
      const fl = g.flights.map((x) => x.f)
      const ends = fl.flatMap((x) => [x.tA, x.tB])
      const edge = ends.some((t) => Math.abs(t - l.t0) < 1e-6) ? l.t0 : l.t1, into = edge === l.t0 ? 1 : -1
      const inner = fl.map((x) => (Math.abs(Math.max(x.w0, x.w1) - 0.5) < Math.abs(Math.min(x.w0, x.w1) - 0.5) ? Math.max(x.w0, x.w1) : Math.min(x.w0, x.w1)))
      if (inner.length < 2) continue
      const wa = Math.min(...inner) - dw(RAIL_IN + RAIL_T), wb = Math.max(...inner) + dw(RAIL_IN + RAIL_T)
      const ta = edge + into * dt(RAIL_IN), tb = edge + into * dt(RAIL_IN + RAIL_T)
      rail({ ...q, t0: Math.min(ta, tb), t1: Math.max(ta, tb) }, [Math.max(wa, l.w0), Math.min(wb, l.w1)])
    } else if (lay.widthM >= 2 * (RAIL_IN + RAIL_T) + 0.1) {
      rail(q, railW(Math.min(l.w0, l.w1), 1))
      rail(q, railW(Math.max(l.w0, l.w1), -1))
    }
  }
  return out
}

export type RoomHealth = 'up' | 'warn' | 'down' | 'unknown'
export interface TwinRoomFloor { level: number; z0: number; ring: Pt[]; health: RoomHealth }

// Lantai ruangan non-void yang berisi perangkat, diwarnai menurut status perangkat di dalamnya (via DeviceProps.room)
export function buildTwinRoomFloors(
  rooms: Rooms['features'],
  devices: readonly DeviceProps[],
  buildingId: string,
  healthOf: (devs: readonly DeviceProps[]) => RoomHealth | 'empty',
): TwinRoomFloor[] {
  const byKey = new Map<string, DeviceProps[]>()
  for (const d of devices) {
    if (d.building !== buildingId || d.level < 0 || !d.room) continue
    const k = `${d.level}\0${d.room}`
    const arr = byKey.get(k)
    if (arr) arr.push(d)
    else byKey.set(k, [d])
  }
  const out: TwinRoomFloor[] = []
  for (const r of rooms) {
    const p = r.properties
    if (p.building !== buildingId || p.level < 0 || (p.kind !== 'room' && p.kind !== 'corridor') || !p.name) continue
    const ds = byKey.get(`${p.level}\0${p.name}`)
    if (!ds?.length) continue
    const health = healthOf(ds)
    if (health === 'empty') continue
    const ring = open(r.geometry.coordinates[0] as Pt[])
    if (ring.length < 3) continue
    out.push({ level: p.level, z0: elevation(buildingId, p.level), ring, health })
  }
  return out
}

interface SlabPiece { outer: Pt[]; courtyards: Pt[][]; voidHoles: Pt[][]; stairHoles?: Pt[][] }

const ringSegs = (ring: readonly Pt[]): [Pt, Pt][] => ring.map((p, i) => [p, ring[(i + 1) % ring.length]])

function distToRingM(p: Pt, ring: readonly Pt[]): number {
  if (!ring.length) return Infinity
  const k = mPerDeg(p[1])
  const px = p[0] * k.x, py = p[1] * k.y
  let min = Infinity
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length]
    const ax = a[0] * k.x, ay = a[1] * k.y
    const dx = b[0] * k.x - ax, dy = b[1] * k.y - ay
    const l2 = dx * dx + dy * dy
    const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0
    min = Math.min(min, Math.hypot(px - ax - t * dx, py - ay - t * dy))
  }
  return min
}

function segOnRingEdgeM(a: Pt, b: Pt, ring: readonly Pt[], tolM = 0.25): boolean {
  const k = mPerDeg((a[1] + b[1]) / 2)
  const dx = (b[0] - a[0]) * k.x, dy = (b[1] - a[1]) * k.y
  const len = Math.hypot(dx, dy)
  if (len < 0.05) return false
  const ux = dx / len, uy = dy / len
  const mx = ((a[0] + b[0]) / 2) * k.x, my = ((a[1] + b[1]) / 2) * k.y
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i], q = ring[(i + 1) % ring.length]
    const px = p[0] * k.x, py = p[1] * k.y
    const qx = q[0] * k.x - px, qy = q[1] * k.y - py
    const ql = Math.hypot(qx, qy)
    if (ql < 0.05) continue
    const qvx = qx / ql, qvy = qy / ql
    if (Math.abs(ux * qvx + uy * qvy) <= 0.95) continue
    const rx = mx - px, ry = my - py
    if (Math.abs(rx * qvy - ry * qvx) > tolM) continue
    const along = rx * qvx + ry * qvy
    if (along >= -tolM && along <= ql + tolM) return true
  }
  return false
}

function onSlabM(p: Pt, sp: SlabPiece, tolM = 0.35): boolean {
  if (!pointInRing(p, sp.outer) && distToRingM(p, sp.outer) > tolM) return false
  return ![...sp.courtyards, ...sp.voidHoles, ...(sp.stairHoles ?? [])].some((h) => pointInRing(p, h) && distToRingM(p, h) > tolM)
}

// Kandidat titik kolom dari kontur utama: buang simpul segaris (<25°) & sudut takik sempit, lalu isi bentang >14m
function columnCandidates(outline: readonly Pt[], mode: 'auto' | 'corners'): Pt[] {
  const n0 = outline.length
  if (n0 < 3) return []
  const cosMax = Math.cos((COL_TURN_MIN_DEG * Math.PI) / 180)
  const simpRaw = outline.filter((cur, i) => {
    const prev = outline[(i - 1 + n0) % n0], next = outline[(i + 1) % n0]
    const k = mPerDeg(cur[1])
    const v1x = (cur[0] - prev[0]) * k.x, v1y = (cur[1] - prev[1]) * k.y
    const v2x = (next[0] - cur[0]) * k.x, v2y = (next[1] - cur[1]) * k.y
    const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y)
    if (l1 < 0.05 || l2 < 0.05) return false
    const dot = Math.max(-1, Math.min(1, (v1x * v2x + v1y * v2y) / (l1 * l2)))
    return dot <= cosMax
  })
  const simp = simpRaw.length >= 3 ? simpRaw : [...outline]
  const cands: Pt[] = []
  const sn = simp.length
  for (let i = 0; i < sn; i++) {
    const prev = simp[(i - 1 + sn) % sn], cur = simp[i], next = simp[(i + 1) % sn]
    const prevLen = distM(prev, cur), nextLen = distM(cur, next)
    if (Math.max(prevLen, nextLen) >= COL_MIN_EDGE) cands.push(cur)
    if (mode === 'auto' && nextLen > 14) {
      const m = Math.ceil(nextLen / 12)
      for (let j = 1; j < m; j++) cands.push(lerpPt(cur, next, j / m))
    }
  }
  const out: Pt[] = []
  for (const pt of cands) {
    if (!out.some((p) => distM(pt, p) < COL_MIN_GAP)) out.push(pt)
  }
  return out
}

// Kolom struktur hanya pada sudut utama & bentang struktur yang menumpu di pelat lantai ini + lantai di bawahnya, menjauhi pintu & tangga
function columnFeatures(
  bid: string,
  level: number,
  z0: number,
  H: number,
  colMode: Exclude<ColumnMode, 'none'>,
  baseColPts: readonly Pt[],
  fOutline: readonly Pt[] | undefined,
  slabPieces: readonly SlabPiece[],
  prevSlabs: readonly SlabPiece[] | null,
  doorSegs: readonly [Pt, Pt][],
  stairRings: readonly Pt[][],
): StoreyFeature[] {
  if (H * WALL_FRAC <= SLAB_H + MIN_WALL_H) return []
  const doorMids = doorSegs.map(([a, b]): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])
  const floorPts = fOutline && fOutline.length >= 3
    ? [...baseColPts, ...columnCandidates(fOutline, colMode).filter((pt) => !baseColPts.some((bp) => distM(pt, bp) < COL_MIN_GAP))]
    : baseColPts
  const placed: Pt[] = []
  const out: StoreyFeature[] = []
  for (const pt of floorPts) {
    if (placed.some((p) => distM(pt, p) < COL_MIN_GAP)) continue
    if (!slabPieces.some((sp) => distToRingM(pt, sp.outer) <= 0.35)) continue
    if (prevSlabs && !prevSlabs.some((ps) => onSlabM(pt, ps, 0.35))) continue
    if (doorMids.some((dm) => distM(pt, dm) < 1.2)) continue
    if (stairRings.some((sr) => pointInRing(pt, sr) || distToRingM(pt, sr) < 0.45)) continue
    placed.push(pt)
    out.push({
      type: 'Feature',
      properties: { id: bid, level, kind: 'column', z0, off: SLAB_H, offTop: 0, fh: H },
      geometry: { type: 'Polygon', coordinates: [close(rectAround(pt, COL_SIDE, COL_SIDE))] },
    })
  }
  return out
}

// Kaca fasad eksterior selektif: hanya di tepi asli denah lantai (bukan bekas potongan void), dipotong pada pintu, tangga, dinding masif, dan celah pendek
function facadeFeatures(
  bid: string,
  level: number,
  z0: number,
  H: number,
  fsOutline: readonly Pt[],
  slabPieces: readonly SlabPiece[],
  blockers: readonly [Pt, Pt][],
  stairRings: readonly Pt[][],
  anchors: readonly [Pt, Pt][] | null, // dinding tempat ujung kaca boleh menempel; null = tanpa syarat (kaca dipilih manual)
): StoreyFeature[] {
  if (H * WALL_FRAC <= SLAB_H + MIN_WALL_H) return []
  const panels: [Pt, Pt][] = []
  for (const sp of slabPieces) {
    for (let i = 0; i < sp.outer.length; i++) {
      const a = sp.outer[i], b = sp.outer[(i + 1) % sp.outer.length]
      if (!segOnRingEdgeM(a, b, fsOutline, 0.25)) continue
      for (const [sa, sb] of cutSegByParallel(a, b, blockers, 0.45)) {
        if (distM(sa, sb) < MIN_FACADE_SEG) continue
        const mid = lerpPt(sa, sb, 0.5)
        if (stairRings.some((sr) => pointInRing(mid, sr) || distToRingM(mid, sr) < 0.45)) continue
        panels.push([sa, sb])
      }
    }
  }
  // Ujung yang tidak menempel ke kaca/dinding lain = kaca berdiri sendiri di teras terbuka, bukan selubung ruangan
  const held = (p: Pt, self: [Pt, Pt]) => !anchors || [...anchors, ...panels].some((s) => s !== self && distToRingM(p, s) < 0.5)
  return panels.filter((s) => held(s[0], s) && held(s[1], s)).flatMap(([sa, sb]): StoreyFeature[] => {
    const q = wallQuad(sa, sb, FACADE_T)
    return q ? [{ type: 'Feature', properties: { id: bid, level, kind: 'facade', z0, off: SLAB_H, offTop: 0, fh: H }, geometry: { type: 'Polygon', coordinates: [close(q)] } }] : []
  })
}

// Geometri saja (tanpa status): dihitung ulang hanya bila gedung/ruangan/pintu/tinggi lantai berubah
export function buildStoreys3d(buildings: Building[], rooms: Rooms, doors?: Doors): StoreyFeature[] {
  const out: StoreyFeature[] = []
  const sInfo = stairInfo(rooms.features)
  const byLevelDoors = new Map<string, Doors['features']>()
  for (const d of doors?.features ?? []) {
    if (d.properties.level < 0) continue
    const k = `${d.properties.building}\0${d.properties.level}`
    const arr = byLevelDoors.get(k)
    if (arr) arr.push(d)
    else byLevelDoors.set(k, [d])
  }
  const roomCenters = new Map<string, Pt>()
  for (const r of rooms.features) {
    const ring = open(r.geometry.coordinates[0] as Pt[])
    if (ring.length >= 3) roomCenters.set(r.properties.id, center(ring))
  }
  // Dinding setinggi c·H·f − SLAB_H; lantai sangat pendek (c·H ≤ SLAB_H + MIN_WALL_H) tidak berdinding agar prisma tidak terbalik
  const wall = (id: string, level: number, ring: Pt[], kind: 'wall' | 'glassWall' = 'wall') => {
    const fh = floorH(id, level) * WALL_FRAC
    if (fh > SLAB_H + MIN_WALL_H) out.push({ type: 'Feature', properties: { id, level, kind, z0: elevation(id, level), off: SLAB_H, offTop: 0, fh }, geometry: { type: 'Polygon', coordinates: [close(ring)] } })
  }
  for (const b of buildings) {
    const bRooms = rooms.features.filter((r) => r.properties.building === b.id && (r.properties.kind === 'room' || r.properties.kind === 'corridor'))
    const bStairs = rooms.features.filter((r) => r.properties.building === b.id && r.properties.kind === 'stair')
    const bVoids = rooms.features.filter((r) => r.properties.building === b.id && r.properties.kind === 'void')
    const sortedFloors = b.floors.filter((f) => f.level >= 0).sort((x, y) => x.level - y.level)
    const levels = sortedFloors.map((f) => f.level)
    const topLv = levels.length ? levels[levels.length - 1] : -1
    const topSlabs: SlabPiece[] = []
    if (levels.length) {
      // LOD jauh: satu balok utuh dari tanah ke atap. Tinggi lewat z0/fh yang sama dengan lantai, jadi ikut slider terurai (top = fh·f).
      const top = topLv, h = elevation(b.id, top) + floorH(b.id, top)
      const geometry: GeoJSON.Polygon = { type: 'Polygon', coordinates: [close(b.outline as Pt[]), ...(b.holes ?? []).map((x) => close(x as Pt[]))] }
      out.push({ type: 'Feature', properties: { id: b.id, level: 0, kind: 'mass', z0: 0, off: 0, offTop: 0, fh: h }, geometry })
      // tutup atap = bingkai tipis di tepi atap (bukan seluruh balok), pembawa status kesehatan gedung
      for (const q of ringWalls(b.outline as Pt[], RIM_T)) out.push({ type: 'Feature', properties: { id: b.id, level: 0, kind: 'cap', z0: h, off: -CAP_H, offTop: CAP_UP, fh: 0 }, geometry: { type: 'Polygon', coordinates: [close(q)] } })
    }
    const facadeMode = b.facade ?? 'auto'
    const colMode = b.columns ?? 'auto'
    const useFacade = facadeMode === 'glass' || (facadeMode === 'auto' && levels.length >= 3 && bRooms.length > 0)
    const useCols = colMode !== 'none' && (colMode !== 'auto' || levels.length >= 2)
    const baseColPts = useCols ? columnCandidates(b.outline as Pt[], colMode === 'corners' ? 'corners' : 'auto') : []
    let prevSlabs: SlabPiece[] | null = null
    for (const f of sortedFloors) {
      const z0 = elevation(b.id, f.level), fs = floorShape(b, f.level) // bentuk lantai ini (bisa lebih kecil dari denah gedung)
      const H = floorH(b.id, f.level)
      const lDoors = byLevelDoors.get(`${b.id}\0${f.level}`) ?? []
      const doorSegs = lDoors.map((d) => d.geometry.coordinates as [Pt, Pt]).filter((c) => c.length >= 2)
      const fStairRings = bStairs.filter((s) => s.properties.level === f.level).map((s) => open(s.geometry.coordinates[0] as Pt[])).filter((r) => r.length >= 3)
      // Lubang pelat: halaman dalam gedung + void lantai ini (tembus, tanpa dinding).
      // Void yang menyentuh/melampaui tepi pelat dipotong langsung dari kontur luar pelat agar tepinya terbuka bersih di 3D.
      const baseCourtyards = (fs.holes ?? []).filter((h) => h.length >= 3) as Pt[][]
      const fVoids = bVoids.filter((v) => v.properties.level === f.level).map((v) => open(v.geometry.coordinates[0] as Pt[])).filter((r) => r.length >= 3)
      const slabPieces: SlabPiece[] = []
      if (!fVoids.length) {
        slabPieces.push({ outer: fs.outline as Pt[], courtyards: baseCourtyards, voidHoles: [] })
      } else {
        const boundaryVoids: Pt[][] = []
        let remaining = [...fVoids]
        let pieces: { outer: Pt[]; holes: Pt[][] }[] = [{ outer: fs.outline as Pt[], holes: [] }]
        for (let iter = 0; iter <= fVoids.length; iter++) {
          const nextRemaining: Pt[][] = []
          let moved = false
          for (const v of remaining) {
            if (pieces.some((p) => ringNearRingM(v, p.outer, 0.15)) || !pieces.some((p) => pointInRing(v[0], p.outer))) {
              boundaryVoids.push(v)
              moved = true
            } else {
              nextRemaining.push(v)
            }
          }
          if (!moved) break
          remaining = nextRemaining
          pieces = subtractPolys(fs.outline as Pt[], boundaryVoids, 0.15)
        }
        const carved = pieces.length > 1 || boundaryVoids.length > 0
        for (const piece of pieces) {
          const courtyards = carved ? baseCourtyards.filter((h) => h.every((pt) => pointInRing(pt, piece.outer))) : baseCourtyards
          const voidHoles = [...piece.holes, ...(carved ? remaining.filter((v) => v.every((pt) => pointInRing(pt, piece.outer))) : remaining)]
          slabPieces.push({ outer: piece.outer, courtyards, voidHoles })
        }
      }
      const topVoidSlabs = f.level === topLv ? slabPieces.map((sp) => ({ ...sp })) : []
      // Lubang tangga: jejak tangga yang datang dari lantai bawah (salinan ber-`below`, lantai bawahnya digambar) dilubangi dari pelat ini,
      // supaya injakan teratas & pelat bordes rata-lantai tidak menembus pelat. Tangga yang menyentuh/memotong dinding luar dipahat dengan
      // subtractPolys sama seperti void tepi; tangga dalam tetap menjadi stairHoles bila tidak bertumpuk lubang lain.
      const fStairHoles: Pt[][] = []
      for (const s of bStairs) {
        if (s.properties.level !== f.level) continue
        const si = sInfo.get(s.properties.id), below = si?.below
        if (below === undefined || below < 0 || si?.absorbed) continue
        const hr = stairFootprint(s, si).ring
        if (hr.length >= 3) fStairHoles.push(hr)
      }
      if (fStairHoles.length) {
        const nextSlabs: SlabPiece[] = []
        for (const sp of slabPieces) {
          const boundaryStairs: Pt[][] = []
          const interiorStairs: Pt[][] = []
          for (const hr of fStairHoles) {
            const touchesOuter = ringNearRingM(hr, sp.outer, 0.15)
            const inOuterCount = hr.filter((pt) => pointInRing(pt, sp.outer)).length
            const crossesOuter = inOuterCount > 0 && inOuterCount < hr.length
            const overlapsOuter = touchesOuter || crossesOuter
            if (overlapsOuter) {
              if (sp.courtyards.some((c) => c.every((pt) => pointInRing(pt, hr)))) continue
              boundaryStairs.push(hr)
            } else if (inOuterCount === hr.length) {
              interiorStairs.push(hr)
            }
          }
          let pieceList: SlabPiece[] = [sp]
          if (boundaryStairs.length) {
            const carved = subtractPolys(sp.outer, boundaryStairs, 0.15)
            if (carved.length) {
              pieceList = carved.map((piece) => ({
                outer: piece.outer,
                courtyards: sp.courtyards.filter((h) => h.every((pt) => pointInRing(pt, piece.outer))),
                voidHoles: sp.voidHoles.filter((v) => v.every((pt) => pointInRing(pt, piece.outer))),
                stairHoles: [...piece.holes, ...(sp.stairHoles ?? []).filter((s) => s.every((pt) => pointInRing(pt, piece.outer)))],
              }))
            }
          }
          for (const piece of pieceList) {
            for (const hr of interiorStairs) {
              if (!hr.every((pt) => pointInRing(pt, piece.outer))) continue
              const others = [...piece.courtyards, ...piece.voidHoles, ...(piece.stairHoles ?? [])]
              if (others.some((o) => polysOverlap(hr, o) || hr.some((p) => distToRingM(p, o) < 0.02) || o.some((p) => distToRingM(p, hr) < 0.02))) continue
              ;(piece.stairHoles ??= []).push(hr)
            }
            nextSlabs.push(piece)
          }
        }
        slabPieces.splice(0, slabPieces.length, ...nextSlabs)
      }
      for (const sp of slabPieces) {
        out.push({
          type: 'Feature',
          properties: { id: b.id, level: f.level, kind: 'slab', z0, off: 0, offTop: SLAB_H, fh: 0, edgeRings: 1 + sp.courtyards.length },
          geometry: { type: 'Polygon', coordinates: [close(sp.outer), ...sp.courtyards.map(close), ...sp.voidHoles.map(close), ...(sp.stairHoles ?? []).map(close)] },
        })
      }
      if (f.level === topLv) topSlabs.push(...topVoidSlabs)
      if (useCols) out.push(...columnFeatures(b.id, f.level, z0, H, colMode === 'corners' ? 'corners' : 'auto', baseColPts, f.outline as Pt[] | undefined, slabPieces, prevSlabs, doorSegs, fStairRings))
      if (useFacade) {
        const wallRooms = bRooms.filter((r) => r.properties.level === f.level && hasWalls3d(r.properties))
        const wallSegs = (rs: typeof bRooms) => rs.flatMap((r) => ringSegs(open(r.geometry.coordinates[0] as Pt[])))
        const solidWallSegs = wallSegs(wallRooms.filter((r) => r.properties.wallMat === 'concrete' || r.properties.wallMat === 'brick' || r.properties.wallMat === 'drywall'))
        const blockers: [Pt, Pt][] = [...doorSegs, ...fStairRings.flatMap(ringSegs), ...solidWallSegs]
        out.push(...facadeFeatures(b.id, f.level, z0, H, fs.outline as Pt[], slabPieces, blockers, fStairRings, facadeMode === 'auto' ? [...blockers, ...wallSegs(wallRooms)] : null))
      }
      prevSlabs = slabPieces
      // Bawaan: ruangan & koridor berdinding; bisa dimatikan per ruangan (walls3d)
      const walled = bRooms.filter((r) => r.properties.level === f.level && hasWalls3d(r.properties)).map((r) => ({ r, rr: open(r.geometry.coordinates[0] as Pt[]) }))
      for (const { r, rr } of walled) {
        const isGlass = r.properties.wallMat === 'glass'
        for (let i = 0; i < rr.length; i++) {
          for (const [sa, sb] of splitWallByDoors(rr[i], rr[(i + 1) % rr.length], doorSegs)) {
            const q = wallQuad(sa, sb, isGlass ? GLASS_WALL_T : WALL_T)
            if (q) wall(b.id, f.level, q, isGlass ? 'glassWall' : 'wall')
          }
        }
      }
      const fh = H * WALL_FRAC
      // Pintu tanpa dinding ruangan/fasad di belakangnya (mis. di tepi koridor) tidak digambar agar kusen tidak melayang
      const hung = lDoors.filter((d) => {
        const [p0, p1] = d.geometry.coordinates as [Pt, Pt]
        return !!p1 && (walled.some((w) => segOnRingEdgeM(p0, p1, w.rr)) || (useFacade && segOnRingEdgeM(p0, p1, fs.outline as Pt[])))
      })
      if (fh > SLAB_H + MIN_WALL_H) out.push(...doorFeatures(b.id, f.level, z0, fh, hung, roomCenters))
      for (const s of bStairs) if (s.properties.level === f.level) out.push(...stairStepFeatures(b.id, s, sInfo.get(s.properties.id)))
    }
    if (topLv >= 0 && topSlabs.length) {
      const zRoof = elevation(b.id, topLv) + floorH(b.id, topLv), roofLv = topLv + 1
      for (const ts of topSlabs) {
        out.push({
          type: 'Feature',
          properties: { id: b.id, level: roofLv, kind: 'roof', z0: zRoof, off: 0, offTop: ROOF_H, fh: 0, edgeRings: 1 + ts.courtyards.length },
          geometry: { type: 'Polygon', coordinates: [close(ts.outer), ...ts.courtyards.map(close), ...ts.voidHoles.map(close)] },
        })
        for (const q of ringWalls(ts.outer, PARAPET_T)) {
          out.push({
            type: 'Feature',
            properties: { id: b.id, level: roofLv, kind: 'roof', z0: zRoof, off: ROOF_H, offTop: ROOF_H + PARAPET_H, fh: 0 },
            geometry: { type: 'Polygon', coordinates: [close(q)] },
          })
        }
      }
    }
  }
  return out
}
