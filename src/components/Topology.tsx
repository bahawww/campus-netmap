import { useMemo } from 'react'
import { Background, Controls, MiniMap, ReactFlow, type Edge, type Node } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import dagre from '@dagrejs/dagre'
import type { Data } from '../dataStore'
import { useAnalysis } from '../analysis'
import { linkMeta } from '../links'
import { effStatus, useLiveDevices } from '../live'
import { useMapStore } from '../store'
import type { DeviceType } from '../types'

// Diagram topologi otomatis: router di atas → switch/server → AP (dagre). Klik perangkat = buka di peta.
const TIER: Record<DeviceType, number> = { router: 0, switch: 1, server: 1, ap: 2 }
const FILL: Record<DeviceType, string> = { router: '#ffe8cc', switch: '#d0ebff', server: '#e5dbff', ap: '#d3f9d8' }
const W = 160, H = 56

export default function Topology({ data }: { data: Data }) {
  const live = useLiveDevices()
  const hl = useAnalysis((s) => s.hl)
  const { select, setView, selectedId } = useMapStore()
  const { devices, links, buildings } = data

  const layout = useMemo(() => {
    const g = new dagre.graphlib.Graph()
    g.setGraph({ rankdir: 'TB', nodesep: 40, ranksep: 90 })
    g.setDefaultEdgeLabel(() => ({}))
    const by = new Map(devices.features.map((f) => [f.properties.id, f.properties]))
    devices.features.forEach((f) => g.setNode(f.properties.id, { width: W, height: H }))
    const edges = links.filter((l) => by.has(l.a) && by.has(l.b)).map((l) => {
      const flip = TIER[by.get(l.a)!.type] > TIER[by.get(l.b)!.type] // arah dari tingkat atas ke bawah
      return { l, s: flip ? l.b : l.a, t: flip ? l.a : l.b }
    })
    edges.forEach((e) => g.setEdge(e.s, e.t))
    dagre.layout(g)
    return { pos: (id: string) => g.node(id) as { x: number; y: number }, edges }
  }, [devices, links])

  const nodes: Node[] = devices.features.map((f) => {
    const p = f.properties, st = effStatus(p, live), n = layout.pos(p.id)
    const lit = hl?.devices.includes(p.id)
    const bn = buildings.find((b) => b.id === p.building)
    return {
      id: p.id,
      position: { x: n.x - W / 2, y: n.y - H / 2 },
      data: { label: (
        <div style={{ lineHeight: 1.25 }}>
          <b>{p.name}</b>
          <div style={{ fontSize: 10, color: '#495057' }}>{p.ip || '—'} · {bn?.name}/{bn?.floors.find((x) => x.level === p.level)?.name.trim()}</div>
        </div>
      ) },
      style: { width: W, height: H, padding: 4, fontSize: 12, borderRadius: 8, background: FILL[p.type], border: `${p.id === selectedId || lit ? 3 : 2}px solid ${lit ? (hl?.kind === 'impact' ? '#e03131' : '#fab005') : st === 'down' ? '#e03131' : '#868e96'}`, boxShadow: lit ? '0 0 10px #fab005' : undefined },
    }
  })
  const edges: Edge[] = layout.edges.map(({ l, s, t }) => {
    const a = devices.features.find((f) => f.properties.id === l.a), b = devices.features.find((f) => f.properties.id === l.b)
    const meta = a && b ? linkMeta(l, a, b) : null, m = meta?.meters ?? 0
    const lit = hl?.links.includes(l.id)
    return {
      id: l.id, source: s, target: t, animated: l.kind === 'wireless' || !!lit,
      label: `${meta?.scope === 'backbone' ? 'BACKBONE · ' : meta?.scope === 'cross-floor' ? 'Antar lantai · ' : ''}${l.kind === 'utp' ? 'UTP' : l.kind === 'fiber' ? 'Fiber' : 'WiFi'} · ${m.toFixed(0)} m${l.portA || l.portB ? ` · ${l.portA ?? '?'}↔${l.portB ?? '?'}` : ''}`,
      labelStyle: { fontSize: 10 }, labelBgStyle: { fill: '#fff' },
      style: { stroke: lit ? (hl?.kind === 'impact' ? '#e03131' : '#fab005') : l.kind === 'fiber' ? '#f08c00' : l.kind === 'wireless' ? '#1c7ed6' : '#495057', strokeWidth: lit ? 4 : meta?.scope === 'backbone' ? 4 : 2, strokeDasharray: l.kind === 'wireless' ? '6 4' : undefined },
    }
  })

  return (
    <div className="topology">
      <ReactFlow nodes={nodes} edges={edges} fitView nodesConnectable={false}
        onNodeClick={(_, n) => { const d = devices.features.find((f) => f.properties.id === n.id)?.properties; if (d) { select(d.id, d.level, d.building); setView('peta') } }}>
        <Background />
        <Controls showInteractive={false} />
        <MiniMap pannable zoomable />
      </ReactFlow>
      <div className="topo-legend">{(Object.keys(FILL) as DeviceType[]).map((t) => <span key={t}><i style={{ background: FILL[t] }} />{t}</span>)}<span>Garis merah = DOWN · klik perangkat = buka di peta</span></div>
    </div>
  )
}
