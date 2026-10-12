import { createContext, memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Background, BaseEdge, EdgeLabelRenderer, Handle, MiniMap, Position, ReactFlow, ReactFlowProvider, useNodesInitialized, useReactFlow, type Edge, type EdgeProps, type Node, type NodeProps } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import type { Data } from '../dataStore'
import { useAnalysis } from '../analysis'
import { effStatus, useLiveDevices } from '../live'
import { linkMeta } from '../links'
import { useMapStore } from '../store'
import type { DeviceProps, DeviceType, LinkKind } from '../types'
import { NODE_W, NODE_H, layoutTopology, type Layout, type Ring, type Route, type TEdge, type TNode } from '../topology/layout'

// Diagram topologi otomatis. Tata letak: src/topology/layout.ts (baris = kedalaman jaringan dari router, jalur = gedung, AP berkelompok
// sebagai sisir, ring dikenali & digambar sebagai satu kesatuan). Komponen ini hanya menggambar.
//
// Anti-kedip: (1) kanvas baru disembunyikan sampai fit-ke-layar selesai lalu memudar masuk; (2) tata letak hanya dihitung ulang bila struktur
// berubah dan kamera tidak ikut digeser; (3) hover/pencarian TIDAK mengubah array node/edge (hanya konteks) sehingga React Flow tak merekonsiliasi
// ulang; (4) hover memakai jeda niat (masuk 70 ms, keluar 160 ms) agar kursor yang melintasi tepi kartu tidak membuat diagram berkedip;
// (5) status ping memakai referensi stabil yang hanya berganti saat status benar-benar berubah.

const TIER: Record<DeviceType, number> = { router: 0, switch: 1, server: 1, ap: 2 }
const ACCENT: Record<DeviceType, string> = { router: '#d9480f', switch: '#1971c2', server: '#7048e8', ap: '#2f9e44' }
const TYPE_LABEL: Record<DeviceType, string> = { router: 'Router', switch: 'Switch', server: 'Server', ap: 'AP' }
const KIND_COLOR: Record<LinkKind, string> = { utp: '#495057', fiber: '#f08c00', wireless: '#1c7ed6' }
const KIND_LABEL: Record<LinkKind, string> = { utp: 'UTP', fiber: 'Fiber', wireless: 'Wireless' }
const RING_COLOR = '#7048e8'

type Health = 'ok' | 'degraded' | 'split' | 'down'
const HEALTH_TEXT: Record<Health, string> = { ok: 'Normal', degraded: 'Redundansi hilang', split: 'Terpisah', down: 'Mati' }
const HEALTH_COLOR: Record<Health, string> = { ok: '#2f9e44', degraded: '#f59f00', split: '#e03131', down: '#e03131' }

interface DevData extends Record<string, unknown> {
  p: DeviceProps; down: boolean; where: string; apHidden: number; apDown: number; used: number
  hl: 'path' | 'impact' | null; selected: boolean; ring: boolean
}
interface FrameData extends Record<string, unknown> { label: string; sub: string }
interface RingFrameData extends Record<string, unknown> { count: number; health: Health; detail: string }
interface WireData extends Record<string, unknown> {
  d: string; labelPos: { x: number; y: number }; kind: LinkKind; down: boolean; backbone: boolean; ring: boolean; text: string; tip: string
  hl: 'path' | 'impact' | null; showLabel: boolean
}

// Sorotan (hover / pencarian / ring) lewat konteks: tidak mengubah array node & edge
interface Focus { nodes: Set<string> | null; edges: Set<string> | null }
const FocusCtx = createContext<Focus>({ nodes: null, edges: null })

