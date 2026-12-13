// Simbol tangga di denah 2D menurut konvensi gambar kerja arsitektur (DIN 1356-1 / Neufert; sama dengan gambar kerja di Indonesia):
// - Denah = potongan mendatar setinggi ±1–1,2 m di atas lantai. Lajur naik terpotong di situ: garis potong diagonal ganda.
//   Bagian di bawah bidang potong digambar garis penuh, bagian di atasnya (sisa lajur, bordes, lajur berikut) putus-putus.
// - Garis jalan (Lauflinie) di tengah lajur: bulatan kecil di pangkal (anak tangga pertama), kepala panah kosong di ujung.
//   Tangga U: garis jalan berbelok di tengah bordes (satu polyline).
// - Teks NAIK/TURUN di samping garis jalan. Bordes = bidang datar tanpa garis injakan. Celah tengah tangga U digambar.
// Per salinan lantai (lihat src/stairs.ts):
// - lantai bawah (hanya ada lantai di atas): lajur 1 penuh sampai garis potong, sisanya putus-putus; panah NAIK sampai garis potong.
// - lantai tengah: semua garis penuh (di balik potongan tampak tangga lantai bawah), garis potong, panah NAIK dan panah TURUN
//   (dari ujung kedatangan tangga bawah menyusuri jalan turun sampai sisi lain garis potong).
// - lantai atas (hanya ada lantai di bawah): semua garis penuh, tanpa garis potong, panah TURUN sepanjang seluruh jalan.
// - satu lantai saja: garis saja, tanpa panah. Landai (ramp): tanpa garis injakan.
// Ukuran simbol dalam meter, jadi ikut berskala dengan zoom peta (geometri dalam lng/lat).
import { mPerDeg, type Pt } from './geo'
import { stairGeoOf, type StairGeo, type StairInfo } from './stairs'
import type { Rooms } from './types'

type Room = Rooms['features'][number]
export type PlanRole = 'tread' | 'edge' | 'cut' | 'walk' | 'head' | 'hidden' | 'well'
export interface PlanLine { coords: Pt[]; role: PlanRole }
// angleDeg: putaran teks searah jarum jam dari arah timur (text-rotate MapLibre, text-rotation-alignment 'map'),
// sejajar lajur dan selalu terbaca (−90° < angleDeg ≤ 90°)
export interface PlanLabel { pt: Pt; text: 'NAIK' | 'TURUN'; angleDeg: number }
export interface StairPlan { lines: PlanLine[]; labels: PlanLabel[] }

export const PLAN = {
  CUT_Z: 1.2, // tinggi bidang potong denah (m)
  CUT_GAP: 0.08, // jarak dua garis potong (m)
  HEAD: 0.28, // panjang kepala panah (m)
  DOT: 0.07, // jari-jari bulatan pangkal garis jalan (m)
  TIP: 0.03, // jarak ujung panah dari tepi/garis potong (m)
  LABEL_AT: 0.5, // jarak teks dari bulatan pangkal (m)
  LABEL_SIDE: 0.27, // geser teks ke samping garis jalan (× lebar lajur)
} as const

type V = [number, number] // titik lokal dalam meter: x sepanjang lari (0 = ujung bawah jejak), y melintang
interface Seg { a: V; b: V; role: PlanRole; ord: number; fi?: number } // ord = urutan sepanjang jalan naik (lajur i = i, bordes sesudahnya = i + 0,5)

const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1]]
const add = (a: V, b: V, k = 1): V => [a[0] + b[0] * k, a[1] + b[1] * k]
const dist = (a: V, b: V) => Math.hypot(a[0] - b[0], a[1] - b[1])
const unit = (v: V): V => { const l = Math.hypot(v[0], v[1]) || 1; return [v[0] / l, v[1] / l] }
const near = (a: number, b: number) => Math.abs(a - b) < 1e-6

