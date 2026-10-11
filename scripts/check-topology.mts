// Uji properti mesin tata letak topologi: jalankan dengan  npx tsx scripts/check-topology.mts
// Memeriksa pada ribuan jaringan acak (arah DOWN/RIGHT, dengan/tanpa gedung): semua simpul terposisi, tak ada tumpang tindih,
// bingkai gedung memuat isinya saja, setiap kabel punya rute ortogonal yang berujung di simpulnya dan tak menembus simpul lain,
// hasil sama untuk urutan masukan berbeda. Kasus tepi: kosong, tunggal, siklus, kabel ganda, kabel ke simpul hilang, grup tak dikenal.
import { layoutTopology, NODE_W, NODE_H, type TNode, type TEdge, type Layout } from '../src/topology/layout.ts'

// PRNG deterministik
let seed = 12345
const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32 }
const ri = (n: number) => Math.floor(rnd() * n)

function gen(nb: number, perB: number, rings = false) {
  const nodes: TNode[] = [], edges: TEdge[] = []
  const gs = Array.from({ length: nb }, (_, i) => 'B' + i)
  let id = 0
  const add = (tier: number, g: string, name?: string) => { const n = { id: 'n' + id++, name: name ?? `${['R', 'SW', 'AP', 'SRV'][tier]}-${id}`, tier, group: g }; nodes.push(n); return n }
  const link = (a: TNode, b: TNode) => { edges.push({ id: `e${edges.length}`, a: a.id, b: b.id }) }
  const routers: TNode[] = []
  const switches: TNode[] = []
  for (const g of gs) {
    if (rnd() < 0.5 || !routers.length) routers.push(add(0, g))
    const nsw = 1 + ri(3), sws: TNode[] = []
    for (let i = 0; i < nsw; i++) { const sw = add(1, g); sws.push(sw); switches.push(sw) }
    const uplink = routers[ri(routers.length)]
    for (const sw of sws) if (rnd() < 0.9) link(uplink, sw)
    for (let i = 1; i < sws.length; i++) if (rnd() < 0.4) link(sws[i - 1], sws[i]) // lateral
    for (let i = 0; i < ri(perB + 1); i++) { const ap = add(2, g); link(sws[ri(sws.length)], ap); if (rnd() < 0.1) link(sws[ri(sws.length)], ap) }
    if (rnd() < 0.4) { const sv = add(3, g); link(sws[0], sv) }
  }
  if (rings) { // ring: beberapa switch berurutan dalam satu/antar gedung, tersambung melingkar, masing-masing dengan AP
    for (let r = 0; r < 1 + ri(2); r++) {
      const k = 3 + ri(5), g = gs[ri(gs.length)], ring: TNode[] = []
      for (let i = 0; i < k; i++) ring.push(add(1, rnd() < 0.3 ? gs[ri(gs.length)] : g))
      ring.forEach((n, i) => link(n, ring[(i + 1) % k]))
      if (routers.length) link(routers[ri(routers.length)], ring[ri(k)])
      if (rnd() < 0.5 && routers.length) link(routers[ri(routers.length)], ring[ri(k)])
      for (const n of ring) for (let i = 0; i < ri(4); i++) link(n, add(2, n.group))
    }
  }
  // kabel backbone acak antar gedung + redundan
  for (let i = 0; i < nb; i++) { const a = switches[ri(switches.length)], b = switches[ri(switches.length)]; if (a !== b && rnd() < 0.7) link(a, b) }
  // simpul terisolasi + komponen kecil
  if (rnd() < 0.5) add(2, gs[0])
  return { nodes, edges, groups: gs.map((g) => ({ id: g, label: g })) }
}

