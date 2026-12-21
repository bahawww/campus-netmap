import { biconnected, findRings, pairKey, type TEdge, type TNode } from './rings'

// Deteksi pola topologi jaringan dari graf perangkat-kabel (fungsi murni, deterministik).
//  ring  : siklus sederhana ≥ 3 simpul (dari findRings: uplink router ke ring tidak menggagalkan deteksi)
//  mesh  : blok biconnected ≥ 4 simpul yang bukan siklus sederhana (full mesh bila semua pasangan tersambung)
//  star  : satu hub dengan ≥ 3 cabang ujung (simpul berderajat 1)
//  bus   : rantai (daisy chain) ≥ 4 perangkat jaringan (router/switch) berurutan, simpul tengahnya hanya punya 2 tetangga jaringan;
//          perangkat ujung (AP/server) yang menggantung di rantai dianggap "drop" dan tidak memutus rantai
//  tree  : komponen tanpa siklus dengan ≥ 2 hub (derajat ≥ 3) = star bertingkat / hierarki
//  p2p   : komponen berisi tepat dua perangkat
// Satu perangkat boleh masuk beberapa pola (mis. hub star yang juga anggota ring): itulah topologi hybrid.
export type PatternKind = 'ring' | 'mesh' | 'star' | 'bus' | 'tree' | 'p2p'
export interface Pattern { id: string; kind: PatternKind; members: string[]; edges: string[]; hub?: string; full?: boolean }
export interface Classification { patterns: Pattern[]; kinds: PatternKind[]; overall: string; isolated: string[] }

export const KIND_NAME: Record<PatternKind, string> = { ring: 'Ring', mesh: 'Mesh', star: 'Star', bus: 'Bus', tree: 'Tree', p2p: 'Point-to-point' }
const ORDER: PatternKind[] = ['ring', 'mesh', 'star', 'bus', 'tree', 'p2p']

export function classifyTopology(nodes: TNode[], edges: TEdge[]): Classification {
  const ids = [...nodes].map((n) => n.id).sort()
  const tier = new Map(nodes.map((n) => [n.id, n.tier]))
  const valid = edges.filter((e) => e.a !== e.b && tier.has(e.a) && tier.has(e.b)).sort((x, y) => x.id.localeCompare(y.id)) // urutan Yjs bisa beda antar klien
  const { blocks, pairEdges, adj } = biconnected(ids, valid)
  const deg = (id: string) => adj.get(id)!.length
  const es = (a: string, b: string) => pairEdges.get(pairKey(a, b)) ?? []
  const patterns: Pattern[] = []

  const pid = (kind: PatternKind, members: string[]) => `${kind}:${[...members].sort().join(',')}`

  // ---- ring & mesh
  const rings = findRings([...nodes].sort((x, y) => x.id.localeCompare(y.id)), valid)
  for (const r of rings) patterns.push({ id: pid('ring', r.members), kind: 'ring', members: r.members, edges: r.edges })
  const cyclic = new Set<string>()
  for (const blk of blocks) {
    const vs = [...new Set(blk.flat())].sort()
    if (vs.length < 3) continue
    vs.forEach((v) => cyclic.add(v))
    const set = new Set(vs)
    if (blk.length === vs.length) {
      // siklus sederhana = ring. findRings memisah router/non-router, jadi siklus yang memuat router belum tercatat: laporkan di sini
      if (!rings.some((r) => r.members.every((m) => set.has(m)))) patterns.push({ id: pid('ring', vs), kind: 'ring', members: vs, edges: blk.flatMap(([a, b]) => es(a, b)) })
      continue
    }
    if (vs.length < 4) continue
    const full = blk.length === (vs.length * (vs.length - 1)) / 2
    if (!full && rings.some((r) => r.members.every((m) => set.has(m)) && vs.every((m) => r.members.includes(m) || (tier.get(m) ?? 2) === 0))) continue // ring dengan uplink ganda: tetap disebut ring
    patterns.push({ id: pid('mesh', vs), kind: 'mesh', members: vs, edges: blk.flatMap(([a, b]) => es(a, b)), full })
  }

  // ---- star: hub dengan ≥ 3 ujung
  for (const h of ids) {
    const leaves = adj.get(h)!.filter((v) => deg(v) === 1)
    if (leaves.length >= 3) patterns.push({ id: pid('star', [h, ...leaves]), kind: 'star', hub: h, members: [h, ...leaves], edges: leaves.flatMap((v) => es(h, v)) })
  }

  // ---- bus: rantai perangkat jaringan (tier < 2 = router/switch/server; AP = ujung). Simpul tengah: 2 tetangga jaringan, bukan bagian siklus.
  const isNet = (id: string) => (tier.get(id) ?? 2) < 2
  const netNb = (id: string) => adj.get(id)!.filter(isNet)
  const mid = (id: string) => isNet(id) && !cyclic.has(id) && netNb(id).length === 2
  const seenMid = new Set<string>()
  for (const s of ids) {
    if (!mid(s) || seenMid.has(s)) continue
    // kumpulkan rangkaian simpul tengah yang bersambung, lalu tambah satu ujung di masing-masing sisi
    const run = [s]; seenMid.add(s)
    const grow = (front: boolean) => {
      for (;;) {
        const end = front ? run[0] : run[run.length - 1], prev = front ? run[1] : run[run.length - 2]
        const nx = netNb(end).find((v) => v !== prev && !run.includes(v))
        if (!nx) return
        if (mid(nx) && !seenMid.has(nx)) { seenMid.add(nx); if (front) run.unshift(nx); else run.push(nx) }
        else { if (front) run.unshift(nx); else run.push(nx); return }
      }
    }
    grow(false); grow(true)
    if (run.length < 4) continue
    const chain = run[0] <= run[run.length - 1] ? run : [...run].reverse()
    patterns.push({ id: pid('bus', chain), kind: 'bus', members: chain, edges: chain.slice(1).flatMap((v, i) => es(chain[i], v)) })
  }

  // ---- komponen: tree, p2p, terisolasi
  const isolated: string[] = []
  const seen = new Set<string>()
  for (const s of ids) {
    if (seen.has(s)) continue
    const comp: string[] = [], q = [s]
    seen.add(s)
    while (q.length) { const u = q.pop()!; comp.push(u); for (const v of adj.get(u)!) if (!seen.has(v)) { seen.add(v); q.push(v) } }
    comp.sort()
    if (comp.length === 1) { isolated.push(comp[0]); continue }
    const pairs = new Set(comp.flatMap((u) => adj.get(u)!.map((v) => pairKey(u, v)))).size
    if (comp.length === 2) { patterns.push({ id: pid('p2p', comp), kind: 'p2p', members: comp, edges: es(comp[0], comp[1]) }); continue }
    if (pairs === comp.length - 1 && comp.filter((u) => deg(u) >= 3).length >= 2) {
      patterns.push({ id: pid('tree', comp), kind: 'tree', members: comp, edges: [...new Set(comp.flatMap((u) => adj.get(u)!.flatMap((v) => es(u, v))))].sort() })
    }
  }

  patterns.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || b.members.length - a.members.length || a.id.localeCompare(b.id))
  const kinds = ORDER.filter((k) => patterns.some((p) => p.kind === k))
  // star yang seluruhnya berada di dalam tree adalah bagian tree (star bertingkat), bukan pola tambahan
  const inTree = new Set(patterns.filter((p) => p.kind === 'tree').flatMap((p) => p.members))
  const main = kinds.filter((k) => k !== 'p2p' && !(k === 'star' && patterns.filter((p) => p.kind === 'star').every((p) => inTree.has(p.hub!))))
  const overall = !main.length ? (kinds.length ? KIND_NAME.p2p : 'Belum ada kabel') : main.length === 1 ? KIND_NAME[main[0]] : `Hybrid (${main.map((k) => KIND_NAME[k]).join(' + ')})`
  return { patterns, kinds, overall, isolated }
}

