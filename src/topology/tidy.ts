// Tata letak pohon atas-bawah: cabang berdampingan, daun satu induk disusun dua kolom (sisir) supaya pohon tidak melebar.
export interface LNode { id: string; kids: LNode[] }
export interface Placed { x: number; y: number; trunk?: number } // x = tengah simpul, y = atas; trunk = x batang sisir

export const CELL = 128, NODE_W = 112, NODE_H = 100, ROW = 156, LEAF_ROW = 126

export function tidy(roots: LNode[]): Map<string, Placed> {
  const at = new Map<string, Placed>()
  const memo = new Map<string, number>()
  const split = (n: LNode) => ({ branches: n.kids.filter((k) => k.kids.length), leaves: n.kids.filter((k) => !k.kids.length) })
  const width = (n: LNode): number => {
    const cached = memo.get(n.id)
    if (cached !== undefined) return cached
    const { branches, leaves } = split(n)
    const w = Math.max(CELL, branches.reduce((s, k) => s + width(k), 0) + Math.min(2, leaves.length) * CELL)
    memo.set(n.id, w)
    return w
  }
  const place = (n: LNode, left: number, y: number) => {
    const w = width(n)
    at.set(n.id, { ...at.get(n.id), x: left + w / 2, y })
    const { branches, leaves } = split(n)
    const cols = Math.min(2, leaves.length)
    let x = left + (w - branches.reduce((s, k) => s + width(k), 0) - cols * CELL) / 2
    for (const k of branches) { place(k, x, y + ROW); x += width(k) }
    leaves.forEach((k, i) => at.set(k.id, { x: x + (i % 2) * CELL + CELL / 2, y: y + ROW + Math.floor(i / 2) * LEAF_ROW, ...(cols > 1 ? { trunk: x + CELL } : {}) }))
  }
  let left = 0
  for (const r of roots) { place(r, left, 0); left += width(r) + CELL / 4 }
  return at
}
