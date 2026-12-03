import type { Box, Guide } from './geo'
import { unit } from './format'

// Panduan pintar: kotak yang digerakkan menempel ke tepi/tengah kotak lain. Titik (perangkat, simpul) = kotak selebar nol.
// Fungsi murni, tanpa store: toleransi `tol` dalam derajat (lihat snapTol).
const edges = (lo: number, hi: number) => [lo, (lo + hi) / 2, hi]

// Snap kotak yang sedang digerakkan ke tepi/tengah kotak lain (seperti smart guide draw.io)
export function snapBox(m: Box, others: Box[], tol: number): { dx: number; dy: number; hitX: boolean; hitY: boolean; guides: Guide[] } {
  const best = (mine: number[], theirs: number[][]) => {
    let d = 0, min = tol, hit = false
    for (const a of mine) for (const t of theirs) for (const v of t) if (Math.abs(v - a) <= min) { min = Math.abs(v - a); d = v - a; hit = true }
    return { d, hit }
  }
  const { d: dx, hit: hitX } = best(edges(m.minX, m.maxX), others.map((o) => edges(o.minX, o.maxX)))
  const { d: dy, hit: hitY } = best(edges(m.minY, m.maxY), others.map((o) => edges(o.minY, o.maxY)))
  const s: Box = { minX: m.minX + dx, maxX: m.maxX + dx, minY: m.minY + dy, maxY: m.maxY + dy }
  const eps = tol * 0.01
  const guides: Guide[] = []
  for (const o of others) {
    const y0 = Math.min(s.minY, o.minY), y1 = Math.max(s.maxY, o.maxY)
    const x0 = Math.min(s.minX, o.minX), x1 = Math.max(s.maxX, o.maxX)
    for (const a of edges(s.minX, s.maxX)) if (edges(o.minX, o.maxX).some((v) => Math.abs(v - a) < eps)) guides.push({ kind: 'align', line: [[a, y0], [a, y1]] })
    for (const a of edges(s.minY, s.maxY)) if (edges(o.minY, o.maxY).some((v) => Math.abs(v - a) < eps)) guides.push({ kind: 'align', line: [[x0, a], [x1, a]] })
  }
  // kotak selebar nol (titik) menghasilkan tiga garis yang sama: satukan
  const seen = new Set<string>()
  return { dx, dy, hitX, hitY, guides: guides.filter((g) => { const k = JSON.stringify(g.line); return seen.has(k) ? false : (seen.add(k), true) }) }
}


// Fitur GeoJSON pratinjau (sumber 'draft'): garis per panduan + titik 'dim' di tengah garis berlabel (dipakai layer draft-dim)
type GuideFeature = GeoJSON.Feature<GeoJSON.LineString | GeoJSON.Point, { k: string; text?: string }>
export function guideFeatures(guides: Guide[]): GuideFeature[] {
  return guides.flatMap((g): GuideFeature[] => {
    const line: GuideFeature = { type: 'Feature', properties: { k: g.kind }, geometry: { type: 'LineString', coordinates: g.line } }
    if (!g.label) return [line]
    const a = g.line[0], b = g.line[g.line.length - 1]
    return [line, { type: 'Feature', properties: { k: 'dim', text: g.label }, geometry: { type: 'Point', coordinates: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] } }]
  })
}

// Panduan jarak ala Figma: celah ke tetangga terdekat kiri/kanan (atas/bawah) berlabel meter, dan snap supaya celah sama
// (sama kiri-kanan, atau sama dengan celah tetangga ke tetangganya). Fungsi murni; m = meter per derajat.
const swap = (b: Box): Box => ({ minX: b.minY, maxX: b.maxY, minY: b.minX, maxY: b.maxX })
function gapAxis(mv: Box, others: Box[], tol: number, mx: number, flip: boolean): { d: number; guides: Guide[] } {
  const row = (a: Box) => others.filter((o) => o !== a && o.minY <= a.maxY + tol && o.maxY >= a.minY - tol)
  const left = (a: Box) => row(a).filter((o) => o.maxX <= a.minX).reduce<Box | null>((b, o) => (!b || o.maxX > b.maxX ? o : b), null)
  const right = (a: Box) => row(a).filter((o) => o.minX >= a.maxX).reduce<Box | null>((b, o) => (!b || o.minX < b.minX ? o : b), null)
  const L = left(mv), R = right(mv), L2 = L && left(L), R2 = R && right(R)
  const gl = L ? mv.minX - L.maxX : 0, gr = R ? R.minX - mv.maxX : 0
  const cands: [number, 'lr' | 'l2' | 'r2'][] = []
  if (L && R) cands.push([(gr - gl) / 2, 'lr'])
  if (L && L2) cands.push([L.minX - L2.maxX - gl, 'l2'])
  if (R && R2) cands.push([gr - (R2.minX - R.maxX), 'r2'])
  let d = 0, hit: string | null = null, min = tol
  for (const [c, k] of cands) if (Math.abs(c) <= min) { min = Math.abs(c); d = c; hit = k }
  const s: Box = { ...mv, minX: mv.minX + d, maxX: mv.maxX + d }
  const pt = (x: number, y: number): [number, number] => (flip ? [y, x] : [x, y])
  const guides: Guide[] = []
  const gap = (a: Box, b: Box) => { // a di kiri b
    const w = b.minX - a.maxX
    if (w <= 0) return
    const y = (Math.max(a.minY, b.minY) + Math.min(a.maxY, b.maxY)) / 2
    guides.push({ kind: 'size', line: [pt(a.maxX, y), pt(b.minX, y)], label: unit(w * mx, 'm', 2) })
  }
  if (L) gap(L, s)
  if (R) gap(s, R)
  if (hit === 'l2' && L && L2) gap(L2, L)
  if (hit === 'r2' && R && R2) gap(R, R2)
  return { d, guides }
}
export function spacingGuides(moving: Box, others: Box[], tol: number, m: { x: number; y: number }): { dx: number; dy: number; guides: Guide[] } {
  const x = gapAxis(moving, others, tol, m.x, false)
  const y = gapAxis(swap(moving), others.map(swap), tol, m.y, true)
  return { dx: x.d, dy: y.d, guides: [...x.guides, ...y.guides] }
}