// ---- kartu perangkat
const DeviceNode = memo(({ id, data }: NodeProps<Node<DevData>>) => {
  const f = useContext(FocusCtx)
  const { p, down, where, apHidden, apDown, used, hl, selected, ring } = data
  const state = hl ? 'hl' : f.nodes ? (f.nodes.has(id) ? 'focus' : 'dim') : 'normal'
  return (
    <div className={`tp-node ${state}${selected ? ' sel' : ''}${hl ? ` hl-${hl}` : ''}`} style={{ borderLeftColor: ACCENT[p.type], width: NODE_W, height: NODE_H }} title={`${p.name}\n${p.ip || 'tanpa IP'}\n${where}`}>
      <Handle type="target" position={Position.Top} className="tp-h" />
      <Handle type="source" position={Position.Bottom} className="tp-h" />
      <div className="tp-row">
        <span className={`tp-dot ${down ? 'down' : 'up'}`} />
        <b className="tp-name">{p.name}</b>
        {ring && <span className="tp-ringpill" title="Anggota ring">⟳</span>}
        <span className="tp-tag" style={{ background: ACCENT[p.type] }}>{TYPE_LABEL[p.type]}</span>
      </div>
      <div className="tp-sub">{p.ip || 'tanpa IP'}</div>
      <div className="tp-sub">{where}</div>
      <div className="tp-meta">
        {p.ports ? <span title="Port terpakai / total">{used}/{p.ports} port</span> : null}
        {apHidden > 0 && <span className={apDown ? 'bad' : ''} title="Access point tersembunyi di bawah perangkat ini">{apHidden} AP{apDown ? ` · ${apDown} DOWN` : ''}</span>}
      </div>
    </div>
  )
})
const FrameNode = memo(({ data }: NodeProps<Node<FrameData>>) => <div className="tp-frame"><b>{data.label}</b>{data.sub && <small>{data.sub}</small>}</div>)
const CombNode = memo(({ data }: NodeProps<Node<FrameData>>) => <div className="tp-comb"><small>{data.label}</small></div>)
const RingFrameNode = memo(({ data }: NodeProps<Node<RingFrameData>>) => (
  <div className="tp-ringframe">
    <span className="tp-ringchip" style={{ borderColor: HEALTH_COLOR[data.health] }} title={`Ring ${data.count} perangkat · ${HEALTH_TEXT[data.health]}${data.detail ? ` · ${data.detail}` : ''}`}>
      ⟳ Ring · {data.count} <i style={{ background: HEALTH_COLOR[data.health] }} />
    </span>
  </div>
))

// ---- kabel: path ortogonal dari mesin tata letak (sudut membulat)
const rounded = (pts: { x: number; y: number }[], r = 8) => {
  if (pts.length < 2) return ''
  let d = `M ${pts[0].x} ${pts[0].y}`
  for (let i = 1; i < pts.length - 1; i++) {
    const a = pts[i - 1], b = pts[i], c = pts[i + 1]
    const l1 = Math.hypot(b.x - a.x, b.y - a.y), l2 = Math.hypot(c.x - b.x, c.y - b.y), k = Math.min(r, l1 / 2, l2 / 2)
    d += ` L ${b.x - ((b.x - a.x) / l1) * k} ${b.y - ((b.y - a.y) / l1) * k} Q ${b.x} ${b.y} ${b.x + ((c.x - b.x) / l2) * k} ${b.y + ((c.y - b.y) / l2) * k}`
  }
  const z = pts[pts.length - 1]
  return `${d} L ${z.x} ${z.y}`
}
const midOfLongest = (pts: { x: number; y: number }[]) => {
  let best = { x: pts[0].x, y: pts[0].y }, len = -1
  for (let i = 1; i < pts.length; i++) { const l = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y); if (l > len) { len = l; best = { x: (pts[i].x + pts[i - 1].x) / 2, y: (pts[i].y + pts[i - 1].y) / 2 } } }
  return best
}

