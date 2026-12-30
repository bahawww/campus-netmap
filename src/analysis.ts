import type Graph from 'graphology'
import { dijkstra } from 'graphology-shortest-path'
import { create } from 'zustand'
import { buildGraph as baseGraph, type GDevices, type Impact } from '../server/graph.ts'
import { linkMeta } from './links'
import type { Devices, Link } from './types'

export type { Impact }

const TIER_RANK: Record<string, number> = { router: 0, switch: 1, server: 2, ap: 3 }
const tierOf = (t?: string) => (t !== undefined && t in TIER_RANK ? TIER_RANK[t] : 4)

type ImpactDev = { properties: { id: string; type?: string; building?: string; name?: string; poweredBy?: string } }

// Dampak jika perangkat mati (dead) dan/atau kabel putus (deadLinks).
// - Setiap komponen terhubung memilih akar lokal: router gateway tertinggi bila ada (selaras dengan buildTree),
//   atau perangkat tier tertinggi / derajat terbanyak bila komponen tanpa router (mis. SW-5 ke AP-11).
// - Ketergantungan daya UPS opsional (`poweredBy`) diproses defensif secara transitif.
export function impactOf(g: Graph, devices: GDevices<ImpactDev>, dead: string[], deadLinks: string[] = []): Impact {
  const byId = new Map<string, ImpactDev['properties']>()
  for (const f of devices.features) byId.set(f.properties.id, f.properties)

  const seenComp = new Set<string>()
  const roots: string[] = []
  for (const start of g.nodes()) {
    if (seenComp.has(start)) continue
    const comp: string[] = []
    const q = [start]
    seenComp.add(start)
    while (q.length) {
      const u = q.pop()!
      comp.push(u)
      g.forEachNeighbor(u, (v) => {
        if (!seenComp.has(v)) {
          seenComp.add(v)
          q.push(v)
        }
      })
    }
    const routers = comp.filter((id) => byId.get(id)?.type === 'router')
    if (routers.length === 1) {
      roots.push(routers[0])
    } else if (routers.length > 1) {
      const score = (id: string): [number, number, number] => {
        const self = byId.get(id)
        const rBuildings = new Set<string>()
        let rNeighbors = 0
        g.forEachNeighbor(id, (nb) => {
          const p = byId.get(nb)
          if (p?.type === 'router') {
            rNeighbors++
            if (p.building && self?.building && p.building !== self.building) rBuildings.add(p.building)
          }
        })
        return [rBuildings.size, rNeighbors, g.degree(id)]
      }
      routers.sort((a, b) => {
        const sa = score(a)
        const sb = score(b)
        return sb[0] - sa[0] || sb[1] - sa[1] || sb[2] - sa[2] || a.localeCompare(b)
      })
      roots.push(routers[0])
    } else if (comp.length > 1) {
      comp.sort((a, b) => {
        const ta = tierOf(byId.get(a)?.type)
        const tb = tierOf(byId.get(b)?.type)
        return ta - tb || g.degree(b) - g.degree(a) || a.localeCompare(b)
      })
      roots.push(comp[0])
    }
  }

  const powerDeps = new Map<string, string[]>()
  for (const f of devices.features) {
    const p = f.properties as { id: string; poweredBy?: unknown }
    if (typeof p.poweredBy === 'string' && p.poweredBy && p.poweredBy !== p.id && g.hasNode(p.poweredBy) && g.hasNode(p.id)) {
      const list = powerDeps.get(p.poweredBy)
      if (list) list.push(p.id)
      else powerDeps.set(p.poweredBy, [p.id])
    }
  }
  const expandPowerLoss = (initial: Set<string>) => {
    const off = new Set(initial)
    const stack = [...initial]
    while (stack.length) {
      const u = stack.pop()!
      for (const dep of powerDeps.get(u) ?? []) {
        if (!off.has(dep)) {
          off.add(dep)
          stack.push(dep)
        }
      }
    }
    return off
  }

  const cut = new Set(deadLinks)
  const reach = (skip: Set<string>, cutLinks: Set<string>) => {
    const seen = new Set<string>()
    const stack = roots.filter((r) => !skip.has(r) && g.hasNode(r))
    stack.forEach((r) => seen.add(r))
    while (stack.length) g.forEachEdge(stack.pop()!, (k, _a, s, t) => {
      if (cutLinks.has(k)) return
      for (const n of [s, t]) if (!skip.has(n) && !seen.has(n)) { seen.add(n); stack.push(n) }
    })
    return seen
  }

  const before = reach(new Set(), new Set())
  const skip = new Set(dead)
  const off = expandPowerLoss(skip)
  const after = reach(off, cut)
  const affected = [...before].filter((id) => !after.has(id) && !skip.has(id) && byId.has(id))
  const lostLinks: string[] = []
  g.forEachEdge((k, _a, s, t) => { if (cut.has(k) || off.has(s) || off.has(t)) lostLinks.push(k) })
  return { affected, lostLinks, roots: roots.length }
}

