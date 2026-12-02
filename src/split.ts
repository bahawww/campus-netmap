import { areaM2, mPerDeg, type Pt } from './geo'

const EPS = 1e-4 // m: toleransi titik berimpit / di tepi
const MIN_AREA = 0.25 // m²: serpihan lebih kecil dibuang

const dot = (a: Pt, b: Pt) => a[0] * b[0] + a[1] * b[1]
const cross = (a: Pt, b: Pt) => a[0] * b[1] - a[1] * b[0]
const sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]]
const at = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]

function distSeg(p: Pt, a: Pt, b: Pt) {
  const ab = sub(b, a), l2 = dot(ab, ab)
  const t = l2 ? Math.max(0, Math.min(1, dot(sub(p, a), ab) / l2)) : 0
  const q = at(a, b, t)
  return Math.hypot(p[0] - q[0], p[1] - q[1])
}
const distRing = (p: Pt, r: Pt[]) => Math.min(...r.map((v, i) => distSeg(p, v, r[(i + 1) % r.length])))
function inside(p: Pt, r: Pt[]) {
  let c = false
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    if ((r[i][1] > p[1]) !== (r[j][1] > p[1]) && p[0] < ((r[j][0] - r[i][0]) * (p[1] - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) c = !c
  }
  return c
}
// di dalam dan tidak menempel tepi: sebuah talang potong tak boleh menyusuri dinding
const strictIn = (p: Pt, r: Pt[]) => inside(p, r) && distRing(p, r) > EPS

// Sisipkan titik di tepi cincin (atau pakai titik sudut yang sudah ada); kembalikan indeksnya
function vertexAt(r: Pt[], p: Pt): number {
  const k = r.findIndex((v) => Math.hypot(v[0] - p[0], v[1] - p[1]) < EPS)
  if (k >= 0) return k
  let best = 0, bd = Infinity
  r.forEach((v, i) => { const d = distSeg(p, v, r[(i + 1) % r.length]); if (d < bd) { bd = d; best = i } })
  r.splice(best + 1, 0, p)
  return best + 1
}

// Potong cincin dengan talang P→Q (keduanya di tepi, talang di dalam): dua cincin
function cutOnce(ring: Pt[], P: Pt, Q: Pt): [Pt[], Pt[]] | null {
  const r = ring.slice()
  vertexAt(r, P)
  const j = vertexAt(r, Q)
  const i = r.findIndex((v) => Math.hypot(v[0] - P[0], v[1] - P[1]) < EPS) // indeks P bisa bergeser setelah sisip Q
  if (i < 0 || i === j) return null
  const walk = (s: number, e: number) => { const o: Pt[] = []; for (let k = s; ; k = (k + 1) % r.length) { o.push(r[k]); if (k === e) break } return o }
  return [walk(i, j), walk(j, i)]
}

// Potong poligon sederhana (cincin terbuka, derajat) dengan ruas a→b. Poligon cekung boleh terpotong jadi 3+ bagian.
// null = ruas tidak menembus poligon (kurang dari 2 titik potong di tepi, atau hanya menyusuri/menyentuh tepi).
export function splitPolygon(ring: Pt[], a: Pt, b: Pt): Pt[][] | null {
  if (ring.length < 3) return null
  const m = mPerDeg(ring.reduce((s, p) => s + p[1], 0) / ring.length)
  const o = ring[0]
  const toM = (p: Pt): Pt => [(p[0] - o[0]) * m.x, (p[1] - o[1]) * m.y]
  const toDeg = (p: Pt): Pt => [o[0] + p[0] / m.x, o[1] + p[1] / m.y]
  const R = ring.map(toM), A = toM(a), B = toM(b)
  const d = sub(B, A), len = Math.hypot(d[0], d[1])
  if (len < EPS) return null

  // Titik potong ruas dengan tiap tepi, urut menurut t di sepanjang ruas. Tepi sejajar diabaikan (titik ujungnya tertangkap tepi tetangga).
  const ts: number[] = []
  R.forEach((v, i) => {
    const w = R[(i + 1) % R.length], e = sub(w, v), den = cross(d, e)
    if (Math.abs(den) < 1e-12 * len * Math.hypot(e[0], e[1])) return
    const t = cross(sub(v, A), e) / den, u = cross(sub(v, A), d) / den
    const tol = EPS / len
    if (t >= -tol && t <= 1 + tol && u >= -EPS / Math.hypot(e[0], e[1]) && u <= 1 + EPS / Math.hypot(e[0], e[1])) ts.push(Math.max(0, Math.min(1, t)))
  })
  ts.sort((x, y) => x - y)
  const uniq = ts.filter((t, i) => !i || (t - ts[i - 1]) * len > EPS)
  if (uniq.length < 2) return null

  // Talang = pasangan titik potong berurutan yang titik tengahnya di dalam poligon
  const chords: [Pt, Pt][] = []
  for (let i = 0; i + 1 < uniq.length; i++) {
    const P = at(A, B, uniq[i]), Q = at(A, B, uniq[i + 1])
    if (strictIn(at(P, Q, 0.5), R)) chords.push([P, Q])
  }
  let pieces: Pt[][] = [R]
  let cut = 0
  for (const [P, Q] of chords) {
    const mid = at(P, Q, 0.5)
    const k = pieces.findIndex((pc) => strictIn(mid, pc))
    const two = k >= 0 ? cutOnce(pieces[k], P, Q) : null
    if (two) { pieces.splice(k, 1, ...two); cut++ }
  }
  if (!cut) return null
  pieces = pieces.filter((pc) => pc.length >= 3 && areaM2(pc.map(toDeg)) >= MIN_AREA)
  return pieces.length >= 2 ? pieces.map((pc) => pc.map(toDeg)) : null
}

type Rm = { geometry: { coordinates: number[][][] }; properties: { id: string; kind: string; locked?: boolean } }
const openRing = (r: number[][]) => r.slice(0, -1) as Pt[]

const cuttable = (f: Rm) => !f.properties.locked && (f.properties.kind === 'room' || f.properties.kind === 'corridor')

// Ruangan yang dipotong: ruangan terpilih bila pilihan memuat ruangan (yang tak bisa dipotong dilaporkan dataStore);
// selain itu (tanpa pilihan, atau hanya perangkat/kabel terpilih) semua ruangan/koridor tak terkunci yang ditembus penuh
export function cutTargets(rooms: Rm[], a: Pt, b: Pt, selected: string[]): string[] {
  const sel = rooms.filter((f) => selected.includes(f.properties.id))
  if (sel.length) return sel.map((f) => f.properties.id)
  return rooms.filter((f) => cuttable(f) && splitPolygon(openRing(f.geometry.coordinates[0]), a, b)).map((f) => f.properties.id)
}

// Pratinjau potongan untuk ditinting di peta: hanya ruangan yang benar-benar akan terpotong (terkunci/tangga/void tidak)
export const splitPreview = (rooms: Rm[], a: Pt, b: Pt, selected: string[]): Pt[][] =>
  cutTargets(rooms, a, b, selected).flatMap((id) => {
    const f = rooms.find((x) => x.properties.id === id)
    return (f && cuttable(f) && splitPolygon(openRing(f.geometry.coordinates[0]), a, b)) || []
  })
