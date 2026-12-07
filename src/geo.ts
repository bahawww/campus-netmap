import type { Position } from 'geojson'

export type Pt = [number, number]

const M_PER_DEG_LAT = 110574
const M_PER_DEG_LNG = 111320

// Ring GeoJSON ditutup (titik akhir = titik awal); editor bekerja dengan ring terbuka
export const open = (ring: Position[]) => ring.slice(0, -1) as Pt[]
export const close = (pts: Pt[]): Position[] => [...pts, pts[0]]

export function bbox(pts: Pt[]) {
  const xs = pts.map((p) => p[0])
  const ys = pts.map((p) => p[1])
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) }
}

export function center(pts: Pt[]): Pt {
  const b = bbox(pts)
  return [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2]
}

// Ukuran dalam meter (pendekatan lokal, cukup untuk skala gedung)
export function sizeM(pts: Pt[]) {
  const b = bbox(pts)
  const lat = ((b.minY + b.maxY) / 2) * (Math.PI / 180)
  return { w: (b.maxX - b.minX) * M_PER_DEG_LNG * Math.cos(lat), h: (b.maxY - b.minY) * M_PER_DEG_LAT }
}

export const translate = (pts: Pt[], dx: number, dy: number): Pt[] => pts.map(([x, y]) => [x + dx, y + dy])

// Luas poligon (m², rumus shoelace di koordinat meter lokal)
export function areaM2(pts: Pt[]) {
  const m = mPerDeg(pts[0][1])
  let a = 0
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * m.x * q[1] * m.y - q[0] * m.x * p[1] * m.y }
  return Math.abs(a) / 2
}

export function scaleAround(pts: Pt[], anchor: Pt, sx: number, sy: number): Pt[] {
  return pts.map(([x, y]) => [anchor[0] + (x - anchor[0]) * sx, anchor[1] + (y - anchor[1]) * sy])
}

// Ubah ukuran ke w x h meter, titik tengah tetap
export function resizeToM(pts: Pt[], w: number, h: number): Pt[] {
  const cur = sizeM(pts)
  if (cur.w <= 0 || cur.h <= 0 || w <= 0 || h <= 0) return pts
  return scaleAround(pts, center(pts), w / cur.w, h / cur.h)
}

export const rectRing = (a: Pt, b: Pt): Pt[] => [[a[0], a[1]], [b[0], a[1]], [b[0], b[1]], [a[0], b[1]]]

export type Box = ReturnType<typeof bbox>
export interface Guide { line: Pt[]; kind: 'align' | 'size'; label?: string } // label: teks jarak di tengah garis, mis. '1,50 m'

export const pointBox = (p: Pt): Box => ({ minX: p[0], maxX: p[0], minY: p[1], maxY: p[1] })
export const mPerDeg = (lat: number) => ({ x: M_PER_DEG_LNG * Math.cos((lat * Math.PI) / 180), y: M_PER_DEG_LAT })
// Toleransi snap ~8 piksel layar, dalam derajat (tile MapLibre 512px)
export const snapTol = (zoom: number) => (8 * 360) / (512 * 2 ** zoom)

export { snapBox } from './guides'

export function pointInRing(p: Pt, ring: Pt[]) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j]
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

// Putar titik p mengelilingi c sebesar deg derajat (dihitung dalam meter supaya tidak melar)
export function rotatePt(p: Pt, c: Pt, deg: number): Pt {
  const m = mPerDeg(c[1]), a = (deg * Math.PI) / 180
  const x = (p[0] - c[0]) * m.x, y = (p[1] - c[1]) * m.y
  return [c[0] + (x * Math.cos(a) - y * Math.sin(a)) / m.x, c[1] + (x * Math.sin(a) + y * Math.cos(a)) / m.y]
}
export const flipPt = (p: Pt, c: Pt, axis: 'h' | 'v'): Pt => (axis === 'h' ? [2 * c[0] - p[0], p[1]] : [p[0], 2 * c[1] - p[1]])

export function distToRing(p: Pt, ring: Pt[]) {
  let min = Infinity
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length]
    const dx = b[0] - a[0], dy = b[1] - a[1]
    const t = dx || dy ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy))) : 0
    min = Math.min(min, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy))
  }
  return min
}
// Di dalam ring atau menempel di tepinya (toleransi ~2 cm)
export const inRing = (p: Pt, ring: Pt[]) => pointInRing(p, ring) || distToRing(p, ring) < 2e-7

export function rectAround(c: Pt, wM: number, hM: number): Pt[] {
  const m = mPerDeg(c[1]), dx = wM / 2 / m.x, dy = hM / 2 / m.y
  return rectRing([c[0] - dx, c[1] - dy], [c[0] + dx, c[1] + dy])
}

export const distM = (a: Pt, b: Pt) => {
  const m = mPerDeg((a[1] + b[1]) / 2)
  return Math.hypot((a[0] - b[0]) * m.x, (a[1] - b[1]) * m.y)
}
export const pathM = (pts: Pt[]) => pts.slice(1).reduce((s, p, i) => s + distM(pts[i], p), 0)

