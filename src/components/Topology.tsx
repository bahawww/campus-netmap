import { createContext, memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronRight, Maximize2, X } from '../icons'
import { useShallow } from 'zustand/react/shallow'
import { Background, BaseEdge, EdgeLabelRenderer, Handle, MiniMap, Position, ReactFlow, ReactFlowProvider, useNodesInitialized, useReactFlow, type Edge, type EdgeProps, type Node, type NodeProps } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import type { Data } from '../dataStore'
import { buildGraph, impactOf, shortestPath, useAnalysis } from '../analysis'
import { effStatus, useLiveDevices } from '../live'
import { linkMeta } from '../links'
import { useMapStore } from '../store'
import type { DeviceProps, DeviceType, LinkKind } from '../types'
import { NODE_W, NODE_H, layoutTopology, type Layout, type Ring, type Route, type TEdge, type TNode } from '../topology/layout'
import { KIND_NAME, classifyTopology, patternHealth, type Health, type Pattern, type PatternKind } from '../topology/classify'
import { useTheme } from '../theme'
import { check, cx, floating, input } from '../ui'
import { Button } from '@astryxdesign/core/Button'
import { IconButton } from '@astryxdesign/core/IconButton'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { floorName } from '../dataUtil'
import { MAP } from '../mapPalette'
import DeviceIcon from './DeviceIcon'
import TopologyTree from './TopologyTree'
import { unit } from '../format'

const ln = 'h-[3px] w-4.5 rounded-full align-[3px]!'

// Diagram topologi otomatis. Tata letak: src/topology/layout.ts (baris = kedalaman jaringan dari router, jalur = gedung, AP berkelompok
// sebagai sisir, ring dikenali & digambar sebagai satu kesatuan). Komponen ini hanya menggambar.
//
// Anti-kedip: (1) kanvas baru disembunyikan sampai fit-ke-layar selesai lalu memudar masuk; (2) tata letak hanya dihitung ulang bila struktur
// berubah dan kamera tidak ikut digeser; (3) hover/pencarian TIDAK mengubah array node/edge (hanya konteks) sehingga React Flow tak merekonsiliasi
// ulang; (4) hover memakai jeda niat (masuk 70 ms, keluar 160 ms) agar kursor yang melintasi tepi kartu tidak membuat diagram berkedip;
// (5) status ping memakai referensi stabil yang hanya berganti saat status benar-benar berubah.

const TIER: Record<DeviceType, number> = { router: 0, switch: 1, server: 1, ap: 2 }
const TYPE_KEYS: DeviceType[] = ['router', 'switch', 'server', 'ap']
const TYPE_LABEL: Record<DeviceType, string> = { router: 'Router', switch: 'Switch', server: 'Server', ap: 'AP' }
const STATUS_TEXT = { up: 'Normal', down: 'Mati', none: 'Tak diketahui' } as const
const KIND_LABEL: Record<LinkKind, string> = { utp: 'UTP', fiber: 'Fiber', wireless: 'Wireless' }

// Pola topologi: ikon & warna chip (lihat src/topology/classify.ts)
const KIND_ICON: Record<PatternKind, string> = { ring: '⟳', mesh: '⧉', star: '✱', bus: '═', tree: '⋔', p2p: '↔' }
const KIND_HINT: Record<PatternKind, string> = {
  ring: 'Siklus: satu kabel putus, jalur lain masih ada',
  mesh: 'Banyak jalur cadangan antar perangkat',
  star: 'Satu hub dengan ≥ 3 cabang; hub mati = semua cabang putus',
  bus: 'Rantai (daisy chain) ≥ 4 perangkat jaringan; satu titik putus memisah rantai',
  tree: 'Star bertingkat (hierarki) tanpa jalur cadangan',
  p2p: 'Dua perangkat yang hanya tersambung satu sama lain',
}
// Pola tanpa jalur cadangan (star, bus, tree, p2p): anggota mati = sebagian mati, bukan "redundansi hilang"
const healthText = (kind: PatternKind, h: Health) => (h === 'degraded' && kind !== 'ring' && kind !== 'mesh' ? 'Sebagian mati' : h === 'split' && kind !== 'ring' && kind !== 'mesh' ? 'Terputus' : HEALTH_TEXT[h])
const HEALTH_TEXT: Record<Health, string> = { ok: 'Normal', degraded: 'Redundansi hilang', split: 'Terpisah', down: 'Mati', unknown: 'Tidak dipantau' }
const HEALTH_DOT: Record<Health, string> = {
  ok: 'bg-(--color-sig-normal)',
  degraded: 'bg-(--color-sig-warn)',
  split: 'bg-(--color-sig-down)',
  down: 'bg-(--color-sig-down)',
  unknown: 'bg-(--color-sig-unknown)',
}
const RING_FRAME_CLS: Record<Health, string> = {
  ok: 'border border-dashed border-(--color-border-strong) bg-(--color-surface)/40',
  degraded: 'border border-dashed border-(--color-border-strong) border-l-3 [border-left-style:solid] border-l-(--color-sig-warn) bg-(--color-surface)/40',
  split: 'border-2 border-dashed border-(--color-sig-down) bg-(--color-surface)/40',
  down: 'border-2 border-solid border-(--color-sig-down) bg-(--color-surface-error)/50',
  unknown: 'border border-dashed border-(--color-neutral) bg-(--color-surface)/40',
}

