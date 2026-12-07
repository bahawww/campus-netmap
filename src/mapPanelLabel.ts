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
// Kotak di dalam peta (tepi margin px), tidak menimpa label lain, dan tidak memotong garis gedung mana pun
const clear = (blds: readonly (readonly Ring[])[], q: LabelBox, view: { w: number; h: number }, taken: readonly LabelBox[], margin: number) =>
  q.x0 >= margin && q.y0 >= margin && q.x1 <= view.w - margin && q.y1 <= view.h - margin &&
  !taken.some((t) => q.x0 < t.x1 && t.x0 < q.x1 && q.y0 < t.y1 && t.y0 < q.y1) &&
  !blds.some((rings) => rings.some((r) => r.some((a, k) => segHits(q, a, r[(k + 1) % r.length]))))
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
    if (!clear(blds, q, view, taken, 0)) continue
    // Tanpa garis terpotong, kotak seluruhnya di dalam atau di luar tiap gedung: tengah harus di denah sendiri, posisi luar di luar semua gedung
    if (i === 0 ? inside(blds[own], x, y) : !blds.some((rings) => inside(rings, x, y))) return q
  }
  return null
}

type Pt = readonly [number, number]
// via = siku garis penunjuk (from -> via mendatar, via -> to keluar dari gedung lewat celah)
export type Leader = { from: [number, number]; via?: [number, number]; to: [number, number] }
// Ruas a-b dan c-d bersinggungan atau berpotongan (sentuhan dihitung kena, jadi aman)
const orient = (p: Pt, q: Pt, r: Pt) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
const segCross = (a: Pt, b: Pt, c: Pt, d: Pt) => orient(a, b, c) * orient(a, b, d) <= 0 && orient(c, d, a) * orient(c, d, b) <= 0
const parts = (l: Leader): [Pt, Pt][] => (l.via ? [[l.from, l.via], [l.via, l.to]] : [[l.from, l.to]])
const CALLOUT_STEP = 8, CALLOUT_MAX = 160, CALLOUT_DIRS = 64, CALLOUT_MARGIN = 4
// Callout untuk gedung yang tidak dapat posisi labelSpot: kotak label bebas di cincin 8..160px dari kotak batas gedung (64 arah; di luar peta
// gugur sendiri), dihubungkan garis penunjuk ke titik kisi 9x9 mana pun di dalam denah sendiri (titik 3px digambar di sana). Kotak memenuhi
// aturan labelSpot (dan tidak menimpa garis penunjuk lain); garis tidak memotong gedung lain, label lain, atau garis penunjuk lain.
// Garis lurus terpendek (paling panjang 1/4 sisi pendek peta) menang; bila tidak ada, garis bersiku (keluar gedung tegak atau 45°, lalu mendatar ke sisi label). null = tidak digambar.
export function calloutSpot(blds: readonly (readonly Ring[])[], own: number, w: number, h: number, view: { w: number; h: number }, taken: readonly LabelBox[], leaders: readonly Leader[]): (Leader & { box: LabelBox }) | null {
  const pts = blds[own].flat()
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1])
  const bx0 = Math.min(...xs), bx1 = Math.max(...xs), by0 = Math.min(...ys), by1 = Math.max(...ys)
  const cx = (bx0 + bx1) / 2, cy = (by0 + by1) / 2, hw = w / 2 + LABEL_INSET, hh = h / 2 + LABEL_INSET
  const anchors = Array.from({ length: 81 }, (_, k): [number, number] => [bx0 + ((k % 9) + 0.5) * (bx1 - bx0) / 9, by0 + (Math.floor(k / 9) + 0.5) * (by1 - by0) / 9])
    .filter(([x, y]) => inside(blds[own], x, y))
  const edges = blds.flatMap((rings, k) => (k === own ? [] : rings.flatMap((r) => r.map((p, i): [Pt, Pt] => [p, r[(i + 1) % r.length]]))))
  const lineOk = (a: Pt, b: Pt) => !taken.some((t) => segHits(t, a, b)) && !leaders.some((l) => parts(l).some(([c, d]) => segCross(a, b, c, d))) && !edges.some(([c, d]) => segCross(a, b, c, d))
  // Garis penunjuk dibatasi ~1/4 sisi pendek peta: lebih panjang dari itu label terbaca milik gedung lain dan garisnya membelah peta (ponsel).
  // Garis dari kotak ke titik di dalam denah tak lebih pendek dari jarak kotak ke kotak batas gedung: kotak yang lebih jauh dari batas dibuang sebelum uji mahal.
  const maxLen = Math.max(24, Math.min(view.w, view.h) / 4)
  const boxes: (LabelBox & { gap: number })[] = []
  for (let d = CALLOUT_STEP; d <= CALLOUT_MAX; d += CALLOUT_STEP) {
    for (let k = 0; k < CALLOUT_DIRS; k++) {
      const a = (k * 2 * Math.PI) / CALLOUT_DIRS, x = cx + Math.cos(a) * ((bx1 - bx0) / 2 + hw + d), y = cy + Math.sin(a) * ((by1 - by0) / 2 + hh + d)
      const box = { x0: x - hw, y0: y - hh, x1: x + hw, y1: y + hh }
      const gap = Math.hypot(Math.max(0, box.x0 - bx1, bx0 - box.x1), Math.max(0, box.y0 - by1, by0 - box.y1))
      if (gap > maxLen) continue
      if (clear(blds, box, view, taken, CALLOUT_MARGIN) && !blds.some((rings) => inside(rings, x, y)) && !leaders.some((l) => parts(l).some(([c, e]) => segHits(box, c, e)))) boxes.push({ ...box, gap })
    }
  }
  boxes.sort((p, q) => p.gap - q.gap) // terdekat dulu: begitu jarak kotak >= garis terbaik, sisa kotak tak mungkin lebih pendek
  let best: (Leader & { box: LabelBox }) | null = null, bestLen = maxLen
  for (const { gap, ...box } of boxes) {
    if (gap >= bestLen) break
    for (const to of anchors) {
      const from: [number, number] = [Math.min(Math.max(to[0], box.x0), box.x1), Math.min(Math.max(to[1], box.y0), box.y1)]
      const len = Math.hypot(to[0] - from[0], to[1] - from[1])
      if (len < bestLen && lineOk(from, to)) { best = { box, from, to }; bestLen = len }
    }
  }
  if (best) return best
  for (const { gap, ...box } of boxes) {
    if (gap >= bestLen) break
    const my = (box.y0 + box.y1) / 2
    for (const to of anchors) {
      const sx = to[0] < box.x0 ? box.x0 : to[0] > box.x1 ? box.x1 : null
      if (sx === null) continue // titik tepat di bawah/atas label: garis lurus tegak sudah dicoba
      const dir = Math.sign(sx - to[0]), from: [number, number] = [sx, my]
      for (const vx of [to[0], to[0] + dir * Math.abs(my - to[1])]) {
        if ((sx - vx) * dir < 0) continue
        const via: [number, number] = [vx, my]
        const len = Math.abs(sx - vx) + Math.hypot(vx - to[0], my - to[1])
        if (len < bestLen && !blds.some((rings) => inside(rings, vx, my)) && lineOk(from, via) && lineOk(via, to)) { best = { box, from, via, to }; bestLen = len }
      }
    }
  }
  return best
}
