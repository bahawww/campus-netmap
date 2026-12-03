import type { Box, Guide } from './geo'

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