const inter = (a: any, b: any) => a.x < b.x + b.w - 0.01 && b.x < a.x + a.w - 0.01 && a.y < b.y + b.h - 0.01 && b.y < a.y + a.h - 0.01
function check(L: Layout, nodes: TNode[], edges: TEdge[], dir: string): string[] {
  const bad: string[] = []
  const ids = new Set(nodes.map((n) => n.id))
  if (L.nodes.length !== nodes.length) bad.push(`nodes ${L.nodes.length}/${nodes.length}`)
  for (const n of L.nodes) { if (![n.x, n.y, n.w, n.h].every(Number.isFinite)) bad.push('nan ' + n.id); if (!ids.has(n.id)) bad.push('ghost ' + n.id) }
  for (let i = 0; i < L.nodes.length; i++) for (let j = i + 1; j < L.nodes.length; j++) if (inter(L.nodes[i], L.nodes[j])) bad.push(`overlap ${L.nodes[i].id}/${L.nodes[j].id}`)
  // semua node dalam bingkai gedungnya, dan tidak berada di bingkai gedung lain
  const grp = new Map(nodes.map((n) => [n.id, n.group]))
  for (const n of L.nodes) for (const g of L.groups) { const inside = n.x >= g.x - 0.01 && n.y >= g.y - 0.01 && n.x + n.w <= g.x + g.w + 0.01 && n.y + n.h <= g.y + g.h + 0.01; if (inside !== (g.id === 'g:' + grp.get(n.id)) && (inter(n, g) || inside)) bad.push(`group ${n.id} vs ${g.id}`) }
  for (let i = 0; i < L.groups.length; i++) for (let j = i + 1; j < L.groups.length; j++) if (inter(L.groups[i], L.groups[j])) bad.push(`group overlap ${L.groups[i].id}/${L.groups[j].id}`)
  // kabel
  const byEdge = new Map(L.edges.map((e) => [e.id, e]))
  const nb = new Map(L.nodes.map((n) => [n.id, n]))
  for (const e of edges) {
    const r = byEdge.get(e.id)
    if (!r) { bad.push('noroute ' + e.id); continue }
    const pts = r.points
    if (pts.length < 2) { bad.push('short ' + e.id); continue }
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i]
      if (Math.abs(a.x - b.x) > 0.01 && Math.abs(a.y - b.y) > 0.01) bad.push(`diag ${e.id}`)
      // segmen tidak boleh menembus interior simpul mana pun (kecuali simpul ujungnya sendiri di ujung segmen)
      const sx0 = Math.min(a.x, b.x), sx1 = Math.max(a.x, b.x), sy0 = Math.min(a.y, b.y), sy1 = Math.max(a.y, b.y)
      for (const n of L.nodes) {
        const eps = 0.5
        if (sx1 > n.x + eps && sx0 < n.x + n.w - eps && sy1 > n.y + eps && sy0 < n.y + n.h - eps) bad.push(`through ${e.id}->${n.id}`)
      }
    }
    // ujung ada di tepi simpul sumber/tujuan (kabel ke daun sisir: ujung akhir di tepi daun)
    const onEdge = (p: { x: number; y: number }, n: any) => p.x >= n.x - 0.6 && p.x <= n.x + n.w + 0.6 && p.y >= n.y - 0.6 && p.y <= n.y + n.h + 0.6
    const A = nb.get(e.a)!, B = nb.get(e.b)!
    const f = pts[0], l = pts[pts.length - 1]
    const ok = (onEdge(f, A) && onEdge(l, B)) || (onEdge(f, B) && onEdge(l, A))
    if (!ok) bad.push(`endpoints ${e.id}`)
  }
  // ring: anggota satu baris & berurutan; bingkai hanya memuat anggotanya dan berada di dalam bingkai gedung
  for (const r of L.rings) {
    const ms = r.members.map((m) => nb.get(m)!)
    const key = dir === 'DOWN' ? 'y' : 'x', along = dir === 'DOWN' ? 'x' : 'y'
    if (new Set(ms.map((m: any) => Math.round(m[key]))).size !== 1) bad.push('ring beda baris ' + r.id)
    if (r.frame) {
      const xs = ms.map((m: any) => m[along])
      if (!(xs.every((v: number, i: number) => i === 0 || v > xs[i - 1]) || xs.every((v: number, i: number) => i === 0 || v < xs[i - 1]))) bad.push('ring tak berurutan ' + r.id)
      for (const n of L.nodes) if (!r.members.includes(n.id) && inter(n, r.frame)) bad.push('ring frame ' + r.id + ' memotong ' + n.id)
      for (const c of L.clusters) if (inter(c, r.frame)) bad.push('ring frame ' + r.id + ' memotong sisir')
      const g = L.groups.find((q: any) => nodes.find((n) => n.id === r.members[0])?.group && q.id === 'g:' + nodes.find((n) => n.id === r.members[0])!.group)
      if (g && !(r.frame.x >= g.x - 0.01 && r.frame.y >= g.y - 0.01 && r.frame.x + r.frame.w <= g.x + g.w + 0.01 && r.frame.y + r.frame.h <= g.y + g.h + 0.01)) bad.push('ring frame keluar bingkai gedung ' + r.id)
    }
  }
  return [...new Set(bad)]
}