const WireEdge = memo(({ id, data }: EdgeProps<Edge<WireData>>) => {
  const f = useContext(FocusCtx)
  if (!data) return null
  const { d, labelPos, kind, down, backbone, ring, text, tip, hl, showLabel } = data
  const state = f.edges ? (f.edges.has(id) ? 'focus' : 'dim') : 'normal'
  const color = hl ? (hl === 'impact' ? '#e03131' : '#f59f00') : down ? '#e03131' : KIND_COLOR[kind]
  const width = hl ? 4.5 : backbone ? 4 : state === 'focus' ? 3.5 : ring ? 3 : 2.2
  return (
    <>
      {ring && state !== 'dim' && <path d={d} fill="none" stroke={RING_COLOR} strokeWidth={10} strokeOpacity={0.16} strokeLinecap="round" strokeLinejoin="round" />}
      <path d={d} fill="none" stroke="transparent" strokeWidth={14} className="tp-hit"><title>{tip}</title></path>
      <BaseEdge id={id} path={d} style={{ stroke: color, strokeWidth: width, opacity: state === 'dim' ? 0.12 : 1, strokeDasharray: kind === 'wireless' ? '7 5' : undefined, strokeLinecap: 'round', strokeLinejoin: 'round', transition: 'opacity .15s' }} />
      {(showLabel || state === 'focus' || hl) && state !== 'dim' && (
        <EdgeLabelRenderer>
          <div className={`tp-label${backbone ? ' bb' : ''}${down ? ' down' : ''}`} style={{ transform: `translate(-50%, -50%) translate(${labelPos.x}px, ${labelPos.y}px)` }}>{text}</div>
        </EdgeLabelRenderer>
      )}
    </>
  )
})

const nodeTypes = { device: DeviceNode, frame: FrameNode, comb: CombNode, ring: RingFrameNode }
const edgeTypes = { wire: WireEdge }

// ---- fit-ke-layar sebelum kanvas ditampilkan: kanvas tersembunyi sampai kartu terukur & kamera pas, lalu memudar masuk (tanpa lompatan kamera terlihat)
function AutoFit({ onDone }: { onDone: () => void }) {
  const rf = useReactFlow()
  const measured = useNodesInitialized() // semua kartu sudah terukur: tidak perlu menebak dengan timer
  useEffect(() => {
    let raf2 = 0
    const show = () => { rf.fitView({ padding: 0.12, maxZoom: 1.2, duration: 0 }); raf2 = requestAnimationFrame(onDone) }
    // pengaman: bila ada kartu yang tak pernah terukur, kanvas tetap tampil (jangan biarkan layar putih)
    const guard = setTimeout(show, 600)
    if (!measured) return () => { clearTimeout(guard); cancelAnimationFrame(raf2) }
    clearTimeout(guard)
    const raf1 = requestAnimationFrame(show) // satu frame agar viewport terpasang
    return () => { cancelAnimationFrame(raf1); cancelAnimationFrame(raf2) }
  }, [measured, rf, onDone])
  return null
}

type Dir = 'DOWN' | 'RIGHT'
const store = (k: string, d: string) => { try { return localStorage.getItem(k) ?? d } catch { return d } }
const save = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* abaikan */ } }

interface CanvasProps {
  layout: Layout; devices: DeviceProps[]; data: Data; allLabels: boolean; showAp: boolean; query: string
  ringHealth: Map<string, { health: Health; detail: string }>; ringHot: string | null
}

