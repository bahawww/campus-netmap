// Mesin tata letak topologi (tanpa library; deterministik).
//
//  1. Kedalaman: akar tiap komponen = router (kalau tak ada: simpul berderajat tertinggi); kedalaman = jarak hop dari akar.
//     Semua simpul sekedalaman berada di BARIS yang sama di seluruh diagram (core → distribusi → akses).
//  2. Jalur (lane) = satu gedung. Urutan jalur kiri→kanan meminimalkan total jarak kabel antar-gedung (backbone).
//  3. Di dalam jalur: pohon rapi (tidy tree). Induk = tetangga satu tingkat di atasnya; induk berada di tengah anak-anaknya.
//     Anak diurutkan menurut arah kabel luarnya (yang terhubung ke gedung kiri → kiri) agar backbone tak saling silang.
//  3b. Ring (siklus sederhana ≥ 3 simpul) dikontraksi saat menghitung kedalaman: semua anggota satu baris, berurutan sesuai cincin,
//      kabel penutup cincin dirutekan di celah bawah baris; bingkai ring digambar bila anggotanya berdampingan.
//  4. Daun sejenis (≥ 3 perangkat berderajat 1 di bawah satu induk) dikelompokkan jadi "sisir": dua kolom + tulang punggung tengah.
//  5. Kabel dirutekan ortogonal lewat jalur-jalur (track) di celah antar baris (kabel hanya menghubungkan baris sama / bersebelahan).
//     Jalur diberi nomor dengan penjadwalan interval, jadi kabel tak saling menumpuk.
//  Semua dihitung dalam koordinat abstrak (cross, layer) lalu dipetakan ke (x, y): DOWN → (cross, layer), RIGHT → (layer, cross).

export interface TNode { id: string; name: string; tier: number; group?: string }
export interface TEdge { id: string; a: string; b: string }
export interface TGroup { id: string; label: string }
export interface Opts { direction: 'DOWN' | 'RIGHT'; grouped: boolean }

export interface Box { id: string; x: number; y: number; w: number; h: number; parent?: string }
export interface Route { id: string; points: { x: number; y: number }[] }
export interface Ring { id: string; members: string[]; edges: string[]; frame?: Box } // members berurutan mengelilingi cincin
export interface Layout { nodes: Box[]; groups: Box[]; clusters: Box[]; rings: Ring[]; edges: Route[]; depth: Record<string, number> }

export const NODE_W = 196
export const NODE_H = 76

const GAP = 32 // jarak antar simpul bersaudara (cross)
const LANE_GAP = 72 // jarak antar jalur
const SPINE = 34 // lebar tulang punggung sisir
const COMB_PAD = 14
const COMB_TOP = 28
const COMB_ROW_GAP = 12
const COMB_PAIR_GAP = 20
const COMB_ROWS = 4 // baris maksimum per pasang kolom
const TRACK = 10 // jarak antar jalur kabel
const GAP_MIN = 56 // tinggi minimum celah antar baris
const FRAME_TOP = 40, FRAME_PAD = 16
const PORT_STEP = 14

// ---------------------------------------------------------------- kedalaman