// Rute siku bentuk Z: horizontal - vertikal - horizontal lewat tengah
export function zRoute(a: Pt, b: Pt): Pt[] {
  if (Math.abs(a[0] - b[0]) < 1e-7 || Math.abs(a[1] - b[1]) < 1e-7) return []
  const mx = (a[0] + b[0]) / 2
  return [[mx, a[1]], [mx, b[1]]]
}

// Jalur kabel: titik belok manual > rute siku otomatis > lurus
export function linkPath(l: { via?: Pt[]; route?: string }, a: Pt, b: Pt): Pt[] {
  const via = l.via?.length ? l.via : l.route === 'orth' ? zRoute(a, b) : []
  return [a, ...via, b]
}

// Titik pada separuh panjang polyline; jarak per ruas dalam derajat (selisih skala lon/lat < 1% di lintang kampus)
export function halfwayAlong(pts: Pt[]): Pt {
  const seg = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]))
  let rest = seg.reduce((s, x) => s + x, 0) / 2
  for (let i = 0; i < seg.length; i++) {
    if (rest <= seg[i]) {
      const t = seg[i] ? rest / seg[i] : 0
      return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t]
    }
    rest -= seg[i]
  }
  return pts[pts.length - 1]
}

const orient = (a: Pt, b: Pt, c: Pt) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
const cross = (a: Pt, b: Pt, c: Pt, d: Pt) => orient(a, b, c) * orient(a, b, d) < 0 && orient(c, d, a) * orient(c, d, b) < 0

// Dua poligon saling menimpa (sisi berpotongan, atau satu titik sudut di dalam yang lain). Bersentuhan di tepi tidak dihitung.
export function polysOverlap(a: Pt[], b: Pt[]) {
  const strictIn = (p: Pt, r: Pt[]) => pointInRing(p, r) && distToRing(p, r) > 2e-7
  if (a.some((p) => strictIn(p, b)) || b.some((p) => strictIn(p, a))) return true
  for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) if (cross(a[i], a[(i + 1) % a.length], b[j], b[(j + 1) % b.length])) return true
  const c = center(a)
  const cb = center(b) // pusat bbox poligon cekung bisa di luar poligonnya sendiri: hanya bukti bila di dalam keduanya
  if ((pointInRing(c, a) && strictIn(c, b)) || (pointInRing(cb, b) && strictIn(cb, a))) return true
  // Poligon cekung berimpit (mis. U di atas U): semua sudut di tepi dan pusat bbox di luar. Uji titik sedikit ke dalam dari tengah tiap sisi
  return inwardPts(a).some((p) => strictIn(p, b)) || inwardPts(b).some((p) => strictIn(p, a))
}
const EPS_SEG = 1e-12 // ~0,1 µm: toleransi pembulatan titik menyentuh ruas
function segProj(p: Pt, a: Pt, b: Pt) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0
  return { t, d: Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) }
}
// Cincin `inner` di dalam `outer` (menempel tepi boleh): sudut dan titik tengah setiap sub-ruas (dipecah di titik sudut `outer` yang disentuh) di dalam, dan tidak ada sisi yang saling silang.
// Cek sudut dan satu titik tengah saja tidak cukup untuk `outer` cekung yang takiknya disentuh persis oleh satu sisi panjang `inner`.
export function ringInRing(inner: Pt[], outer: Pt[]): boolean {
  for (let i = 0; i < inner.length; i++) {
    const p = inner[i], q = inner[(i + 1) % inner.length]
    if (!inRing(p, outer)) return false
    const ts = [0, 1]
    for (let j = 0; j < outer.length; j++) {
      const c = outer[j], d = outer[(j + 1) % outer.length]
      if (cross(p, q, c, d)) return false
      const s = segProj(c, p, q)
      if (s.t > 0 && s.t < 1 && s.d <= 2e-7) ts.push(s.t)
    }
    ts.sort((a, b) => a - b)
    for (let k = 0; k + 1 < ts.length; k++) {
      if (ts[k + 1] - ts[k] <= EPS_SEG) continue
      const m = (ts[k] + ts[k + 1]) / 2
      if (!inRing([p[0] + (q[0] - p[0]) * m, p[1] + (q[1] - p[1]) * m], outer)) return false
    }
  }
  return true
}
// Ring sederhana: minimal 3 titik, tanpa dua sisi tak-bersebelahan saling silang/sentuh, tanpa lipat balik 180° atau simpul berulang
export function simpleRing(r: Pt[]): boolean {
  const n = r.length
  if (n < 3) return false
  for (let i = 0; i < n; i++) {
    const a = r[i], b = r[(i + 1) % n], c = r[(i + 2) % n]
    if (segProj(c, a, b).d <= EPS_SEG || segProj(a, b, c).d <= EPS_SEG) return false
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue
      const u = r[j], v = r[(j + 1) % n]
      if (cross(a, b, u, v) || segProj(u, a, b).d <= EPS_SEG || segProj(v, a, b).d <= EPS_SEG || segProj(a, u, v).d <= EPS_SEG || segProj(b, u, v).d <= EPS_SEG) return false
    }
  }
  return true
}
// Titik ~5 cm ke dalam dari tengah tiap sisi (arah dalam dari orientasi ring); dinding bersama tetap tidak dianggap tumpang tindih.
// Titik yang jatuh di luar ring sendiri (bagian lebih tipis dari 5 cm) dibuang: bukan bukti tumpang tindih
function inwardPts(r: Pt[]): Pt[] {
  let s = 0
  for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; s += p[0] * q[1] - q[0] * p[1] }
  const sign = s > 0 ? 1 : -1, d = 5e-7
  return r.flatMap((p, i) => {
    const q = r[(i + 1) % r.length], dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy)
    return len ? [[(p[0] + q[0]) / 2 - (sign * dy * d) / len, (p[1] + q[1]) / 2 + (sign * dx * d) / len] as Pt] : []
  }).filter((p) => pointInRing(p, r))
}