let total = 0, fails = 0, worst = ''
for (let t = 0; t < 300; t++) {
  const nb = 1 + ri(6), perB = 1 + ri(12)
  const { nodes, edges, groups } = gen(nb, perB, t % 2 === 0)
  for (const dir of ['DOWN', 'RIGHT'] as const) for (const grouped of [true, false]) {
    const L = layoutTopology(nodes, edges, groups, { direction: dir, grouped })
    const bad = check(L, nodes, edges, dir)
    total++
    if (bad.length) { fails++; if (!worst || bad.length > worst.split('\n').length) worst = `case ${t} ${dir} grouped=${grouped} n=${nodes.length} e=${edges.length}\n` + bad.slice(0, 6).join('\n') }
  }
}
console.log(`runs=${total} failing=${fails}`)
if (worst) console.log(worst)
if (fails) process.exitCode = 1
// kepekaan uji: rusak satu rute / satu simpul lalu pastikan terdeteksi
{
  seed = 777
  const { nodes, edges, groups } = gen(4, 10)
  const L = layoutTopology(nodes, edges, groups, { direction: 'DOWN', grouped: true })
  const L2: Layout = JSON.parse(JSON.stringify(L)); L2.edges[0].points[0].x += 500
  const L3: Layout = JSON.parse(JSON.stringify(L)); L3.nodes[1].x = L3.nodes[0].x; L3.nodes[1].y = L3.nodes[0].y
  if (!check(L2, nodes, edges, 'DOWN').length || !check(L3, nodes, edges, 'DOWN').length) { console.log('UJI TIDAK PEKA: kerusakan sengaja tidak terdeteksi'); process.exitCode = 1 }
}
{
  const N = (id: string, tier = 1, group?: string): TNode => ({ id, name: id, tier, group })
  const E = (id: string, a: string, b: string): TEdge => ({ id, a, b })
  const cases: [string, TNode[], TEdge[]][] = [
    ['empty', [], []],
    ['single', [N('a')], []],
    ['two isolated', [N('a'), N('b')], []],
    ['cycle', [N('a', 0), N('b'), N('c')], [E('1', 'a', 'b'), E('2', 'b', 'c'), E('3', 'c', 'a')]],
    ['parallel edges', [N('a', 0), N('b')], [E('1', 'a', 'b'), E('2', 'a', 'b'), E('3', 'b', 'a')]],
    ['self loop + missing node', [N('a', 0), N('b')], [E('1', 'a', 'a'), E('2', 'a', 'zzz'), E('3', 'a', 'b')]],
    ['dup ids', [N('a', 0), N('b')], [E('1', 'a', 'b'), E('1', 'b', 'a')]],
    ['no router', [N('a'), N('b'), N('c'), N('d', 2), N('e', 2), N('f', 2)], [E('1', 'a', 'b'), E('2', 'b', 'c'), E('3', 'c', 'd'), E('4', 'c', 'e'), E('5', 'c', 'f')]],
    ['star 30 leaves', [N('hub', 0), ...Array.from({ length: 30 }, (_, i) => N('l' + i, 2))], Array.from({ length: 30 }, (_, i) => E('e' + i, 'hub', 'l' + i))],
    ['unknown group', [N('a', 0, 'X'), N('b', 1, 'nope')], [E('1', 'a', 'b')]],
  ]
  for (const [name, ns, es] of cases) for (const dir of ['DOWN', 'RIGHT'] as const) for (const grouped of [true, false]) {
    try {
      const L = layoutTopology(ns, es, [{ id: 'X', label: 'X' }], { direction: dir, grouped })
      const valid = new Set(ns.map((n) => n.id)), seen = new Set<string>()
      const goodEdges = es.filter((e) => valid.has(e.a) && valid.has(e.b) && e.a !== e.b && !seen.has(e.id) && seen.add(e.id))
      const bad = check(L, ns, goodEdges, dir)
      if (bad.length) console.log('EDGE-CASE FAIL', name, dir, grouped, bad.slice(0, 4))
    } catch (e) { console.log('EDGE-CASE THROW', name, dir, grouped, String(e)) }
  }
  console.log('edge cases done')
}
{
  seed = 4242
  let worstMs = 0, fail = 0, runs = 0, det = true
  for (let t = 0; t < 25; t++) {
    const { nodes, edges, groups } = gen(10 + ri(10), 20, t % 2 === 0)
    for (const dir of ['DOWN', 'RIGHT'] as const) {
      const t0 = Date.now()
      const L = layoutTopology(nodes, edges, groups, { direction: dir, grouped: true })
      worstMs = Math.max(worstMs, Date.now() - t0)
      const bad = check(L, nodes, edges, dir); runs++
      if (bad.length) { fail++; console.log('BIG FAIL', t, dir, nodes.length, bad.slice(0, 3)) }
      if (JSON.stringify(layoutTopology([...nodes].reverse(), [...edges].reverse(), groups, { direction: dir, grouped: true })) !== JSON.stringify(L)) det = false
    }
  }
  console.log(`big runs=${runs} fail=${fail} worstMs=${worstMs} deterministicUnderInputShuffle=${det}`)
  if (fail || !det) process.exitCode = 1
}