export function computeDepth(nodes: TNode[], edges: TEdge[], rep?: Map<string, string>): Record<string, number> {
  const R = (id: string) => rep?.get(id) ?? id
  // simpul wakil: anggota ring bergabung jadi satu (tier & nama terkecil)
  const reps = new Map<string, TNode>()
  for (const n of nodes) {
    const r = R(n.id), cur = reps.get(r)
    if (!cur) reps.set(r, { id: r, name: n.name, tier: n.tier })
    else { cur.tier = Math.min(cur.tier, n.tier); if (n.name.localeCompare(cur.name) < 0) cur.name = n.name }
  }
  const adj = new Map<string, string[]>([...reps.keys()].map((k) => [k, []]))
  for (const e of edges) { const a = R(e.a), b = R(e.b); if (a !== b) { adj.get(a)?.push(b); adj.get(b)?.push(a) } }
  const deg = (id: string) => new Set(adj.get(id)!).size // kabel ganda = satu tetangga (sama dengan classify)
  const rank = (a: TNode, b: TNode) => a.tier - b.tier || deg(b.id) - deg(a.id) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id)
  const rd: Record<string, number> = {}
  const seen = new Set<string>()
  for (const start of [...reps.values()].sort(rank)) {
    if (seen.has(start.id)) continue
    const comp: TNode[] = []
    const stack = [start.id]
    seen.add(start.id)
    while (stack.length) { const id = stack.pop()!; comp.push(reps.get(id)!); for (const n of adj.get(id)!) if (!seen.has(n)) { seen.add(n); stack.push(n) } }
    const routers = comp.filter((n) => n.tier === 0)
    const roots = routers.length ? routers : [[...comp].sort((a, b) => deg(b.id) - deg(a.id) || rank(a, b))[0]]
    const q = roots.map((r) => r.id)
    q.forEach((id) => { rd[id] = 0 })
    for (let i = 0; i < q.length; i++) for (const n of adj.get(q[i])!) if (rd[n] === undefined) { rd[n] = rd[q[i]] + 1; q.push(n) }
  }
  const depth: Record<string, number> = {}
  for (const n of nodes) depth[n.id] = rd[R(n.id)]
  return depth
}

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
  const dfs = (u: string, parent: string | null) => {
    disc.set(u, ++t); low.set(u, t)
    for (const v of adj.get(u)!) {
      if (v === parent) continue
      if (!disc.has(v)) {
        stack.push([u, v]); dfs(v, u)
        low.set(u, Math.min(low.get(u)!, low.get(v)!))
        if (low.get(v)! >= disc.get(u)!) { const comp: [string, string][] = []; let e: [string, string]; do { e = stack.pop()!; comp.push(e) } while (!(e[0] === u && e[1] === v)); blocks.push(comp) }
      } else if (disc.get(v)! < disc.get(u)!) { stack.push([u, v]); low.set(u, Math.min(low.get(u)!, disc.get(v)!)) }
    }
  }
  for (const id of ids) if (!disc.has(id)) dfs(id, null)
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

// ---------------------------------------------------------------- struktur

interface Item {
  id: string // id simpul, atau `c:<induk>` untuk sisir
  kind: 'node' | 'comb'
  depth: number
  lane: number
  cd: number // ukuran sepanjang cross
  ld: number // ukuran sepanjang layer
  members: TNode[] // isi sisir (terurut)
  parent?: Item
  kids: Item[]
  span: number // lebar subpohon
  rel: number // posisi cross relatif awal jalur (tengah)
  c: number // cross absolut (tengah)
  l: number // layer absolut (awal)
}
interface Pt { c: number; l: number }

const sideDims = (dir: Opts['direction']) => (dir === 'DOWN' ? { cd: NODE_W, ld: NODE_H } : { cd: NODE_H, ld: NODE_W })