// Ortho ala CAD: arah dari `from` ke p dibulatkan ke kelipatan `step` derajat, panjang tetap
export function orthoPt(from: Pt, p: Pt, step = 45): Pt {
  const m = mPerDeg(from[1])
  const dx = (p[0] - from[0]) * m.x, dy = (p[1] - from[1]) * m.y
  const len = Math.hypot(dx, dy)
  if (!len) return p
  const st = (step * Math.PI) / 180
  const a = Math.round(Math.atan2(dy, dx) / st) * st
  return [from[0] + (Math.cos(a) * len) / m.x, from[1] + (Math.sin(a) * len) / m.y]
}
// Persegi dari sudut a ke arah p
export function squarePt(a: Pt, p: Pt): Pt {
  const m = mPerDeg(a[1])
  const dx = (p[0] - a[0]) * m.x, dy = (p[1] - a[1]) * m.y
  const s = Math.max(Math.abs(dx), Math.abs(dy))
  return [a[0] + (Math.sign(dx || 1) * s) / m.x, a[1] + (Math.sign(dy || 1) * s) / m.y]
}
export const angleDeg = (a: Pt, b: Pt) => {
  const m = mPerDeg(a[1])
  return (Math.atan2((b[1] - a[1]) * m.y, (b[0] - a[0]) * m.x) * 180) / Math.PI
}
export function polar(from: Pt, lenM: number, deg: number): Pt {
  const m = mPerDeg(from[1]), a = (deg * Math.PI) / 180
  return [from[0] + (Math.cos(a) * lenM) / m.x, from[1] + (Math.sin(a) * lenM) / m.y]
}

// Titik terdekat pada sisi-sisi ring (ring terbuka) dari p; d dalam derajat
export function nearestOnRing(p: Pt, ring: Pt[]): { pt: Pt; a: Pt; b: Pt; d: number; i: number } {
  let best = { pt: ring[0], a: ring[0], b: ring[1] ?? ring[0], d: Infinity, i: 0 }
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length]
    const dx = b[0] - a[0], dy = b[1] - a[1]
    const t = dx || dy ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy))) : 0
    const pt: Pt = [a[0] + t * dx, a[1] + t * dy]
    const d = Math.hypot(p[0] - pt[0], p[1] - pt[1])
    if (d < best.d) best = { pt, a, b, d, i }
  }
  return best
}
// Segmen pintu selebar widthM, berpusat di pt, searah sisi a-b
export function doorSeg(pt: Pt, a: Pt, b: Pt, widthM: number): [Pt, Pt] {
  const m = mPerDeg(pt[1])
  const dx = (b[0] - a[0]) * m.x, dy = (b[1] - a[1]) * m.y
  const len = Math.hypot(dx, dy) || 1
  const ux = ((dx / len) * widthM) / 2 / m.x, uy = ((dy / len) * widthM) / 2 / m.y
  return [[pt[0] - ux, pt[1] - uy], [pt[0] + ux, pt[1] + uy]]
}