// Titik pada polyline di jarak s dari awal, beserta arah segmennya
function at(path: V[], s: number): { p: V; u: V } {
  let acc = 0
  for (let i = 1; i < path.length; i++) {
    const l = dist(path[i - 1], path[i])
    if (s <= acc + l || i === path.length - 1) { const u = unit(sub(path[i], path[i - 1])); return { p: add(path[i - 1], u, Math.min(Math.max(s - acc, 0), l)), u } }
    acc += l
  }
  return { p: path[0], u: [1, 0] }
}
const pathLen = (path: V[]) => path.slice(1).reduce((s, p, i) => s + dist(path[i], p), 0)
// Potongan polyline antara jarak s0 dan s1
function cutPath(path: V[], s0: number, s1: number): V[] {
  const out: V[] = [at(path, s0).p]
  let acc = 0
  for (let i = 1; i < path.length; i++) {
    acc += dist(path[i - 1], path[i])
    if (acc > s0 + 1e-9 && acc < s1 - 1e-9) out.push(path[i])
  }
  out.push(at(path, s1).p)
  return out
}
// Jarak sepanjang polyline ke titik c (titik terdekat)
function locate(path: V[], c: V): number {
  let best = Infinity, bs = 0, acc = 0
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], d = sub(path[i], a), l2 = d[0] * d[0] + d[1] * d[1], l = Math.sqrt(l2)
    const k = l2 ? Math.min(1, Math.max(0, ((c[0] - a[0]) * d[0] + (c[1] - a[1]) * d[1]) / l2)) : 0
    const e = dist(add(a, d, k), c)
    if (e < best - 1e-9) { best = e; bs = acc + k * l }
    acc += l
  }
  return bs
}

// Garis jalan: bulatan di pangkal (path[0] = pusat bulatan), garis (satu polyline), kepala panah kosong di path[akhir]
function arrow(path: V[]): { pts: V[]; role: PlanRole }[] {
  const len = pathLen(path)
  if (len < PLAN.DOT * 2 + 0.05) return []
  const ring: V[] = Array.from({ length: 13 }, (_, i) => { const th = (i / 12) * 2 * Math.PI; return add(path[0], [Math.cos(th), Math.sin(th)], PLAN.DOT) })
  const { p: tip, u } = at(path, len), hl = Math.min(PLAN.HEAD, len * 0.4), n: V = [-u[1], u[0]]
  const base = add(tip, u, -hl), l: V = add(base, n, hl * 0.38), r: V = add(base, n, -hl * 0.38)
  return [{ pts: ring, role: 'walk' }, { pts: cutPath(path, PLAN.DOT, len), role: 'walk' }, { pts: [tip, l, r, tip], role: 'head' }]
}

export interface PlanOpts { above: boolean; below: boolean }