interface DevData extends Record<string, unknown> {
  p: DeviceProps; down: boolean; none: boolean; where: string; apHidden: number; apDown: number; used: number
  hl: 'path' | 'impact' | null; selected: boolean; ring: boolean; roles: string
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
  const { p, down, none, where, apHidden, apDown, used, hl, selected, ring, roles } = data
  const state = hl ? 'hl' : f.nodes ? (f.nodes.has(id) ? 'focus' : 'dim') : 'normal'
  return (
    <div className={cx('box-border cursor-pointer overflow-hidden rounded-card border border-(--color-border) bg-(--color-bg) px-2 py-2 text-micro leading-tight transition-[opacity,box-shadow] duration-(--motion-dur-fast) ease-(--motion-ease-out)', state === 'dim' ? 'opacity-20' : '', selected ? 'ring-3 ring-(--color-sig-select)' : hl === 'impact' ? 'ring-3 ring-(--color-sig-down)' : hl ? 'ring-3 ring-(--color-sig-select)' : state === 'focus' ? 'ring-2 ring-(--color-sig-select)' : 'hover:border-(--color-border-strong)')} style={{ width: NODE_W, height: NODE_H }} title={`${p.name}\n${p.ip || 'tanpa IP'}\n${where}`}>
      <Handle type="target" position={Position.Top} className="pointer-events-none opacity-0" />
      <Handle type="source" position={Position.Bottom} className="pointer-events-none opacity-0" />
      <div className="flex items-center gap-1.5">
        <span className={cx('size-2 flex-none rounded-full', down ? 'bg-(--color-error-fill) ring-3 ring-(--color-surface-error)' : none ? 'bg-(--color-neutral)' : 'bg-(--color-sig-normal)')} title={none ? 'Tidak dipantau' : undefined} />
        <b className="min-w-0 flex-1 truncate text-body font-title text-(--color-fg)">{p.name}</b>
        {down && <span className="flex-none rounded-full bg-(--color-error-fill) px-1 py-px text-micro font-figure text-(--color-on-fill)">Mati</span>}
        {(ring || roles) && <span className="flex-none font-bold text-(--color-accent)" title={`Peran: ${roles || 'ring'}`}>{[ring ? '⟳' : '', ...roles.split(', ').filter((r) => r && r !== 'ring').map((r) => KIND_ICON[r as PatternKind] ?? '')].join('')}</span>}
        <span title={TYPE_LABEL[p.type]} className="flex flex-none items-center"><DeviceIcon type={p.type} className="size-4 shrink-0 text-(--color-muted)" /></span>
      </div>
      <div className="truncate text-(--color-muted)">{p.ip || 'tanpa IP'}</div>
      <div className="truncate text-(--color-subtle)">{where}</div>
      <div className="flex gap-2 text-(--color-accent) tabular-nums">
        {p.ports ? <span title="Port terpakai / total">{used}/{p.ports} port</span> : null}
        {apHidden > 0 && <span className={apDown ? 'text-(--color-error)' : ''} title="Access point tersembunyi di bawah perangkat ini">{apHidden} AP{apDown ? ` · ${apDown} mati` : ''}</span>}
      </div>
    </div>
  )
})
const FrameNode = memo(({ data }: NodeProps<Node<FrameData>>) => <div className="pointer-events-none box-border flex size-full items-baseline gap-2 rounded-frame border border-(--color-border) bg-(--color-surface) px-3.5 py-2.5"><b className="text-title font-title text-(--color-fg)">{data.label}</b>{data.sub && <small className="text-(--color-muted)">{data.sub}</small>}</div>)
const CombNode = memo(({ data }: NodeProps<Node<FrameData>>) => <div className="pointer-events-none box-border size-full rounded-card border border-dashed border-(--color-border) bg-(--color-surface-2) px-2.5 py-1 text-(--color-muted)"><small>{data.label}</small></div>)
const RingFrameNode = memo(({ data }: NodeProps<Node<RingFrameData>>) => (
  <div className={cx('pointer-events-none relative box-border size-full rounded-frame', RING_FRAME_CLS[data.health])}>
    <span className="pointer-events-auto absolute top-1.5 left-2.5 flex cursor-help items-center gap-1.5 rounded-chip border border-(--color-border) bg-(--color-bg) px-2 py-px text-micro whitespace-nowrap text-(--color-fg) tabular-nums" title={`Ring ${data.count} perangkat · ${HEALTH_TEXT[data.health]}${data.detail ? ` · ${data.detail}` : ''}`}>
      ⟳ Ring · {data.count} <i className={cx('inline-block size-2 rounded-full', HEALTH_DOT[data.health])} />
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
  const dark = useTheme((s) => s.dark)
  if (!data) return null
  const pal = dark ? MAP.dark : MAP.light
  const { d, labelPos, kind, down, backbone, ring, text, tip, hl, showLabel } = data
  const state = f.edges ? (f.edges.has(id) ? 'focus' : 'dim') : 'normal'
  const color = hl ? (hl === 'impact' ? pal.sig.down : pal.sig.select) : down ? pal.sig.down : pal.link[kind]
  const width = hl ? 3.5 : backbone ? 3 : state === 'focus' ? 2.5 : ring ? 2 : 1.5
  return (
    <>
      {ring && state !== 'dim' && <path d={d} fill="none" stroke={pal.sig.select} strokeWidth={10} strokeOpacity={0.14} strokeLinecap="round" strokeLinejoin="round" />}
      <path d={d} fill="none" stroke="transparent" strokeWidth={14} className="cursor-help [pointer-events:stroke]"><title>{tip}</title></path>
      <BaseEdge id={id} path={d} style={{ stroke: color, strokeWidth: kind === 'fiber' ? width + 2 : width, opacity: state === 'dim' ? 0.12 : 1, strokeDasharray: kind === 'wireless' ? '7 5' : undefined, strokeLinecap: 'round', strokeLinejoin: 'round', transition: 'opacity .15s' }} />
      {kind === 'fiber' && <path d={d} fill="none" stroke={pal.surface.bg} strokeWidth={Math.max(1, width - 1)} opacity={state === 'dim' ? 0.12 : 1} strokeLinecap="round" strokeLinejoin="round" className="pointer-events-none" />}
      {(showLabel || state === 'focus' || hl) && state !== 'dim' && (
        <EdgeLabelRenderer>
          <div className={cx('pointer-events-none absolute z-5 rounded-chip border bg-(--color-bg) px-2 py-px text-micro whitespace-nowrap', down ? 'border-(--color-sig-down) text-(--color-error)' : backbone ? 'border-(--color-border-strong) text-(--color-fg)' : 'border-(--color-border) text-(--color-muted)')} style={{ transform: `translate(-50%, -50%) translate(${labelPos.x}px, ${labelPos.y}px)` }}>{text}</div>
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
  ringHealth: Map<string, { health: Health; detail: string }>; hot: Pick<Pattern, 'members' | 'edges'> | null; roles: Map<string, string>
}

function Canvas({ layout, devices, data, allLabels, showAp, query, ringHealth, hot, roles }: CanvasProps) {
  const dark = useTheme((s) => s.dark)
  const live = useLiveDevices()
  const hl = useAnalysis((s) => s.hl)
  const { select, setView, selectedId } = useMapStore(useShallow((s) => ({ select: s.select, setView: s.setView, selectedId: s.selectedId })))
  const setHl = useAnalysis((s) => s.set)
  const setPathFrom = useAnalysis((s) => s.setPathFrom)
  const setPathTo = useAnalysis((s) => s.setPathTo)
  const setImpactId = useAnalysis((s) => s.setImpactId)
  const sim = useAnalysis((s) => s.sim)
  const toggleSimDevice = useAnalysis((s) => s.toggleSimDevice)
  const toggleSimLink = useAnalysis((s) => s.toggleSimLink)
  const [sel, setSel] = useState<string | null>(null) // perangkat yang dipilih untuk kartu info (sentuh tidak punya hover)
  useEffect(() => {
    if (!sel) return
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setSel(null) }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [sel])
  const rf = useReactFlow()
  const [ready, setReady] = useState(false)
  const onDone = useCallback(() => setReady(true), [])
  const { buildings } = data
  const bName = useCallback((id: string) => buildings.find((b) => b.id === id)?.name ?? id, [buildings])
  const where = useCallback((p: DeviceProps) => { const b = buildings.find((x) => x.id === p.building); return `${b?.name ?? '?'} · ${floorName(b, p.level)}` }, [buildings])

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
        ariaLabel: `${p.name}, ${TYPE_LABEL[p.type]}, ${p.ip || 'tanpa IP'}, ${STATUS_TEXT[effStatus(p, live)]}`,
        data: { p, down: effStatus(p, live) === 'down', none: effStatus(p, live) === 'none', where: where(p), apHidden: apHidden.get(p.id)?.n ?? 0, apDown: apHidden.get(p.id)?.down ?? 0, used: usedPorts.get(p.id) ?? 0, hl: lit ? hl!.kind : null, selected: p.id === selectedId || p.id === sel, ring: ringNode.has(p.id), roles: roles.get(p.id) ?? '' } satisfies DevData,
      })
    }
    // width/height eksplisit: tanpa ini MiniMap tidak tahu ukuran node (node tidak dikendalikan lewat onNodesChange) dan tampil kosong
    return out.map((n) => (typeof n.style?.width === 'number' ? { ...n, width: n.style.width as number, height: n.style.height as number } : { ...n, width: NODE_W, height: NODE_H }))
  }, [layout, devices, live, hl, apHidden, usedPorts, selectedId, sel, ringNode, ringHealth, bName, where, roles])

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
      const text = `${ringEdge.has(l.id) ? 'Ring · ' : ''}${backbone ? 'Backbone · ' : m.scope === 'cross-floor' ? 'Antar lantai · ' : ''}${KIND_LABEL[l.kind]} · ${unit(m.meters, 'm', 0)}${l.portA || l.portB ? ` · ${l.portA ?? '?'} ↔ ${l.portB ?? '?'}` : ''}`
      const tip = `${a.properties.name} ↔ ${b.properties.name}\n${text}${l.label ? `\n${l.label}` : ''}${down ? '\nSalah satu ujung mati' : ''}`
      return [{
        id: l.id, source: l.a, target: l.b, type: 'wire', selectable: false, focusable: false, zIndex: lit ? 3 : 0,
        data: { d: rounded(r.points), labelPos: midOfLongest(r.points), kind: l.kind, down, backbone, ring: ringEdge.has(l.id), text, tip, hl: lit ? hl!.kind : null, showLabel: allLabels } satisfies WireData,
      }]
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, links, data.devices, data.buildings, live, hl, allLabels, ringEdge]) // data.buildings: tinggi lantai (links.ts) memengaruhi panjang kabel

  // ---- sorotan: hover (dengan jeda niat) > pola terpilih > pencarian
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
    if (hot) return { nodes: new Set(hot.members), edges: new Set(hot.edges) }
    if (q) {
      const m = new Set(devices.filter((p) => `${p.name} ${p.ip} ${p.room} ${bName(p.building)}`.toLowerCase().includes(q)).map((p) => p.id))
      return { nodes: m, edges: new Set(links.filter((l) => m.has(l.a) && m.has(l.b)).map((l) => l.id)) }
    }
    return { nodes: null, edges: null }
  }, [hover, hot, q, links, ringNode, devices, bName])

  // fokus ke pola terpilih dari toolbar (anggota yang tersembunyi, mis. AP, dilewati)
  // devices lewat ref: suntingan jarak jauh tidak boleh menggeser kamera (hanya pilihan pola yang boleh)
  const devicesRef = useRef(devices)
  devicesRef.current = devices
  const hotKey = hot ? hot.members.join(',') : ''
  useEffect(() => {
    if (!ready || !hot) return
    const shown = new Set(devicesRef.current.map((p) => p.id))
    const ids2 = hot.members.filter((m) => shown.has(m))
    if (ids2.length) rf.fitView({ nodes: ids2.map((id) => ({ id })), padding: 0.45, duration: 450, maxZoom: 1.3 })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hotKey, ready, rf])

  const selDev = useMemo(() => (sel ? devices.find((p) => p.id === sel) : undefined), [sel, devices])
  // sama dengan DeviceDetail/Insights: tulis sorotan ke useAnalysis. Jejak = jalur terpendek ke router terdekat.
  const runImpact = (id: string) => {
    const g = buildGraph(data.devices, data.links)
    const imp = impactOf(g, data.devices, [id])
    setImpactId(id)
    setHl({ kind: 'impact', devices: [id, ...imp.affected], links: imp.lostLinks, source: id })
  }
  const nearestRouter = useMemo(() => {
    if (!sel) return null
    const g = buildGraph(data.devices, data.links)
    let best: { to: string; r: NonNullable<ReturnType<typeof shortestPath>> } | null = null
    for (const f of data.devices.features) {
      if (f.properties.type !== 'router') continue
      const r = shortestPath(g, sel, f.properties.id)
      if (r && (!best || r.meters < best.r.meters)) best = { to: f.properties.id, r }
    }
    return best
  }, [sel, data.devices, data.links])
  const runPath = () => {
    if (!sel || !nearestRouter) return
    setPathFrom(sel); setPathTo(nearestRouter.to)
    setHl({ kind: 'path', devices: nearestRouter.r.nodes, links: nearestRouter.r.links })
  }

  const goMap = (id: string) => { const p = data.devices.features.find((f) => f.properties.id === id)?.properties; if (p) { select(p.id, p.level, p.building); setView('peta') } }

  return (
    <div className={cx('relative min-h-0 flex-1 transition-opacity duration-100 ease-out', ready ? 'opacity-100' : 'opacity-0')}>
      <FocusCtx.Provider value={focus}>
        <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} nodesDraggable={false} nodesConnectable={false} elementsSelectable={false}
          minZoom={0.08} maxZoom={2} onlyRenderVisibleElements={ready && nodes.length > 150} zoomOnDoubleClick={false}
          onNodeClick={(_, n) => { if (n.type !== 'device') return; if (sim) toggleSimDevice(n.id); else setSel((c) => (c === n.id ? null : n.id)) }} onEdgeClick={(_, e) => { if (sim) toggleSimLink(e.id) }} onNodeDoubleClick={(_, n) => { if (n.type === 'device') goMap(n.id) }} onPaneClick={() => setSel(null)}
          onNodeMouseEnter={(_, n) => { if (n.type === 'device') hoverIn({ kind: 'node', id: n.id }) }} onNodeMouseLeave={hoverOut}
          onEdgeMouseEnter={(_, e) => hoverIn({ kind: 'edge', id: e.id })} onEdgeMouseLeave={hoverOut}>
          <AutoFit onDone={onDone} />
          <Background color={(dark ? MAP.dark : MAP.light).surface.border} gap={24} />
          <MiniMap pannable zoomable nodeColor={(n) => { const pal = dark ? MAP.dark : MAP.light; return n.type === 'device' ? ((n.data as DevData).down ? pal.sig.down : pal.sig.normal) : n.type === 'ring' ? pal.surface.borderStrong : pal.surface.surface2 }} nodeStrokeColor={(dark ? MAP.dark : MAP.light).surface.borderStrong} nodeStrokeWidth={1} maskColor={`${(dark ? MAP.dark : MAP.light).ground}a6`} className="overflow-hidden rounded-card border border-(--color-border) !bg-(--color-bg) shadow-float" />
        </ReactFlow>
      </FocusCtx.Provider>
      {selDev && (
        <div className={cx(floating, 'absolute bottom-14 left-3 z-10 w-[min(20rem,calc(100%-24px))] p-3 text-caption text-(--color-muted)')} role="dialog" aria-label={`Info ${selDev.name}`}>
          <div className="flex items-start gap-2">
            <DeviceIcon type={selDev.type} className="mt-0.5 size-4 shrink-0" />
            <b className="min-w-0 flex-1 truncate text-body font-title text-(--color-fg)">{selDev.name}</b>
            <span className="flex-none rounded-full border border-(--color-border) bg-(--color-surface) px-1.5 py-px text-micro text-(--color-muted)">{TYPE_LABEL[selDev.type]}</span>
            <IconButton label="Tutup" variant="ghost" size="sm" icon={<X aria-hidden="true" className="size-4 shrink-0" />} onClick={() => setSel(null)} />
          </div>
          <div>{selDev.ip || 'tanpa IP'} · {STATUS_TEXT[effStatus(selDev, live)]}</div>
          <div className="truncate tabular-nums">{where(selDev)} · {usedPorts.get(selDev.id) ?? 0} kabel</div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <Button label="Buka di peta" variant="primary" size="sm" onClick={() => goMap(selDev.id)} />
            <Button label="Jejak jalur" size="sm" isDisabled={!nearestRouter} tooltip={nearestRouter ? 'Jalur terpendek ke router terdekat' : 'Tidak ada jalur ke router'} onClick={runPath} />
            <Button label="Dampak jika mati" size="sm" onClick={() => runImpact(selDev.id)} />
          </div>
        </div>
      )}
    </div>
  )
}