// ---- Tangga lurus: dua rel sepanjang sisi terpanjang; anak tangga = garis penghubung rel (ikut sudut putar) ----
const polyLen = (l: Pt[]) => l.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - l[i][0], p[1] - l[i][1]), 0)
const lerp = (a: Pt, b: Pt, f: number): Pt => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]
// Poligon bukan kotak: kotak terorientasi searah sisi terpanjangnya (ikut sudut putar, bukan bbox lurus)
function orientedBox(ring: Pt[]): Pt[] {
  const m = mPerDeg(ring[0][1]), o = ring[0]
  const M = (p: Pt): Pt => [(p[0] - o[0]) * m.x, (p[1] - o[1]) * m.y]
  let th = 0, best = -1
  ring.forEach((p, i) => { const a = M(p), b = M(ring[(i + 1) % ring.length]), l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l > best) { best = l; th = Math.atan2(b[1] - a[1], b[0] - a[0]) } })
  const c = Math.cos(th), s = Math.sin(th)
  const uv = ring.map((p) => { const q = M(p); return [q[0] * c + q[1] * s, -q[0] * s + q[1] * c] })
  const [u0, u1, v0, v1] = [Math.min(...uv.map((x) => x[0])), Math.max(...uv.map((x) => x[0])), Math.min(...uv.map((x) => x[1])), Math.max(...uv.map((x) => x[1]))]
  const back = (u: number, v: number): Pt => [o[0] + (u * c - v * s) / m.x, o[1] + (u * s + v * c) / m.y]
  return [back(u0, v0), back(u1, v0), back(u1, v1), back(u0, v1)]
}
// Ukuran sisi (m) ikut sudut putar: kotak = panjang sisinya, poligon = kotak terorientasi
export function boxSizeM(ring: Pt[]) {
  const r = ring.length === 4 ? ring : orientedBox(ring)
  const m = mPerDeg(r[0][1])
  const len = (a: Pt, b: Pt) => Math.hypot((b[0] - a[0]) * m.x, (b[1] - a[1]) * m.y)
  return { w: len(r[0], r[1]), h: len(r[1], r[2]) }
}
// Rel kiri & kanan, masing-masing [ujung bawah, ujung atas]. Bawaan: sepanjang sisi terpanjang, ujung bawah di titik pertama.
// axis = pakai pasangan sisi lainnya (anak tangga diputar 90°), rev = tukar ujung bawah/atas.
export function stairRails(ring: Pt[], axis?: boolean, rev?: boolean): [Pt[], Pt[]] {
  const r = ring.length === 4 ? ring : orientedBox(ring)
  const m = mPerDeg(r[0][1])
  const len = (a: Pt, b: Pt) => Math.hypot((b[0] - a[0]) * m.x, (b[1] - a[1]) * m.y)
  const long = len(r[0], r[1]) >= len(r[1], r[2])
  const [L, R]: [Pt[], Pt[]] = long !== !!axis ? [[r[0], r[1]], [r[3], r[2]]] : [[r[1], r[2]], [r[0], r[3]]]
  return rev ? [[L[1], L[0]], [R[1], R[0]]] : [L, R]
}
// Arah lari tangga (bawah → atas) dalam meter: dipakai untuk memilih axis/rev saat tangga dibuat
export function stairRun(ring: Pt[], axis?: boolean, rev?: boolean): { bottom: Pt; top: Pt; lenM: number } {
  const [[l0, l1], [r0, r1]] = stairRails(ring, axis, rev)
  const m = mPerDeg(l0[1])
  return { bottom: lerp(l0, r0, 0.5), top: lerp(l1, r1, 0.5), lenM: Math.hypot((l1[0] - l0[0]) * m.x, (l1[1] - l0[1]) * m.y) }
}
// axis/rev supaya tangga lari sepanjang sumbu 'x'/'y' (null = sisi terpanjang) dengan ujung bawah paling dekat ke titik `bottomNear`
export function orientStair(ring: Pt[], run: 'x' | 'y' | null, bottomNear: Pt): { axis?: true; rev?: true } {
  const m = mPerDeg(ring[0][1])
  let axis = false
  if (run) { const { bottom, top } = stairRun(ring); const alongX = Math.abs((top[0] - bottom[0]) * m.x) >= Math.abs((top[1] - bottom[1]) * m.y); axis = alongX !== (run === 'x') }
  const { bottom, top } = stairRun(ring, axis)
  const d = (p: Pt) => Math.hypot((p[0] - bottomNear[0]) * m.x, (p[1] - bottomNear[1]) * m.y)
  return { ...(axis ? { axis: true as const } : {}), ...(d(top) < d(bottom) ? { rev: true as const } : {}) }
}
// Garis anak tangga + panah arah jalan dari lantai ini (up = bawah→atas, down = atas→bawah). Ramp: panah saja. Bordes (flat): kosong.
// n = jumlah antrede (anak tangga); kosong = kira-kira tiap 30 cm
export function stairSteps(ring: Pt[], o: { ramp?: boolean; flat?: boolean; axis?: boolean; rev?: boolean; dir?: 'up' | 'down' | 'none'; n?: number } = {}): Pt[][] {
  if (o.flat) return []
  const [[l0, l1], [r0, r1]] = stairRails(ring, o.axis, o.rev)
  const bottom = lerp(l0, r0, 0.5), top = lerp(l1, r1, 0.5)
  const [from, to] = o.dir === 'down' ? [top, bottom] : [bottom, top]
  const k = 0.15, a = lerp(from, to, k), b = lerp(from, to, 1 - k)
  const back = lerp(b, a, 0.18)
  const [w1, w2] = o.dir === 'down' ? [l0, r0] : [l1, r1]
  const wing = (q: Pt): Pt => lerp(back, lerp(back, q, 0.5), 0.7)
  const arrow = o.ramp || o.dir !== 'none' ? [[a, b], [wing(w1), b, wing(w2)]] : []
  if (o.ramp) return arrow
  const m = mPerDeg(l0[1])
  const lenM = polyLen([[l0[0] * m.x, l0[1] * m.y], [l1[0] * m.x, l1[1] * m.y]])
  const n = Math.max(2, o.n ?? Math.max(6, Math.round(lenM / 0.3)))
  return [...Array.from({ length: n - 1 }, (_, i) => [lerp(l0, l1, (i + 1) / n), lerp(r0, r1, (i + 1) / n)]), ...arrow]
}