// Simbol denah dari tata letak tangga (lihat stairGeo di src/stairs.ts)
export function stairPlanOf(g: StairGeo, o: PlanOpts): StairPlan {
  const lay = g.layout, L = lay.lenM, W = lay.widthM, ramp = lay.ramp, tread = lay.tread
  const M = (v: V): Pt => g.P(v[0] / L, v[1] / W)
  const F = lay.flights.map((f, i) => {
    const xa = f.tA * L, xb = f.tB * L, s = xb >= xa ? 1 : -1, y0 = f.w0 * W, y1 = f.w1 * W
    return { f, i, xa, xb, s, y0, y1, yc: (y0 + y1) / 2, lane: y1 - y0, lo: Math.min(xa, xb), hi: Math.max(xa, xb) }
  })
  const segs: Seg[] = []
  const onEdge = (x: number) => near(x, 0) || near(x, L)
  // Garis injakan (tepi tiap anak tangga) dan tepi awal lajur yang tidak menempel sisi jejak
  for (const q of F) {
    if (!onEdge(q.xa)) segs.push({ a: [q.xa, q.y0], b: [q.xa, q.y1], role: 'edge', ord: q.i, fi: q.i })
    if (ramp) { if (!onEdge(q.xb)) segs.push({ a: [q.xb, q.y0], b: [q.xb, q.y1], role: 'edge', ord: q.i, fi: q.i }); continue }
    for (let k = 1; k < q.f.risers; k++) {
      const x = k === q.f.risers - 1 ? q.xb : q.xa + q.s * k * tread
      segs.push({ a: [x, q.y0], b: [x, q.y1], role: 'tread', ord: q.i, fi: q.i })
    }
  }
  // Celah tengah tangga U: dua sisi dalam lajur + penutup di tepi bordes
  if (lay.shape === 'u' && F.length === 2 && F[1].y0 - F[0].y1 > 1e-6) {
    const [a, b] = F
    segs.push({ a: [a.lo, a.y1], b: [a.hi, a.y1], role: 'well', ord: 0, fi: 0 })
    segs.push({ a: [b.lo, b.y0], b: [b.hi, b.y0], role: 'well', ord: 1, fi: 1 })
    segs.push({ a: [a.xb, a.y1], b: [a.xb, b.y0], role: 'well', ord: 0.5 })
  }

  // Garis jalan naik lengkap: tengah lajur, berbelok di tengah bordes bila lajur berpindah
  const walk: V[] = []
  F.forEach((q, i) => {
    if (i === 0) walk.push([q.xa, q.yc])
    else if (!near(q.yc, F[i - 1].yc)) {
      const p = F[i - 1], mid = lay.landings.find((l) => l.kind === 'mid' && (near(l.t0 * L, p.xb) || near(l.t1 * L, p.xb)))
      const xm = mid ? ((mid.t0 + mid.t1) / 2) * L : (p.xb + q.xa) / 2
      walk.push([xm, p.yc], [xm, q.yc])
    }
    walk.push([q.xb, q.yc])
  })
  const dedup = walk.filter((p, i) => i === 0 || dist(p, walk[i - 1]) > 1e-6)
  const cross = (a: V, b: V, c: V) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
  const clean = dedup.filter((p, i) => i === 0 || i === dedup.length - 1 || Math.abs(cross(dedup[i - 1], p, dedup[i + 1])) > 1e-9) // titik segaris dibuang
  const total = pathLen(clean)

  // Garis potong pada tinggi ±1,2 m (lantai yang masih punya lantai di atas)
  let cut: { fi: number; xc: number; dx: number; gap: number; q: (typeof F)[number] } | null = null
  if (o.above && F.length) {
    const cz = Math.min(PLAN.CUT_Z, lay.rise * 0.5)
    let hit: { fi: number; xc: number } | null = null
    if (ramp) {
      const q = F.find((q) => q.f.zB > q.f.zA && q.f.zB >= cz - 1e-9) ?? F[0]
      const k = q.f.zB > q.f.zA ? Math.min(1, Math.max(0, (cz - q.f.zA) / (q.f.zB - q.f.zA))) : 0.5
      hit = { fi: q.i, xc: q.xa + (q.xb - q.xa) * k }
    } else {
      for (const q of F) {
        for (let k = 1; k < q.f.risers && !hit; k++) if (q.f.zA + k * lay.riser >= cz - 1e-9) hit = { fi: q.i, xc: q.xa + q.s * (k - 0.5) * tread }
        if (hit) break
      }
      if (!hit) { const q = [...F].reverse().find((q) => q.f.risers > 1) ?? F[0]; hit = { fi: q.i, xc: q.f.risers > 1 ? q.xb - q.s * 0.5 * tread : (q.xa + q.xb) / 2 } }
    }
    const q = F[hit.fi], gap = Math.min(PLAN.CUT_GAP, (q.hi - q.lo) / 3) // lajur sangat pendek: garis ganda dirapatkan
    const xc = Math.min(q.hi - gap / 2, Math.max(q.lo + gap / 2, hit.xc))
    const room = Math.min(xc - q.lo, q.hi - xc) - gap / 2
    const dx = Math.max(0, Math.min(q.lane * 0.35, tread > 0 ? tread * 1.25 : Infinity, room))
    cut = { fi: hit.fi, xc, dx, gap, q }
    for (const off of [-gap / 2, gap / 2]) {
      const c = xc + q.s * off
      segs.push({ a: [c - q.s * dx, q.y0], b: [c + q.s * dx, q.y1], role: 'cut', ord: hit.fi })
    }
  }
  // x garis potong (tengah) pada lintang y
  const xcut = (y: number) => (cut ? cut.xc + cut.q.s * cut.dx * ((2 * (y - cut.q.y0)) / (cut.q.lane || 1) - 1) : 0)

  // Lantai bawah: bagian di atas bidang potong putus-putus
  const out: Seg[] = []
  const hideAbove = !!cut && o.above && !o.below
  for (const sg of segs) {
    if (!hideAbove || sg.role === 'cut' || !cut) { out.push(sg); continue }
    if (sg.fi !== cut.fi) { out.push(sg.ord > cut.fi ? { ...sg, role: 'hidden' } : sg); continue }
    const f = (p: V) => (p[0] - xcut(p[1])) * cut!.q.s, fa = f(sg.a), fb = f(sg.b)
    if (fa <= 1e-9 && fb <= 1e-9) out.push(sg)
    else if (fa >= -1e-9 && fb >= -1e-9) out.push({ ...sg, role: 'hidden' })
    else {
      const m = add(sg.a, sub(sg.b, sg.a), fa / (fa - fb))
      out.push({ ...sg, a: fa < 0 ? sg.a : m, b: fa < 0 ? m : sg.b }, { ...sg, a: fa < 0 ? m : sg.a, b: fa < 0 ? sg.b : m, role: 'hidden' })
    }
  }

  // Panah garis jalan + teks
  const labels: PlanLabel[] = [], polys: { pts: V[]; role: PlanRole }[] = []
  const m = mPerDeg(M([0, 0])[1])
  const label = (path: V[], text: PlanLabel['text']) => {
    const len = pathLen(path)
    const { p, u } = at(path, Math.min(PLAN.DOT * 2 + PLAN.LABEL_AT, len * 0.45))
    const q = F.reduce((b, f) => (Math.abs(f.yc - p[1]) < Math.abs(b.yc - p[1]) ? f : b), F[0])
    const pt = add(p, [-u[1], u[0]], q.lane * PLAN.LABEL_SIDE)
    const a = M(p), b = M(add(p, u, 0.5))
    let deg = -(Math.atan2((b[1] - a[1]) * m.y, (b[0] - a[0]) * m.x) * 180) / Math.PI
    while (deg > 90) deg -= 180
    while (deg <= -90) deg += 180
    labels.push({ pt: M(pt), text, angleDeg: Math.round(deg * 10) / 10 })
  }
  if (total > 0 && (o.above || o.below)) {
    const sc = cut ? locate(clean, [cut.xc, cut.q.yc]) : total
    if (o.above && cut) {
      const up = cutPath(clean, PLAN.DOT, Math.max(PLAN.DOT, sc - cut.gap / 2 - PLAN.TIP))
      polys.push(...arrow(up)); label(up, 'NAIK')
    }
    if (o.below) {
      const rev = [...clean].reverse(), stop = o.above && cut ? total - sc - cut.gap / 2 - PLAN.TIP : total - PLAN.TIP
      const down = cutPath(rev, PLAN.DOT, Math.max(PLAN.DOT, stop))
      polys.push(...arrow(down)); label(down, 'TURUN')
    }
  }
  return { lines: [...out.map((s) => ({ coords: [M(s.a), M(s.b)], role: s.role })), ...polys.map((q) => ({ coords: q.pts.map(M), role: q.role }))], labels }
}

// Simbol denah satu salinan tangga (fitur ruangan kind 'stair') dengan info lantai bawah/atasnya
export function stairPlan2d(f: Pick<Room, 'geometry' | 'properties'>, it: StairInfo | undefined): StairPlan {
  if (it?.absorbed) return { lines: [], labels: [] } // bordes yang dirakit ke tangga lain: sudah tergambar di tangga itu
  return stairPlanOf(stairGeoOf(f, it), { above: it?.above !== undefined, below: it?.below !== undefined })
}