export interface ImpactWaves {
  deviceHop: Map<string, number>
  linkHop: Map<string, number>
  linkDir: Map<string, boolean>
  maxHop: number
}

// BFS gelombang dampak dari sumber simulasi: memberi hop per perangkat/kabel dan arah aliran keluar
export function impactWaves(
  g: Graph,
  links: readonly Link[],
  simDevices: readonly string[],
  simLinks: readonly string[],
  affectedDevices: readonly string[],
  lostLinks: readonly string[],
): ImpactWaves {
  const devSet = new Set([...simDevices, ...affectedDevices])
  const linkSet = new Set([...simLinks, ...lostLinks])
  const deviceHop = new Map<string, number>()
  const linkHop = new Map<string, number>()
  const linkDir = new Map<string, boolean>()

  const adj = new Map<string, { peer: string; link: Link }[]>()
  const addEdge = (u: string, peer: string, link: Link) => {
    const arr = adj.get(u)
    if (arr) arr.push({ peer, link })
    else adj.set(u, [{ peer, link }])
  }
  const byId = new Map<string, Link>()
  for (const l of links) {
    if (!linkSet.has(l.id) && !(devSet.has(l.a) && devSet.has(l.b))) continue
    byId.set(l.id, l)
    addEdge(l.a, l.b, l)
    addEdge(l.b, l.a, l)
  }

  const queue: string[] = []
  for (const id of simDevices) {
    if (!g.hasNode(id) || deviceHop.has(id)) continue
    deviceHop.set(id, 0)
    queue.push(id)
  }
  for (const lid of simLinks) {
    linkHop.set(lid, 0)
    const l = byId.get(lid)
    if (!l) continue
    linkDir.set(lid, false)
    for (const end of [l.a, l.b]) {
      if (devSet.has(end) && !deviceHop.has(end)) {
        deviceHop.set(end, 0)
        queue.push(end)
      }
    }
  }

  let head = 0
  let maxHop = 0
  while (head < queue.length) {
    const u = queue[head++]
    const h = deviceHop.get(u) ?? 0
    for (const { peer: v, link: l } of adj.get(u) ?? []) {
      const nh = h + 1
      if (!linkHop.has(l.id)) {
        linkHop.set(l.id, nh)
        linkDir.set(l.id, l.b === u)
        if (nh > maxHop) maxHop = nh
      }
      if (devSet.has(v) && !deviceHop.has(v)) {
        deviceHop.set(v, nh)
        if (nh > maxHop) maxHop = nh
        queue.push(v)
      }
    }
  }

  const fallback = Math.max(1, maxHop)
  for (const id of devSet) {
    if (!deviceHop.has(id)) {
      deviceHop.set(id, fallback)
      if (fallback > maxHop) maxHop = fallback
    }
  }
  for (const lid of linkSet) {
    if (!linkHop.has(lid)) {
      linkHop.set(lid, fallback)
      linkDir.set(lid, false)
      if (fallback > maxHop) maxHop = fallback
    }
  }
  return { deviceHop, linkHop, linkDir, maxHop }
}
// Graf jaringan dari kabel (server/graph.ts, satu implementasi dengan server); bobot sisi = panjang jalur kabel dalam meter
export const buildGraph = (devices: Devices, links: Link[]) => baseGraph(devices, links, (l, a, b) => Math.max(linkMeta(l, a, b).meters, 0.1))