// ---- Pintu terbuka: daun pintu + busur ayun ke dalam/luar ruangan induk ----
export function doorSwing(a: Pt, b: Pt, ring: Pt[], opts: { flip?: boolean; out?: boolean }): { leaf: Pt[]; arc: Pt[] } {
  const m = mPerDeg(a[1])
  const [h, t] = opts.flip ? [b, a] : [a, b]
  const hx = h[0] * m.x, hy = h[1] * m.y
  const dx = t[0] * m.x - hx, dy = t[1] * m.y - hy, w = Math.hypot(dx, dy) || 1
  let nx = -dy / w, ny = dx / w
  const mid: Pt = [(a[0] + b[0]) / 2 + (nx * 0.1) / m.x, (a[1] + b[1]) / 2 + (ny * 0.1) / m.y]
  if (pointInRing(mid, ring) === !!opts.out) { nx = -nx; ny = -ny } // normal awal harus ke dalam ruangan (kecuali out)
  const a0 = Math.atan2(dy, dx), a1 = Math.atan2(ny, nx)
  let d = a1 - a0
  while (d > Math.PI) d -= 2 * Math.PI
  while (d < -Math.PI) d += 2 * Math.PI
  const at = (th: number): Pt => [(hx + Math.cos(th) * w) / m.x, (hy + Math.sin(th) * w) / m.y]
  return { leaf: [h, at(a1)], arc: [h, ...Array.from({ length: 13 }, (_, i) => at(a0 + (d * i) / 12))] }
}

// ---- Gabung poligon (union). Hasil satu cincin luar, atau null kalau tidak bersambung (lubang diabaikan). ----
// Cara: semua sisi dipecah di titik potong/sentuh, sisi yang berada di dalam poligon lain atau bersebelahan berlawanan arah dibuang, sisanya dirangkai jadi cincin.
export function unionPolys(polys: Pt[][]): Pt[] | null {
  if (polys.length < 2) return polys[0] ?? null
  const lat = polys[0][0][1], m = mPerDeg(lat)
  const Q = 1e4 // kunci simpul: 0,1 mm
  const key = (p: Pt) => `${Math.round(p[0] * Q)},${Math.round(p[1] * Q)}`
  const area2 = (r: Pt[]) => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1] }, 0)
  const rings = polys.map((r) => { const q = r.map((p): Pt => [p[0] * m.x, p[1] * m.y]); return area2(q) < 0 ? q.reverse() : q }) // semua berlawanan arah jarum jam
  const EPS = 1e-6
  const inside = (p: Pt, r: Pt[]) => pointInRing(p, r)
  const onSeg = (p: Pt, a: Pt, b: Pt) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy
    if (!L) return false
    const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L
    return t > EPS && t < 1 - EPS && Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) < 1e-4
  }
  const hit = (a: Pt, b: Pt, c: Pt, d: Pt): Pt | null => {
    const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]]
    const den = r[0] * s[1] - r[1] * s[0]
    if (Math.abs(den) < 1e-12) return null
    const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den
    return t > EPS && t < 1 - EPS && u > -EPS && u < 1 + EPS ? [a[0] + t * r[0], a[1] + t * r[1]] : null
  }
  // pecah tiap sisi
  const segs: { a: Pt; b: Pt; own: number }[] = []
  rings.forEach((r, i) => r.forEach((a, k) => {
    const b = r[(k + 1) % r.length]
    const cuts: Pt[] = []
    rings.forEach((o, j) => { if (j !== i) o.forEach((c, n) => {
      const d = o[(n + 1) % o.length]
      const x = hit(a, b, c, d); if (x) cuts.push(x)
      if (onSeg(c, a, b)) cuts.push(c)
    }) })
    const along = (p: Pt) => (p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])
    const pts = [a, ...cuts.sort((p, q) => along(p) - along(q)), b]
    for (let n = 0; n < pts.length - 1; n++) if (key(pts[n]) !== key(pts[n + 1])) segs.push({ a: pts[n], b: pts[n + 1], own: i })
  }))
  // buang sisi di dalam poligon lain; sisi kembar searah dihitung satu, berlawanan arah (dinding bersama) dibuang kedua-duanya
  type Seg = { a: Pt; b: Pt; used?: boolean }
  const dir = new Map<string, Seg>()
  const rev = new Set<string>()
  for (const s of segs) {
    const mid: Pt = [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2]
    if (rings.some((r, j) => j !== s.own && inside(mid, r) && !r.some((p, n) => onSeg(mid, p, r[(n + 1) % r.length])))) continue
    dir.set(`${key(s.a)}>${key(s.b)}`, s)
  }
  for (const k of dir.keys()) { const [a, b] = k.split('>'); if (dir.has(`${b}>${a}`)) rev.add(k) }
  const out = new Map<string, Seg[]>()
  for (const [k, s] of dir) if (!rev.has(k)) out.set(key(s.a), [...(out.get(key(s.a)) ?? []), s])
  // rangkai jadi cincin
  const loops: Pt[][] = []
  for (const list of [...out.values()]) for (const first of list) {
    if (first.used) continue
    const loop: Pt[] = []
    let cur: Seg | undefined = first
    while (cur && !cur.used) { cur.used = true; loop.push(cur.a); cur = (out.get(key(cur.b)) ?? []).find((x) => !x.used) }
    if (loop.length >= 3) loops.push(loop)
  }
  const outers = loops.filter((l) => area2(l) > 0)
  if (outers.length !== 1) return null
  const ring = outers[0].filter((p, i, r) => { // buang titik lurus
    const a = r[(i + r.length - 1) % r.length], b = r[(i + 1) % r.length]
    return Math.abs((p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0])) > 1e-6
  })
  return ring.length >= 3 ? ring.map((p): Pt => [p[0] / m.x, p[1] / m.y]) : null
}

