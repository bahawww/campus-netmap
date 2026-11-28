import Graph from 'graphology'
import { dijkstra, edgePathFromNodePath } from 'graphology-shortest-path'
import { create } from 'zustand'
import { linkMeta } from './links'
import type { Devices, Link } from './types'

// Graf jaringan dari kabel: simpul = perangkat, sisi = kabel (bobot = panjang jalur dalam meter). Memakai graphology.
export function buildGraph(devices: Devices, links: Link[]) {
  const g = new Graph({ type: 'undirected', multi: true })
  const pos = new Map(devices.features.map((f) => [f.properties.id, f]))
  devices.features.forEach((f) => g.addNode(f.properties.id))
  for (const l of links) {
    const a = pos.get(l.a), b = pos.get(l.b)
    if (!a || !b || l.a === l.b) continue
    g.addEdgeWithKey(l.id, l.a, l.b, { weight: Math.max(linkMeta(l, a, b).meters, 0.1), kind: l.kind })
  }
  return g
}

export interface PathResult { nodes: string[]; links: string[]; meters: number }
// Jalur terpendek (meter) antara dua perangkat; null = tidak terhubung
export function shortestPath(g: Graph, a: string, b: string): PathResult | null {
  if (a === b || !g.hasNode(a) || !g.hasNode(b)) return null
  const nodes = dijkstra.bidirectional(g, a, b, 'weight')
  if (!nodes) return null
  const links = edgePathFromNodePath(g, nodes)
  return { nodes, links, meters: links.reduce((s, k) => s + (g.getEdgeAttribute(k, 'weight') as number), 0) }
}

export interface Impact { affected: string[]; lostLinks: string[]; roots: number }
// Dampak jika perangkat mati (dead) dan/atau kabel putus (deadLinks): perangkat yang tadinya terhubung ke router dan sekarang tidak lagi
export function impactOf(g: Graph, devices: Devices, dead: string[], deadLinks: string[] = []): Impact {
  const type = new Map(devices.features.map((f) => [f.properties.id, f.properties.type]))
  let roots = devices.features.filter((f) => f.properties.type === 'router').map((f) => f.properties.id)
  if (!roots.length) { // tanpa router di data: simpul dengan kabel terbanyak dianggap pusat
    const top = [...g.nodes()].sort((x, y) => g.degree(y) - g.degree(x))[0]
    roots = top ? [top] : []
  }
  const cut = new Set(deadLinks)
  // per kabel (bukan per tetangga): putus satu dari dua kabel paralel tidak memutus jalur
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
  const before = reach(new Set(), new Set()), skip = new Set(dead), after = reach(skip, cut)
  const affected = [...before].filter((id) => !after.has(id) && !skip.has(id) && type.has(id))
  const lostLinks: string[] = []
  g.forEachEdge((k, _a, s, t) => { if (cut.has(k) || skip.has(s) || skip.has(t)) lostLinks.push(k) })
  return { affected, lostLinks, roots: roots.length }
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