export interface PathResult { nodes: string[]; links: string[]; meters: number }
// Jalur terpendek (meter) antara dua perangkat; null = tidak terhubung.
// Pada MultiUndirectedGraph, pilih kabel berbobot terkecil di antara tiap pasangan simpul berurutan.
export function shortestPath(g: Graph, a: string, b: string): PathResult | null {
  if (a === b || !g.hasNode(a) || !g.hasNode(b)) return null
  const nodes = dijkstra.bidirectional(g, a, b, 'weight')
  if (!nodes) return null
  const links: string[] = []
  let meters = 0
  for (let i = 0; i < nodes.length - 1; i++) {
    const u = nodes[i]
    const v = nodes[i + 1]
    let bestKey = ''
    let bestW = Infinity
    g.forEachEdge(u, v, (k, attrs) => {
      const w = typeof attrs.weight === 'number' && Number.isFinite(attrs.weight) ? attrs.weight : 1
      if (w < bestW || (w === bestW && (bestKey === '' || k < bestKey))) {
        bestW = w
        bestKey = k
      }
    })
    if (!bestKey) return null
    links.push(bestKey)
    meters += bestW
  }
  return { nodes, links, meters }
}

// Titik tunggal (SPOF): articulation point (perangkat) dan bridge (kabel), Tarjan iteratif.
// Melewati kunci kabel induk (bukan simpul induk), jadi dua kabel paralel antara dua perangkat bukan bridge.
export function findSpof(g: Graph): { devices: string[]; links: string[] } {
  const adj = new Map<string, [string, string][]>()
  g.forEachNode((n) => adj.set(n, []))
  g.forEachEdge((k, _a, s, t) => { adj.get(s)!.push([t, k]); adj.get(t)!.push([s, k]) })
  const disc = new Map<string, number>(), low = new Map<string, number>()
  const cut = new Set<string>(), bridges: string[] = []
  let time = 0
  for (const root of adj.keys()) {
    if (disc.has(root)) continue
    disc.set(root, time); low.set(root, time++)
    let rootKids = 0
    const stack: { u: string; via: string | null; i: number }[] = [{ u: root, via: null, i: 0 }]
    while (stack.length) {
      const fr = stack[stack.length - 1], nb = adj.get(fr.u)!
      if (fr.i < nb.length) {
        const [v, k] = nb[fr.i++]
        if (k === fr.via) continue
        if (disc.has(v)) { low.set(fr.u, Math.min(low.get(fr.u)!, disc.get(v)!)); continue }
        disc.set(v, time); low.set(v, time++)
        if (fr.u === root) rootKids++
        stack.push({ u: v, via: k, i: 0 })
        continue
      }
      stack.pop()
      const p = stack[stack.length - 1]
      if (!p) continue
      low.set(p.u, Math.min(low.get(p.u)!, low.get(fr.u)!))
      if (low.get(fr.u)! > disc.get(p.u)!) bridges.push(fr.via!)
      if (p.u !== root && low.get(fr.u)! >= disc.get(p.u)!) cut.add(p.u)
    }
    if (rootKids > 1) cut.add(root)
  }
  return { devices: [...cut], links: bridges }
}

export interface SpofRisk { kind: 'device' | 'link'; id: string; impact: Impact }

