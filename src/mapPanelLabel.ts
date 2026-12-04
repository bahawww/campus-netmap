// Penempatan label gedung peta kampus di Ringkasan (piksel layar), dipisah dari MapPanel agar bisa diuji langsung
export type Ring = readonly (readonly [number, number])[]
export type LabelBox = { x0: number; y0: number; x1: number; y1: number }
const LABEL_INSET = 2 // jarak minimum kotak label ke garis gedung mana pun
const LABEL_GAP = 3 // jarak label di luar denah ke kotak batas gedungnya
// Ruas a-b menyentuh kotak r (Liang-Barsky; ruas yang seluruhnya di dalam kotak juga kena)
const segHits = (r: LabelBox, [ax, ay]: readonly [number, number], [bx, by]: readonly [number, number]) => {
  let t0 = 0, t1 = 1
  for (const [p, q] of [[ax - bx, ax - r.x0], [bx - ax, r.x1 - ax], [ay - by, ay - r.y0], [by - ay, r.y1 - ay]]) {
    if (p === 0) { if (q < 0) return false; continue }
    const t = q / p
    if (p < 0) { if (t > t1) return false; t0 = Math.max(t0, t) } else { if (t < t0) return false; t1 = Math.min(t1, t) }
  }
  return true
}
// Titik di dalam denah (ganjil-genap atas semua ring, jadi titik di halaman dalam/hole dihitung di luar)
const inside = (rings: readonly Ring[], x: number, y: number) => rings.reduce((c, r) => r.reduce((c2, [ax, ay], i) => {
  const [bx, by] = r[(i + 1) % r.length]
  return (ay > y) !== (by > y) && x < ax + ((y - ay) * (bx - ax)) / (by - ay) ? !c2 : c2
}, c), false)
// Kotak label gedung ke-own (piksel layar) yang tidak memotong garis gedung mana pun: tengah denah sendiri bila muat (inset 2px),
// selain itu kiri/kanan/bawah/atas kotak batas gedung (jarak 3px) yang tidak menimpa gedung, label lain, atau tepi peta; null = tidak digambar.
export function labelSpot(blds: readonly (readonly Ring[])[], own: number, w: number, h: number, view: { w: number; h: number }, taken: readonly LabelBox[]): LabelBox | null {
  const pts = blds[own].flat()
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1])
  const bx0 = Math.min(...xs), bx1 = Math.max(...xs), by0 = Math.min(...ys), by1 = Math.max(...ys)
  const cx = (bx0 + bx1) / 2, cy = (by0 + by1) / 2, hw = w / 2 + LABEL_INSET, hh = h / 2 + LABEL_INSET
  const spots: [number, number][] = [[cx, cy], [bx0 - LABEL_GAP - w / 2, cy], [bx1 + LABEL_GAP + w / 2, cy], [cx, by1 + LABEL_GAP + h / 2], [cx, by0 - LABEL_GAP - h / 2],
    // sudut: gedung kecil di gugus rapat sering hanya punya ruang di serong
    [bx0 - LABEL_GAP - w / 2, by0 - LABEL_GAP - h / 2], [bx1 + LABEL_GAP + w / 2, by0 - LABEL_GAP - h / 2], [bx0 - LABEL_GAP - w / 2, by1 + LABEL_GAP + h / 2], [bx1 + LABEL_GAP + w / 2, by1 + LABEL_GAP + h / 2]]
  for (const [i, [x, y]] of spots.entries()) {
    const q = { x0: x - hw, y0: y - hh, x1: x + hw, y1: y + hh }
    if (q.x0 < 0 || q.y0 < 0 || q.x1 > view.w || q.y1 > view.h) continue
    if (taken.some((t) => q.x0 < t.x1 && t.x0 < q.x1 && q.y0 < t.y1 && t.y0 < q.y1)) continue
    if (blds.some((rings) => rings.some((r) => r.some((a, k) => segHits(q, a, r[(k + 1) % r.length]))))) continue
    // Tanpa garis terpotong, kotak seluruhnya di dalam atau di luar tiap gedung: tengah harus di denah sendiri, posisi luar di luar semua gedung
    if (i === 0 ? inside(blds[own], x, y) : !blds.some((rings) => inside(rings, x, y))) return q
  }
  return null
}