export function layoutTopology(nodesIn: TNode[], edgesIn: TEdge[], groupsIn: TGroup[], opts: Opts): Layout {
  // urutan masukan tidak boleh memengaruhi hasil (urutan iterasi Yjs bisa beda antar klien): urutkan dulu
  const nodes = [...nodesIn].sort((a, b) => a.id.localeCompare(b.id))
  const edges = [...edgesIn].sort((a, b) => a.id.localeCompare(b.id))
  const groups = [...groupsIn].sort((a, b) => a.label.localeCompare(b.label) || a.id.localeCompare(b.id))
  const ids = new Set(nodes.map((n) => n.id))
  const seenE = new Set<string>()
  const es = edges.filter((e) => ids.has(e.a) && ids.has(e.b) && e.a !== e.b && !seenE.has(e.id) && seenE.add(e.id))
  const ringsFound = findRings(nodes, es)
  const ringOf = new Map<string, { ring: (typeof ringsFound)[number]; pos: number }>()
  const ringRep = new Map<string, string>()
  for (const r of ringsFound) r.members.forEach((m, pos) => { ringOf.set(m, { ring: r, pos }); ringRep.set(m, r.id) })
  const depth = computeDepth(nodes, es, ringRep)
  if (!nodes.length) return { nodes: [], groups: [], clusters: [], rings: [], edges: [], depth }

  const { cd: NC, ld: NL } = sideDims(opts.direction)
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const adj = new Map<string, TEdge[]>(nodes.map((n) => [n.id, []]))
  es.forEach((e) => { adj.get(e.a)!.push(e); adj.get(e.b)!.push(e) })
  const other = (e: TEdge, id: string) => (e.a === id ? e.b : e.a)
  const deg = (id: string) => new Set(adj.get(id)!.map((e) => other(e, id))).size // kabel ganda = satu tetangga (sama dengan classify)

  // ---- jalur (lane)
  const grouped = opts.grouped && groups.length > 0
  const laneKeys: string[] = grouped ? [...groups.map((g) => g.id)] : ['*']
  const laneOf = (n: TNode) => { if (!grouped) return 0; const i = laneKeys.indexOf(n.group ?? ''); if (i >= 0) return i; if (!laneKeys.includes('')) laneKeys.push(''); return laneKeys.indexOf('') }
  const laneIdx = new Map(nodes.map((n) => [n.id, laneOf(n)]))
  const usedLanes = [...new Set(laneIdx.values())]

  // urutan jalur: total jarak berbobot kabel antar-jalur minimum (permutasi bila ≤ 7, selain itu penyisipan rakus)
  const w = new Map<string, number>()
  for (const e of es) { const a = laneIdx.get(e.a)!, b = laneIdx.get(e.b)!; if (a !== b) w.set(a < b ? `${a},${b}` : `${b},${a}`, (w.get(a < b ? `${a},${b}` : `${b},${a}`) ?? 0) + 1) }
  const cost = (order: number[]) => { const pos = new Map(order.map((l, i) => [l, i])); let s = 0; w.forEach((v, k) => { const [a, b] = k.split(',').map(Number); s += v * Math.abs(pos.get(a)! - pos.get(b)!) }); return s }
  const lanesOrder = orderLanes(usedLanes, cost, (l) => laneKeys[l])
  const lanePos = new Map(lanesOrder.map((l, i) => [l, i]))

  // ---- item: simpul biasa + sisir
  const items = new Map<string, Item>()
  const mk = (id: string, kind: Item['kind'], d: number, lane: number, cd: number, ld: number, members: TNode[] = []): Item => ({ id, kind, depth: d, lane, cd, ld, members, kids: [], span: 0, rel: 0, c: 0, l: 0 })
  const ringParent = new Map<string, string | undefined>() // induk bersama semua anggota satu ring
  for (const r of ringsFound) {
    const mem = new Set(r.members)
    const d = depth[r.members[0]]
    const cands = d === 0 ? [] : r.members.flatMap((m) => adj.get(m)!.map((e) => other(e, m))).filter((o) => !mem.has(o) && depth[o] === d - 1)
    const lanes = new Map<number, number>()
    r.members.forEach((m) => lanes.set(laneIdx.get(m)!, (lanes.get(laneIdx.get(m)!) ?? 0) + 1))
    const mainLane = [...lanes].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0][0]
    const pool = cands.filter((o) => laneIdx.get(o) === mainLane)
    ringParent.set(r.id, [...(pool.length ? pool : cands)].sort((a, b) => deg(b) - deg(a) || a.localeCompare(b))[0])
  }
  const treeParentId = (n: TNode): string | undefined => {
    if (depth[n.id] === 0) return undefined
    const ro = ringOf.get(n.id)
    if (ro) return ringParent.get(ro.ring.id)
    const cands = adj.get(n.id)!.map((e) => other(e, n.id)).filter((o) => depth[o] === depth[n.id] - 1)
    if (!cands.length) return undefined
    const sameLane = cands.filter((o) => laneIdx.get(o) === laneIdx.get(n.id))
    const pool = sameLane.length ? sameLane : cands
    return [...pool].sort((a, b) => deg(b) - deg(a) || a.localeCompare(b))[0]
  }
  // daun sisir: derajat 1, induk sekedalaman−1 di jalur yang sama, bukan akar
  const leavesOf = new Map<string, TNode[]>()
  for (const n of nodes) {
    if (deg(n.id) !== 1 || depth[n.id] === 0) continue
    const p = other(adj.get(n.id)![0], n.id)
    if (depth[p] !== depth[n.id] - 1 || laneIdx.get(p) !== laneIdx.get(n.id)) continue
    leavesOf.set(p, [...(leavesOf.get(p) ?? []), n])
  }
  const combLeaf = new Set<string>()
  const combDims = (n: number) => {
    const pairs = Math.max(1, Math.ceil(n / (2 * COMB_ROWS)))
    const rows = Math.ceil(n / (2 * pairs))
    return { pairs, rows, cd: pairs * (2 * NC + SPINE) + (pairs - 1) * COMB_PAIR_GAP + 2 * COMB_PAD, ld: COMB_TOP + rows * NL + (rows - 1) * COMB_ROW_GAP + COMB_PAD }
  }
  for (const [p, ls] of leavesOf) {
    if (ls.length < 3) continue
    const sorted = [...ls].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
    const dm = combDims(sorted.length)
    sorted.forEach((l) => combLeaf.add(l.id))
    items.set(`c:${p}`, mk(`c:${p}`, 'comb', depth[p] + 1, laneIdx.get(p)!, dm.cd, dm.ld, sorted))
  }
  for (const n of nodes) if (!combLeaf.has(n.id)) items.set(n.id, mk(n.id, 'node', depth[n.id], laneIdx.get(n.id)!, NC, NL))
  // induk pohon
  const itemOfNode = (id: string) => (combLeaf.has(id) ? items.get(`c:${other(adj.get(id)![0], id)}`)! : items.get(id)!)
  for (const it of items.values()) {
    const pid = it.kind === 'comb' ? it.id.slice(2) : treeParentId(byId.get(it.id)!)
    const par = pid ? items.get(pid) : undefined
    if (par && par.lane === it.lane) { it.parent = par; par.kids.push(it) }
  }

  // ---- tarikan arah (kabel luar jalur) untuk urutan anak
  const pullIds = (it: Item): string[] => {
    if (it.kind === 'comb') return []
    const ro = ringOf.get(it.id)
    const owners = ro ? ro.ring.members : [it.id] // satu ring = satu tarikan (anggotanya harus tetap berdampingan)
    return owners.flatMap((id) => { const x = items.get(id); return x ? [id, ...x.kids.flatMap((k) => (k.kind === 'node' ? [k.id] : []))] : [id] })
  }
  const pull = (it: Item) => {
    const ids2 = pullIds(it)
    let s = 0, k = 0
    for (const id of ids2) for (const e of adj.get(id) ?? []) { const o = other(e, id), ol = laneIdx.get(o)!; if (ol !== it.lane) { s += Math.sign(lanePos.get(ol)! - lanePos.get(it.lane)!); k++ } }
    return k ? s / k : 0
  }
  const nameOf = (it: Item) => (it.kind === 'comb' ? '~~~comb' : ringOf.has(it.id) ? byId.get(ringOf.get(it.id)!.ring.members[0])!.name : byId.get(it.id)!.name)
  const ringKey = (it: Item) => ringOf.get(it.id)?.ring.id ?? ''
  const cmp = (a: Item, b: Item) => {
    const d = pull(a) - pull(b)
    if (d) return d
    const k = nameOf(a).localeCompare(nameOf(b)) || ringKey(a).localeCompare(ringKey(b))
    if (k) return k
    const ra = ringOf.get(a.id), rb = ringOf.get(b.id)
    return ra && rb ? ra.pos - rb.pos : a.id.localeCompare(b.id) // anggota ring: urutan cincin
  }

  // ---- pohon rapi per jalur (cross relatif)
  const laneItems = new Map<number, Item[]>(lanesOrder.map((l) => [l, []]))
  items.forEach((it) => laneItems.get(it.lane)!.push(it))
  const spanOf = (it: Item): number => {
    it.kids.sort(cmp)
    const ks = it.kids.reduce((s, k) => s + spanOf(k), 0) + GAP * Math.max(0, it.kids.length - 1)
    it.span = Math.max(it.cd, ks)
    return it.span
  }
  const place = (it: Item, x0: number) => {
    it.rel = x0 + it.span / 2
    const ks = it.kids.reduce((s, k) => s + k.span, 0) + GAP * Math.max(0, it.kids.length - 1)
    let x = x0 + (it.span - ks) / 2
    for (const k of it.kids) { place(k, x); x += k.span + GAP }
  }
  const laneWidth = new Map<number, number>()
  for (const l of lanesOrder) {
    const roots = laneItems.get(l)!.filter((it) => !it.parent).sort((a, b) => a.depth - b.depth || cmp(a, b))
    let x = 0
    for (const r of roots) { spanOf(r); place(r, x); x += r.span + GAP }
    laneWidth.set(l, Math.max(0, x - GAP))
  }

  // ---- klasifikasi kabel + koridor
  type Kind = 'tree' | 'lateral' | 'down'
  interface Plan { e: TEdge; kind: Kind; u: Item; v: Item; leaf?: TNode }
  const plans: Plan[] = []
  const treeEdgeUsed = new Set<string>()
  for (const it of items.values()) { // satu kabel tree per item (item → induk), pilih kabel terurut
    if (!it.parent) continue
    if (it.kind === 'comb') continue
    const es2 = adj.get(it.id)!.filter((e) => other(e, it.id) === it.parent!.id).sort((a, b) => a.id.localeCompare(b.id))
    if (es2.length) treeEdgeUsed.add(es2[0].id)
  }
  const stat = (e: TEdge): Plan | null => {
    const ia = itemOfNode(e.a), ib = itemOfNode(e.b)
    const leafEnd = combLeaf.has(e.a) ? byId.get(e.a) : combLeaf.has(e.b) ? byId.get(e.b) : undefined
    if (leafEnd) { const comb = itemOfNode(leafEnd.id); return { e, kind: 'tree', u: comb.parent!, v: comb, leaf: leafEnd } }
    const [lo, hi] = ia.depth <= ib.depth ? [ia, ib] : [ib, ia]
    if (treeEdgeUsed.has(e.id) && hi.parent === lo) return { e, kind: 'tree', u: lo, v: hi }
    if (lo.depth === hi.depth) { const [l, r] = ia.lane !== ib.lane ? (lanePos.get(ia.lane)! <= lanePos.get(ib.lane)! ? [ia, ib] : [ib, ia]) : (ia.rel <= ib.rel ? [ia, ib] : [ib, ia]); return { e, kind: 'lateral', u: l, v: r } }
    return { e, kind: 'down', u: lo, v: hi }
  }
  for (const e of es) { const p = stat(e); if (p) plans.push(p) }
  // Catatan: kedalaman = jarak hop, jadi kabel hanya menghubungkan baris yang sama atau bersebelahan (tak ada kabel yang melompati baris).

  // ---- posisi cross absolut jalur
  const laneBox = new Map<number, { x0: number; x1: number; left: number }>()
  let cursor = 0
  for (const l of lanesOrder) {
    // judul bingkai ada di tepi atas: pada DOWN itu sisi awal layer, pada RIGHT itu sisi awal cross
    const padStart = grouped ? (opts.direction === 'RIGHT' ? FRAME_TOP : FRAME_PAD) : 0, padEnd = grouped ? FRAME_PAD : 0
    const x0 = cursor
    const x1 = x0 + padStart + laneWidth.get(l)! + padEnd
    laneBox.set(l, { x0, x1, left: x0 + padStart })
    cursor = x1 + LANE_GAP
  }
  for (const it of items.values()) it.c = laneBox.get(it.lane)!.left + it.rel

  // ---- baris & celah: tentukan jalur kabel (track) per celah
  const maxDepth = Math.max(...[...items.values()].map((i) => i.depth))
  // porta: tiap simpul punya slot offset di sisi atas/bawah untuk kabel non-tree
  const portCount = new Map<string, number>()
  const portOff = (id: string, side: 'T' | 'B') => {
    const k = `${id}${side}`
    const n = portCount.get(k) ?? 0
    portCount.set(k, n + 1)
    if (n === 0) return 0
    const m = Math.ceil(n / 2) * PORT_STEP * (n % 2 ? 1 : -1)
    return Math.max(-NC / 2 + 12, Math.min(NC / 2 - 12, m))
  }
  const latSlot = new Map<string, number>()
  interface Part { plan: Plan; gap: number; a: number; b: number; key: string }
  const parts: Part[] = []
  const treeBus = new Map<string, Part>() // satu bus per induk (anak-anaknya berbagi)
  interface Prepared { plan: Plan; xu: number; xv: number; yu?: number }
  const prepared: Prepared[] = []
  const rowCenter = (it: Item) => it.c
  for (const p of plans) {
    const xu = p.kind === 'tree' ? rowCenter(p.u) : rowCenter(p.u) + (p.kind === 'lateral' ? 0 : portOff(p.u.id, 'B'))
    const xv = p.kind === 'tree' ? rowCenter(p.v) : rowCenter(p.v) + (p.kind === 'lateral' ? 0 : portOff(p.v.id, 'T'))
    prepared.push({ plan: p, xu, xv })
  }
  // lateral bersebelahan dalam satu baris → garis lurus; selain itu lewat celah di bawah baris
  const rowSorted = new Map<number, Item[]>()
  items.forEach((it) => rowSorted.set(it.depth, [...(rowSorted.get(it.depth) ?? []), it]))
  rowSorted.forEach((arr) => arr.sort((a, b) => a.c - b.c))
  const adjacentInRow = (a: Item, b: Item) => { const r = rowSorted.get(a.depth)!; const i = r.indexOf(a), j = r.indexOf(b); return Math.abs(i - j) === 1 }
  const straightLateral = new Set<string>()
  for (const q of prepared) {
    const p = q.plan
    if (p.kind === 'lateral' && adjacentInRow(p.u, p.v) && p.u.kind === 'node' && p.v.kind === 'node') { straightLateral.add(p.e.id); continue }
    if (p.kind === 'lateral') {
      const xu = rowCenter(p.u) + portOff(p.u.id, 'B'), xv = rowCenter(p.v) + portOff(p.v.id, 'B')
      q.xu = xu; q.xv = xv
      parts.push({ plan: p, gap: p.u.depth, a: Math.min(xu, xv), b: Math.max(xu, xv), key: p.e.id })
    } else if (p.kind === 'tree') {
      const key = `bus:${p.u.id}`
      const ex = treeBus.get(key)
      const lo = Math.min(q.xu, q.xv), hi = Math.max(q.xu, q.xv)
      if (ex) { ex.a = Math.min(ex.a, lo); ex.b = Math.max(ex.b, hi) } else { const part = { plan: p, gap: p.u.depth, a: lo, b: hi, key }; treeBus.set(key, part); parts.push(part) }
    } else {
      parts.push({ plan: p, gap: p.u.depth, a: Math.min(q.xu, q.xv), b: Math.max(q.xu, q.xv), key: p.e.id })
    }
  }
  // penjadwalan interval: nomor jalur terkecil yang bebas
  const trackOf = new Map<string, number>()
  const gapTracks = new Map<number, number>()
  for (let g = 0; g <= maxDepth; g++) {
    const here = parts.filter((p) => p.gap === g).sort((a, b) => a.a - b.a || b.b - a.b || a.key.localeCompare(b.key))
    const tracks: { a: number; b: number }[][] = []
    for (const part of here) {
      let t = tracks.findIndex((list) => list.every((s) => part.b + 6 < s.a || part.a - 6 > s.b))
      if (t < 0) { tracks.push([]); t = tracks.length - 1 }
      tracks[t].push({ a: part.a, b: part.b })
      trackOf.set(`${g}|${part.key}`, t)
    }
    gapTracks.set(g, tracks.length)
  }
  // ---- posisi layer (y): tinggi baris = item tertinggi; tinggi celah mengikuti jumlah jalur
  const rowH = new Map<number, number>()
  items.forEach((it) => rowH.set(it.depth, Math.max(rowH.get(it.depth) ?? 0, it.ld)))
  const gapH = (g: number) => Math.max(GAP_MIN, 2 * 22 + TRACK * Math.max(0, (gapTracks.get(g) ?? 0) - 1))
  const rowTop = new Map<number, number>()
  const layerPadStart = grouped ? (opts.direction === 'DOWN' ? FRAME_TOP : FRAME_PAD) : 0
  let y = layerPadStart
  for (let d = 0; d <= maxDepth; d++) { rowTop.set(d, y); y += (rowH.get(d) ?? 0) + gapH(d) }
  items.forEach((it) => { it.l = rowTop.get(it.depth)! })
  const gapY = (g: number, t: number) => rowTop.get(g)! + (rowH.get(g) ?? 0) + 22 + t * TRACK
  const bottomOf = (it: Item) => it.l + it.ld
  const topOf = (it: Item) => it.l

  // ---- keluaran kotak
  const toXY = (p: Pt) => (opts.direction === 'DOWN' ? { x: p.c, y: p.l } : { x: p.l, y: p.c })
  const nodesOut: Box[] = [], clustersOut: Box[] = []
  const leafPos = new Map<string, { c: number; l: number }>()
  const combGeom = new Map<string, { pairs: number; rows: number; top: number; left: number; spineX: number[]; busY: number }>()
  for (const it of items.values()) {
    if (it.kind === 'node') { nodesOut.push(box(it.id, it.c - it.cd / 2, it.l, it.cd, it.ld)); continue }
    const dm = combDims(it.members.length), left = it.c - dm.cd / 2
    clustersOut.push(box(it.id, left, it.l, dm.cd, dm.ld))
    const spineX: number[] = []
    it.members.forEach((m, i) => {
      const pair = Math.floor(i / (2 * dm.rows)), j = i % (2 * dm.rows), row = Math.floor(j / 2), col = j % 2
      const px = left + COMB_PAD + pair * (2 * NC + SPINE + COMB_PAIR_GAP)
      if (row === 0 && col === 0) spineX[pair] = px + NC + SPINE / 2
      const cx = px + (col === 0 ? NC / 2 : NC + SPINE + NC / 2)
      const ly = it.l + COMB_TOP + row * (NL + COMB_ROW_GAP)
      leafPos.set(m.id, { c: cx, l: ly })
      nodesOut.push({ ...box(m.id, cx - NC / 2, ly, NC, NL), parent: it.id })
    })
    combGeom.set(it.id, { pairs: dm.pairs, rows: dm.rows, top: it.l, left, spineX, busY: it.l + 14 })
  }
  function box(id: string, c: number, l: number, cd: number, ld: number): Box {
    return opts.direction === 'DOWN' ? { id, x: c, y: l, w: cd, h: ld } : { id, x: l, y: c, w: ld, h: cd }
  }

  // ---- rute kabel
  const edgesOut: Route[] = []
  const absRoutes = new Map<string, Pt[]>()
  const q2 = new Map(prepared.map((q) => [q.plan.e.id, q]))
  const trunkOf = (p: Plan, q: Prepared): Pt[] => {
    const t = trackOf.get(`${p.u.depth}|bus:${p.u.id}`) ?? 0
    const yb = gapY(p.u.depth, t)
    const pts: Pt[] = [{ c: q.xu, l: bottomOf(p.u) }]
    if (Math.abs(q.xu - q.xv) > 0.5) pts.push({ c: q.xu, l: yb }, { c: q.xv, l: yb })
    pts.push({ c: q.xv, l: topOf(p.v) })
    return dedupe(pts)
  }
  for (const p of plans) {
    const q = q2.get(p.e.id)!
    let pts: Pt[]
    if (p.kind === 'tree') {
      pts = trunkOf(p, q)
      if (p.leaf) {
        const comb = p.v, g = combGeom.get(comb.id)!, lp = leafPos.get(p.leaf.id)!
        const idx = comb.members.findIndex((m) => m.id === p.leaf!.id)
        const dm = combDims(comb.members.length), pair = Math.floor(idx / (2 * dm.rows)), col = (idx % (2 * dm.rows)) % 2
        const sx = g.spineX[pair], my = lp.l + NL / 2
        const sideX = col === 0 ? lp.c + NC / 2 : lp.c - NC / 2
        pts = dedupe([...pts, { c: q.xv, l: g.busY }, { c: sx, l: g.busY }, { c: sx, l: my }, { c: sideX, l: my }])
      }
    } else if (p.kind === 'lateral') {
      if (straightLateral.has(p.e.id)) {
        const slot = laneSlot(`lat:${p.u.id}`)
        const ym = p.u.l + NL / 2 + slot
        pts = [{ c: p.u.c + NC / 2, l: ym }, { c: p.v.c - NC / 2, l: ym }]
      } else {
        const t = trackOf.get(`${p.u.depth}|${p.e.id}`) ?? 0
        const yb = gapY(p.u.depth, t)
        pts = dedupe([{ c: q.xu, l: bottomOf(p.u) }, { c: q.xu, l: yb }, { c: q.xv, l: yb }, { c: q.xv, l: bottomOf(p.v) }])
      }
    } else {
      const t = trackOf.get(`${p.u.depth}|${p.e.id}`) ?? 0
      const yb = gapY(p.u.depth, t)
      pts = dedupe([{ c: q.xu, l: bottomOf(p.u) }, { c: q.xu, l: yb }, { c: q.xv, l: yb }, { c: q.xv, l: topOf(p.v) }])
    }
    absRoutes.set(p.e.id, pts)
    edgesOut.push({ id: p.e.id, points: pts.map(toXY) })
  }
  function laneSlot(k: string) { const n = latSlot.get(k) ?? 0; latSlot.set(k, n + 1); return n === 0 ? 0 : Math.ceil(n / 2) * 8 * (n % 2 ? 1 : -1) }

  // ---- bingkai gedung
  const groupsOut: Box[] = []
  if (grouped) {
    for (const l of lanesOrder) {
      const its = laneItems.get(l)!
      if (!its.length) continue
      const top = Math.min(...its.map((i) => i.l)) - layerPadStart
      let bottom = Math.max(...its.map((i) => i.l + i.ld)) + FRAME_PAD
      const inLane = new Set(its.map((i) => i.id))
      for (const p of plans) { // kabel yang berjalan di bawah baris terakhir (mis. penutup ring) tetap di dalam bingkai
        if (!inLane.has(p.u.id) || !inLane.has(p.v.id)) continue
        for (const q of absRoutes.get(p.e.id) ?? []) bottom = Math.max(bottom, q.l + FRAME_PAD)
      }
      const bx = laneBox.get(l)!
      const key = laneKeys[l]
      if (key === '') continue // simpul tanpa gedung: tanpa bingkai
      groupsOut.push(box(`g:${key}`, bx.x0, top, bx.x1 - bx.x0, bottom - top))
    }
  }
  // ---- ring: bingkai bila anggotanya berdampingan (satu jalur, tanpa simpul asing di antaranya)
  const ringsOut: Ring[] = ringsFound.map((r) => {
    const out: Ring = { id: r.id, members: r.members, edges: r.edges }
    const its = r.members.map((m) => items.get(m)!)
    if (new Set(its.map((i) => i.lane)).size !== 1) return out
    const row = rowSorted.get(its[0].depth)!
    const idx = its.map((i) => row.indexOf(i)).sort((a, b) => a - b)
    if (idx[idx.length - 1] - idx[0] !== its.length - 1) return out // ada simpul asing di antara anggota
    // judul ring di tepi atas visual: pada DOWN itu sisi awal layer, pada RIGHT sisi awal cross
    const c0 = Math.min(...its.map((i) => i.c - i.cd / 2)) - (opts.direction === 'RIGHT' ? 30 : 14), c1 = Math.max(...its.map((i) => i.c + i.cd / 2)) + 14
    const l0 = its[0].l - (opts.direction === 'DOWN' ? 30 : 14)
    let l1 = Math.max(...its.map((i) => i.l + i.ld)) + 14
    for (const id of r.edges) for (const q of absRoutes.get(id) ?? []) l1 = Math.max(l1, q.l + 10)
    const frame = box(`${r.id}`, c0, l0, c1 - c0, l1 - l0)
    // bingkai tidak boleh memotong simpul lain / sisir
    const hit = (b: Box) => frame.x < b.x + b.w && b.x < frame.x + frame.w && frame.y < b.y + b.h && b.y < frame.y + frame.h
    const foreign = [...nodesOut.filter((n) => !r.members.includes(n.id)), ...clustersOut].some(hit)
    if (!foreign) out.frame = frame
    return out
  })
  return { nodes: nodesOut, groups: groupsOut, clusters: clustersOut, rings: ringsOut, edges: edgesOut, depth }
}