// Akar, keterjangkauan awal, dan ketergantungan daya sama dengan impactOf, dihitung sekali untuk semua SPOF.
function spofImpactEngine(g: Graph, devices: GDevices<ImpactDev>) {
  const byId = new Map<string, ImpactDev['properties']>()
  for (const f of devices.features) byId.set(f.properties.id, f.properties)

  const seenComp = new Set<string>()
  const roots: string[] = []
  for (const start of g.nodes()) {
    if (seenComp.has(start)) continue
    const comp: string[] = []
    const q = [start]
    seenComp.add(start)
    while (q.length) {
      const u = q.pop()!
      comp.push(u)
      g.forEachNeighbor(u, (v) => {
        if (!seenComp.has(v)) {
          seenComp.add(v)
          q.push(v)
        }
      })
    }
    const routers = comp.filter((id) => byId.get(id)?.type === 'router')
    if (routers.length === 1) {
      roots.push(routers[0])
    } else if (routers.length > 1) {
      const score = (id: string): [number, number, number] => {
        const self = byId.get(id)
        const rBuildings = new Set<string>()
        let rNeighbors = 0
        g.forEachNeighbor(id, (nb) => {
          const p = byId.get(nb)
          if (p?.type === 'router') {
            rNeighbors++
            if (p.building && self?.building && p.building !== self.building) rBuildings.add(p.building)
          }
        })
        return [rBuildings.size, rNeighbors, g.degree(id)]
      }
      routers.sort((a, b) => {
        const sa = score(a)
        const sb = score(b)
        return sb[0] - sa[0] || sb[1] - sa[1] || sb[2] - sa[2] || a.localeCompare(b)
      })
      roots.push(routers[0])
    } else if (comp.length > 1) {
      comp.sort((a, b) => {
        const ta = tierOf(byId.get(a)?.type)
        const tb = tierOf(byId.get(b)?.type)
        return ta - tb || g.degree(b) - g.degree(a) || a.localeCompare(b)
      })
      roots.push(comp[0])
    }
  }

  const powerDeps = new Map<string, string[]>()
  for (const f of devices.features) {
    const p = f.properties as { id: string; poweredBy?: unknown }
    if (typeof p.poweredBy === 'string' && p.poweredBy && p.poweredBy !== p.id && g.hasNode(p.poweredBy) && g.hasNode(p.id)) {
      const list = powerDeps.get(p.poweredBy)
      if (list) list.push(p.id)
      else powerDeps.set(p.poweredBy, [p.id])
    }
  }
  const expandPowerLoss = (initial: Iterable<string>) => {
    const off = new Set(initial)
    const stack = [...off]
    while (stack.length) {
      const u = stack.pop()!
      for (const dep of powerDeps.get(u) ?? []) {
        if (!off.has(dep)) {
          off.add(dep)
          stack.push(dep)
        }
      }
    }
    return off
  }

  const reach0 = (skip: Set<string>, cutLinks: Set<string>) => {
    const seen = new Set<string>()
    const stack = roots.filter((r) => !skip.has(r) && g.hasNode(r))
    stack.forEach((r) => seen.add(r))
    while (stack.length) g.forEachEdge(stack.pop()!, (k, _a, s, t) => {
      if (cutLinks.has(k)) return
      for (const n of [s, t]) if (!skip.has(n) && !seen.has(n)) { seen.add(n); stack.push(n) }
    })
    return seen
  }
  const before = reach0(new Set(), new Set())
  const beforeOrder = [...before]

  const ids = g.nodes()
  const index = new Map(ids.map((id, i) => [id, i]))
  const adj: number[][] = ids.map(() => [])
  const edgeKeys: string[] = []
  const edgeA: number[] = []
  const edgeB: number[] = []
  const incident: number[][] = ids.map(() => [])
  const edgeIndex = new Map<string, number>()
  g.forEachEdge((k, _a, s, t) => {
    const ia = index.get(s)
    const ib = index.get(t)
    if (ia === undefined || ib === undefined) return
    const ei = edgeKeys.length
    edgeKeys.push(k)
    edgeA.push(ia)
    edgeB.push(ib)
    edgeIndex.set(k, ei)
    adj[ia].push(ib, ei)
    adj[ib].push(ia, ei)
    incident[ia].push(ei)
    incident[ib].push(ei)
  })

  const compOf = new Int32Array(ids.length).fill(-1)
  const comps: { nodes: number[]; root: number }[] = []
  for (let s = 0; s < ids.length; s++) {
    if (compOf[s] !== -1) continue
    const cid = comps.length
    const nodes: number[] = []
    const stack = [s]
    compOf[s] = cid
    while (stack.length) {
      const u = stack.pop()!
      nodes.push(u)
      const nb = adj[u]
      for (let j = 0; j < nb.length; j += 2) {
        const v = nb[j]
        if (compOf[v] === -1) {
          compOf[v] = cid
          stack.push(v)
        }
      }
    }
    comps.push({ nodes, root: -1 })
  }
  for (const r of roots) {
    const i = index.get(r)
    if (i !== undefined) comps[compOf[i]].root = i
  }

  const beforeByComp: number[][] = comps.map(() => [])
  for (const id of beforeOrder) {
    const i = index.get(id)
    if (i !== undefined) beforeByComp[compOf[i]].push(i)
  }

  const seen = new Uint8Array(ids.length)
  const offMark = new Uint8Array(ids.length)
  const edgeMark = new Uint8Array(edgeKeys.length)
  const walk: number[] = []

  const reachComp = (cid: number, cutEi: number) => {
    const { nodes, root } = comps[cid]
    for (const u of nodes) seen[u] = 0
    if (root < 0 || offMark[root]) return
    seen[root] = 1
    walk.length = 0
    walk.push(root)
    while (walk.length) {
      const u = walk.pop()!
      const nb = adj[u]
      for (let j = 0; j < nb.length; j += 2) {
        const v = nb[j]
        const ei = nb[j + 1]
        if (ei === cutEi || offMark[v] || seen[v]) continue
        seen[v] = 1
        walk.push(v)
      }
    }
  }

  const lostLinksOf = (off: Set<string>, cutEi: number) => {
    const lost: string[] = []
    if (cutEi >= 0) edgeMark[cutEi] = 1
    for (const id of off) {
      const i = index.get(id)
      if (i === undefined) continue
      for (const ei of incident[i]) edgeMark[ei] = 1
    }
    for (let i = 0; i < edgeKeys.length; i++) {
      if (!edgeMark[i]) continue
      lost.push(edgeKeys[i])
      edgeMark[i] = 0
    }
    if (cutEi >= 0) edgeMark[cutEi] = 0
    return lost
  }

  const impact = (dead: string[], deadLinks: string[]): Impact => {
    const skip = new Set(dead)
    const off = expandPowerLoss(skip)
    offMark.fill(0)
    const dirty = new Set<number>()
    for (const id of off) {
      const i = index.get(id)
      if (i === undefined) continue
      offMark[i] = 1
      dirty.add(compOf[i])
    }
    let cutEi = -1
    if (deadLinks.length) {
      cutEi = edgeIndex.get(deadLinks[0]) ?? -1
      if (cutEi >= 0) dirty.add(compOf[edgeA[cutEi]])
    }
    for (const cid of dirty) reachComp(cid, cutEi)

    const affected: string[] = []
    if (dirty.size === 1) {
      const cid = dirty.values().next().value as number
      for (const i of beforeByComp[cid]) {
        const id = ids[i]
        if (!seen[i] && !skip.has(id) && byId.has(id)) affected.push(id)
      }
    } else {
      for (const id of beforeOrder) {
        const i = index.get(id)
        if (i === undefined || !dirty.has(compOf[i])) continue
        if (!seen[i] && !skip.has(id) && byId.has(id)) affected.push(id)
      }
    }
    return { affected, lostLinks: lostLinksOf(off, cutEi), roots: roots.length }
  }

  return {
    device: (id: string) => impact([id], []),
    link: (id: string) => impact([], [id]),
  }
}

