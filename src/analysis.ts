import type Graph from 'graphology'
import { dijkstra, edgePathFromNodePath } from 'graphology-shortest-path'
import { create } from 'zustand'
import { buildGraph as baseGraph, impactOf, type Impact } from '../server/graph.ts'
import { linkMeta } from './links'
import { useReplay } from './live'
import type { Devices, Link } from './types'

export { impactOf, type Impact }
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

export type TwinMode = 'live' | 'sim' | 'replay'

const hasReplayState = () => {
  const r = useReplay.getState()
  return r.on || r.t !== null || Object.keys(r.devices).length > 0
}

// Satu pengatur mode digital twin: simulasi dan putar ulang saling eksklusif, dan keduanya keluar saat kembali ke live (edit/unmount).
export function setTwinMode(mode: TwinMode) {
  const analysis = useAnalysis.getState()
  if (mode === 'sim') {
    if (hasReplayState()) useReplay.setState({ on: false, t: null, devices: {} })
    if (!analysis.sim) analysis.setSim(true)
    return
  }
  if (mode === 'replay') {
    if (analysis.sim) analysis.setSim(false)
    if (!useReplay.getState().on) useReplay.setState({ on: true })
    return
  }
  if (analysis.sim) analysis.setSim(false)
  if (hasReplayState()) useReplay.setState({ on: false, t: null, devices: {} })
}