const signedAreaM = (r: readonly Pt[]) => {
  let s = 0
  for (let i = 0; i < r.length; i++) {
    const a = r[i], b = r[(i + 1) % r.length]
    s += a[0] * b[1] - b[0] * a[1]
  }
  return s / 2
}
const segDistM = (p: Pt, a: Pt, b: Pt) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)
}
const ringDistM = (p: Pt, r: readonly Pt[]) => {
  let m = Infinity
  for (let i = 0; i < r.length; i++) m = Math.min(m, segDistM(p, r[i], r[(i + 1) % r.length]))
  return m
}
const cleanRingM = (r: readonly Pt[]): Pt[] => {
  const out: Pt[] = []
  for (const p of r) if (!out.length || Math.hypot(p[0] - out[out.length - 1][0], p[1] - out[out.length - 1][1]) > 1e-4) out.push(p)
  if (out.length > 1 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) <= 1e-4) out.pop()
  return out
}

// Perluas sisi clip CCW yang menempel/melampaui batas outerCCW agar celah tipis (cm) tidak menyisakan pelat tipis di tepi gedung.
function outsetBoundaryEdges(clipCCW: Pt[], outerCCW: Pt[], snapOutM: number): Pt[] {
  const r = cleanRingM(clipCCW), n = r.length
  if (n < 3 || snapOutM <= 0) return r
  const nearOut = (p: Pt) => !pointInRing(p, outerCCW) || ringDistM(p, outerCCW) < snapOutM
  const dirs: Pt[] = [], norms: Pt[] = [], off: number[] = []
  for (let i = 0; i < n; i++) {
    const a = r[i], b = r[(i + 1) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (L <= 1e-9) return r
    dirs.push([(b[0] - a[0]) / L, (b[1] - a[1]) / L])
    norms.push([(b[1] - a[1]) / L, -(b[0] - a[0]) / L])
    const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
    off.push(nearOut(a) && nearOut(b) && nearOut(mid) ? snapOutM : 0)
  }
  if (!off.some((x) => x > 0)) return r
  const res: Pt[] = []
  for (let i = 0; i < n; i++) {
    const prev = (i + n - 1) % n, d1 = off[prev], d2 = off[i]
    if (d1 === 0 && d2 === 0) { res.push(r[i]); continue }
    const p1: Pt = [r[prev][0] + d1 * norms[prev][0], r[prev][1] + d1 * norms[prev][1]]
    const p2: Pt = [r[i][0] + d2 * norms[i][0], r[i][1] + d2 * norms[i][1]]
    const u1 = dirs[prev], u2 = dirs[i], den = u1[0] * u2[1] - u1[1] * u2[0]
    let pt: Pt | null = null
    if (Math.abs(den) > 1e-3) {
      const t = ((p2[0] - p1[0]) * u2[1] - (p2[1] - p1[1]) * u2[0]) / den
      const cand: Pt = [p1[0] + t * u1[0], p1[1] + t * u1[1]]
      if (Math.hypot(cand[0] - r[i][0], cand[1] - r[i][1]) <= snapOutM * 4) pt = cand
    }
    if (!pt) {
      const nx = norms[prev][0] + norms[i][0], ny = norms[prev][1] + norms[i][1], nl = Math.hypot(nx, ny) || 1
      const d = Math.max(d1, d2)
      pt = [r[i][0] + (nx / nl) * d, r[i][1] + (ny / nl) * d]
    }
    res.push(pt)
  }
  return signedAreaM(res) > 1e-4 && simpleRing(res) ? res : r
}

/** True bila ada titik/tengah sisi `inner` di luar atau dalam jarak `tolM` dari batas `outer`, atau sisinya saling silang. */
export function ringNearRingM(inner: readonly Pt[], outer: readonly Pt[], tolM = 0.15): boolean {
  if (inner.length < 3 || outer.length < 3) return false
  const o0 = outer[0], m = mPerDeg(o0[1])
  const toM = (p: Pt): Pt => [(p[0] - o0[0]) * m.x, (p[1] - o0[1]) * m.y]
  const inM = inner.map(toM), outM = outer.map(toM)
  for (let i = 0; i < inM.length; i++) {
    const a = inM[i], b = inM[(i + 1) % inM.length], mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
    if (!pointInRing(a, outM) || ringDistM(a, outM) < tolM || !pointInRing(mid, outM) || ringDistM(mid, outM) < tolM) return true
    for (let j = 0; j < outM.length; j++) if (cross(a, b, outM[j], outM[(j + 1) % outM.length])) return true
  }
  return false
}

/** Potong poligon `outer` dengan daftar `clips` (meter relatif `outer[0]`). `snapOutM` memperluas sisi clip yang menyentuh batas luar. */
export function subtractPolys(outer: readonly Pt[], clips: readonly Pt[][], snapOutM = 0.15): { outer: Pt[]; holes: Pt[][] }[] {
  if (outer.length < 3) return []
  const o0 = outer[0], m = mPerDeg(o0[1])
  const toM = (p: Pt): Pt => [(p[0] - o0[0]) * m.x, (p[1] - o0[1]) * m.y]
  const toLL = (p: Pt): Pt => [o0[0] + p[0] / m.x, o0[1] + p[1] / m.y]
  const ccwM = (r: readonly Pt[]) => { const q = cleanRingM(r.map(toM)); return signedAreaM(q) < 0 ? q.reverse() : q }
  const A0 = ccwM(outer)
  if (A0.length < 3) return []
  const clipsCCW0 = clips.map(ccwM).filter((c) => c.length >= 3).map((c) => outsetBoundaryEdges(c, A0, snapOutM)).filter((c) => c.length >= 3)
  if (!clipsCCW0.length) return [{ outer: A0.map(toLL), holes: [] }]

  // Kanonisasi simpul dalam 0,5 mm agar pertemuan T/X tidak terpecah oleh pembulatan float
  const pool: Pt[] = []
  const ids = new Map<Pt, number>()
  const snap = (p: Pt): Pt => {
    for (const q of pool) if (Math.hypot(p[0] - q[0], p[1] - q[1]) < 5e-4) return q
    ids.set(p, pool.length)
    pool.push(p)
    return p
  }
  const snapRing = (r: Pt[]) => {
    const out: Pt[] = []
    for (const p of r.map(snap)) if (!out.length || out[out.length - 1] !== p) out.push(p)
    if (out.length > 1 && out[out.length - 1] === out[0]) out.pop()
    return out
  }
  const A = snapRing(A0)
  const clipsCCW = clipsCCW0.map(snapRing).filter((c) => c.length >= 3)
  if (A.length < 3) return []
  const all = [A, ...clipsCCW.map((c) => [...c].reverse())] // A CCW, clips CW → A \ C berada di kiri tiap segmen
  const edges: { a: Pt; b: Pt }[] = []
  for (const r of all) for (let k = 0; k < r.length; k++) { const a = r[k], b = r[(k + 1) % r.length]; if (a !== b) edges.push({ a, b }) }
  const cuts: Pt[][] = edges.map(() => [])
  const onSeg = (p: Pt, a: Pt, b: Pt) => {
    const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy
    if (l2 < 1e-12) return false
    const t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2
    return t > 0 && t < 1 && Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) < 5e-4
  }
  const hit = (a: Pt, b: Pt, c: Pt, d: Pt): Pt | null => {
    const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]], den = r[0] * s[1] - r[1] * s[0]
    if (Math.abs(den) < 1e-12) return null
    const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den, u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den
    return t > 1e-6 && t < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6 ? snap([a[0] + t * r[0], a[1] + t * r[1]]) : null
  }
  for (let p = 0; p < edges.length; p++) for (let q = p + 1; q < edges.length; q++) {
    const ep = edges[p], eq = edges[q]
    if (onSeg(eq.a, ep.a, ep.b)) cuts[p].push(eq.a)
    if (onSeg(eq.b, ep.a, ep.b)) cuts[p].push(eq.b)
    if (onSeg(ep.a, eq.a, eq.b)) cuts[q].push(ep.a)
    if (onSeg(ep.b, eq.a, eq.b)) cuts[q].push(ep.b)
    const x = hit(ep.a, ep.b, eq.a, eq.b)
    if (x) { cuts[p].push(x); cuts[q].push(x) }
  }

  const inRes = (p: Pt) => pointInRing(p, A) && !clipsCCW.some((c) => pointInRing(p, c))
  type Seg = { a: Pt; b: Pt; used: boolean }
  const kept = new Map<string, Seg>()
  for (let i = 0; i < edges.length; i++) {
    const { a, b } = edges[i]
    const along = (p: Pt) => (p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])
    const pts = [a, ...cuts[i].sort((p, q) => along(p) - along(q)), b]
    for (let n = 0; n < pts.length - 1; n++) {
      const u = pts[n], v = pts[n + 1]
      if (u === v) continue
      const L = Math.hypot(v[0] - u[0], v[1] - u[1])
      if (L <= 5e-4) continue
      const mid: Pt = [(u[0] + v[0]) / 2, (u[1] + v[1]) / 2]
      const nL: Pt = [-(v[1] - u[1]) / L, (v[0] - u[0]) / L]
      const pr = Math.min(2e-3, L * 0.15)
      if (inRes([mid[0] + pr * nL[0], mid[1] + pr * nL[1]]) && !inRes([mid[0] - pr * nL[0], mid[1] - pr * nL[1]])) {
        const k = `${ids.get(u)}>${ids.get(v)}`
        if (!kept.has(k)) kept.set(k, { a: u, b: v, used: false })
      }
    }
  }

  const adj = new Map<Pt, Seg[]>()
  for (const s of kept.values()) { const arr = adj.get(s.a); if (arr) arr.push(s); else adj.set(s.a, [s]) }
  const loops: Pt[][] = []
  for (const s0 of kept.values()) {
    if (s0.used) continue
    const loop: Pt[] = []
    let cur: Seg | undefined = s0, guard = 0
    while (cur && !cur.used && guard++ <= kept.size) {
      cur.used = true
      loop.push(cur.a)
      const nexts: Seg[] = (adj.get(cur.b) ?? []).filter((x) => !x.used)
      if (!nexts.length) break
      if (nexts.length === 1) { cur = nexts[0]; continue }
      const backA = Math.atan2(cur.a[1] - cur.b[1], cur.a[0] - cur.b[0])
      let best: Seg = nexts[0], bestAng = Infinity
      for (const nx of nexts) {
        const outA = Math.atan2(nx.b[1] - nx.a[1], nx.b[0] - nx.a[0])
        let cw = (backA - outA) % (Math.PI * 2)
        if (cw <= 1e-9) cw += Math.PI * 2
        if (cw < bestAng) { bestAng = cw; best = nx }
      }
      cur = best
    }
    const simp = loop.filter((p, i, r) => {
      const a = r[(i + r.length - 1) % r.length], b = r[(i + 1) % r.length]
      return Math.abs((p[0] - a[0]) * (b[1] - p[1]) - (p[1] - a[1]) * (b[0] - p[0])) > 1e-5
    })
    if (simp.length >= 3 && Math.abs(signedAreaM(simp)) > 0.01) loops.push(simp)
  }

  const outers = loops.filter((l) => signedAreaM(l) > 0).map((outer) => ({ outer, holes: [] as Pt[][], area: signedAreaM(outer) }))
  for (const h of loops.filter((l) => signedAreaM(l) < 0)) {
    let best: (typeof outers)[number] | null = null
    for (const o of outers) if ((!best || o.area < best.area) && pointInRing(h[0], o.outer)) best = o
    if (best) best.holes.push(h)
  }
  return outers.map((o) => ({ outer: o.outer.map(toLL), holes: o.holes.map((h) => h.map(toLL)) }))
}