// SPOF + dampaknya, dampak terbesar dulu. Kabel ke perangkat ujung (derajat 1) dilewati: perangkat ujung memang satu kabel.
export function spofRisks(g: Graph, devices: Devices): SpofRisk[] {
  const { devices: cut, links } = findSpof(g)
  const engine = spofImpactEngine(g, devices)
  const out: SpofRisk[] = [
    ...cut.map((id) => ({ kind: 'device' as const, id, impact: engine.device(id) })),
    ...links.filter((k) => g.degree(g.source(k)) > 1 && g.degree(g.target(k)) > 1).map((id) => ({ kind: 'link' as const, id, impact: engine.link(id) })),
  ]
  return out.sort((x, y) => y.impact.affected.length - x.impact.affected.length || x.id.localeCompare(y.id))
}

// Sorotan di peta & diagram topologi (jalur terpendek atau dampak)
export interface Highlight { kind: 'path' | 'impact'; devices: string[]; links: string[]; source?: string }

interface AnalysisState {
  hl: Highlight | null
  set: (h: Highlight | null) => void
  pathFrom: string
  pathTo: string
  impactId: string
  setPathFrom: (id: string) => void
  setPathTo: (id: string) => void
  setImpactId: (id: string) => void
  // Mode simulasi "bagaimana jika": hanya state lokal ini, tidak masuk dokumen Yjs dan tidak tersinkron
  sim: boolean
  simDevices: string[]
  simLinks: string[]
  setSim: (on: boolean) => void
  toggleSimDevice: (id: string) => void
  toggleSimLink: (id: string) => void
  resetSim: () => void
}

const toggle = (xs: string[], id: string) => (xs.includes(id) ? xs.filter((x) => x !== id) : [...xs, id])

export const useAnalysis = create<AnalysisState>((set) => ({
  hl: null,
  set: (hl) => set({ hl }),
  pathFrom: '',
  pathTo: '',
  impactId: '',
  setPathFrom: (pathFrom) => set({ pathFrom }),
  setPathTo: (pathTo) => set({ pathTo }),
  setImpactId: (impactId) => set({ impactId }),
  sim: false,
  simDevices: [],
  simLinks: [],
  // masuk/keluar simulasi = mulai bersih dan hapus sorotan
  setSim: (sim) => set({ sim, simDevices: [], simLinks: [], hl: null }),
  toggleSimDevice: (id) => set((s) => ({ simDevices: toggle(s.simDevices, id) })),
  toggleSimLink: (id) => set((s) => ({ simLinks: toggle(s.simLinks, id) })),
  resetSim: () => set({ simDevices: [], simLinks: [], hl: null }),
}))