// ---------------------------------------------------------------- util

function dedupe(pts: Pt[]): Pt[] {
  const out: Pt[] = []
  for (const p of pts) { const q = out[out.length - 1]; if (q && Math.abs(q.c - p.c) < 0.01 && Math.abs(q.l - p.l) < 0.01) continue; out.push(p) }
  // buang titik tengah segaris
  return out.filter((p, i) => { if (i === 0 || i === out.length - 1) return true; const a = out[i - 1], b = out[i + 1]; return !((Math.abs(a.c - p.c) < 0.01 && Math.abs(p.c - b.c) < 0.01) || (Math.abs(a.l - p.l) < 0.01 && Math.abs(p.l - b.l) < 0.01)) })
}

function orderLanes(lanes: number[], cost: (o: number[]) => number, key: (l: number) => string): number[] {
  const base = [...lanes].sort((a, b) => key(a).localeCompare(key(b)))
  if (base.length <= 1) return base
  if (base.length <= 7) {
    let best = base, bc = cost(base)
    const perm = (arr: number[], k: number) => {
      if (k === arr.length) { const c = cost(arr); if (c < bc) { bc = c; best = [...arr] } return }
      for (let i = k; i < arr.length; i++) { [arr[k], arr[i]] = [arr[i], arr[k]]; perm(arr, k + 1); [arr[k], arr[i]] = [arr[i], arr[k]] }
    }
    perm([...base], 0)
    return best
  }
  const order: number[] = [base[0]]
  for (const l of base.slice(1)) { let bi = 0, bc = Infinity; for (let i = 0; i <= order.length; i++) { const t = [...order.slice(0, i), l, ...order.slice(i)]; const c = cost(t); if (c < bc) { bc = c; bi = i } } order.splice(bi, 0, l) }
  return order
}