// Gedung bisa berlubang (halaman dalam): titik/ruangan harus di dalam denah dan tidak di dalam lubang (menempel di tepi lubang boleh)
type HoleyBuilding = { outline: Pt[]; holes?: Pt[][] }
export const inBuilding = (p: Pt, b: HoleyBuilding) => inRing(p, b.outline) && !(b.holes ?? []).some((h) => pointInRing(p, h) && distToRing(p, h) > 2e-7)
// Bentuk satu lantai: Floor.outline bila ada, kalau tidak denah gedung. Halaman dalam gedung berlaku di semua lantai.
export function floorShape(b: HoleyBuilding & { floors: { level: number; outline?: Pt[] }[] }, level: number): HoleyBuilding {
  const o = b.floors.find((f) => f.level === level)?.outline
  return o && o.length >= 3 ? { outline: o, holes: b.holes } : { outline: b.outline, holes: b.holes }
}
export const fitsBuilding = (pts: Pt[], b: HoleyBuilding) => pts.every((p) => inBuilding(p, b)) && !(b.holes ?? []).some((h) => polysOverlap(pts, h))

// Titik yang pasti di dalam gedung (bukan halaman dalam): pusat denah kalau cocok, kalau tidak titik grid 24x24 terdekat dari pusat
export function pointInBuilding(b: HoleyBuilding): Pt | null {
  const c = center(b.outline)
  if (inBuilding(c, b)) return c
  const { minX, maxX, minY, maxY } = bbox(b.outline)
  let best: Pt | null = null, bd = Infinity
  for (let i = 0; i < 24; i++) for (let j = 0; j < 24; j++) {
    const p: Pt = [minX + ((i + 0.5) / 24) * (maxX - minX), minY + ((j + 0.5) / 24) * (maxY - minY)]
    const d = Math.hypot(p[0] - c[0], p[1] - c[1])
    if (d < bd && inBuilding(p, b)) { bd = d; best = p }
  }
  return best
}

// Titik di dalam ruangan dekat titik tengah; perangkat ke-n digeser 1 m ke kanan (bergantian kiri) supaya tidak bertumpuk
export function insideNear(ring: Pt[], c: Pt, n: number): Pt {
  const m = mPerDeg(c[1])
  for (const k of [n, n + 1, n + 2, 0]) {
    const dx = (k % 2 ? -1 : 1) * Math.ceil(k / 2)
    const p: Pt = [c[0] + dx / m.x, c[1]]
    if (pointInRing(p, ring)) return p
  }
  return pointInRing(c, ring) ? c : ring[0]
}
