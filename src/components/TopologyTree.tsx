// Topologi B (pola UniFi): pohon atas-bawah dari gateway di kanvas yang bisa digeser dan di-zoom, gedung lain dilipat
// selama sorot aktif, panel detail bertab (ponsel: panel sebaris di bawah kanvas, tanpa scrim). Mode simulasi: klik perangkat atau kabel untuk
// menganggapnya mati. Jumlah klien tidak digambar: belum ada sumber datanya.
import { Fragment, createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { BaseEdge, EdgeLabelRenderer, Handle, Position, ReactFlow, ReactFlowProvider, useReactFlow, type Edge, type EdgeProps, type Node, type NodeProps } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { useAlarms } from '../alarms'
import { buildGraph, impactOf, useAnalysis } from '../analysis'
import type { Data } from '../dataStore'
import { floorName } from '../dataUtil'
import { Focus, Maximize2, Minus, Plus, Search, X } from '../icons'
import { refocus } from './refocus'
import { pct, unit } from '../format'
import { EmptyFigure } from './EmptyFigure'
import { effStatus, fmtAgo, history, useLive, useLiveDevices, type HourStat } from '../live'
import { useMetrics } from '../metrics/client'
import { usePhone } from '../shell/phone'
import { useMapStore } from '../store'
import { LINK_KIND_LABEL, STATUS_LABEL } from '../labels'
import { NODE_H, NODE_W, tidy, type LNode, type Placed } from '../topology/tidy'
import { buildTree, fold, linkSpeed, type TreeNode } from '../topology/tree'
import type { DeviceProps, Link } from '../types'
import { useQueryState } from '../router'
import DeviceIcon from './DeviceIcon'
import { StatusIcon, type StatusTone } from './StatusIcon'
import { cn } from '../ui/cn'
import { Button, IconButton, SegmentedControl, SegmentedControlItem, Selector, TextInput, ToggleButton, EmptyState, StatusDot } from '../ui'

const KIND = LINK_KIND_LABEL
const TYPE = { router: 'Router', switch: 'Switch', server: 'Server', ap: 'Access point' } as const
// 'cut' = ikut terputus (jalur ke atas melewati perangkat mati); nada sendiri, bukan 'maintenance' (pemeliharaan terjadwal)
type TreeTone = Exclude<StatusTone, 'maintenance'> | 'cut'
const STATE: Record<TreeTone, string> = { up: STATUS_LABEL.up, warning: STATUS_LABEL.warning, down: STATUS_LABEL.down, unknown: STATUS_LABEL.unknown, cut: STATUS_LABEL.unknown }
const DOT: Record<Exclude<TreeTone, 'cut'>, 'success' | 'warning' | 'error' | 'neutral'> = { up: 'success', warning: 'warning', down: 'error', unknown: 'neutral' }
const AP_MAX = 4 // daun AP per induk sebelum diringkas
const BOX = 56 // sisi kotak ikon
const VIEW_OPTS = ['peta', 'topologi'] as const

// Garis legenda dan tombol: kelas statis (dipindai Tailwind); gaya tanpa padanan kelas ada di style satu baris
const LINE = 'inline-block w-4.5 border-t-2 border-muted'
const LINE_DASHED = 'border-dashed'
const LINE_GOOD = 'border-dashed border-success'
const LINE_WARN = 'border-dashed border-warning'
const LINE_DOWN = 'border-dashed border-error'
const CARD_BG = 'bg-fg/4'
const HATCH = (px: number) => `repeating-linear-gradient(135deg, color-mix(in srgb, var(--color-text-secondary) 45%, transparent) 0 2px, transparent 2px ${px}px)`

// ---- Simpul dan kabel kanvas
interface DevData extends Record<string, unknown> { p: DeviceProps; tone: TreeTone; on: boolean; dim: boolean; gateway: boolean }
interface FoldData extends Record<string, unknown> { building: string; title: string; summary: string; down: number }
interface MoreData extends Record<string, unknown> { parent: string; count: number; down: number }
type WireState = 'ok' | 'warn' | 'down' | 'cut' | 'fold'
interface WireData extends Record<string, unknown> { link?: string; sim?: boolean; trunk?: number; card?: boolean; extra?: boolean; label?: string; wireless?: boolean; fiber?: boolean; state: WireState; on?: boolean }

// Simpul kanvas: kolom 112 px (judul, kotak ikon 56 px, IP). Fokus papan ketik dicincin pada kotaknya (group-focus-visible), bukan tombolnya
const NODE = 'flex flex-col items-center gap-0.5 w-28 p-0 bg-transparent border-0 cursor-pointer text-fg outline-none'
const NODE_STYLE = { lineHeight: 1.25 }
const BOX_CLS = 'relative grid place-items-center w-14 h-14 rounded-tile border bg-surface outline-none group-focus-visible:outline-2 group-focus-visible:outline-offset-3 group-focus-visible:outline-accent'
const NAME = 'max-w-28 truncate text-caption font-title bg-bg'
const SUB = 'max-w-28 truncate text-micro bg-bg'
const PAD_2 = { paddingInline: 2, lineHeight: 'inherit' } // 2 px koreksi optik di luar kisi 4 px (px-0.5 ditolak penjaga)

const Act = createContext({ pick: (() => {}) as (id: string) => void, open: (() => {}) as (b: string) => void, more: (() => {}) as (id: string) => void })

const Ports = () => (
  <>
    <Handle type="target" position={Position.Top} isConnectable={false} className="opacity-0 pointer-events-none" />
    <Handle type="source" position={Position.Bottom} isConnectable={false} className="opacity-0 pointer-events-none" />
  </>
)

function DeviceNode({ data: { p, tone, on, dim, gateway } }: NodeProps<Node<DevData>>) {
  const { pick } = useContext(Act)
  const cut = tone === 'cut'
  return (
    <>
      <Ports />
      {/* native: node topologi di kanvas React Flow, bukan tombol aksi biasa */}
      <button type="button" data-dev={p.id} className={cn(NODE, 'group', cut && 'opacity-50', dim && 'opacity-25')} style={NODE_STYLE} aria-pressed={on} aria-label={`${p.name}, ${gateway ? 'Gateway' : TYPE[p.type]}, ${STATE[tone]}`} onClick={() => pick(p.id)}>
        <span className={cn(BOX_CLS, on ? 'border-accent ring-2 ring-accent' : tone === 'down' ? 'border-error' : 'border-field-border')}>
          <DeviceIcon type={p.type} label={false} className="w-7 h-7" />
          <span className="absolute -top-1.25 -end-1.25 grid place-items-center w-4.5 h-4.5 rounded-pill bg-surface"><StatusIcon tone={cut ? 'unknown' : tone} size={14} /></span>
        </span>
        <span className={NAME} style={PAD_2} title={p.name}>{p.name}</span>
        <span className={cn(SUB, tone === 'down' ? 'text-error font-figure' : 'text-muted', !cut && tone !== 'down' && 'font-mono')} style={PAD_2}>{tone === 'down' || cut ? STATE[tone] : p.ip || 'tanpa IP'}</span>
      </button>
    </>
  )
}

function FoldNode({ data }: NodeProps<Node<FoldData>>) {
  const { open } = useContext(Act)
  return (
    <>
      <Ports />
      {/* native: tile gedung terlipat di kanvas, bukan tombol aksi biasa */}
      <button type="button" className="flex flex-col items-center justify-center gap-0.5 w-28 min-h-19 px-1 rounded-tile border border-dashed border-field-border bg-surface text-fg cursor-pointer" aria-label={`Sorot ${data.title}: ${data.summary}${data.down ? `, ${data.down} mati` : ''}`} onClick={() => open(data.building)}>
        <span className="max-w-full overflow-hidden text-center text-caption font-title text-balance line-clamp-2">{data.title}</span>
        <span className="text-micro max-w-full text-center text-balance text-muted">{data.summary}</span>
        {data.down > 0 && <span className="text-micro inline-block px-2 rounded-pill border border-error text-error font-title">{data.down} mati</span>}
      </button>
    </>
  )
}

function MoreNode({ data }: NodeProps<Node<MoreData>>) {
  const { more } = useContext(Act)
  return (
    <>
      <Ports />
      {/* native: node kanvas, bukan tombol aksi biasa */}
      <button type="button" className={cn(NODE, 'group')} style={NODE_STYLE} aria-label={`Tampilkan ${data.count} AP lagi`} onClick={() => more(data.parent)}>
        <span className={cn(BOX_CLS, 'border-field-border')}><b>+{data.count}</b></span>
        <span className={NAME} style={PAD_2}>AP lain</span>
        {data.down > 0 && <span className={cn(SUB, 'text-error font-figure')} style={PAD_2}>{data.down} mati</span>}
      </button>
    </>
  )
}

const GREY = 'color-mix(in srgb, var(--color-text-secondary) 55%, transparent)'
const WIRE_COLOR: Record<WireState, string> = { ok: GREY, warn: 'var(--color-warning)', down: 'var(--color-error)', cut: GREY, fold: GREY }

function Wire({ id, sourceX, sourceY, targetX, targetY, data }: EdgeProps<Edge<WireData>>) {
  const w = data!
  // sisir: turun dari induk, lewat batang di tengah dua kolom, masuk dari sisi kotak
  const midY = sourceY + 14
  const half = (w.card ? NODE_W : BOX) / 2, into = w.card ? 38 : BOX / 2
  const side = w.trunk !== undefined && (targetX > w.trunk ? targetX - half : targetX + half)
  const bus = targetY - (w.extra ? 38 : 26) // jalur cadangan sedikit di atas, supaya tidak menimpa kabel pohon
  const path = w.trunk !== undefined
    ? `M ${sourceX} ${sourceY} V ${midY} H ${w.trunk} V ${targetY + into} H ${side}`
    : `M ${sourceX} ${sourceY} V ${bus} H ${targetX} V ${targetY}`
  // simulasi: area klik hanya ruas milik kabel ini sendiri, karena batang dan palang dipakai bersama saudaranya
  const hit = !w.sim || !w.link ? null : w.trunk !== undefined ? `M ${w.trunk} ${targetY + into} H ${side}`
    : w.extra ? `M ${sourceX} ${bus} H ${targetX}` : `M ${targetX} ${bus} V ${targetY}`
  const dashed = w.extra || w.wireless || w.state === 'down' || w.state === 'fold'
  const color = w.on ? 'var(--color-accent)' : w.wireless && w.state === 'ok' ? 'var(--color-success)' : WIRE_COLOR[w.state]
  return (
    <>
      <BaseEdge id={id} path={path} interactionWidth={0} style={{ stroke: color, strokeWidth: w.on || w.fiber ? 2.5 : 1.5, strokeDasharray: dashed ? '5 4' : undefined, opacity: w.state === 'cut' ? 0.5 : 1 }} />
      {hit && <path d={hit} data-link={w.link} fill="none" stroke="transparent" strokeWidth={24} style={{ cursor: 'pointer' }} />}
      {w.label && (
        <EdgeLabelRenderer>
          <span className="absolute top-0 left-0 px-2 rounded-pill border border-border bg-surface text-muted text-micro whitespace-nowrap pointer-events-none" style={{ lineHeight: '16px', transform: `translate(-50%, -50%) translate(${targetX}px, ${targetY - 13}px)` }}>{w.label}</span>
        </EdgeLabelRenderer>
      )}
    </>
  )
}

const nodeTypes = { dev: DeviceNode, fold: FoldNode, more: MoreNode }
const edgeTypes = { wire: Wire }

// Zoom awal tidak mengecil sampai tak terbaca (label 13 px tetap >= 11 px di layar): bila pohon lebih lebar, pusatkan simpul fokus dan sisanya digeser
function Camera({ at, focus, shape, box }: { at: Map<string, Placed>; focus?: string; shape: string; box: React.RefObject<HTMLDivElement | null> }) {
  const rf = useReactFlow()
  const ready = rf.viewportInitialized
  const phone = usePhone()
  const done = useRef('')
  useEffect(() => {
    const el = box.current
    if (!ready || !el || !at.size || done.current === shape) return
    done.current = shape
    const xs = [...at.values()].map((p) => p.x), ys = [...at.values()].map((p) => p.y)
    const left = Math.min(...xs) - NODE_W / 2, width = Math.max(...xs) + NODE_W / 2 - left, height = Math.max(...ys) + NODE_H
    const zoom = Math.max(phone ? 0.75 : 0.85, Math.min(1, (el.clientWidth - 24) / width, (el.clientHeight - 70) / height))
    const f = focus ? at.get(focus) : undefined
    const cx = width * zoom > el.clientWidth - 24 && f ? f.x : left + width / 2
    // Baris teratas mulai di bawah legenda (12 px jarak), supaya label simpul tidak tertutup pil legenda
    const lg = el.querySelector<HTMLElement>('[data-topo-legend]')
    const top = lg ? lg.offsetTop + lg.offsetHeight + 12 : 20
    const y = f && (f.y + NODE_H) * zoom > el.clientHeight - top - 50 ? Math.max(top, el.clientHeight / 2 - (f.y + BOX / 2) * zoom) : top
    void rf.setViewport({ x: el.clientWidth / 2 - cx * zoom, y, zoom })
  }, [ready, shape, at, focus, box, phone, rf])
  return null
}

// Grup zoom padat, satu keluarga dengan kontrol kamera peta (MapView)
function ZoomButtons() {
  const rf = useReactFlow()
  const btn = (label: string, icon: React.ReactNode, onClick: () => void) => (
    // native: tombol bulat kontrol kanvas, ukuran 40/44 px sendiri
    <button type="button" aria-label={label} title={label} onClick={onClick} className="grid place-items-center p-0 border-0 cursor-pointer text-fg w-10 h-10 coarse:w-11 coarse:h-11 bg-transparent hover:bg-fg/8 focus-visible:outline-2 focus-visible:-outline-offset-3 focus-visible:outline-accent">{icon}</button>
  )
  return (
    <div className={cn('nm-material', 'bg-surface border border-hairline shadow-2 text-fg absolute end-3 top-3 flex flex-col overflow-hidden p-0 rounded-card z-5')} role="group" aria-label="Perbesar peta topologi">
      {btn('Perbesar', <Plus aria-hidden="true" size={20} className="shrink-0" />, () => void rf.zoomIn({ duration: 150 }))}
      <span aria-hidden="true" className="h-px mx-2 bg-border" />
      {btn('Perkecil', <Minus aria-hidden="true" size={20} className="shrink-0" />, () => void rf.zoomOut({ duration: 150 }))}
      <span aria-hidden="true" className="h-px mx-2 bg-border" />
      {btn('Pas layar', <Focus aria-hidden="true" size={20} className="shrink-0" />, () => void rf.fitView({ padding: 0.08, duration: 200, maxZoom: 1, minZoom: 0.05 }))}
    </div>
  )
}

// ---- Panel detail
function Latency({ id, limit, down }: { id: string; limit?: number; down?: boolean }) {
  const [rows, setRows] = useState<{ id: string; list: HourStat[] | null; hour: number }>()
  useEffect(() => {
    let live = true
    history(id, 24)
      .then((list) => { if (live) setRows({ id, list: Array.isArray(list) ? list : null, hour: Math.floor(Date.now() / 3_600_000) }) })
      .catch(() => { if (live) setRows({ id, list: null, hour: 0 }) })
    return () => { live = false }
  }, [id])
  if (rows?.id !== id) return <p className="text-caption text-muted tabular-nums">Memuat latensi 24 jam…</p>
  if (!rows.list) return <p className="text-caption text-muted tabular-nums">Riwayat 24 jam gagal dimuat.</p>
  if (!rows.list.length) return <p className="text-caption text-muted tabular-nums">Belum ada riwayat ping 24 jam.</p>
  const slots = Array.from({ length: 24 }, (_, i) => rows.list!.find((r) => Math.floor(r.t / 3_600_000) === rows.hour - 23 + i))
  const top = Math.max(limit ?? 0, ...slots.map((r) => r?.avg ?? 0), 1) * 1.1
  const over = slots.filter((r) => r?.avg != null && limit && r.avg > limit).length
  const last = [...slots].reverse().find((r) => r?.avg != null)?.avg
  const downHours = slots.filter((r) => r && r.up === 0).length
  return (
    <figure className="m-0">
      <figcaption className="text-caption text-muted tabular-nums">Latensi 24 jam{down ? ' · sekarang tidak merespons' : last != null ? ` · terakhir ${unit(last, 'ms')}` : ''}</figcaption>
      <div className="relative flex items-end gap-0.5 h-16" role="img" aria-label={`Latensi per jam, 24 jam: ${over} jam di atas ambang, ${downHours} jam tidak merespons`}>
        {slots.map((r, i) => {
          const gone = !!r && r.up === 0, over = !!limit && !!r?.avg && r.avg > limit
          return <span key={i} className={cn('flex-1 min-h-0.5', over ? 'bg-warning' : gone ? 'bg-transparent' : !r ? 'bg-border' : 'bg-accent')} style={{ borderRadius: 1, height: !r ? 2 : gone ? '100%' : `${((r.avg ?? 0) / top) * 100}%`, ...(gone && { backgroundImage: HATCH(5) }) }} />
        })}
        {limit ? <i className="absolute inset-x-0 border-t border-dashed border-muted" style={{ bottom: `${(limit / top) * 100}%` }}><i className="absolute end-0 top-0.5 px-1 text-micro not-italic bg-surface text-muted tabular-nums">ambang {unit(limit, 'ms')}</i></i> : null}
      </div>
      <div className="text-micro flex justify-between mt-1 text-muted tabular-nums" aria-hidden="true"><span>24 jam lalu</span><span>0–{unit(top, 'ms')}</span><span>sekarang</span></div>
      {downHours > 0 && <div className="text-micro flex justify-between mt-1 text-muted tabular-nums"><span><span aria-hidden="true" className="inline-block w-2 h-2 me-1 align-middle outline-1 outline-muted/45" style={{ backgroundImage: HATCH(4) }} /> Arsir: jam tidak merespons</span></div>}
    </figure>
  )
}

// overlay: kontrol melayang milik halaman (alat Digital twin), dipasang di pojok kanvas, bukan di bilah
export default function TopologyTree({ data, overlay }: { data: Data; overlay?: ReactNode }) {
  const phone = usePhone()
  const live = useLiveDevices()
  const liveOk = useLive((l) => l.ok)
  const metrics = useMetrics()
  const hl = useAnalysis((a) => a.hl)
  const sim = useAnalysis((a) => a.sim)
  const simDevices = useAnalysis((a) => a.simDevices) // kosong di luar mode simulasi
  const simLinks = useAnalysis((a) => a.simLinks)
  const alarms = useAlarms((a) => a.active)
  const setStoreView = useMapStore((m) => m.setView)
  const [, setViewParam] = useQueryState<'peta' | 'topologi'>('view', 'peta', VIEW_OPTS)
  const [query, setQuery] = useState('')
  const [labels, setLabels] = useState(true)
  const [tab, setTab] = useState('ringkasan')
  const [more, setMore] = useState<Set<string>>(new Set())
  const rootRef = useRef<HTMLDivElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)

  // Perangkat yang dipilih di tempat lain (peta, palette, tautan) juga terpilih di pohon
  const picked = useMapStore((m) => m.selectedId)
  const [sel, setSel] = useState<string | null>(phone ? null : picked) // ponsel: lembar detail tidak membuka sendiri saat masuk
  const [seen, setSeen] = useState(picked)

  const devices = useMemo(() => data.devices.features.map((f) => f.properties), [data.devices])
  const byId = useMemo(() => new Map(devices.map((p) => [p.id, p])), [devices])
  const tree = useMemo(() => buildTree(devices, data.links), [devices, data.links])
  const graph = useMemo(() => buildGraph(data.devices, data.links), [data.devices, data.links])
  const health = useMemo(() => new Map((metrics.devices ?? []).map((m) => [m.id, m.health])), [metrics.devices])
  const statusOf = (p: DeviceProps) => (simDevices.includes(p.id) ? 'down' : effStatus(p, live))
  const downIds = devices.filter((p) => statusOf(p) === 'down').map((p) => p.id)
  const cut = new Set(downIds.length || simLinks.length ? impactOf(graph, data.devices, downIds, simLinks).affected : [])
  const cutAp = [...cut].filter((id) => byId.get(id)?.type === 'ap').length
  const toneOf = (p: DeviceProps): TreeTone => {
    const st = statusOf(p)
    if (st === 'down') return 'down'
    if (cut.has(p.id)) return 'cut'
    return health.get(p.id) === 'warning' ? 'warning' : st === 'up' ? 'up' : 'unknown'
  }

  const building = (id: string) => data.buildings.find((b) => b.id === id)
  const bName = (id: string) => building(id)?.name.trim() ?? id
  const where = (p: DeviceProps) => [bName(p.building), floorName(building(p.building), p.level), data.rooms.features.find((r) => r.properties.id === p.room)?.properties.name].filter(Boolean).join(' · ')

  // Sorot awal: gedung perangkat terpilih, kalau tidak ada gedung dengan masalah terbanyak. undefined = belum ditentukan.
  const [spot, setSpot] = useState<string | null | undefined>(() => (picked ? byId.get(picked)?.building : undefined))
  if (spot === undefined && liveOk && devices.length) {
    const count = new Map<string, number>()
    for (const p of devices) if (statusOf(p) === 'down' || cut.has(p.id)) count.set(p.building, (count.get(p.building) ?? 0) + 1)
    setSpot([...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null)
  }
  if (picked !== seen) {
    setSeen(picked)
    setSel(picked)
    const b = picked ? byId.get(picked)?.building : undefined
    if (spot && b) setSpot(b)
  }

  const kw = query.trim().toLowerCase()
  const match = kw ? new Set(devices.filter((p) => `${p.name} ${p.ip} ${p.room} ${bName(p.building)}`.toLowerCase().includes(kw)).map((p) => p.id)) : null
  const lit = new Set(hl?.devices ?? [])
  const keep = (p: DeviceProps) => (match?.size ? match.has(p.id) : !spot || p.building === spot || p.id === sel || lit.has(p.id))
  const { shown, folded } = fold(tree.roots, keep)

  // jalur dari perangkat terpilih ke akar disorot
  const up = useMemo(() => {
    const parent = new Map<string, { id: string; link: Link }>()
    const walk = (n: TreeNode) => n.kids.forEach((k) => { if (k.link) parent.set(k.p.id, { id: n.p.id, link: k.link }); walk(k) })
    tree.roots.forEach(walk)
    return parent
  }, [tree])
  // simulasi: warna mati/terputus yang bicara, bukan sorotan biru
  const path = new Set<string>(sim ? [] : hl?.links ?? [])
  for (let x = !sim && sel ? up.get(sel) : undefined; x; x = up.get(x.id)) path.add(x.link.id)

  // ---- simpul dan kabel yang digambar
  const nodes: Node[] = []
  const edges: Edge<WireData>[] = []
  const layout: LNode[] = []
  const lnodes = new Map<string, LNode>()
  const important = (p: DeviceProps) => (p.id === sel || lit.has(p.id) || match?.has(p.id) ? 2 : statusOf(p) === 'down' ? 1 : 0)
  const wire = (from: string, to: string, data: WireData) => edges.push({ id: `${from}>${to}`, source: from, target: to, type: 'wire', data: { ...data, sim } })
  const feeds = new Set(folded.map((f) => f.parent)) // AP yang menyuapi kartu lipatan tidak boleh ikut diringkas
  const add = (n: TreeNode): LNode => {
    const self: LNode = { id: n.p.id, kids: [] }
    lnodes.set(n.p.id, self)
    const tone = toneOf(n.p)
    nodes.push({ id: n.p.id, type: 'dev', position: { x: 0, y: 0 }, data: { p: n.p, tone, on: !sim && (sel === n.p.id || lit.has(n.p.id)), dim: !!match && !match.has(n.p.id), gateway: n.p.id === tree.gateway } satisfies DevData })
    const aps = n.kids.filter((k) => k.p.type === 'ap' && !k.kids.length && !feeds.has(k.p.id))
    let hidden: TreeNode[] = []
    if (aps.length > AP_MAX && !more.has(n.p.id)) {
      const order = [...aps].sort((a, b) => important(b.p) - important(a.p))
      const room = Math.max(AP_MAX - 1, order.filter((a) => important(a.p) === 2).length)
      hidden = order.slice(room)
    }
    for (const k of n.kids) {
      if (hidden.includes(k)) continue
      self.kids.push(add(k))
      const kTone = toneOf(k.p)
      const speed = k.link && linkSpeed(k.link)
      wire(n.p.id, k.p.id, {
        link: k.link?.id,
        state: kTone === 'down' || (k.link && simLinks.includes(k.link.id)) ? 'down' : kTone === 'cut' ? 'cut' : kTone === 'warning' ? 'warn' : 'ok',
        wireless: k.link?.kind === 'wireless', fiber: k.link?.kind === 'fiber', on: !!k.link && path.has(k.link.id),
        label: labels && k.link && (k.p.type !== 'ap' || speed) ? speed ?? KIND[k.link.kind] : undefined,
      })
    }
    if (hidden.length) {
      const id = `more:${n.p.id}`
      self.kids.push({ id, kids: [] })
      nodes.push({ id, type: 'more', position: { x: 0, y: 0 }, data: { parent: n.p.id, count: hidden.length, down: hidden.filter((a) => statusOf(a.p) === 'down').length } satisfies MoreData })
      wire(n.p.id, id, { state: tone === 'down' || tone === 'cut' ? 'cut' : 'ok' })
    }
    return self
  }
  shown.forEach((r) => layout.push(add(r)))
  for (const f of folded) {
    const id = `fold:${f.parent ?? ''}/${f.building}`
    const n = (type: string) => f.devices.filter((p) => p.type === type).length
    const summary = [['router', 'router'], ['switch', 'switch'], ['server', 'server'], ['ap', 'AP']].flatMap(([t, word]) => (n(t!) ? `${n(t!)} ${word}` : [])).join(' · ')
    const down = f.devices.filter((p) => statusOf(p) === 'down').length
    nodes.push({ id, type: 'fold', position: { x: 0, y: 0 }, data: { building: f.building, title: bName(f.building), summary, down } satisfies FoldData })
    const parent = f.parent ? lnodes.get(f.parent) : undefined
    if (parent) { parent.kids.push({ id, kids: [] }); wire(f.parent!, id, { state: 'fold', card: true }) }
    else layout.push({ id, kids: [] })
  }
  const at = tidy(layout)
  // jalur cadangan: digambar hanya bila disorot, menempel ke perangkat terpilih, atau simulasi (supaya bisa diputus)
  for (const l of tree.extra) {
    if (!at.has(l.a) || !at.has(l.b) || !(sim || path.has(l.id) || l.a === sel || l.b === sel)) continue
    const [from, to] = at.get(l.a)!.y <= at.get(l.b)!.y ? [l.a, l.b] : [l.b, l.a]
    edges.push({ id: `extra:${l.id}`, source: from, target: to, type: 'wire', data: { link: l.id, sim, state: simLinks.includes(l.id) ? 'down' : 'ok', extra: true, wireless: l.kind === 'wireless', on: path.has(l.id) } })
  }
  for (const node of nodes) {
    const p = at.get(node.id)!
    node.position = { x: p.x - NODE_W / 2, y: p.y }
    node.style = { pointerEvents: 'all' }
  }
  for (const e of edges) if (!e.data!.extra) e.data!.trunk = at.get(e.target)?.trunk

  const pick = (id: string) => {
    if (sim) return useAnalysis.getState().toggleSimDevice(id)
    setSel((cur) => (cur === id ? null : id))
    setTab('ringkasan')
  }
  // ponsel: seleksi di peta ikut dilepas, supaya memilih perangkat yang sama lagi membuka lembarnya
  // Fokus kembali ke simpul yang membuka detail (panel detail dilepas dari DOM)
  const close = () => {
    const id = sel
    setSel(null)
    if (phone && picked === sel) useMapStore.getState().select(null)
    if (id) refocus(`[data-dev="${CSS.escape(id)}"]`)
  }
  const closeRef = useRef(close)
  closeRef.current = close
  // Escape menutup detail, sama dengan inspektor peta; berhenti di sini supaya pintasan Escape halaman tidak ikut jalan
  useEffect(() => {
    if (!sel) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || document.querySelector('dialog[open]')) return
      e.preventDefault()
      e.stopPropagation()
      closeRef.current()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [sel])
  const act = { pick, open: (b: string) => { setQuery(''); setSpot(b) }, more: (id: string) => setMore((m) => new Set(m).add(id)) }
  const toMap = () => { setViewParam('peta'); setStoreView('peta') }
  const goMap = (id: string) => {
    const p = byId.get(id)
    if (!p) return
    useMapStore.getState().select(p.id, p.level, p.building)
    toMap()
  }

  const selDev = sel && !sim ? byId.get(sel) : undefined
  const detail = selDev && (() => {
    const tone = toneOf(selDev)
    const cables = data.links.filter((l) => l.a === selDev.id || l.b === selDev.id)
    const parent = up.get(selDev.id)
    const upDev = parent && byId.get(parent.id)
    const load = parent && metrics.links?.find((l) => l.id === parent.link.id)
    const affected = impactOf(graph, data.devices, [selDev.id]).affected
    const alarm = alarms.find((a) => a.device === selDev.id && a.state !== 'resolved')
    const anomaly = metrics.anomalies?.find((a) => a.device === selDev.id)
    const downSince = live[selDev.id]?.since ?? alarm?.opened
    // Sama dengan inspektur peta (DeviceDetail): 'Mati sejak 1 jam' di baris status kepala, bukan kotak terpisah
    const since = tone === 'down' && downSince ? ` sejak ${fmtAgo(downSince)}` : ''
    const note = tone === 'down' ? null
      : tone === 'cut' ? 'Terputus: jalur ke atas melewati perangkat yang mati.'
        : anomaly ? `${anomaly.title}. ${anomaly.detail}` : tone === 'warning' ? 'Metrik perangkat ini di atas batas normal.' : null
    const channel = selDev.type === 'ap' ? (selDev.channel ? `${selDev.channel}${selDev.band ? ` · ${selDev.band} GHz` : ''}` : '—') : null
    const dead = tone === 'down' || tone === 'cut'
    const usage = load && !dead ? pct(load.utilPct, 0) : '—'
    const stat = (label: string, value: string, hint?: string) => (
      <div className={cn('flex flex-col gap-0.5 grow shrink basis-0 min-w-max max-w-full px-3 py-2 rounded-tile', CARD_BG)}>
        <span className="text-caption text-muted tabular-nums">{label}</span>
        <span className="text-title whitespace-nowrap overflow-hidden text-ellipsis min-w-0 font-title tabular-nums" title={value}>{value}</span>
        {hint && <span className="text-caption text-muted tabular-nums whitespace-nowrap overflow-hidden text-ellipsis min-w-0" title={hint}>{hint}</span>}
      </div>
    )
    const stats = (
      <div className="flex flex-wrap gap-2">
        {stat('Pemakaian', usage, dead ? STATUS_LABEL.down.toLowerCase() : load ? 'kabel uplink' : 'tidak diukur')}
        {stat(channel ? 'Kanal' : 'Port', channel ?? `${cables.length}${selDev.ports ? ` / ${selDev.ports}` : ''}`, channel ? undefined : 'terpakai')}
        {stat('Uplink', upDev?.name ?? (selDev.type === 'router' ? 'Inti' : 'Tidak ada'), parent ? KIND[parent.link.kind] : undefined)}
      </div>
    )
    const actions = (
      <div className="flex gap-2 flex-wrap">
        <Button size={phone ? 'md' : 'sm'} width="100%" variant="primary" label="Temukan di peta" onClick={() => goMap(selDev.id)} />
      </div>
    )
    const cable = parent && [KIND[parent.link.kind], linkSpeed(parent.link), parent.link.portA || parent.link.portB ? `${parent.link.portA ?? '?'} ↔ ${parent.link.portB ?? '?'}` : null, selDev.poeDrawW !== undefined ? `PoE ${selDev.poeDrawW} W` : null].filter(Boolean).join(' · ')
    const row = (k: string, v: string) => <><dt className="text-muted">{k}</dt><dd className="m-0 text-end min-w-0 wrap-anywhere">{v}</dd></>
    const list = (rows: [string, string, string][]) => <ul className="text-caption list-none m-0 p-0">{rows.map(([key, a, b]) => <li key={key} className="flex justify-between gap-3 py-2 border-b border-border wrap-anywhere"><span>{a}</span><span className="text-caption text-muted tabular-nums">{b}</span></li>)}</ul>
    return (
      <div className="flex flex-col gap-3 p-4 text-fg" role="region" aria-label={`Detail ${selDev.name}`}>
        <div className="flex items-start gap-2">
          <DeviceIcon type={selDev.type} label={false} className="w-8 h-8 shrink-0" />
          <div className="flex flex-col gap-0.5 flex-1 min-w-0">
            <h2 className="text-detail flex flex-wrap items-center gap-2 m-0 font-title">{selDev.name}<span className="inline-flex items-center gap-1 text-caption font-body text-muted" style={{ lineHeight: '24px' }}><StatusDot variant={tone === 'cut' ? 'neutral' : DOT[tone]} label={`${STATE[tone]}${since}`} /><span aria-hidden="true">{STATE[tone]}{since}</span></span></h2>
            <span className="text-caption text-muted tabular-nums">{where(selDev)}{phone ? ` · ${selDev.ip || 'tanpa IP'}` : ''}</span>
          </div>
          <IconButton label="Tutup detail" variant="ghost" size="sm" icon={<X aria-hidden="true" size={16} />} onClick={close} />
        </div>
        <SegmentedControl label="Bagian detail perangkat" size="sm" layout="fill" value={tab} onChange={setTab}>
          <SegmentedControlItem value="ringkasan" label="Ringkasan" />
          <SegmentedControlItem value="port" label="Port" />
          <SegmentedControlItem value="atur" label="Pengaturan" />
        </SegmentedControl>
        {tab === 'ringkasan' && (
          <>
            {stats}
            <Latency id={selDev.id} limit={metrics.summary?.latencyTarget} down={dead} />
            {note && <p className={cn('m-0 rounded-tile px-3 py-2 text-caption', tone === 'down' ? 'bg-error/12' : 'bg-warning/12')} role="status">{note}</p>}
            <dl className="grid gap-x-3 gap-y-1 m-0 text-caption" style={{ gridTemplateColumns: 'auto 1fr' }}>
              {row('IP', selDev.ip || 'tanpa IP')}
              {row('MAC', selDev.mac ?? '—')}
              {row('Kabel uplink', cable || (selDev.type === 'router' ? 'Inti kampus' : 'Belum tersambung'))}
              {affected.length > 0 && row(tone === 'down' ? 'Terdampak' : 'Ikut putus bila mati', `${affected.length} perangkat`)}
            </dl>
          </>
        )}
        {tab === 'port' && (cables.length
          ? list(cables.map((l) => {
            const mine = l.a === selDev.id ? l.portA : l.portB
            const other = byId.get(l.a === selDev.id ? l.b : l.a)
            const vlan = mine ? selDev.portInfo?.[mine]?.vlan : undefined
            return [l.id, `${mine ? `${mine} → ` : ''}${other?.name ?? '?'}`, [KIND[l.kind], vlan && `VLAN ${vlan}`].filter(Boolean).join(' · ')]
          }))
          : <p className="text-caption text-muted tabular-nums">Belum ada kabel di perangkat ini.</p>)}
        {tab === 'atur' && (
          <>
            <dl className="grid gap-x-3 gap-y-1 m-0 text-caption" style={{ gridTemplateColumns: 'auto 1fr' }}>
              {row('Jenis', TYPE[selDev.type])}
              {row('Model', selDev.model ?? '—')}
              {selDev.type === 'ap' && row('Daya pancar', `${selDev.txPower ?? 20} dBm`)}
              {selDev.poeBudgetW !== undefined && row('Anggaran PoE', `${selDev.poeBudgetW} W`)}
              {row('Catatan', selDev.notes || '—')}
            </dl>
            <p className="text-caption text-muted tabular-nums">Pengaturan diubah di mode edit peta.</p>
          </>
        )}
        {actions}
      </div>
    )
  })()

  const key = (label: string, line?: string) => <span className="inline-flex items-center gap-1"><i className={cn(LINE, line)} />{label}</span>
  const wireless = data.links.some((l) => l.kind === 'wireless')
  const spotChip = spot && (
    <span className="inline-flex shrink-0 min-w-0 items-center gap-1 min-h-7 ps-3 rounded-pill bg-accent/12 text-fg text-caption font-title whitespace-nowrap" style={{ paddingInlineEnd: 2 }}>
      Spotlight: {bName(spot)}
      <IconButton label="Hapus spotlight" size="sm" variant="ghost" icon={<X aria-hidden="true" size={16} />} onClick={() => setSpot(null)} />
    </span>
  )
  const spotPick = !spot && <Selector label="Spotlight gedung" isLabelHidden size="sm" placeholder="Spotlight gedung" value={undefined} onChange={(v) => setSpot(v ?? null)} options={data.buildings.filter((b) => devices.some((p) => p.building === b.id)).map((b) => ({ value: b.id, label: b.name.trim() }))} />
  const foldedCount = new Set(folded.map((f) => f.building)).size
  // kartu lipatan bisa berada di luar layar: jumlah mati di dalamnya tetap tertulis di bilah
  const foldedDown = folded.reduce((n, f) => n + f.devices.filter((p) => statusOf(p) === 'down').length, 0)
  // Bilah status: satu fakta merah (mati + terdampak), sisanya netral, dipisah garis tipis
  const foldedNote = foldedCount > 0 && <span className="text-caption text-muted tabular-nums">{foldedCount} gedung dilipat{foldedDown ? `, ${foldedDown} mati di dalamnya` : ''}</span>
  const extra = tree.extra.length > 0 && <span className="text-caption text-muted tabular-nums" title={tree.extra.map((l) => `${byId.get(l.a)?.name} ↔ ${byId.get(l.b)?.name}`).join('\n')}>{tree.extra.length} jalur cadangan</span>
  const search = (
    <div className="w-66 phone:w-full">
      <TextInput type="search" size={phone ? 'md' : 'sm'} label="Cari perangkat di topologi" isLabelHidden placeholder="Cari perangkat, IP, gedung" startIcon={<Search aria-hidden="true" size={16} />} value={query} onChange={setQuery} hasClear />
    </div>
  )
  const alert = downIds.length > 0 && <span className="text-caption inline-flex items-center gap-2 font-title text-error tabular-nums" role="status"><span aria-hidden="true" className="w-2 h-2 rounded-pill bg-error" />{downIds.length} mati{cutAp ? ` · ${cutAp} AP terdampak` : ''}</span>
  const sep = <span aria-hidden="true" className="w-px h-3.5 bg-border phone:hidden" />
  const facts = [alert, foldedNote, !phone && extra].filter(Boolean)
  const factRow = facts.length > 0 && <div className="flex min-w-0 flex-wrap items-center gap-0.5 gap-x-3 phone:shrink-0 phone:flex-nowrap phone:whitespace-nowrap">{facts.map((f, i) => <Fragment key={i}>{i > 0 && sep}{f}</Fragment>)}</div>
  const basic = hl && !sim && <Button size={phone ? 'md' : 'sm'} variant="secondary" label="Hapus sorotan" onClick={() => useAnalysis.getState().set(null)} />
  const tools = (
    <>
      <ToggleButton className="nm-toggle-pill" size="sm" label="Label kabel" isPressed={labels} onPressedChange={setLabels} />
      {basic}
      <IconButton size="sm" variant="ghost" label="Layar penuh" tooltip="Layar penuh" icon={<Maximize2 aria-hidden="true" size={16} />} onClick={() => void (document.fullscreenElement ? document.exitFullscreen() : rootRef.current?.requestFullscreen?.())} />
    </>
  )

  return (
    <div ref={rootRef} className="flex flex-col h-full min-h-0 bg-bg text-fg">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-2 phone:px-3 bg-surface border-b border-border">
        {phone ? (
          <>
            {/* Peta ⇄ Topologi: satu pintu di menu '…' (sama di kedua tampilan), bukan kontrol bersegmen yang hanya ada di sini */}
            {search}
            <div className="nm-scroll-fade-x flex w-full items-center gap-3 overflow-x-auto no-scrollbar">
              {spotChip || spotPick}
              {factRow}
            </div>
            {basic}
          </>
        ) : (
          <>
            {spotChip || spotPick}
            {factRow}
            <span className="flex-1" />
            {search}
            {tools}
          </>
        )}
      </div>
      <div className="flex-1 min-h-0 flex flex-row phone:flex-col">
        <div ref={boxRef} className={cn('relative min-w-0', phone && detail ? 'flex-none' : 'flex-1')} style={{ ...(sim && { marginBlockEnd: phone ? 150 : 64 }), ...(phone && !!detail && { height: '42%' }) }}>
          {!devices.length ? <div className="absolute inset-0 grid place-items-center p-6 text-center text-muted"><EmptyState isCompact icon={<EmptyFigure name="Branches" label="Branches: belum ada topologi" />} title="Belum ada perangkat" description="Tambahkan perangkat di mode edit untuk menggambar topologi." /></div> : (
            <Act.Provider value={act}>
              <ReactFlowProvider>
                <ReactFlow aria-label="Pohon topologi" nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} nodesDraggable={false} nodesConnectable={false} nodesFocusable={false} edgesFocusable={false} elementsSelectable={false} minZoom={0.05} maxZoom={1.8} zoomOnDoubleClick={false} onlyRenderVisibleElements={nodes.length > 200} proOptions={{ hideAttribution: true }} onPaneClick={() => !phone && setSel(null)} onEdgeClick={sim ? (_, e) => { const id = (e.data as WireData).link; if (id) useAnalysis.getState().toggleSimLink(id) } : undefined}>
                  <Camera at={at} focus={(sel && at.has(sel) ? sel : undefined) ?? [...(match ?? [])].find((id) => at.has(id)) ?? shown.flatMap(function find(n: TreeNode): string[] { return n.p.building === spot ? [n.p.id] : n.kids.flatMap(find) })[0] ?? shown[0]?.p.id} shape={`${spot}|${kw}|${phone}|${seen}|${phone && detail ? sel : ''}`} box={boxRef} />
                  <ZoomButtons />
                </ReactFlow>
              </ReactFlowProvider>
            </Act.Provider>
          )}
          {overlay}
          <div data-topo-legend className="absolute start-3 top-3 z-5 flex flex-wrap gap-0.5 gap-x-4 px-3 py-2 rounded-pill border border-hairline bg-surface shadow-2 text-micro text-muted" style={{ maxWidth: 'calc(100% - 84px)' }}>
            {key('Kabel')}
            {wireless && key('Nirkabel baik', LINE_GOOD)}
            {wireless && key('Nirkabel waspada', LINE_WARN)}
            {(downIds.length > 0 || simLinks.length > 0) && key('Putus', LINE_DOWN)}
            {folded.length > 0 && key('Dilipat', LINE_DASHED)}
          </div>
        </div>
        {detail && <aside aria-label="Detail perangkat" className={cn('overflow-y-auto border-border bg-surface', phone ? 'w-auto flex-1 min-h-0 border-t pb-8' : 'w-85 shrink-0 border-s')}>{detail}</aside>}
      </div>
    </div>
  )
}