// Kesehatan satu pola dari status perangkat: anggota UP tersambung lewat kabel pola itu?
// Anggota 'none' (tidak dipantau) tidak diketahui: bukan UP, bukan DOWN. Dianggap masih tersambung (tanpa bukti putus);
// tanpa satu pun anggota terpantau = 'unknown', tidak pernah 'ok'.
export type Health = 'ok' | 'degraded' | 'split' | 'down' | 'unknown'
export function patternHealth(p: Pattern, edges: TEdge[], statusOf: (id: string) => 'up' | 'down' | 'none'): { health: Health; detail: string } {
  const up = p.members.filter((m) => statusOf(m) === 'up')
  const downN = p.members.filter((m) => statusOf(m) === 'down').length
  const alive = p.members.filter((m) => statusOf(m) !== 'down')
  const noneN = alive.length - up.length
  if (!up.length && !downN) return { health: 'unknown', detail: '' }
  if (!downN) return { health: 'ok', detail: noneN ? `${noneN} tidak dipantau` : '' }
  if (!alive.length) return { health: 'down', detail: '' }
  const own = new Set(p.edges), upSet = new Set(alive)
  const adj = new Map(alive.map((m) => [m, [] as string[]]))
  for (const e of edges) if (own.has(e.id) && upSet.has(e.a) && upSet.has(e.b)) { adj.get(e.a)!.push(e.b); adj.get(e.b)!.push(e.a) }
  let parts = 0
  const seen = new Set<string>()
  for (const s of alive) {
    if (seen.has(s)) continue
    parts++
    const q = [s]; seen.add(s)
    while (q.length) for (const v of adj.get(q.pop()!)!) if (!seen.has(v)) { seen.add(v); q.push(v) }
  }
  return parts > 1 ? { health: 'split', detail: `${parts} bagian, ${downN} mati` } : { health: 'degraded', detail: `${downN} mati` }
}
