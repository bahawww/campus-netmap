// Pohon topologi atas-bawah (Topologi B): gateway → router gedung → switch → AP.
import type { DeviceProps, Link } from '../types'

export interface TreeNode { p: DeviceProps; link?: Link; kids: TreeNode[] }
export interface Tree { roots: TreeNode[]; extra: Link[]; gateway?: string }

const byName = (a: DeviceProps, b: DeviceProps) => a.name.localeCompare(b.name, 'id', { numeric: true })

export function buildTree(devices: DeviceProps[], links: Link[]): Tree {
  const byId = new Map(devices.map((p) => [p.id, p]))
  const adj = new Map<string, { to: string; link: Link }[]>()
  for (const l of links) {
    if (!byId.has(l.a) || !byId.has(l.b)) continue
    for (const [x, y] of [[l.a, l.b], [l.b, l.a]] as const) adj.set(x, [...(adj.get(x) ?? []), { to: y, link: l }])
  }
  const parent = new Map<string, { id: string; link: Link } | null>()
  const walk = (start: string) => {
    parent.set(start, null)
    const queue = [start]
    const held: string[] = [] // AP baru meneruskan bila tidak ada jalur lain (jembatan nirkabel), sama dengan konsol
    for (let id = queue.shift(); id; id = queue.shift() ?? held.shift()) {
      for (const { to, link } of [...(adj.get(id) ?? [])].sort((a, b) => byName(byId.get(a.to)!, byId.get(b.to)!))) {
        if (parent.has(to)) continue
        parent.set(to, { id, link })
        ;(byId.get(to)!.type === 'ap' ? held : queue).push(to)
      }
    }
  }
  // Gateway = router yang menghubungkan paling banyak gedung lain, lalu paling banyak router, lalu paling banyak kabel
  const score = (p: DeviceProps) => {
    const near = (adj.get(p.id) ?? []).map((e) => byId.get(e.to)!).filter((q) => q.type === 'router')
    return [new Set(near.filter((q) => q.building !== p.building).map((q) => q.building)).size, near.length, adj.get(p.id)?.length ?? 0]
  }
  const routers = devices.filter((p) => p.type === 'router').map((p) => ({ p, s: score(p) }))
    .sort((a, b) => b.s[0] - a.s[0] || b.s[1] - a.s[1] || b.s[2] - a.s[2] || byName(a.p, b.p))
  for (const { p } of routers) if (!parent.has(p.id)) walk(p.id)
  // sisa yang tak terjangkau router: switch dulu, supaya AP menempel ke switch-nya
  for (const p of [...devices].sort((a, b) => Number(a.type === 'ap') - Number(b.type === 'ap') || byName(a, b))) {
    if (!parent.has(p.id)) walk(p.id)
  }

  const nodes = new Map<string, TreeNode>(devices.map((p) => [p.id, { p, link: parent.get(p.id)?.link, kids: [] }]))
  const roots: TreeNode[] = []
  for (const node of [...nodes.values()].sort((a, b) => byName(a.p, b.p))) {
    const up = nodes.get(parent.get(node.p.id)?.id ?? '')
    if (up) up.kids.push(node)
    else roots.push(node)
  }
  // jaringan terbesar di kiri
  const size = (n: TreeNode): number => n.kids.reduce((s, k) => s + size(k), 1)
  roots.sort((a, b) => size(b) - size(a))
  const used = new Set([...parent.values()].flatMap((x) => (x ? [x.link.id] : [])))
  return { roots, gateway: routers[0]?.p.id, extra: links.filter((l) => !used.has(l.id) && byId.has(l.a) && byId.has(l.b)) }
}

/** Sorot: hanya perangkat terpilih dan jalur ke akarnya yang tampil; sisanya dilipat per gedung. */
export interface Folded { building: string; devices: DeviceProps[]; parent?: string } // parent = simpul tampil terdekat di atasnya
export function fold(roots: TreeNode[], keep: (p: DeviceProps) => boolean): { shown: TreeNode[]; folded: Folded[] } {
  const folded = new Map<string, Folded>()
  const kept = new Set<TreeNode>()
  const mark = (n: TreeNode): boolean => {
    const below = n.kids.map(mark).includes(true)
    if (below || keep(n.p)) kept.add(n)
    return kept.has(n)
  }
  roots.forEach(mark)
  const visit = (n: TreeNode, parent?: string): TreeNode | null => {
    const show = kept.has(n)
    if (!show) {
      const key = `${parent ?? ''}/${n.p.building}`
      const f = folded.get(key) ?? { building: n.p.building, devices: [], parent }
      f.devices.push(n.p)
      folded.set(key, f)
    }
    const kids = n.kids.flatMap((k) => visit(k, show ? n.p.id : parent) ?? [])
    return show ? { ...n, kids } : null
  }
  const shown = roots.flatMap((r) => visit(r) ?? [])
  return { shown, folded: [...folded.values()] }
}

// Kecepatan hanya ditulis bila data membuktikannya: label kabel ("10 GbE") atau nama port (Te/xe, Gi)
export function linkSpeed(l: Link): string | null {
  const m = /(\d+(?:\.\d+)?)\s*(G|M)(?:bE|bps|b\/s)/i.exec(l.label ?? '')
  if (m) return `${m[1]} ${m[2]!.toUpperCase() === 'G' ? 'GbE' : 'Mbps'}`
  const ports = [l.portA, l.portB].filter((x): x is string => !!x)
  // dua ujung berbeda: yang lebih lambat yang berlaku
  if (ports.some((x) => /^(gi|ge-|gig)/i.test(x))) return '1 GbE'
  if (ports.some((x) => /^(te|xe-|tengig)/i.test(x))) return '10 GbE'
  return null
}
