// Pohon topologi per gedung (Topologi R): BFS dari router, perangkat jaringan bertingkat, AP menempel ke induknya.
import type { DeviceProps, Link } from '../types'

export interface ApLeaf { p: DeviceProps; link?: Link }
export interface TreeNode extends ApLeaf { kids: TreeNode[]; aps: ApLeaf[] }
export interface Tree { core: DeviceProps[]; columns: { id: string; roots: TreeNode[] }[]; extra: Link[] }

export function buildTree(devices: DeviceProps[], links: Link[]): Tree {
  const byName = (a: DeviceProps, b: DeviceProps) => a.name.localeCompare(b.name, 'id', { numeric: true })
  const byId = new Map(devices.map((p) => [p.id, p]))
  const adj = new Map<string, { to: string; link: Link }[]>()
  for (const l of links) {
    if (!byId.has(l.a) || !byId.has(l.b)) continue
    for (const [x, y] of [[l.a, l.b], [l.b, l.a]] as const) adj.set(x, [...(adj.get(x) ?? []), { to: y, link: l }])
  }
  const core = devices.filter((p) => p.type === 'router').sort(byName)
  const parent = new Map<string, { id: string; link: Link } | null>(core.map((p) => [p.id, null]))
  const walk = (queue: string[]) => {
    const held: string[] = [] // AP baru meneruskan bila tidak ada jalur lain (jembatan nirkabel), sama dengan konsol
    for (let id = queue.shift(); id; id = queue.shift() ?? held.shift()) {
      for (const { to, link } of [...(adj.get(id) ?? [])].sort((a, b) => byName(byId.get(a.to)!, byId.get(b.to)!))) {
        if (parent.has(to)) continue
        parent.set(to, { id, link })
        ;(byId.get(to)!.type === 'ap' ? held : queue).push(to)
      }
    }
  }
  walk(core.map((p) => p.id))
  // sisa yang tak terjangkau router: switch dulu, supaya AP menempel ke switch-nya
  for (const p of [...devices].sort((a, b) => Number(a.type === 'ap') - Number(b.type === 'ap') || byName(a, b))) {
    if (parent.has(p.id)) continue
    parent.set(p.id, null)
    walk([p.id])
  }

  const nodes = new Map<string, TreeNode>(devices.filter((p) => p.type !== 'router').map((p) => [p.id, { p, link: parent.get(p.id)?.link, kids: [], aps: [] }]))
  const columns = new Map<string, TreeNode[]>()
  const forwards = new Set([...parent.values()].map((x) => x?.id)) // AP yang punya turunan tampil sebagai simpul, bukan daun
  for (const node of [...nodes.values()].sort((a, b) => byName(a.p, b.p))) {
    const up = nodes.get(parent.get(node.p.id)?.id ?? '')
    if (up && up.p.building === node.p.building) (node.p.type === 'ap' && !forwards.has(node.p.id) ? up.aps : up.kids).push(node)
    else columns.set(node.p.building, [...(columns.get(node.p.building) ?? []), node])
  }
  // akar dengan uplink lebih dulu, yang belum tersambung di bawahnya
  for (const roots of columns.values()) roots.sort((a, b) => Number(!a.link) - Number(!b.link))
  const used = new Set([...parent.values()].flatMap((x) => (x ? [x.link.id] : [])))
  return { core, columns: [...columns].map(([id, roots]) => ({ id, roots })), extra: links.filter((l) => !used.has(l.id) && byId.has(l.a) && byId.has(l.b)) }
}