function Canvas({ layout, devices, data, allLabels, showAp, query, ringHealth, ringHot }: CanvasProps) {
  const live = useLiveDevices()
  const hl = useAnalysis((s) => s.hl)
  const { select, setView, selectedId } = useMapStore()
  const rf = useReactFlow()
  const [ready, setReady] = useState(false)
  const onDone = useCallback(() => setReady(true), [])
  const { buildings } = data
  const bName = useCallback((id: string) => buildings.find((b) => b.id === id)?.name ?? id, [buildings])
  const where = useCallback((p: DeviceProps) => { const b = buildings.find((x) => x.id === p.building); return `${b?.name ?? '?'} · ${b?.floors.find((f) => f.level === p.level)?.name.trim() ?? p.level + 1}` }, [buildings])

  const ids = useMemo(() => new Set(devices.map((p) => p.id)), [devices])
  const links = useMemo(() => data.links.filter((l) => ids.has(l.a) && ids.has(l.b)), [data.links, ids])
  const ringNode = useMemo(() => { const m = new Map<string, Ring>(); layout.rings.forEach((r) => r.members.forEach((id) => m.set(id, r))); return m }, [layout])
  const ringEdge = useMemo(() => new Set(layout.rings.flatMap((r) => r.edges)), [layout])

  // ---- lencana AP (saat AP disembunyikan) & pemakaian port
  const apHidden = useMemo(() => {
    const out = new Map<string, { n: number; down: number }>()
    if (showAp) return out
    const byId = new Map(data.devices.features.map((f) => [f.properties.id, f.properties]))
    for (const l of data.links) for (const [x, y] of [[l.a, l.b], [l.b, l.a]]) {
      const p = byId.get(x), o = byId.get(y)
      if (p && o && o.type === 'ap' && p.type !== 'ap') { const c = out.get(x) ?? { n: 0, down: 0 }; c.n++; if (effStatus(o, live) === 'down') c.down++; out.set(x, c) }
    }
    return out
  }, [data.devices, data.links, showAp, live])
  const usedPorts = useMemo(() => { const m = new Map<string, number>(); for (const l of data.links) { m.set(l.a, (m.get(l.a) ?? 0) + 1); m.set(l.b, (m.get(l.b) ?? 0) + 1) } return m }, [data.links])

  // ---- node & edge: tidak bergantung pada hover / pencarian
  const nodes: Node[] = useMemo(() => {
    const byId = new Map(devices.map((p) => [p.id, p]))
    const out: Node[] = []
    for (const g of layout.groups) {
      const bid = g.id.slice(2), n = devices.filter((p) => p.building === bid).length
      out.push({ id: g.id, type: 'frame', position: { x: g.x, y: g.y }, data: { label: bName(bid), sub: `${n} perangkat` }, style: { width: g.w, height: g.h }, draggable: false, selectable: false, focusable: false, zIndex: -3 })
    }
    for (const r of layout.rings) {
      if (!r.frame) continue
      const h = ringHealth.get(r.id) ?? { health: 'ok' as Health, detail: '' }
      out.push({ id: r.id, type: 'ring', position: { x: r.frame.x, y: r.frame.y }, data: { count: r.members.length, health: h.health, detail: h.detail } satisfies RingFrameData, style: { width: r.frame.w, height: r.frame.h }, draggable: false, selectable: false, focusable: false, zIndex: -2 })
    }
    for (const c of layout.clusters) out.push({ id: c.id, type: 'comb', position: { x: c.x, y: c.y }, data: { label: `${layout.nodes.filter((n) => n.parent === c.id).length} perangkat`, sub: '' }, style: { width: c.w, height: c.h }, draggable: false, selectable: false, focusable: false, zIndex: -1 })
    for (const b of layout.nodes) {
      const p = byId.get(b.id)
      if (!p) continue
      const lit = hl?.devices.includes(p.id)
      out.push({
        id: p.id, type: 'device', position: { x: b.x, y: b.y }, draggable: false, zIndex: 1,
        data: { p, down: effStatus(p, live) === 'down', where: where(p), apHidden: apHidden.get(p.id)?.n ?? 0, apDown: apHidden.get(p.id)?.down ?? 0, used: usedPorts.get(p.id) ?? 0, hl: lit ? hl!.kind : null, selected: p.id === selectedId, ring: ringNode.has(p.id) } satisfies DevData,
      })
    }
    return out
  }, [layout, devices, live, hl, apHidden, usedPorts, selectedId, ringNode, ringHealth, bName, where])

  const edges: Edge[] = useMemo(() => {
    const route = new Map<string, Route>(layout.edges.map((r) => [r.id, r]))
    const dev = new Map(data.devices.features.map((f) => [f.properties.id, f]))
    return links.flatMap((l) => {
      const r = route.get(l.id), a = dev.get(l.a), b = dev.get(l.b)
      if (!r || !a || !b) return []
      const m = linkMeta(l, a, b)
      const down = effStatus(a.properties, live) === 'down' || effStatus(b.properties, live) === 'down'
      const lit = hl?.links.includes(l.id)
      const backbone = m.scope === 'backbone'
      const text = `${ringEdge.has(l.id) ? 'Ring · ' : ''}${backbone ? 'Backbone · ' : m.scope === 'cross-floor' ? 'Antar lantai · ' : ''}${KIND_LABEL[l.kind]} · ${m.meters.toFixed(0)} m${l.portA || l.portB ? ` · ${l.portA ?? '?'} ↔ ${l.portB ?? '?'}` : ''}`
      const tip = `${a.properties.name} ↔ ${b.properties.name}\n${text}${l.label ? `\n${l.label}` : ''}${down ? '\nSalah satu ujung DOWN' : ''}`
      return [{
        id: l.id, source: l.a, target: l.b, type: 'wire', selectable: false, focusable: false, zIndex: lit ? 3 : 0,
        data: { d: rounded(r.points), labelPos: midOfLongest(r.points), kind: l.kind, down, backbone, ring: ringEdge.has(l.id), text, tip, hl: lit ? hl!.kind : null, showLabel: allLabels } satisfies WireData,
      }]
    })
  }, [layout, links, data.devices, live, hl, allLabels, ringEdge])

  // ---- sorotan: hover (dengan jeda niat) > ring terpilih > pencarian
  const [hover, setHover] = useState<{ kind: 'node' | 'edge'; id: string } | null>(null)
  const enterT = useRef<ReturnType<typeof setTimeout>>(undefined)
  const leaveT = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => { clearTimeout(enterT.current); clearTimeout(leaveT.current) }, [])
  const hoverIn = useCallback((h: { kind: 'node' | 'edge'; id: string }) => { clearTimeout(leaveT.current); clearTimeout(enterT.current); enterT.current = setTimeout(() => setHover(h), 70) }, [])
  const hoverOut = useCallback(() => { clearTimeout(enterT.current); clearTimeout(leaveT.current); leaveT.current = setTimeout(() => setHover(null), 160) }, [])

  const q = query.trim().toLowerCase()
  const focus: Focus = useMemo(() => {
    const incident = (id: string) => new Set(links.filter((l) => l.a === id || l.b === id).map((l) => l.id))
    if (hover?.kind === 'node') {
      const r = ringNode.get(hover.id)
      const ns = new Set([hover.id, ...links.flatMap((l) => (l.a === hover.id ? [l.b] : l.b === hover.id ? [l.a] : []))])
      const es = incident(hover.id)
      if (r) { r.members.forEach((m) => ns.add(m)); r.edges.forEach((e) => es.add(e)) } // ring = satu kesatuan
      return { nodes: ns, edges: es }
    }
    if (hover?.kind === 'edge') { const l = links.find((x) => x.id === hover.id); return l ? { nodes: new Set([l.a, l.b]), edges: new Set([l.id]) } : { nodes: null, edges: null } }
    if (ringHot) { const r = layout.rings.find((x) => x.id === ringHot); if (r) return { nodes: new Set(r.members), edges: new Set(r.edges) } }
    if (q) {
      const m = new Set(devices.filter((p) => `${p.name} ${p.ip} ${p.room} ${bName(p.building)}`.toLowerCase().includes(q)).map((p) => p.id))
      return { nodes: m, edges: new Set(links.filter((l) => m.has(l.a) && m.has(l.b)).map((l) => l.id)) }
    }
    return { nodes: null, edges: null }
  }, [hover, ringHot, q, links, layout, ringNode, devices, bName])

  // fokus ke ring terpilih dari toolbar
  useEffect(() => {
    if (!ready) return
    const ids2 = ringHot ? layout.rings.find((r) => r.id === ringHot)?.members : undefined
    if (ids2?.length) rf.fitView({ nodes: ids2.map((id) => ({ id })), padding: 0.45, duration: 450, maxZoom: 1.3 })
  }, [ringHot, ready, rf, layout])

  const goMap = (id: string) => { const p = data.devices.features.find((f) => f.properties.id === id)?.properties; if (p) { select(p.id, p.level, p.building); setView('peta') } }

  return (
    <div className={`tp-canvas${ready ? ' ready' : ''}`}>
      <FocusCtx.Provider value={focus}>
        <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} nodesDraggable={false} nodesConnectable={false} elementsSelectable={false}
          minZoom={0.08} maxZoom={2} onlyRenderVisibleElements={ready && nodes.length > 150} zoomOnDoubleClick={false}
          onNodeClick={(_, n) => { if (n.type === 'device') goMap(n.id) }}
          onNodeMouseEnter={(_, n) => { if (n.type === 'device') hoverIn({ kind: 'node', id: n.id }) }} onNodeMouseLeave={hoverOut}
          onEdgeMouseEnter={(_, e) => hoverIn({ kind: 'edge', id: e.id })} onEdgeMouseLeave={hoverOut}>
          <AutoFit onDone={onDone} />
          <Background gap={24} />
          <MiniMap pannable zoomable nodeColor={(n) => (n.type === 'device' ? ACCENT[(n.data as DevData).p.type] : n.type === 'ring' ? '#d0bfff' : '#e9ecef')} maskColor="#f1f3f566" />
        </ReactFlow>
      </FocusCtx.Provider>
    </div>
  )
}

