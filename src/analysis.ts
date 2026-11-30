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
// Dampak jika satu perangkat mati: perangkat yang tadinya terhubung ke router dan sekarang tidak lagi (down = tambahan simpul mati)
export function impactOf(g: Graph, devices: Devices, dead: string[]): Impact {
  const type = new Map(devices.features.map((f) => [f.properties.id, f.properties.type]))
  let roots = devices.features.filter((f) => f.properties.type === 'router').map((f) => f.properties.id)
  if (!roots.length) { // tanpa router di data: simpul dengan kabel terbanyak dianggap pusat
    const top = [...g.nodes()].sort((x, y) => g.degree(y) - g.degree(x))[0]
    roots = top ? [top] : []
  }
  const reach = (skip: Set<string>) => {
    const seen = new Set<string>()
    const stack = roots.filter((r) => !skip.has(r))
    stack.forEach((r) => seen.add(r))
    while (stack.length) g.forEachNeighbor(stack.pop()!, (n) => { if (!skip.has(n) && !seen.has(n)) { seen.add(n); stack.push(n) } })
    return seen
  }
  const before = reach(new Set()), skip = new Set(dead), after = reach(skip)
  const affected = [...before].filter((id) => !after.has(id) && !skip.has(id) && type.has(id))
  const lostLinks: string[] = []
  g.forEachEdge((k, _a, s, t) => { if (skip.has(s) || skip.has(t)) lostLinks.push(k) })
  return { affected, lostLinks, roots: roots.length }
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
}

export const useAnalysis = create<AnalysisState>((set) => ({
  hl: null,
  set: (hl) => set({ hl }),
  pathFrom: '',
  pathTo: '',
  impactId: '',
  setPathFrom: (pathFrom) => set({ pathFrom }),
  setPathTo: (pathTo) => set({ pathTo }),
  setImpactId: (impactId) => set({ impactId }),
}))