function Inner({ data }: { data: Data }) {
  const dark = useTheme((s) => s.dark)
  const pal = dark ? MAP.dark : MAP.light
  const live = useLiveDevices()
  const rf = useReactFlow()
  const [showAp, setShowAp] = useState(false) // AP disembunyikan dulu; tetap dihitung sebagai lencana di switch
  const [dir, setDir] = useState<Dir>(store('netmap-topo-dir', 'DOWN') as Dir)
  const [grouped, setGrouped] = useState(store('netmap-topo-group', '1') === '1')
  const [allLabels, setAllLabels] = useState(false)
  const [query, setQuery] = useState('')
  const [legendOpen, setLegendOpen] = useState(false) // legenda diciutkan di layar sempit
  const [hotSel, setHotSel] = useState<{ kind: PatternKind; idx: number } | null>(null) // idx -1 = semua pola jenis itu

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
      // anggota tidak dipantau = tidak diketahui: dihitung bukan DOWN; tanpa anggota terpantau = unknown
      const sts = r.members.map((m) => { const p = byId.get(m); return p ? effStatus(p, live) : 'none' })
      const up = sts.map((s) => s !== 'down')
      const downN = sts.filter((s) => s === 'down').length
      if (sts.every((s) => s === 'none')) { out.set(r.id, { health: 'unknown', detail: '' }); continue }
      if (downN === 0) { out.set(r.id, { health: 'ok', detail: '' }); continue }
      if (downN === up.length) { out.set(r.id, { health: 'down', detail: '' }); continue }
      // jumlah rangkaian UP melingkar = jumlah transisi DOWN→UP
      let runs = 0
      up.forEach((u, i) => { if (u && !up[(i - 1 + up.length) % up.length]) runs++ })
      out.set(r.id, runs > 1 ? { health: 'split', detail: `${runs} bagian` } : { health: 'degraded', detail: `${downN} mati` })
    }
    return out
  }, [layout, devices, live])

  // pola topologi dari graf LENGKAP (termasuk AP yang disembunyikan): sifat jaringan, bukan tampilan
  const fullKey = useMemo(() => JSON.stringify([data.devices.features.map((f) => [f.properties.id, f.properties.type]), data.links.map((l) => [l.id, l.a, l.b])]), [data.devices, data.links])
  const cls = useMemo(() => {
    const ids = new Set(data.devices.features.map((f) => f.properties.id))
    return classifyTopology(data.devices.features.map((f) => ({ id: f.properties.id, name: f.properties.name, tier: TIER[f.properties.type] })), data.links.filter((l) => ids.has(l.a) && ids.has(l.b)).map((l) => ({ id: l.id, a: l.a, b: l.b })))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fullKey])
  const byKind = useMemo(() => cls.kinds.map((k) => ({ kind: k, list: cls.patterns.filter((p) => p.kind === k) })), [cls])
  const patHealth = useMemo(() => {
    const st = new Map(data.devices.features.map((f) => [f.properties.id, f.properties]))
    const te = data.links.map((l) => ({ id: l.id, a: l.a, b: l.b }))
    return new Map(cls.patterns.map((p) => [p.id, patternHealth(p, te, (id) => { const d = st.get(id); return d ? effStatus(d, live) : 'none' })]))
  }, [cls, data.devices, data.links, live])
  // peran per perangkat untuk penanda di kartu: hub star, anggota ring/mesh/bus
  const roles = useMemo(() => {
    const m = new Map<string, string[]>()
    for (const p of cls.patterns) for (const id of p.kind === 'star' ? [p.hub!] : p.kind === 'tree' || p.kind === 'p2p' ? [] : p.members) m.set(id, [...(m.get(id) ?? []), p.kind])
    return new Map([...m].map(([id, ks]) => [id, [...new Set(ks)].join(', ')]))
  }, [cls])
  const hot = useMemo(() => {
    if (!hotSel) return null
    const list = cls.patterns.filter((p) => p.kind === hotSel.kind)
    const pick = hotSel.idx < 0 ? list : list.slice(hotSel.idx, hotSel.idx + 1)
    return pick.length ? { members: pick.flatMap((p) => p.members), edges: pick.flatMap((p) => p.edges) } : null
  }, [hotSel, cls])
  const WORST = ['ok', 'unknown', 'degraded', 'split', 'down'] as const
  const worst = (list: Pattern[]) => list.map((p) => patHealth.get(p.id)?.health ?? 'ok').reduce((a, b) => (WORST.indexOf(b) > WORST.indexOf(a) ? b : a), 'ok' as Health)
  // klik chip: semua pola jenis itu → tiap pola satu per satu → mati
  const clickKind = (kind: PatternKind, n: number) => setHotSel((cur) => (!cur || cur.kind !== kind ? { kind, idx: n > 1 ? -1 : 0 } : cur.idx + 1 < n ? { kind, idx: cur.idx + 1 } : null))
  const nameOf = (id: string) => data.devices.features.find((f) => f.properties.id === id)?.properties.name ?? id
  const describe = (p: Pattern) => p.kind === 'star' ? `hub ${nameOf(p.hub!)} · ${p.members.length - 1} cabang` : p.kind === 'ring' ? `${p.members.map(nameOf).join(' → ')} → ${nameOf(p.members[0])}` : p.kind === 'bus' ? p.members.map(nameOf).join(' — ') : p.kind === 'mesh' ? `${p.full ? 'full' : 'partial'} mesh · ${p.members.map(nameOf).join(', ')}` : `${p.members.length} perangkat · ${p.members.slice(0, 6).map(nameOf).join(', ')}${p.members.length > 6 ? ', …' : ''}`

  // kunci kanvas: berganti = kanvas baru (disembunyikan sampai fit selesai, lalu memudar masuk)
  const canvasKey = `${dir}|${grouped}|${showAp}`

  const q = query.trim().toLowerCase()
  const matches = useMemo(() => (q ? devices.filter((p) => `${p.name} ${p.ip} ${p.room} ${bName(p.building)}`.toLowerCase().includes(q)).map((p) => p.id) : []), [q, devices]) // eslint-disable-line react-hooks/exhaustive-deps
  const focusMatches = () => { if (matches.length) rf.fitView({ nodes: matches.map((id) => ({ id })), padding: 0.5, duration: 450, maxZoom: 1.3 }) }

  if (!devices.length) return <div className="absolute inset-0 top-13 flex flex-col items-center justify-center text-center text-body text-(--color-muted)">Belum ada perangkat untuk digambar.<small className="text-(--color-subtle)">{showAp ? '' : 'Access point disembunyikan. '}Tambahkan perangkat di mode edit.</small></div>

  return (
    <>
      <div className={cx(floating, '-order-1 z-9 mx-3 mt-1 flex max-w-[calc(100%-24px)] flex-wrap items-center justify-center gap-2.5 self-center px-2.5 py-1.5 text-caption text-(--color-fg)')}>
        <form
          onSubmit={(e) => { e.preventDefault(); focusMatches() }}
          className="inline-flex items-center gap-1.5"
        >
          <input className={cx(input, 'w-48 py-1')} name="query" aria-label="Cari perangkat di topologi" type="search" placeholder="Cari perangkat, IP, ruang…" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === 'Escape') setQuery('') }} />
        </form>
        {q && <small className="text-(--color-muted) tabular-nums">{matches.length} cocok</small>}
        <SegmentedControl label="Arah tata letak" value={dir} onChange={(v) => { setDir(v as typeof dir); save('netmap-topo-dir', v) }} size="sm">
          <SegmentedControlItem value="DOWN" label="↓ Atas-bawah" />
          <SegmentedControlItem value="RIGHT" label="→ Kiri-kanan" />
        </SegmentedControl>
        <label className="flex cursor-pointer items-center gap-1.5"><input type="checkbox" className={check} checked={grouped} onChange={(e) => { setGrouped(e.target.checked); save('netmap-topo-group', e.target.checked ? '1' : '0') }} /> Per gedung</label>
        <label className="flex cursor-pointer items-center gap-1.5"><input type="checkbox" className={check} checked={showAp} onChange={(e) => setShowAp(e.target.checked)} /> Tampilkan AP</label>
        <label className="flex cursor-pointer items-center gap-1.5"><input type="checkbox" className={check} checked={allLabels} onChange={(e) => setAllLabels(e.target.checked)} /> Label kabel</label>
        <IconButton label="Pas ke layar" size="sm" icon={<Maximize2 aria-hidden="true" className="size-4 shrink-0" />} onClick={() => rf.fitView({ padding: 0.12, duration: 400, maxZoom: 1.2 })} />
        {cls.patterns.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Pola topologi">
            <span className="font-title text-(--color-fg)" title={`Dideteksi otomatis dari semua perangkat dan kabel (termasuk AP).${cls.isolated.length ? `\n${cls.isolated.length} perangkat belum tersambung.` : ''}`}>Topologi: {cls.overall}</span>
            {byKind.map(({ kind, list }) => {
              const h = worst(list), on = hotSel?.kind === kind
              const tip = [`${KIND_NAME[kind]}: ${KIND_HINT[kind]}`, ...list.map((p, i) => { const ph = patHealth.get(p.id); return `${i + 1}. ${describe(p)} · ${healthText(kind, ph?.health ?? 'ok')}${ph?.detail ? ` (${ph.detail})` : ''}` }), list.length > 1 ? 'Klik: semua → satu per satu → selesai' : 'Klik untuk menyorot']
              return (
                <button key={kind} className={cx('inline-flex cursor-pointer items-center gap-1.5 rounded-ctl border px-2.5 py-0.5 text-caption font-title text-(--color-fg)', on ? 'border-(--color-accent) bg-(--color-surface-accent)' : 'border-(--color-border) bg-(--color-bg) hover:bg-(--color-surface)')} aria-pressed={on} onClick={() => clickKind(kind, list.length)} title={tip.join('\n')}>
                  {KIND_ICON[kind]} {KIND_NAME[kind]} <small className="text-(--color-muted) tabular-nums">{on && hotSel.idx >= 0 ? `${hotSel.idx + 1}/${list.length}` : list.length}</small> <i className={cx('inline-block size-2 rounded-full', HEALTH_DOT[h])} />
                </button>
              )
            })}
            {hotSel && <small className="max-w-full text-(--color-accent)">{cls.patterns.filter((p) => p.kind === hotSel.kind).filter((_, i) => hotSel.idx < 0 || i === hotSel.idx).map(describe).join(' · ')}</small>}
          </div>
        )}
      </div>
      <Canvas key={canvasKey} layout={layout} devices={devices} data={data} allLabels={allLabels} showAp={showAp} query={query} ringHealth={ringHealth} hot={hot} roles={roles} />
      <div className={cx(floating, 'absolute bottom-3 left-3 z-6 max-w-[calc(100%-24px)] px-3 py-1.5 text-caption text-(--color-muted) [&_i]:mr-1 [&_i]:inline-block [&_i]:align-[-2px]')}>
        <button type="button" className="inline-flex items-center gap-1 font-title sm:hidden" aria-expanded={legendOpen} onClick={() => setLegendOpen((o) => !o)}>
          <span>Legenda</span>
          {legendOpen ? <ChevronDown aria-hidden="true" className="size-4 shrink-0" /> : <ChevronRight aria-hidden="true" className="size-4" />}
        </button>
        <div className={cx('flex-wrap items-center gap-2.5 sm:flex', legendOpen ? 'mt-1 flex' : 'hidden')}>
        {TYPE_KEYS.map((t) => <span key={t} className="inline-flex items-center gap-1"><DeviceIcon type={t} label={false} />{TYPE_LABEL[t]}</span>)}
        <span><i className="h-[2px] w-4.5 align-[3px]!" style={{ background: pal.link.utp }} />UTP</span>
        <span><i className="h-[4px] w-4.5 border-y align-[3px]!" style={{ borderColor: pal.link.fiber }} />Fiber</span>
        <span><i className="h-[2px] w-4.5 border-t-2 border-dashed align-[3px]!" style={{ borderColor: pal.link.wireless }} />Wireless</span>
        <span><i className={ln} style={{ background: pal.sig.down }} />Ujung mati</span>
        <span><i className={ln} style={{ background: pal.sig.select, opacity: 0.35, height: 8 }} />Ring</span>
        <span>Klik perangkat = info · klik 2× = buka di peta</span>
        </div>
      </div>
    </>
  )
}

// Bawaan: pohon per gedung (Topologi R). Grafik otomatis (ring, pola, simulasi kabel) lewat "Lihat grafik".
export default function Topology({ data }: { data: Data }) {
  const [graph, setGraph] = useState(() => store('netmap-topo-view', 'tree') === 'graph')
  const sim = useAnalysis((s) => s.sim) // simulasi butuh grafik: hanya di sana kabel bisa diklik
  const show = (g: boolean) => { setGraph(g); save('netmap-topo-view', g ? 'graph' : 'tree') }
  return (
    <div className={cx('absolute inset-0 z-5 box-border flex flex-col bg-(--color-bg)', (graph || sim) && 'pt-13')}>
      {graph || sim ? (
        <>
          {!sim && <span className="absolute top-3 left-3 z-10"><Button size="sm" label="Kembali ke pohon" onClick={() => show(false)} /></span>}
          <ReactFlowProvider><Inner data={data} /></ReactFlowProvider>
        </>
      ) : <TopologyTree data={data} onGraph={() => show(true)} />}
    </div>
  )
}
