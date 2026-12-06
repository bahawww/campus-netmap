import type Graph from 'graphology'
import { dijkstra, edgePathFromNodePath } from 'graphology-shortest-path'
import { create } from 'zustand'
import { buildGraph as baseGraph, impactOf, type Impact } from '../server/graph.ts'
import { linkMeta } from './links'
import type { Devices, Link } from './types'

export { impactOf, type Impact }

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
// Jalur terpendek (meter) antara dua perangkat; null = tidak terhubung
export function shortestPath(g: Graph, a: string, b: string): PathResult | null {
  if (a === b || !g.hasNode(a) || !g.hasNode(b)) return null
  const nodes = dijkstra.bidirectional(g, a, b, 'weight')
  if (!nodes) return null
  const links = edgePathFromNodePath(g, nodes)
  return { nodes, links, meters: links.reduce((s, k) => s + (g.getEdgeAttribute(k, 'weight') as number), 0) }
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
// SPOF + dampaknya, dampak terbesar dulu. Kabel ke perangkat ujung (derajat 1) dilewati: perangkat ujung memang satu kabel.
export function spofRisks(g: Graph, devices: Devices): SpofRisk[] {
  const { devices: cut, links } = findSpof(g)
  const out: SpofRisk[] = [
    ...cut.map((id) => ({ kind: 'device' as const, id, impact: impactOf(g, devices, [id]) })),
    ...links.filter((k) => g.degree(g.source(k)) > 1 && g.degree(g.target(k)) > 1).map((id) => ({ kind: 'link' as const, id, impact: impactOf(g, devices, [], [id]) })),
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