function Inner({ data }: { data: Data }) {
  const live = useLiveDevices()
  const rf = useReactFlow()
  const [showAp, setShowAp] = useState(false) // AP disembunyikan dulu; tetap dihitung sebagai lencana di switch
  const [dir, setDir] = useState<Dir>(store('netmap-topo-dir', 'DOWN') as Dir)
  const [grouped, setGrouped] = useState(store('netmap-topo-group', '1') === '1')
  const [allLabels, setAllLabels] = useState(false)
  const [query, setQuery] = useState('')
  const [ringHot, setRingHot] = useState<string | null>(null)

  const { buildings } = data
  const bName = (id: string) => buildings.find((b) => b.id === id)?.name ?? id
  const devices = useMemo(() => data.devices.features.map((f) => f.properties).filter((p) => showAp || p.type !== 'ap'), [data.devices, showAp])
  const ids = useMemo(() => new Set(devices.map((p) => p.id)), [devices])
  const links = useMemo(() => data.links.filter((l) => ids.has(l.a) && ids.has(l.b)), [data.links, ids])

  // tata letak: hanya dihitung ulang bila STRUKTUR berubah (bukan karena status ping, pilihan, atau data lain)
  const structKey = useMemo(() => JSON.stringify([dir, grouped, devices.map((p) => [p.id, p.name, p.type, p.building]), links.map((l) => [l.id, l.a, l.b])]), [dir, grouped, devices, links])
  const layout = useMemo(() => {
    const tn: TNode[] = devices.map((p) => ({ id: p.id, name: p.name, tier: TIER[p.type], group: p.building }))
    const te: TEdge[] = links.map((l) => ({ id: l.id, a: l.a, b: l.b }))
    const usedB = [...new Set(devices.map((p) => p.building))].sort((a, b) => bName(a).localeCompare(bName(b)))
    return layoutTopology(tn, te, usedB.map((b) => ({ id: b, label: bName(b) })), { direction: dir, grouped })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [structKey])

  // kesehatan ring: anggota yang masih UP membentuk berapa rangkaian berurutan?
  const ringHealth = useMemo(() => {
    const byId = new Map(devices.map((p) => [p.id, p]))
    const out = new Map<string, { health: Health; detail: string }>()
    for (const r of layout.rings) {
      const up = r.members.map((m) => { const p = byId.get(m); return p ? effStatus(p, live) === 'up' : false })
      const downN = up.filter((u) => !u).length
      if (downN === 0) { out.set(r.id, { health: 'ok', detail: '' }); continue }
      if (downN === up.length) { out.set(r.id, { health: 'down', detail: '' }); continue }
      // jumlah rangkaian UP melingkar = jumlah transisi DOWN→UP
      let runs = 0
      up.forEach((u, i) => { if (u && !up[(i - 1 + up.length) % up.length]) runs++ })
      out.set(r.id, runs > 1 ? { health: 'split', detail: `${runs} bagian` } : { health: 'degraded', detail: `${downN} DOWN` })
    }
    return out
  }, [layout, devices, live])

  // kunci kanvas: berganti = kanvas baru (disembunyikan sampai fit selesai, lalu memudar masuk)
  const canvasKey = `${dir}|${grouped}|${showAp}`
  useEffect(() => { setRingHot(null) }, [canvasKey])

  const q = query.trim().toLowerCase()
  const matches = useMemo(() => (q ? devices.filter((p) => `${p.name} ${p.ip} ${p.room} ${bName(p.building)}`.toLowerCase().includes(q)).map((p) => p.id) : []), [q, devices]) // eslint-disable-line react-hooks/exhaustive-deps
  const focusMatches = () => { if (matches.length) rf.fitView({ nodes: matches.map((id) => ({ id })), padding: 0.5, duration: 450, maxZoom: 1.3 }) }

  if (!devices.length) return <div className="tp-empty">Belum ada perangkat untuk digambar.<br /><small>{showAp ? '' : 'Access point disembunyikan. '}Tambahkan perangkat di mode edit.</small></div>

  return (
    <>
      <div className="tp-bar">
        <input className="tp-search" placeholder="Cari perangkat, IP, ruang…" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') focusMatches(); if (e.key === 'Escape') setQuery('') }} />
        {q && <small>{matches.length} cocok</small>}
        <div className="seg" role="group" aria-label="Arah tata letak">
          <button className={dir === 'DOWN' ? 'on' : ''} title="Atas → bawah" onClick={() => { setDir('DOWN'); save('netmap-topo-dir', 'DOWN') }}>↓ Atas-bawah</button>
          <button className={dir === 'RIGHT' ? 'on' : ''} title="Kiri → kanan" onClick={() => { setDir('RIGHT'); save('netmap-topo-dir', 'RIGHT') }}>→ Kiri-kanan</button>
        </div>
        <label><input type="checkbox" checked={grouped} onChange={(e) => { setGrouped(e.target.checked); save('netmap-topo-group', e.target.checked ? '1' : '0') }} /> Per gedung</label>
        <label><input type="checkbox" checked={showAp} onChange={(e) => setShowAp(e.target.checked)} /> Tampilkan AP</label>
        <label><input type="checkbox" checked={allLabels} onChange={(e) => setAllLabels(e.target.checked)} /> Label kabel</label>
        <button onClick={() => rf.fitView({ padding: 0.12, duration: 400, maxZoom: 1.2 })} title="Pas ke layar">⤢</button>
        {layout.rings.length > 0 && (
          <div className="tp-rings" role="group" aria-label="Ring">
            {layout.rings.map((r, i) => {
              const h = ringHealth.get(r.id) ?? { health: 'ok' as Health, detail: '' }
              const names = r.members.map((m) => devices.find((p) => p.id === m)?.name ?? m)
              return (
                <button key={r.id} className={ringHot === r.id ? 'on' : ''} style={{ borderColor: HEALTH_COLOR[h.health] }} onClick={() => setRingHot(ringHot === r.id ? null : r.id)}
                  title={`Ring ${i + 1}: ${names.join(' → ')} → ${names[0]}\n${HEALTH_TEXT[h.health]}${h.detail ? ` · ${h.detail}` : ''}\nKlik untuk menyorot dan memperbesar`}>
                  ⟳ Ring {i + 1} <small>{r.members.length}</small> <i style={{ background: HEALTH_COLOR[h.health] }} />
                </button>
              )
            })}
          </div>
        )}
      </div>
      <Canvas key={canvasKey} layout={layout} devices={devices} data={data} allLabels={allLabels} showAp={showAp} query={query} ringHealth={ringHealth} ringHot={ringHot} />
      <div className="topo-legend">
        {(Object.keys(ACCENT) as DeviceType[]).map((t) => <span key={t}><i style={{ background: ACCENT[t] }} />{TYPE_LABEL[t]}</span>)}
        <span><i className="ln" style={{ background: KIND_COLOR.utp }} />UTP</span><span><i className="ln" style={{ background: KIND_COLOR.fiber }} />Fiber</span><span><i className="ln dash" />Wireless</span><span><i className="ln" style={{ background: '#e03131' }} />Ujung DOWN</span>
        <span><i className="ln" style={{ background: RING_COLOR, opacity: 0.45, height: 8 }} />Ring</span>
        <span>Klik perangkat = buka di peta</span>
      </div>
    </>
  )
}

export default function Topology({ data }: { data: Data }) {
  return <div className="topology"><ReactFlowProvider><Inner data={data} /></ReactFlowProvider></div>
}
