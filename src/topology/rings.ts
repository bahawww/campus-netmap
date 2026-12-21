// Ring dan blok biconnected pada graf perangkat-kabel (fungsi murni, deterministik). Dipakai classify.ts.

export interface TNode { id: string; name: string; tier: number }
export interface TEdge { id: string; a: string; b: string }

// Ring = blok biconnected yang berupa siklus sederhana (>= 3 simpul, jumlah sisi = jumlah simpul). Kabel ganda antara dua simpul dihitung satu.
// Ring yang berbagi simpul dengan ring lain yang lebih besar diabaikan (diperlakukan sebagai graf biasa).
export function findRings(nodes: TNode[], edges: TEdge[]): { id: string; members: string[]; edges: string[] }[] {
  // router dan non-router dianalisis terpisah: kabel naik (uplink) dari router ke ring tidak boleh menggagalkan deteksi ring switch
  const tier = new Map(nodes.map((n) => [n.id, n.tier === 0 ? 0 : 1]))
  const part = (c: number) => ringsIn(nodes.filter((n) => tier.get(n.id) === c), edges.filter((e) => tier.get(e.a) === c && tier.get(e.b) === c))
  const all = [...part(0), ...part(1)]
  const used = new Set<string>()
  return all.sort((a, b) => b.members.length - a.members.length || a.members[0].localeCompare(b.members[0])).filter((r) => !r.members.some((m) => used.has(m)) && r.members.every((m) => used.add(m)))
}

export const pairKey = (a: string, b: string) => (a < b ? a + '|' + b : b + '|' + a)

// Blok biconnected (Tarjan) dari graf sederhana: kabel ganda antara dua simpul = satu pasangan. Simpul tanpa id di `ids` diabaikan.
export function biconnected(ids: string[], edges: TEdge[]) {
  const pairEdges = new Map<string, string[]>()
  const adj = new Map<string, string[]>(ids.map((id) => [id, []]))
  for (const e of edges) {
    if (e.a === e.b || !adj.has(e.a) || !adj.has(e.b)) continue
    const k = pairKey(e.a, e.b)
    if (!pairEdges.has(k)) { pairEdges.set(k, []); adj.get(e.a)!.push(e.b); adj.get(e.b)!.push(e.a) }
    pairEdges.get(k)!.push(e.id)
  }
  adj.forEach((l) => l.sort())
  const disc = new Map<string, number>(), low = new Map<string, number>()
  let t = 0
  const stack: [string, string][] = []
  const blocks: [string, string][][] = []
  type Frame = { u: string; parent: string | null; i: number; pendingChild: string | null }
  for (const root of ids) {
    if (disc.has(root)) continue
    disc.set(root, ++t)
    low.set(root, t)
    const callStack: Frame[] = [{ u: root, parent: null, i: 0, pendingChild: null }]
    while (callStack.length) {
      const fr = callStack[callStack.length - 1]
      if (fr.pendingChild !== null) {
        const v = fr.pendingChild
        fr.pendingChild = null
        low.set(fr.u, Math.min(low.get(fr.u)!, low.get(v)!))
        if (low.get(v)! >= disc.get(fr.u)!) {
          const comp: [string, string][] = []
          let e: [string, string]
          do {
            e = stack.pop()!
            comp.push(e)
          } while (!(e[0] === fr.u && e[1] === v))
          blocks.push(comp)
        }
      }
      const nbs = adj.get(fr.u)!
      if (fr.i >= nbs.length) {
        callStack.pop()
        continue
      }
      const v = nbs[fr.i++]
      if (v === fr.parent) continue
      if (!disc.has(v)) {
        stack.push([fr.u, v])
        disc.set(v, ++t)
        low.set(v, t)
        fr.pendingChild = v
        callStack.push({ u: v, parent: fr.u, i: 0, pendingChild: null })
      } else if (disc.get(v)! < disc.get(fr.u)!) {
        stack.push([fr.u, v])
        low.set(fr.u, Math.min(low.get(fr.u)!, disc.get(v)!))
      }
    }
  }
  return { blocks, pairEdges, adj }
}

function ringsIn(nodes: TNode[], edges: TEdge[]): { id: string; members: string[]; edges: string[] }[] {
  const key = pairKey
  const { blocks, pairEdges } = biconnected(nodes.map((n) => n.id), edges)
  const cycles: string[][] = []
  for (const blk of blocks) {
    const vs = new Set(blk.flat())
    if (vs.size < 3 || blk.length !== vs.size) continue
    const nb = new Map<string, string[]>()
    for (const [a, b] of blk) { nb.set(a, [...(nb.get(a) ?? []), b]); nb.set(b, [...(nb.get(b) ?? []), a]) }
    const start = [...vs].sort()[0]
    const order = [start]
    let prev = start, cur = [...nb.get(start)!].sort()[0]
    while (cur !== start) { order.push(cur); const nx = nb.get(cur)!.find((x) => x !== prev)!; prev = cur; cur = nx }
    if (order.length === vs.size) cycles.push(order)
  }
  const used = new Set<string>()
  const out: { id: string; members: string[]; edges: string[] }[] = []
  for (const c of cycles.sort((a, b) => b.length - a.length || a[0].localeCompare(b[0]))) {
    if (c.some((m) => used.has(m))) continue
    c.forEach((m) => used.add(m))
    const es = c.flatMap((m, i) => pairEdges.get(key(m, c[(i + 1) % c.length])) ?? [])
    out.push({ id: 'ring:' + c[0], members: c, edges: es })
  }
  return out
}
