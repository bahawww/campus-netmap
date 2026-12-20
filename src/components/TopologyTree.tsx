// Topologi (pola UniFi, opsi B): panel kiri 288 (cari, sorot gedung, tampilan, perlu perhatian), kanvas pohon atas-bawah yang bisa
// digeser dan di-zoom, kartu perangkat melayang 336 di kanan. Ponsel (mockup topo-light-390): segmen Peta | Topologi, kapsul gedung dan status, pohon berindentasi baris 48 (masalah dulu), lembar ringkas di bawah.
// Status Terputus: perangkat di hilir perangkat mati (jalur ke atas lewat perangkat mati) tampil abu putus-putus, tidak dihitung mati.
// Mode simulasi: klik perangkat atau kabel untuk menganggapnya mati. Jumlah klien tidak digambar: belum ada sumber datanya.
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { useCriticalFloat } from '../shell/CriticalAlarm'
import type { ReactNode } from 'react'
import { Background, BackgroundVariant, BaseEdge, EdgeLabelRenderer, Handle, Position, ReactFlow, ReactFlowProvider, useReactFlow, type Edge, type EdgeProps, type Node, type NodeProps } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { useAlarms } from '../alarms'
import { buildGraph, impactOf, useAnalysis } from '../analysis'
import type { Data } from '../dataStore'
import { floorName } from '../dataUtil'
import { Building2, Cable, ChevronDown, ChevronRight, CircleAlert, Copy, Focus, Gauge, Map as MapIcon, MapPin, Maximize2, Minus, Network, PanelLeftClose, PanelLeftOpen, Plus, Route, Scissors, Search, Wifi, X } from '../icons'
import { refocus } from './refocus'
import { pct, time, unit } from '../format'
import { EmptyFigure } from './EmptyFigure'
import { effStatus, fmtAgo, history, useLive, useLiveDevices, type HourStat } from '../live'
import { useMetrics } from '../metrics/client'
import { usePhone } from '../shell/phone'
import { useMapStore } from '../store'
import { LINK_KIND_LABEL, STATUS_LABEL } from '../labels'
import { buildTree, fold, linkSpeed, type Folded, type TreeNode } from '../topology/tree'
import type { DeviceProps, Link } from '../types'
import { navigate, useQueryState } from '../router'
import { toast } from '../toast'
import DeviceIcon from './DeviceIcon'
import { cn } from '../ui/cn'
import { Button, DropdownMenu, IconButton, SegmentedControl, SegmentedControlItem, Switch, TextInput, EmptyState, StatusDot } from '../ui'

const KIND = LINK_KIND_LABEL
const TYPE = { router: 'Router', switch: 'Switch', server: 'Server', ap: 'Access point' } as const
// 'cut' = Terputus: jalur ke atas melewati perangkat mati. Status ketiga, tidak dihitung mati.
type TreeTone = 'up' | 'warning' | 'down' | 'unknown' | 'cut'
const CUT_LABEL = 'Terputus'
const STATE: Record<TreeTone, string> = { up: STATUS_LABEL.up, warning: STATUS_LABEL.warning, down: STATUS_LABEL.down, unknown: STATUS_LABEL.unknown, cut: CUT_LABEL }
const DOT: Record<Exclude<TreeTone, 'cut'>, 'success' | 'warning' | 'error' | 'neutral'> = { up: 'success', warning: 'warning', down: 'error', unknown: 'neutral' }
const VIEW_OPTS = ['peta', 'topologi'] as const
const ALL = 'semua'

// Ukuran kanvas (px): kotak ikon 48, kolom 96, sel 112, baris 152
const BOX = 48
const NODE_W = 96
const NODE_H = 112
const CELL = 112
const ROW = 152
const BUS = 24 // palang horizontal 24 px di atas simpul anak
const CARD_W = 336

// Angka, IP, MAC: Inter tabular, nol bergaris
const NUM = 'tabular-nums slashed-zero'

/** Cincin putus-putus abu: tanda status Terputus (12 px, di kisi 4). */
export function CutRing({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 12 12" aria-hidden="true" data-tone="cut" className={cn('inline-block size-3 shrink-0 text-line-strong', className)}>
      <circle cx="6" cy="6" r="4.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="2.2 1.6" />
    </svg>
  )
}

function ToneMark({ tone, label }: { tone: TreeTone; label: string }) {
  return tone === 'cut' ? <span role="img" aria-label={label} className="inline-flex"><CutRing /></span> : <StatusDot variant={DOT[tone]} label={label} />
}

// ---- Simpul dan kabel kanvas
interface DevData extends Record<string, unknown> { p: DeviceProps; tone: TreeTone; on: boolean; dim: boolean; gateway: boolean; sub: string; note?: string; noteTone?: 'error' | 'warning' | 'muted' }
interface FoldData extends Record<string, unknown> { building: string; title: string; summary: string; down: number }
interface PillData extends Record<string, unknown> { parent: string; count: number }
interface ZoneData extends Record<string, unknown> { name: string; ap: number; total: number }
type WireState = 'ok' | 'warn' | 'down' | 'cut' | 'fold'
interface WireData extends Record<string, unknown> { link?: string; sim?: boolean; extra?: boolean; label?: string; trunkLabel?: string; wireless?: boolean; fiber?: boolean; state: WireState; on?: boolean }

const NODE = 'flex flex-col items-center gap-1 w-24 p-0 bg-transparent border-0 cursor-pointer text-fg outline-none'
const BOX_CLS = 'relative grid place-items-center rounded-panel border bg-surface outline-none group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-interactive'
const NAME = 'max-w-24 truncate text-caption font-emphasis'
const SUB = 'max-w-24 truncate text-caption'

const Act = createContext({ pick: (() => {}) as (id: string) => void, open: (() => {}) as (b: string) => void, more: (() => {}) as (id: string) => void })

const Ports = () => (
  <>
    <Handle type="target" position={Position.Top} isConnectable={false} className="opacity-0 pointer-events-none" />
    <Handle type="source" position={Position.Bottom} isConnectable={false} className="opacity-0 pointer-events-none" />
  </>
)

function DeviceNode({ data: { p, tone, on, dim, gateway, sub, note, noteTone } }: NodeProps<Node<DevData>>) {
  const { pick } = useContext(Act)
  const cut = tone === 'cut', down = tone === 'down'
  return (
    <>
      <Ports />
      {/* native: simpul topologi di kanvas React Flow, bukan tombol aksi biasa */}
      <button type="button" data-dev={p.id} data-tone={tone} className={cn(NODE, 'group', dim && 'opacity-40')} aria-pressed={on} aria-label={`${p.name}, ${gateway ? 'Gateway' : TYPE[p.type]}, ${STATE[tone]}`} onClick={() => pick(p.id)}>
        {/* Mockup: kotak 48 (Terputus 40, garis putus-putus), cincin pilihan 2 px berjarak 4 */}
        <span className={cn(BOX_CLS, cut ? 'w-10 h-10 border-dashed border-line-strong' : 'w-12 h-12', down ? 'border-status-danger bg-status-danger-surface' : !cut && 'border-line-strong', on && 'ring-2 ring-interactive ring-offset-4 ring-offset-canvas')}>
          <DeviceIcon type={p.type} label={false} className={cn(cut ? 'w-5 h-5' : 'w-6 h-6', down ? 'text-status-danger' : cut ? 'text-fg-subtle' : 'text-fg')} />
          {!cut && <StatusDot variant={DOT[tone]} label={STATE[tone]} className="absolute -top-1 -end-1 ring-2 ring-canvas" />}
        </span>
        <span className={cn(NAME, cut && 'text-fg-muted')} title={p.name}>{p.name}</span>
        <span className={cn(SUB, NUM, 'text-fg-muted')}>{sub}</span>
        {note && <span className={cn(SUB, 'font-emphasis', noteTone === 'error' ? 'text-status-danger' : noteTone === 'warning' ? 'text-status-warn' : 'text-fg-muted')}>{note}</span>}
      </button>
    </>
  )
}

function FoldNode({ data }: NodeProps<Node<FoldData>>) {
  const { open } = useContext(Act)
  return (
    <>
      <Ports />
      {/* native: kartu gedung terlipat di kanvas, bukan tombol aksi biasa */}
      <button type="button" className="flex flex-col items-center justify-center gap-1 w-24 min-h-20 px-2 py-2 rounded-panel border border-dashed border-line-input bg-surface text-fg cursor-pointer outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive" aria-label={`Sorot ${data.title}: ${data.summary}${data.down ? `, ${data.down} mati` : ''}`} onClick={() => open(data.building)}>
        <span className="max-w-full truncate text-body font-emphasis">{data.title}</span>
        <span className={cn('max-w-full text-center text-caption text-fg-muted', NUM)}>{data.summary}</span>
        {data.down > 0 && <span className={cn('text-caption text-status-danger', NUM)}>{data.down} mati</span>}
      </button>
    </>
  )
}

// AP sehat yang dilipat jadi satu kapsul: "6 AP"
function PillNode({ data }: NodeProps<Node<PillData>>) {
  const { more } = useContext(Act)
  return (
    <>
      <Ports />
      <div className="flex w-24 justify-center">
        {/* native: kapsul lipatan AP di kanvas, bukan tombol aksi biasa */}
        <button type="button" className={cn('inline-flex h-7 coarse:h-11 items-center gap-2 px-3 rounded-pill border border-line-strong bg-surface text-caption font-emphasis text-fg cursor-pointer outline-none hover:bg-surface-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive', NUM)} aria-label={`Tampilkan ${data.count} AP yang dilipat`} onClick={() => more(data.parent)}>
          <Wifi aria-hidden="true" size={16} className="size-4 shrink-0" />
          {data.count} AP
          <StatusDot variant="success" label={STATUS_LABEL.up} />
        </button>
      </div>
    </>
  )
}

// Area dampak: latar merah tipis di bawah perangkat mati dan perangkat terputus di hilirnya
function ZoneNode({ data }: NodeProps<Node<ZoneData>>) {
  return (
    <div className="relative size-full rounded-card border border-status-danger/20 bg-status-danger-surface pointer-events-none" aria-hidden="true">
      <span className={cn('absolute inset-x-4 bottom-3 truncate text-caption text-fg-muted', NUM)}>
        <span className="font-emphasis text-status-danger">Dampak {data.name}</span>, {data.ap ? `${data.ap} AP` : `${data.total} perangkat`}
      </span>
    </div>
  )
}

const WIRE_COLOR: Record<WireState, string> = { ok: 'var(--color-fg-subtle)', warn: 'var(--color-status-warn-dot)', down: 'var(--color-status-danger)', cut: 'var(--color-fg-subtle)', fold: 'var(--color-fg-subtle)' }
const LABEL_CLS = cn('absolute top-0 left-0 inline-flex h-5 items-center px-2 rounded-pill border border-line bg-surface text-caption font-emphasis text-fg-muted whitespace-nowrap pointer-events-none', NUM)

function Wire({ id, sourceX, sourceY, targetX, targetY, data }: EdgeProps<Edge<WireData>>) {
  const w = data!
  // bus: turun dari induk, palang 24 px di atas anak, lalu turun ke anak. Jalur cadangan sedikit lebih tinggi agar tidak menimpa.
  const bus = targetY - (w.extra ? BUS + 12 : BUS)
  const path = `M ${sourceX} ${sourceY} V ${bus} H ${targetX} V ${targetY}`
  // simulasi: area klik hanya ruas milik kabel ini sendiri (palang dipakai bersama saudaranya)
  const hit = !w.sim || !w.link ? null : w.extra ? `M ${sourceX} ${bus} H ${targetX}` : `M ${targetX} ${bus} V ${targetY}`
  const dashed = w.extra || w.wireless || w.state === 'down' || w.state === 'cut' || w.state === 'fold'
  const color = w.on ? 'var(--color-interactive)' : w.state !== 'ok' ? WIRE_COLOR[w.state] : w.wireless ? 'var(--color-status-ok)' : w.fiber ? 'var(--color-interactive)' : WIRE_COLOR.ok
  return (
    <>
      <BaseEdge id={id} path={path} interactionWidth={0} style={{ stroke: color, strokeWidth: w.on ? 3 : w.state === 'down' || (w.fiber && w.state === 'ok') ? 2 : 1.25, strokeDasharray: !dashed ? undefined : w.state === 'cut' || w.state === 'fold' ? '3 4' : '5 4' }} />
      {hit && <path d={hit} data-link={w.link} fill="none" stroke="transparent" strokeWidth={24} style={{ cursor: 'pointer' }} />}
      {(w.label || w.trunkLabel) && (
        <EdgeLabelRenderer>
          {w.trunkLabel && <span className={LABEL_CLS} style={{ transform: `translate(-50%, -50%) translate(${sourceX}px, ${(sourceY + bus) / 2}px)` }}>{w.trunkLabel}</span>}
          {w.label && <span className={LABEL_CLS} style={{ transform: `translate(-50%, -50%) translate(${targetX}px, ${targetY - BUS / 2}px)` }}>{w.label}</span>}
        </EdgeLabelRenderer>
      )}
    </>
  )
}

const nodeTypes = { dev: DeviceNode, fold: FoldNode, pill: PillNode, zone: ZoneNode }
const edgeTypes = { wire: Wire }

// ---- Tata letak: anak berdampingan dalam satu baris di bawah induknya (pola UniFi)
interface LNode { id: string; kids: LNode[] }
interface Placed { x: number; y: number }
function rowLayout(roots: LNode[]): Map<string, Placed> {
  const at = new Map<string, Placed>()
  const memo = new Map<LNode, number>()
  const width = (n: LNode): number => {
    if (!memo.has(n)) memo.set(n, Math.max(CELL, n.kids.reduce((s, k) => s + width(k), 0)))
    return memo.get(n)!
  }
  const place = (n: LNode, left: number, y: number) => {
    const w = width(n)
    at.set(n.id, { x: left + w / 2, y })
    let x = left + (w - n.kids.reduce((s, k) => s + width(k), 0)) / 2
    for (const k of n.kids) { place(k, x, y + ROW); x += width(k) }
  }
  let left = 0
  for (const r of roots) { place(r, left, 0); left += width(r) + CELL / 2 }
  return at
}

// Zoom awal tidak mengecil sampai tak terbaca: bila pohon lebih lebar, pusatkan simpul fokus dan sisanya digeser
function Camera({ at, focus, shape, box, inset }: { at: Map<string, Placed>; focus?: string; shape: string; box: React.RefObject<HTMLDivElement | null>; inset: number }) {
  const rf = useReactFlow()
  const ready = rf.viewportInitialized
  const done = useRef('')
  useEffect(() => {
    const el = box.current
    if (!ready || !el || !at.size || done.current === shape) return
    done.current = shape
    const xs = [...at.values()].map((p) => p.x), ys = [...at.values()].map((p) => p.y)
    const left = Math.min(...xs) - NODE_W / 2, width = Math.max(...xs) + NODE_W / 2 - left, height = Math.max(...ys) + NODE_H
    const room = el.clientWidth - inset - 48
    const zoom = Math.max(0.8, Math.min(1, room / width, (el.clientHeight - 128) / height))
    const f = focus ? at.get(focus) : undefined
    const cx = width * zoom > room && f ? f.x : left + width / 2
    // Baris teratas mulai di bawah chip kanvas (16 px jarak)
    const chips = el.querySelector<HTMLElement>('[data-topo-chips]')
    const top = chips ? chips.offsetTop + chips.offsetHeight + 16 : 24
    const y = f && (f.y + NODE_H) * zoom > el.clientHeight - top - 72 ? Math.max(top, el.clientHeight / 2 - (f.y + BOX / 2) * zoom) : top
    void rf.setViewport({ x: (el.clientWidth - inset) / 2 - cx * zoom, y, zoom })
  }, [ready, shape, at, focus, box, inset, rf])
  return null
}

// Grup zoom: kapsul tegak di pojok kanan bawah kanvas
function ZoomButtons({ className, onFull }: { className?: string; onFull: () => void }) {
  const rf = useReactFlow()
  const sep = <span aria-hidden="true" className="h-px bg-line" />
  // Toast alarm kritis desktop melayang kanan bawah: grup zoom naik di atasnya (sama dengan kontrol kamera twin)
  const toastH = useCriticalFloat((s) => (s.on ? s.h : 0))
  return (
    <div style={toastH ? { bottom: toastH + 36 } : undefined} className={cn('absolute bottom-4 z-5 flex flex-col overflow-hidden rounded-panel border border-line bg-surface', className)} role="group" aria-label="Perbesar peta topologi">
      <IconButton size="md" variant="ghost" label="Perbesar" tooltip="Perbesar" icon={<Plus aria-hidden="true" size={16} />} onClick={() => void rf.zoomIn({ duration: 150 })} />
      {sep}
      <IconButton size="md" variant="ghost" label="Perkecil" tooltip="Perkecil" icon={<Minus aria-hidden="true" size={16} />} onClick={() => void rf.zoomOut({ duration: 150 })} />
      {sep}
      <IconButton size="md" variant="ghost" label="Pas layar" tooltip="Pas layar" icon={<Focus aria-hidden="true" size={16} />} onClick={() => void rf.fitView({ padding: 0.08, duration: 200, maxZoom: 1, minZoom: 0.05 })} />
      {sep}
      <IconButton size="md" variant="ghost" label="Layar penuh" tooltip="Layar penuh" icon={<Maximize2 aria-hidden="true" size={16} />} onClick={onFull} />
    </div>
  )
}

// ---- Riwayat ping 7 hari: uptime 7 hari dan grafik latensi 24 jam
interface Hist { id: string; list: HourStat[] | null; hour: number }
function useHistory(id: string | undefined): Hist | undefined {
  const [rows, setRows] = useState<Hist>()
  useEffect(() => {
    if (!id) return
    let live = true
    history(id, 168)
      .then((list) => { if (live) setRows({ id, list: Array.isArray(list) ? list : null, hour: Math.floor(Date.now() / 3_600_000) }) })
      .catch(() => { if (live) setRows({ id, list: null, hour: 0 }) })
    return () => { live = false }
  }, [id])
  return rows?.id === id ? rows : undefined
}
const uptime7 = (h?: Hist) => {
  const list = h?.list ?? []
  const n = list.reduce((s, r) => s + r.n, 0)
  return n ? pct((list.reduce((s, r) => s + r.up, 0) / n) * 100, 1) : '—'
}

function Latency({ rows, limit, down }: { rows: Hist | undefined; limit?: number; down?: boolean }) {
  if (!rows) return <p className={cn('m-0 text-caption text-fg-muted', NUM)}>Memuat latensi 24 jam…</p>
  if (!rows.list) return <p className="m-0 text-caption text-fg-muted">Riwayat 24 jam gagal dimuat.</p>
  const slots = Array.from({ length: 24 }, (_, i) => rows.list!.find((r) => Math.floor(r.t / 3_600_000) === rows.hour - 23 + i))
  if (!slots.some(Boolean)) return <p className="m-0 text-caption text-fg-muted">Belum ada riwayat ping 24 jam.</p>
  const top = Math.max(limit ?? 0, ...slots.map((r) => r?.avg ?? 0), 1) * 1.1
  const over = slots.filter((r) => r?.avg != null && limit && r.avg > limit).length
  const last = [...slots].reverse().find((r) => r?.avg != null)?.avg
  const downHours = slots.filter((r) => r && r.up === 0).length
  return (
    <figure className="m-0 flex flex-col gap-2">
      <figcaption className={cn('flex justify-between text-caption text-fg-muted', NUM)}>
        <span>Latensi 24 jam</span>
        <span>{down ? 'tidak merespons' : last != null ? `terakhir ${unit(last, 'ms')}` : ''}</span>
      </figcaption>
      <div className="relative flex items-end gap-1 h-10" role="img" aria-label={`Latensi per jam, 24 jam: ${over} jam di atas ambang, ${downHours} jam tidak merespons`}>
        {slots.map((r, i) => {
          const gone = !!r && r.up === 0, hi = !!limit && !!r?.avg && r.avg > limit
          return <span key={i} className={cn('flex-1 rounded-badge', hi ? 'bg-status-warn' : gone ? 'bg-status-danger/30' : !r ? 'bg-line' : 'bg-interactive')} style={{ height: !r ? 2 : gone ? '100%' : `${Math.max(4, ((r.avg ?? 0) / top) * 100)}%` }} />
        })}
        {limit ? <i className="absolute inset-x-0 border-t border-dashed border-line-input" style={{ bottom: `${(limit / top) * 100}%` }} /> : null}
      </div>
      <div className={cn('flex justify-between text-caption text-fg-muted', NUM)} aria-hidden="true"><span>24 jam lalu</span>{limit ? <span>ambang {unit(limit, 'ms')}</span> : null}<span>sekarang</span></div>
      {downHours > 0 && <p className="m-0 text-caption text-fg-muted">Batang merah muda: jam tidak merespons.</p>}
    </figure>
  )
}

// overlay: kontrol melayang milik halaman (alat Digital twin), dipasang di kanvas
export default function TopologyTree({ data, overlay, panelWidth = 288, panelHidden = false, onClosePanel, onOpenPanel }: { data: Data; overlay?: ReactNode; panelWidth?: number; panelHidden?: boolean; onClosePanel?: () => void; onOpenPanel?: () => void }) {
  const phone = usePhone()
  const live = useLiveDevices()
  const liveOk = useLive((l) => l.ok)
  const liveAt = useLive((l) => l.at)
  const metrics = useMetrics()
  const hl = useAnalysis((a) => a.hl)
  const sim = useAnalysis((a) => a.sim)
  const simDevices = useAnalysis((a) => a.simDevices) // kosong di luar mode simulasi
  const simLinks = useAnalysis((a) => a.simLinks)
  const alarms = useAlarms((a) => a.active)
  const setStoreView = useMapStore((m) => m.setView)
  const [, setViewParam] = useQueryState<'peta' | 'topologi'>('view', 'peta', VIEW_OPTS)
  const [query, setQuery] = useState('')
  const [speedOn, setSpeedOn] = useState(true)
  const [kindOn, setKindOn] = useState(true)
  const [foldAp, setFoldAp] = useState(true)
  const [more, setMore] = useState<Set<string>>(new Set())
  const [showPorts, setShowPorts] = useState(false)
  const [sheetFull, setSheetFull] = useState(false)
  const [jump, setJump] = useState(0) // naik saat perangkat dipilih dari panel: kamera menuju simpulnya
  const [rowOpen, setRowOpen] = useState<Record<string, boolean>>({}) // ponsel: buka/tutup cabang manual
  const rootRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)

  // Perangkat yang dipilih di tempat lain (peta, palette, tautan) juga terpilih di pohon
  const picked = useMapStore((m) => m.selectedId)
  const [sel, setSel] = useState<string | null>(phone ? null : picked) // ponsel: lembar detail tidak membuka sendiri saat masuk
  const [seen, setSeen] = useState(picked)

  const devices = useMemo(() => data.devices.features.map((f) => f.properties), [data.devices])
  const byId = useMemo(() => new Map(devices.map((p) => [p.id, p])), [devices])
  const tree = useMemo(() => buildTree(devices, data.links), [devices, data.links])
  const graph = useMemo(() => buildGraph(data.devices, data.links), [data.devices, data.links])
  const health = useMemo(() => new Map((metrics.devices ?? []).map((m) => [m.id, m])), [metrics.devices])
  const statusOf = (p: DeviceProps) => (simDevices.includes(p.id) ? 'down' : effStatus(p, live))
  const downIds = devices.filter((p) => statusOf(p) === 'down').map((p) => p.id)
  const cut = new Set(downIds.length || simLinks.length ? impactOf(graph, data.devices, downIds, simLinks).affected : [])
  const toneOf = (p: DeviceProps): TreeTone => {
    const st = statusOf(p)
    if (st === 'down') return 'down'
    if (cut.has(p.id)) return 'cut'
    return health.get(p.id)?.health === 'warning' ? 'warning' : st === 'up' ? 'up' : 'unknown'
  }
  const cutAp = [...cut].filter((id) => byId.get(id)?.type === 'ap').length
  const cutOther = cut.size - cutAp
  const warnIds = devices.filter((p) => toneOf(p) === 'warning').map((p) => p.id)

  const building = (id: string) => data.buildings.find((b) => b.id === id)
  const bName = (id: string) => building(id)?.name.trim() ?? id
  const roomName = (p: DeviceProps) => data.rooms.features.find((r) => r.properties.id === p.room)?.properties.name
  const where = (p: DeviceProps) => [bName(p.building), floorName(building(p.building), p.level), roomName(p)].filter(Boolean).join(', ')

  // Sorot: null = semua gedung. Awal: gedung perangkat terpilih, kalau tidak ada semua gedung.
  const [spot, setSpot] = useState<string | null>(() => (picked ? byId.get(picked)?.building ?? null : null))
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

  // induk tiap perangkat di pohon (jalur ke gateway)
  const up = useMemo(() => {
    const parent = new Map<string, { id: string; link: Link }>()
    const walk = (n: TreeNode) => n.kids.forEach((k) => { if (k.link) parent.set(k.p.id, { id: n.p.id, link: k.link }); walk(k) })
    tree.roots.forEach(walk)
    return parent
  }, [tree])
  // jumlah AP dan masalah di bawah tiap simpul (untuk subjudul simpul yang dilipat)
  const below = new Map<string, { ap: number; down: DeviceProps[]; warn: DeviceProps[]; cut: number }>()
  const tally = (n: TreeNode) => {
    const t = { ap: 0, down: [] as DeviceProps[], warn: [] as DeviceProps[], cut: 0 }
    for (const k of n.kids) {
      const s = tally(k), tone = toneOf(k.p)
      t.ap += s.ap + (k.p.type === 'ap' ? 1 : 0)
      t.down.push(...(tone === 'down' ? [k.p] : []), ...s.down)
      t.warn.push(...(tone === 'warning' ? [k.p] : []), ...s.warn)
      t.cut += s.cut + (tone === 'cut' ? 1 : 0)
    }
    below.set(n.p.id, t)
    return t
  }
  tree.roots.forEach(tally)

  // simulasi: warna mati/terputus yang bicara, bukan sorotan biru
  const path = new Set<string>(sim ? [] : hl?.links ?? [])
  for (let x = !sim && sel ? up.get(sel) : undefined; x; x = up.get(x.id)) path.add(x.link.id)

  // Cabang terbuka: jalur ke perangkat terpilih, sorotan, hasil cari, gedung yang disorot; tanpa pilihan, jalur ke perangkat mati
  const openSet = new Set<string>(tree.roots.map((r) => r.p.id))
  const openTo = (id: string, self = true) => { if (self) openSet.add(id); for (let x = up.get(id); x; x = up.get(x.id)) openSet.add(x.id) }
  if (sel && byId.has(sel)) openTo(sel)
  else downIds.forEach((id) => openTo(id))
  lit.forEach((id) => openTo(id, false))
  match?.forEach((id) => openTo(id, false))
  if (spot) devices.forEach((p) => { if (p.building === spot) openTo(p.id) })
  more.forEach((id) => openSet.add(id))
  const isOpen = (id: string) => !foldAp || openSet.has(id)
  const important = (p: DeviceProps) => p.id === sel || lit.has(p.id) || !!match?.has(p.id) || toneOf(p) !== 'up'

  const subOf = (p: DeviceProps) => {
    const b = below.get(p.id)
    return b?.ap ? `${bName(p.building)}, ${b.ap} AP` : p.type === 'ap' ? p.ip || roomName(p) || bName(p.building) : `${bName(p.building)}, ${p.ip || 'tanpa IP'}`
  }
  const noteOf = (p: DeviceProps, closed: boolean): Pick<DevData, 'note' | 'noteTone'> => {
    // Mockup: perangkat Mati/Terputus tidak diberi baris catatan; kotak merah / putus-putus sudah menandainya (nama aksesibel memuat status)
    const tone = toneOf(p)
    if (tone === 'down' || tone === 'cut') return {}
    const b = below.get(p.id)
    if (closed && b?.down.length) return { note: b.down.length === 1 ? `${b.down[0]!.name} mati` : `${b.down.length} mati`, noteTone: 'error' }
    if (tone === 'warning') return { note: STATUS_LABEL.warning, noteTone: 'warning' }
    if (closed && b?.warn.length) return { note: b.warn.length === 1 ? `${b.warn[0]!.name} peringatan` : `${b.warn.length} peringatan`, noteTone: 'warning' }
    return {}
  }
  const speedOf = (l: Link) => {
    const s = linkSpeed(l)
    const load = metrics.links?.find((m) => m.id === l.id)
    return [s, load ? pct(load.utilPct, 0) : null].filter(Boolean).join(', ') || null
  }

  // ---- simpul dan kabel yang digambar (kanvas desktop)
  const nodes: Node[] = []
  const edges: Edge<WireData>[] = []
  const layout: LNode[] = []
  const lnodes = new Map<string, LNode>()
  const wire = (from: string, to: string, d: WireData) => edges.push({ id: `${from}>${to}`, source: from, target: to, type: 'wire', data: { ...d, sim } })
  const feeds = new Set(folded.map((f) => f.parent)) // perangkat yang menyuapi kartu lipatan tidak boleh ikut dilipat
  const add = (n: TreeNode): LNode => {
    const self: LNode = { id: n.p.id, kids: [] }
    lnodes.set(n.p.id, self)
    const opened = isOpen(n.p.id) || feeds.has(n.p.id)
    const drawn = opened ? n.kids : []
    nodes.push({ id: n.p.id, type: 'dev', position: { x: 0, y: 0 }, data: { p: n.p, tone: toneOf(n.p), on: !sim && (sel === n.p.id || lit.has(n.p.id)), dim: !!match && !match.has(n.p.id), gateway: n.p.id === tree.gateway, sub: subOf(n.p), ...noteOf(n.p, !opened && n.kids.length > 0) } satisfies DevData })
    // AP sehat (daun) dilipat jadi satu kapsul, kecuali induknya sudah dibuka lewat kapsul itu
    const hidden = foldAp && !more.has(n.p.id) ? drawn.filter((k) => k.p.type === 'ap' && !k.kids.length && !feeds.has(k.p.id) && !important(k.p)) : []
    const visible = drawn.filter((k) => !hidden.includes(k))
    const speeds = visible.map((k) => (k.link ? speedOf(k.link) : null))
    const shared = speedOn && visible.length > 1 && speeds[0] && speeds.every((s) => s === speeds[0]) ? speeds[0] : null
    visible.forEach((k, i) => {
      self.kids.push(add(k))
      const kTone = toneOf(k.p)
      wire(n.p.id, k.p.id, {
        link: k.link?.id,
        state: kTone === 'down' || (k.link && simLinks.includes(k.link.id)) ? 'down' : kTone === 'cut' ? 'cut' : kTone === 'warning' ? 'warn' : 'ok',
        wireless: k.link?.kind === 'wireless', fiber: kindOn && k.link?.kind === 'fiber', on: !!k.link && path.has(k.link.id),
        trunkLabel: i === 0 && shared ? shared : undefined,
        label: speedOn && !shared && speeds[i] ? speeds[i]! : undefined,
      })
    })
    if (hidden.length) {
      const id = `pill:${n.p.id}`
      self.kids.push({ id, kids: [] })
      nodes.push({ id, type: 'pill', position: { x: 0, y: 0 }, data: { parent: n.p.id, count: hidden.length } satisfies PillData })
      wire(n.p.id, id, { state: 'ok' })
    }
    return self
  }
  shown.forEach((r) => layout.push(add(r)))
  const foldSummary = (f: Folded) => {
    const n = (type: string) => f.devices.filter((p) => p.type === type).length
    return [['router', 'router'], ['switch', 'switch'], ['server', 'server'], ['ap', 'AP']].flatMap(([t, word]) => (n(t!) ? `${n(t!)} ${word}` : [])).join(', ')
  }
  for (const f of folded) {
    const id = `fold:${f.parent ?? ''}/${f.building}`
    const down = f.devices.filter((p) => statusOf(p) === 'down').length
    nodes.push({ id, type: 'fold', position: { x: 0, y: 0 }, data: { building: f.building, title: bName(f.building), summary: foldSummary(f), down } satisfies FoldData })
    const parent = f.parent ? lnodes.get(f.parent) : undefined
    if (parent) { parent.kids.push({ id, kids: [] }); wire(f.parent!, id, { state: 'fold' }) }
    else layout.push({ id, kids: [] })
  }
  const at = rowLayout(layout)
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
  // area dampak: perangkat mati yang terbuka dan punya perangkat terputus yang tampil di bawahnya
  const kidsOf = new Map(layout.flatMap(function flat(n: LNode): [string, LNode][] { return [[n.id, n], ...n.kids.flatMap(flat)] }))
  const downSet = new Set(downIds)
  const underDown = (id: string) => { for (let x = up.get(id); x; x = up.get(x.id)) if (downSet.has(x.id)) return true; return false }
  for (const id of downIds) {
    const ln = kidsOf.get(id)
    const self = at.get(id)
    // Area bersarang (perangkat mati di bawah perangkat mati lain) tidak digambar: labelnya menumpuk di tepi bawah yang sama
    if (!ln?.kids.length || !self || underDown(id)) continue
    const xs: number[] = [self.x], ys: number[] = [self.y]
    const walk = (n: LNode) => n.kids.forEach((k) => { const q = at.get(k.id); if (q) { xs.push(q.x); ys.push(q.y) } walk(k) })
    walk(ln)
    const hit = impactOf(graph, data.devices, [id]).affected
    const left = Math.min(...xs) - CELL / 2 + 4, right = Math.max(...xs) + CELL / 2 - 4
    nodes.unshift({ id: `zone:${id}`, type: 'zone', position: { x: left, y: self.y - 16 }, zIndex: -1, selectable: false, focusable: false, style: { width: right - left, height: Math.max(...ys) - self.y + NODE_H + 56, pointerEvents: 'none' }, data: { name: byId.get(id)!.name, ap: hit.filter((h) => byId.get(h)?.type === 'ap').length, total: hit.length } satisfies ZoneData })
  }

  const pick = (id: string) => {
    if (sim) return useAnalysis.getState().toggleSimDevice(id)
    setSel((cur) => (cur === id ? null : id))
    setShowPorts(false)
    setSheetFull(false)
  }
  // ponsel: seleksi di peta ikut dilepas, supaya memilih perangkat yang sama lagi membuka lembarnya
  // Fokus kembali ke simpul yang membuka detail (kartu detail dilepas dari DOM)
  const close = () => {
    const id = sel
    setSel(null)
    setSheetFull(false)
    if (phone && picked === sel) useMapStore.getState().select(null)
    if (id) refocus(`[data-dev="${CSS.escape(id)}"]`)
  }
  const closeRef = useRef(close)
  useEffect(() => { closeRef.current = close })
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
  // Desktop: "/" memfokuskan kotak cari panel (petunjuk Kbd di kotak cari, seperti mockup). Ditangkap di document sebelum
  // pintasan "/" halaman Digital twin (window) yang memfokuskan cari peta yang tersembunyi di tampilan topologi.
  useEffect(() => {
    if (phone) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return
      const t = e.target as HTMLElement | null
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) || document.querySelector('dialog[open]')) return
      e.preventDefault()
      e.stopPropagation()
      searchRef.current?.focus()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [phone])
  const act = { pick, open: (b: string) => { setQuery(''); setSpot(b) }, more: (id: string) => setMore((m) => new Set(m).add(id)) }
  const goMap = (id: string) => {
    const p = byId.get(id)
    if (!p) return
    useMapStore.getState().select(p.id, p.level, p.building)
    setViewParam('peta')
    setStoreView('peta')
  }
  const fullscreen = () => void (document.fullscreenElement ? document.exitFullscreen() : rootRef.current?.requestFullscreen?.())

  const selDev = sel && !sim ? byId.get(sel) : undefined
  const hist = useHistory(selDev?.id)

  // ---- Kartu perangkat (desktop: melayang 336 di kanan; ponsel: lembar ringkas di bawah)
  const detail = selDev && (() => {
    const tone = toneOf(selDev)
    const dead = tone === 'down' || tone === 'cut'
    const cables = data.links.filter((l) => l.a === selDev.id || l.b === selDev.id)
    const parent = up.get(selDev.id)
    const upDev = parent && byId.get(parent.id)
    const load = parent && metrics.links?.find((l) => l.id === parent.link.id)
    const impact = impactOf(graph, data.devices, [selDev.id])
    const affected = impact.affected.map((id) => byId.get(id)).filter((p): p is DeviceProps => !!p)
    const affAp = affected.filter((p) => p.type === 'ap').length
    const alarm = alarms.find((a) => a.device === selDev.id && a.state !== 'resolved')
    const anomaly = metrics.anomalies?.find((a) => a.device === selDev.id)
    const lv = live[selDev.id]
    const downSince = lv?.since ?? alarm?.opened
    // Penyebab Terputus: perangkat mati terdekat di jalur ke gateway
    let cause: DeviceProps | undefined
    for (let x = up.get(selDev.id); x && !cause; x = up.get(x.id)) if (statusOf(byId.get(x.id)!) === 'down') cause = byId.get(x.id)
    const statusTail = tone === 'down' && downSince ? `sejak ${time(downSince)}, ${fmtAgo(downSince)}`
      : tone === 'cut' ? (cause ? `jalur ke atas lewat ${cause.name} yang mati` : 'jalur ke atas lewat perangkat yang mati')
        : anomaly ? anomaly.title : tone === 'warning' ? 'metrik di atas batas normal' : ''
    const channel = selDev.type === 'ap' ? (selDev.channel ? `${selDev.channel}${selDev.band ? `, ${selDev.band} GHz` : ''}` : '—') : null
    const upPort = parent && (parent.link.a === parent.id ? parent.link.portA : parent.link.portB)
    const uplink = parent && [upDev?.name, upPort ? `port ${upPort}` : null, KIND[parent.link.kind], linkSpeed(parent.link)].filter(Boolean).join(', ')

    const head = (
      <div className="flex items-start gap-3">
        <span className={cn('grid place-items-center w-10 h-10 shrink-0 rounded-inset', tone === 'down' ? 'bg-status-danger-surface' : tone === 'cut' ? 'bg-surface-subtle' : 'bg-surface-selected')}>
          <DeviceIcon type={selDev.type} label={false} className={cn('w-5 h-5', tone === 'down' ? 'text-status-danger' : tone === 'cut' ? 'text-fg-subtle' : 'text-interactive')} />
        </span>
        <div className="flex flex-col flex-1 min-w-0">
          <h2 className="m-0 flex flex-wrap items-baseline gap-x-2 text-body font-emphasis">{selDev.name}<span className="text-caption font-body text-fg-muted">{selDev.id === tree.gateway ? 'Gateway' : TYPE[selDev.type]}</span></h2>
          <span className={cn('truncate text-caption text-fg-muted', NUM)}>{where(selDev)}</span>
        </div>
        <IconButton label="Tutup detail" variant="ghost" size="sm" tooltip="Tutup" icon={<X aria-hidden="true" size={16} />} onClick={close} />
      </div>
    )
    const status = (
      <p className={cn('m-0 flex flex-wrap items-center gap-x-2 text-caption', NUM)} role="status">
        <ToneMark tone={tone} label={STATE[tone]} />
        <span className={cn('font-emphasis', tone === 'down' ? 'text-status-danger' : tone === 'warning' ? 'text-status-warn' : 'text-fg')}>{STATE[tone]}</span>
        {statusTail && <span className="text-fg-muted">{statusTail}</span>}
        {phone && !sheetFull && affected.length > 0 && <span className="text-fg-muted">{affAp ? `${affAp} AP` : `${affected.length} perangkat`} terputus</span>}
      </p>
    )
    const cell = (label: string, value: string, hot?: boolean) => (
      <div className="flex flex-col gap-1 min-w-0 px-4 py-3 border-line not-first:border-s">
        <span className="truncate text-caption text-fg-muted">{label}</span>
        <span className={cn('truncate text-heading font-emphasis', NUM, hot ? 'text-status-danger' : 'text-fg')} title={value}>{value}</span>
      </div>
    )
    const band = (
      <div className="grid grid-cols-3 border-y border-line">
        {affected.length > 0 || tone === 'down' ? cell('AP terputus', String(affAp), affAp > 0) : cell(channel ? 'Kanal' : 'Port terpakai', channel ?? `${cables.length}${selDev.ports ? `/${selDev.ports}` : ''}`)}
        {cell(affected.length > 0 && affAp !== affected.length ? 'Perangkat terdampak' : 'Pemakaian', affected.length > 0 && affAp !== affected.length ? String(affected.length) : load && !dead ? pct(load.utilPct, 0) : '—')}
        {cell('Uptime 7 hari', uptime7(hist))}
      </div>
    )
    const LIST_MAX = 6
    const affectedList = affected.length > 0 && (
      <section aria-label="Perangkat terdampak" className="flex flex-col">
        <div className="flex justify-between pb-1 text-caption font-emphasis text-fg-subtle"><span>{tone === 'down' ? 'Terdampak' : 'Ikut terputus bila mati'}</span><span className={NUM}>{affected.length} perangkat</span></div>
        <ul className="m-0 p-0 list-none">
          {affected.slice(0, LIST_MAX).map((p) => (
            <li key={p.id} className="flex items-center gap-3 min-h-8 text-caption">
              {tone === 'down' ? <CutRing /> : <DeviceIcon type={p.type} label={false} className="w-4 h-4" />}
              <span className="flex-1 truncate">{p.name}</span>
              <span className={cn('truncate text-caption text-fg-muted', NUM)}>{[roomName(p) ?? bName(p.building), p.ip].filter(Boolean).join(', ')}</span>
            </li>
          ))}
        </ul>
        {affected.length > LIST_MAX && <span className={cn('py-1 text-caption text-fg-muted', NUM)}>dan {affected.length - LIST_MAX} lainnya</span>}
      </section>
    )
    const row = (k: string, v: ReactNode) => <><dt className="text-fg-muted">{k}</dt><dd className="m-0 min-w-0 wrap-anywhere">{v}</dd></>
    const copyIp = () => void navigator.clipboard?.writeText(selDev.ip).then(() => toast.success('IP disalin ke clipboard.'), () => toast.error('Gagal menyalin ke clipboard.'))
    const factList = (
      <dl className={cn('grid items-center gap-x-6 gap-y-2 m-0 text-caption', affected.length > 0 && 'pt-4 border-t border-line', NUM)} style={{ gridTemplateColumns: 'auto 1fr' }}>
        {row('IP', selDev.ip ? <span className="inline-flex items-center gap-1">{selDev.ip}<IconButton label="Salin IP" variant="ghost" size="sm" tooltip="Salin IP" icon={<Copy aria-hidden="true" size={16} />} onClick={copyIp} /></span> : 'tanpa IP')}
        {row('Uplink', uplink || (selDev.type === 'router' ? 'Inti kampus' : 'Belum tersambung'))}
        {row('Model', selDev.model ?? '—')}
        {row('MAC', selDev.mac ?? '—')}
        {channel && row('Kanal', channel)}
        {selDev.type === 'ap' && row('Daya pancar', `${selDev.txPower ?? 20} dBm`)}
        {selDev.poeBudgetW !== undefined && row('Anggaran PoE', `${selDev.poeBudgetW} W`)}
        {selDev.poeDrawW !== undefined && row('Daya PoE', `${selDev.poeDrawW} W`)}
        {row('Terakhir', lv ? `${time(lv.last)}${lv.rtt != null ? `, ${unit(lv.rtt, 'ms')}` : ''}` : '—')}
        {selDev.notes && row('Catatan', selDev.notes)}
      </dl>
    )
    const ports = (
      <section aria-label="Port" className="flex flex-col gap-1">
        <Button size="sm" variant="ghost" label={showPorts ? 'Sembunyikan port' : `Lihat port (${cables.length}${selDev.ports ? ` dari ${selDev.ports}` : ''})`} icon={showPorts ? <ChevronDown aria-hidden="true" size={16} /> : <ChevronRight aria-hidden="true" size={16} />} className="self-start" aria-expanded={showPorts} onClick={() => setShowPorts((v) => !v)} />
        {showPorts && (cables.length ? (
          <ul className="m-0 p-0 list-none">
            {cables.map((l) => {
              const mine = l.a === selDev.id ? l.portA : l.portB
              const other = byId.get(l.a === selDev.id ? l.b : l.a)
              const vlan = mine ? selDev.portInfo?.[mine]?.vlan : undefined
              return <li key={l.id} className="flex justify-between gap-3 py-2 border-b border-line last:border-b-0 text-body wrap-anywhere"><span>{mine ? `${mine} ke ` : ''}{other?.name ?? '?'}</span><span className={cn('text-caption text-fg-muted', NUM)}>{[KIND[l.kind], vlan && `VLAN ${vlan}`].filter(Boolean).join(', ')}</span></li>
            })}
          </ul>
        ) : <p className="m-0 text-caption text-fg-muted">Belum ada kabel di perangkat ini.</p>)}
      </section>
    )
    const ack = alarm && alarm.ack_by && (
      <p className="m-0 px-3 py-2 rounded-inset bg-surface-subtle text-caption text-fg-muted">
        <span className="font-emphasis text-fg">{alarm.ack_by}</span> mengakui alarm{alarm.ack_at ? ` ${time(alarm.ack_at)}` : ''}.
      </p>
    )
    const showPath = () => {
      const devs = [selDev.id], links: string[] = []
      for (let x = up.get(selDev.id); x; x = up.get(x.id)) { devs.push(x.id); links.push(x.link.id) }
      useAnalysis.getState().set({ kind: 'path', devices: devs, links, source: selDev.id })
    }
    const showImpact = () => useAnalysis.getState().set({ kind: 'impact', devices: [selDev.id, ...impact.affected], links: impact.lostLinks, source: selDev.id })
    const size = phone ? 'md' : 'sm'
    const actions = (
      <div className="flex flex-col gap-3">
        <div className={phone ? 'flex gap-2 *:flex-1' : 'grid grid-cols-3 gap-2'}>
          <Button size={size} variant="secondary" width="100%" label="Jalur" icon={<Route aria-hidden="true" size={16} />} onClick={showPath} />
          {!phone && <Button size={size} variant="secondary" width="100%" label="Dampak" icon={<CircleAlert aria-hidden="true" size={16} />} isDisabled={!impact.affected.length} onClick={showImpact} />}
          <Button size={size} variant="secondary" width="100%" label="Di peta" icon={<MapPin aria-hidden="true" size={16} />} onClick={() => goMap(selDev.id)} />
          {phone && alarm && <Button size={size} variant="primary" width="100%" label="Buka alarm" onClick={() => navigate(`/alarm/${alarm.id}`)} />}
        </div>
        {!phone && alarm && <Button size="md" variant="primary" width="100%" label="Buka alarm" onClick={() => navigate(`/alarm/${alarm.id}`)} />}
      </div>
    )
    const body = (
      <>
        {band}
        <div className="flex flex-col gap-4 px-4 pb-4">
          {affectedList}
          {factList}
          <Latency rows={hist} limit={metrics.summary?.latencyTarget} down={dead} />
          {ports}
          {ack}
        </div>
      </>
    )
    if (phone) return (
      <div className="flex flex-col gap-3 text-fg" role="region" aria-label={`Detail ${selDev.name}`}>
        {/* native: pegangan lembar (mockup) sekaligus tombol buka/ringkas detail lengkap */}
        <button type="button" aria-expanded={sheetFull} aria-label={sheetFull ? 'Ringkas' : 'Lihat detail'} className="mx-auto grid h-6 coarse:h-11 coarse:-mb-3 w-16 shrink-0 cursor-pointer place-items-center rounded-pill border-0 bg-transparent outline-none focus-visible:ring-2 focus-visible:ring-interactive" onClick={() => setSheetFull((v) => !v)}>
          <span aria-hidden="true" className="h-1 w-9 rounded-full bg-line-strong" />
        </button>
        <div className="flex flex-col gap-4 px-4">
          <div className="flex flex-col gap-3">
            {head}
            {status}
          </div>
          {actions}
        </div>
        {sheetFull && body}
      </div>
    )
    return (
      <div className="flex flex-col gap-4 text-fg" role="region" aria-label={`Detail ${selDev.name}`}>
        <div className="flex flex-col gap-3 px-4 pt-4">{head}{status}</div>
        {body}
        <div className="px-4 pb-4">{actions}</div>
      </div>
    )
  })()

  // ---- Ringkasan dan panel kiri
  const facts = [
    `${devices.length} perangkat`,
    downIds.length ? `${downIds.length} mati` : null,
    cutAp ? `${cutAp} AP terputus` : null,
    cutOther ? `${cutOther} ${cutAp ? 'lainnya ' : 'perangkat '}terputus` : null,
    tree.extra.length && !phone ? `${tree.extra.length} jalur cadangan` : null,
  ].filter(Boolean).join(', ')
  const normal = devices.filter((p) => toneOf(p) === 'up').length
  const summaryTitle = [
    `${normal}/${devices.length} normal`,
    downIds.length > 0 ? `${downIds.length} mati` : null,
    cut.size > 0 ? `${cut.size} terputus` : null,
    warnIds.length > 0 ? `${warnIds.length} peringatan` : null,
  ].filter(Boolean).join(', ')
  const summary = (
    <p className={cn('m-0 mt-3 flex flex-nowrap items-center gap-2 overflow-hidden whitespace-nowrap text-caption text-fg-muted', NUM)} role="status" title={summaryTitle}>
      <span className="shrink-0">{normal}/{devices.length} normal</span>
      {downIds.length > 0 && <span className="inline-flex shrink-0 items-center gap-1"><StatusDot variant="error" label={STATUS_LABEL.down} />{downIds.length} mati</span>}
      {cut.size > 0 && <span className="inline-flex shrink-0 items-center gap-1"><CutRing />{cut.size} terputus</span>}
      {warnIds.length > 0 && <span className="inline-flex min-w-0 items-center gap-1"><StatusDot variant="warning" label={STATUS_LABEL.warning} /><span className="truncate">{warnIds.length} peringatan</span></span>}
    </p>
  )
  const buildings = data.buildings.filter((b) => devices.some((p) => p.building === b.id))
  const ROW_BTN = 'flex w-full min-h-8 coarse:min-h-11 items-center gap-2 px-2 rounded-inset border-0 text-start text-caption text-fg cursor-pointer outline-none transition-colors duration-fast ease-out hover:bg-surface-subtle focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-interactive'
  const sectionTitle = (t: string, first = false) => <h2 className={cn('m-0 px-2 pb-1 text-caption font-emphasis text-fg-subtle', !first && 'pt-4')}>{t}</h2>
  const spotList = (
    <nav aria-label="Sorot gedung" className="-mx-2 flex flex-col">
      {sectionTitle('Sorot gedung', true)}
      {/* native: baris daftar panel (pilihan tunggal), bukan tombol aksi */}
      <button type="button" className={cn(ROW_BTN, !spot && 'bg-surface-active font-emphasis')} aria-current={!spot || undefined} onClick={() => setSpot(null)}>
        <MapIcon aria-hidden="true" size={16} className="size-4 shrink-0 text-fg-subtle" />
        <span className="flex-1 truncate">Semua gedung</span>
        <span className={cn('text-caption text-fg-subtle', NUM)}>{devices.length}</span>
      </button>
      {buildings.map((b) => {
        const mine = devices.filter((p) => p.building === b.id)
        const dn = mine.filter((p) => statusOf(p) === 'down').length
        const wn = mine.filter((p) => toneOf(p) === 'warning').length
        return (
          // native: baris daftar panel (pilihan tunggal), bukan tombol aksi
          <button key={b.id} type="button" className={cn(ROW_BTN, 'ps-8', spot === b.id && 'bg-surface-active font-emphasis')} aria-current={spot === b.id || undefined} onClick={() => { setQuery(''); setSpot(b.id) }}>
            <Building2 aria-hidden="true" size={16} className="size-4 shrink-0 text-fg-subtle" />
            <span className="flex-1 truncate">{b.name.trim()}</span>
            <span className={cn('text-caption', NUM, dn ? 'text-status-danger' : wn ? 'text-status-warn' : 'text-fg-subtle')}>{dn ? `${dn} mati` : wn ? `${wn} peringatan` : mine.length}</span>
          </button>
        )
      })}
    </nav>
  )
  const toggleRow = (icon: ReactNode, sw: ReactNode) => <div className="flex min-h-8 coarse:min-h-11 items-center gap-2 px-2">{icon}{sw}</div>
  const toggles = (
    <section aria-label="Tampilan" className="-mx-2 flex flex-col">
      {sectionTitle('Tampilan')}
      <div className="flex flex-col">
        {toggleRow(<Gauge aria-hidden="true" size={16} className="size-4 shrink-0 text-fg-subtle" />, <Switch size="sm" label="Kecepatan tautan" value={speedOn} onChange={setSpeedOn} className="flex-1 flex-row-reverse justify-between" />)}
        {toggleRow(<Cable aria-hidden="true" size={16} className="size-4 shrink-0 text-fg-subtle" />, <Switch size="sm" label="Jenis kabel" value={kindOn} onChange={setKindOn} className="flex-1 flex-row-reverse justify-between" />)}
        {toggleRow(<Wifi aria-hidden="true" size={16} className="size-4 shrink-0 text-fg-subtle" />, <Switch size="sm" label="Lipat access point" value={foldAp} onChange={(v) => { setFoldAp(v); setMore(new Set()) }} className="flex-1 flex-row-reverse justify-between" />)}
      </div>
    </section>
  )
  const attention = [
    ...downIds.map((id) => {
      const p = byId.get(id)!
      const ap = impactOf(graph, data.devices, [id]).affected.filter((h) => byId.get(h)?.type === 'ap').length
      return { p, tone: 'down' as TreeTone, meta: `${bName(p.building)}${ap ? `, ${ap} AP` : ''}` }
    }),
    ...warnIds.map((id) => {
      const p = byId.get(id)!
      const m = health.get(id)
      return { p, tone: 'warning' as TreeTone, meta: [bName(p.building), m?.latencyMs != null ? unit(m.latencyMs, 'ms') : m?.lossPct ? `hilang ${pct(m.lossPct, 1)}` : null].filter(Boolean).join(', ') }
    }),
  ]
  const attentionList = attention.length > 0 && (
    <section aria-label="Perlu perhatian" className="-mx-2 flex flex-col">
      {sectionTitle('Perlu perhatian')}
      {attention.map(({ p, tone, meta }) => (
        // native: baris daftar panel (memilih perangkat), bukan tombol aksi
        <button key={p.id} type="button" className={cn(ROW_BTN, sel === p.id && 'bg-surface-active')} aria-current={sel === p.id || undefined} onClick={() => { if (!sim) { setSel(p.id); setShowPorts(false); setJump((j) => j + 1) } }}>
          <StatusDot variant={DOT[tone as 'down' | 'warning']} label={STATE[tone]} />
          <span className="flex-1 truncate">{p.name}</span>
          <span className={cn('truncate text-caption text-fg-subtle', NUM)}>{meta}</span>
        </button>
      ))}
    </section>
  )
  const sync = (
    <p className={cn('m-0 flex flex-none items-center gap-2 px-4 py-3 rule-t text-caption text-fg-muted', NUM)}>
      <StatusDot variant={liveOk ? 'success' : 'neutral'} label={liveOk ? 'Tersambung' : 'Belum tersambung'} />
      {liveOk ? `Data langsung, tersinkron ${liveAt ? time(liveAt) : ''}` : 'Data langsung belum tersambung'}
    </p>
  )
  const search = (
    <TextInput ref={searchRef} type="search" size={phone ? 'md' : 'sm'} label="Cari perangkat di topologi" isLabelHidden placeholder="Cari perangkat, IP, gedung" startIcon={<Search aria-hidden="true" size={16} />} shortcut={phone ? undefined : '/'} value={query} onChange={setQuery} hasClear />
  )
  const clearHl = hl && !sim && <Button size={phone ? 'md' : 'sm'} variant="secondary" label="Hapus sorotan" onClick={() => useAnalysis.getState().set(null)} />
  const chipCls = 'inline-flex h-8 items-center gap-2 px-3 rounded-pill border border-line bg-surface text-caption whitespace-nowrap'
  const legendLine = (label: string, cls: string) => <span className="inline-flex items-center gap-2"><i aria-hidden="true" className={cn('inline-block w-4', cls)} />{label}</span>
  const wireless = data.links.some((l) => l.kind === 'wireless')
  const legend = (
    <div className="absolute start-4 bottom-4 z-5 flex min-h-8 flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1 rounded-pill border border-line bg-surface text-caption text-fg" aria-label="Keterangan" role="group">
      <span className="inline-flex items-center gap-2"><i aria-hidden="true" className="inline-block size-2 rounded-full bg-status-ok-dot" />{STATUS_LABEL.up}</span>
      <span className="inline-flex items-center gap-2"><i aria-hidden="true" className="inline-block size-2 rounded-full bg-status-warn" />{STATUS_LABEL.warning}</span>
      <span className="inline-flex items-center gap-2"><i aria-hidden="true" className="inline-block size-2 rounded-full bg-status-danger" />{STATUS_LABEL.down}</span>
      <span className="inline-flex items-center gap-2"><CutRing />{CUT_LABEL}</span>
      <span aria-hidden="true" className="w-px h-4 bg-line" />
      {kindOn && legendLine('Fiber', 'border-t-2 border-interactive')}
      {legendLine(kindOn ? 'UTP' : 'Kabel', 'border-t border-fg-subtle')}
      {wireless && legendLine('Nirkabel', 'border-t border-dashed border-status-ok')}
      {(downIds.length > 0 || simLinks.length > 0) && legendLine('Putus', 'border-t-2 border-dashed border-status-danger')}
    </div>
  )

  // ---- Ponsel: pohon berindentasi, masalah dulu
  const severity = (n: TreeNode) => { const t = toneOf(n.p), b = below.get(n.p.id); return t === 'down' || b?.down.length ? 3 : t === 'cut' || b?.cut ? 2 : t === 'warning' || b?.warn.length ? 1 : 0 }
  const foldsOf = new Map<string, Folded[]>()
  for (const f of folded) foldsOf.set(f.parent ?? '', [...(foldsOf.get(f.parent ?? '') ?? []), f])
  // Garis pohon ponsel mengikuti kabel (mockup): fiber aksen tebal, UTP abu, Terputus abu putus-putus, kabel mati merah putus-putus
  type Line = 'fiber' | 'utp' | 'air' | 'cut' | 'down'
  const lineOf = (n: TreeNode): Line => {
    const t = toneOf(n.p)
    if (t === 'down' || (n.link && simLinks.includes(n.link.id))) return 'down'
    if (t === 'cut') return 'cut'
    return n.link?.kind === 'wireless' ? 'air' : kindOn && n.link?.kind === 'fiber' ? 'fiber' : 'utp'
  }
  const V: Record<Line, string> = { fiber: 'border-s-2 border-interactive', utp: 'border-s border-fg-subtle', air: 'border-s border-dashed border-status-ok', cut: 'border-s border-dashed border-fg-subtle', down: 'border-s-2 border-dashed border-status-danger' }
  const H: Record<Line, string> = { fiber: 'border-t-2 border-interactive', utp: 'border-t border-fg-subtle', air: 'border-t border-dashed border-status-ok', cut: 'border-t border-dashed border-fg-subtle', down: 'border-t-2 border-dashed border-status-danger' }
  // guides[d]: garis tegak yang lewat di kedalaman d menuju saudara berikutnya (null = tidak ada)
  type PRow = { key: string; depth: number; guides: (Line | null)[]; line: Line; next: Line | null } & ({ n: TreeNode } | { f: Folded })
  const prows: PRow[] = []
  const rowExpanded = (id: string) => rowOpen[id] ?? openSet.has(id)
  const flat = (n: TreeNode, depth: number, guides: (Line | null)[], next: Line | null) => {
    prows.push({ key: n.p.id, n, depth, guides, line: lineOf(n), next })
    const fs = foldsOf.get(n.p.id) ?? []
    if (!rowExpanded(n.p.id) && !fs.length) return
    const kids = rowExpanded(n.p.id) ? [...n.kids].sort((a, b) => severity(b) - severity(a)) : []
    const lines: Line[] = [...kids.map(lineOf), ...fs.map((): Line => 'utp')]
    const sub = [...guides, next]
    kids.forEach((k, i) => flat(k, depth + 1, sub, lines[i + 1] ?? null))
    fs.forEach((f, i) => prows.push({ key: `fold:${n.p.id}/${f.building}`, f, depth: depth + 1, guides: sub, line: 'utp', next: lines[kids.length + i + 1] ?? null }))
  }
  if (phone) {
    const roots = [...shown].sort((a, b) => severity(b) - severity(a))
    const rootFolds = foldsOf.get('') ?? []
    roots.forEach((r, i) => flat(r, 0, [], i < roots.length - 1 || rootFolds.length ? 'utp' : null))
    for (const f of rootFolds) prows.push({ key: `fold:/${f.building}`, f, depth: 0, guides: [], line: 'utp', next: null })
  }
  const INDENT = 24, PAD = 16, MID = 18 // ikon 36: tengah 18
  const phoneTree = (
    <ul aria-label="Pohon topologi" className="m-0 p-0 pb-16 list-none">
      {prows.map((r) => {
        const x = (d: number) => PAD + d * INDENT + MID
        const lines = (
          <>
            {r.guides.slice(1).map((g, i) => g && <span key={i} aria-hidden="true" className={cn('absolute top-0 bottom-0 w-0', V[g])} style={{ left: x(i) }} />)}
            {r.depth > 0 && <span aria-hidden="true" className={cn('absolute top-0 h-1/2 w-0', V[r.line])} style={{ left: x(r.depth - 1) }} />}
            {r.depth > 0 && r.next && <span aria-hidden="true" className={cn('absolute top-1/2 bottom-0 w-0', V[r.next])} style={{ left: x(r.depth - 1) }} />}
            {r.depth > 0 && <span aria-hidden="true" className={cn('absolute top-1/2 h-0', H[r.line])} style={{ left: x(r.depth - 1), width: INDENT - MID }} />}
          </>
        )
        const pad = { paddingInlineStart: PAD + r.depth * INDENT }
        if ('f' in r) {
          const down = r.f.devices.filter((p) => statusOf(p) === 'down').length
          return (
            <li key={r.key} className="relative flex items-center">
              {lines}
              {/* native: baris pohon (gedung terlipat), bukan tombol aksi */}
              <button type="button" className="flex flex-1 min-h-12 items-center gap-3 py-1 pe-4 border-0 bg-transparent text-start text-fg cursor-pointer outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-interactive" style={pad} aria-label={`Sorot ${bName(r.f.building)}: ${foldSummary(r.f)}`} onClick={() => act.open(r.f.building)}>
                <span className="grid place-items-center w-9 h-9 shrink-0 rounded-panel border border-dashed border-line-strong bg-surface"><Building2 aria-hidden="true" size={16} className="size-4 shrink-0 text-fg-subtle" /></span>
                <span className="flex flex-col flex-1 min-w-0"><span className="truncate text-body font-emphasis">{bName(r.f.building)}</span><span className={cn('truncate text-caption text-fg-muted', NUM)}>{foldSummary(r.f)}</span></span>
                {down > 0 && <span className={cn('text-caption text-status-danger', NUM)}>{down} mati</span>}
              </button>
            </li>
          )
        }
        const p = r.n.p, tone = toneOf(p), b = below.get(p.id)
        const on = !sim && (sel === p.id || lit.has(p.id))
        const right = tone === 'down' ? <span className="text-caption text-status-danger">{STATUS_LABEL.down}</span>
          : tone === 'cut' ? <span className="text-caption text-fg-subtle">{CUT_LABEL}</span>
            : b?.down.length ? <span className={cn('text-caption text-status-danger', NUM)}>{b.down.length} mati</span>
              : b?.warn.length ? <span className={cn('text-caption text-status-warn', NUM)}>{b.warn.length} peringatan</span>
                : speedOn && r.n.link && speedOf(r.n.link) ? <span className={cn('text-caption text-fg-muted', NUM)}>{speedOf(r.n.link)}</span> : null
        const sub = tone === 'down' && live[p.id]?.since ? `${roomName(p) ?? bName(p.building)}, sejak ${time(live[p.id]!.since)}` : subOf(p)
        const linkCut = !!r.n.link && simLinks.includes(r.n.link.id)
        return (
          <li key={r.key} className={cn('relative flex items-center', on && 'bg-surface-selected', match && !match.has(p.id) && 'opacity-40')}>
            {lines}
            {/* native: baris pohon topologi (memilih perangkat), bukan tombol aksi biasa */}
            <button type="button" data-dev={p.id} data-tone={tone} className="group flex flex-1 min-w-0 min-h-12 items-center gap-3 py-1 pe-3 border-0 bg-transparent text-start text-fg cursor-pointer outline-none" style={pad} aria-pressed={on} aria-label={`${p.name}, ${p.id === tree.gateway ? 'Gateway' : TYPE[p.type]}, ${STATE[tone]}`} onClick={() => pick(p.id)}>
              <span className={cn('relative grid place-items-center w-9 h-9 shrink-0 rounded-panel border bg-surface group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-interactive', tone === 'down' ? 'border-status-danger bg-status-danger-surface' : tone === 'cut' ? 'border-dashed border-line-strong' : 'border-line-strong', on && 'ring-2 ring-interactive ring-offset-2 ring-offset-canvas')}>
                <DeviceIcon type={p.type} label={false} className={cn('w-5 h-5', tone === 'down' ? 'text-status-danger' : tone === 'cut' ? 'text-fg-subtle' : 'text-fg')} />
                {tone !== 'cut' && <StatusDot variant={DOT[tone]} label={STATE[tone]} className="absolute -top-1 -end-1 ring-2 ring-canvas" />}
              </span>
              <span className="flex flex-col flex-1 min-w-0"><span className={cn('truncate text-body font-emphasis', tone === 'cut' && 'text-fg-muted')}>{p.name}</span><span className={cn('truncate text-caption text-fg-muted', NUM)}>{sub}</span></span>
              {right}
            </button>
            {sim && r.n.link && <IconButton size="md" variant="ghost" data-link={r.n.link.id} aria-pressed={linkCut} label={linkCut ? `Sambungkan lagi kabel ke ${p.name}` : `Putuskan kabel ke ${p.name}`} icon={<Scissors aria-hidden="true" size={16} />} onClick={() => useAnalysis.getState().toggleSimLink(r.n.link!.id)} />}
            {r.n.kids.length > 0
              ? <IconButton size="sm" variant="ghost" className="me-2" label={rowExpanded(p.id) ? `Tutup cabang ${p.name}` : `Buka cabang ${p.name}`} aria-expanded={rowExpanded(p.id)} icon={rowExpanded(p.id) ? <ChevronDown aria-hidden="true" size={16} /> : <ChevronRight aria-hidden="true" size={16} />} onClick={() => setRowOpen((o) => ({ ...o, [p.id]: !rowExpanded(p.id) }))} />
              : <span aria-hidden="true" className="w-8 coarse:w-11 me-2 shrink-0" />}
          </li>
        )
      })}
    </ul>
  )

  const empty = <div className="absolute inset-0 grid place-items-center p-6 text-center text-fg-muted"><EmptyState isCompact icon={<EmptyFigure name="Branches" label="Branches: belum ada topologi" />} title="Belum ada perangkat" description="Tambahkan perangkat di mode edit untuk menggambar topologi." /></div>

  if (phone) {
    // Mockup topo-light-390: segmen Peta | Topologi selebar layar, lalu kapsul gedung (menu) dan kapsul status, keterangan "Masalah dulu"
    const spotItems = [
      { id: ALL, label: 'Semua gedung', isSelected: !spot, endContent: <span className={NUM}>{devices.length}</span>, onClick: () => { setQuery(''); setSpot(null) } },
      ...buildings.map((b) => ({ id: b.id, label: b.name.trim(), isSelected: spot === b.id, endContent: <span className={NUM}>{devices.filter((p) => p.building === b.id).length}</span>, onClick: () => { setQuery(''); setSpot(b.id) } })),
    ]
    const phoneFacts = facts.split(', ').slice(1).join(', ')
    return (
      <div ref={rootRef} className="relative flex flex-col h-full min-h-0 bg-canvas text-fg">
        <div className="flex flex-col gap-3 px-4 pt-3 pb-2">
          <SegmentedControl label="Tampilan" size="md" layout="fill" value="topologi" onChange={(v) => { if (v === 'peta') { setViewParam('peta'); setStoreView('peta') } }}>
            <SegmentedControlItem value="peta" label="Peta" icon={<MapIcon aria-hidden="true" size={16} className="size-4 shrink-0" />} />
            <SegmentedControlItem value="topologi" label="Topologi" icon={<Network aria-hidden="true" size={16} className="size-4 shrink-0" />} />
          </SegmentedControl>
          <div className="flex flex-wrap items-center gap-2">
            <DropdownMenu hasChevron button={{ size: 'sm', variant: 'secondary', label: 'Sorot gedung', icon: <MapIcon aria-hidden="true" size={16} className="size-4 shrink-0 text-fg-subtle" />, children: spot ? bName(spot) : 'Semua gedung' }} items={spotItems} />
            {phoneFacts && (
              <span className={cn('inline-flex h-8 coarse:h-11 items-center gap-2 px-3 rounded-pill border border-line bg-surface text-caption text-fg-muted whitespace-nowrap', NUM)} role="status">
                {downIds.length > 0 && <StatusDot variant="error" label={STATUS_LABEL.down} />}
                {phoneFacts}
              </span>
            )}
          </div>
          {kw && search}
          {clearHl}
          <div className="flex justify-between text-caption font-emphasis text-fg-muted"><span>Masalah dulu</span><span className={cn('text-fg-subtle', NUM)}>{devices.length} perangkat</span></div>
        </div>
        <div ref={boxRef} className="relative flex-1 min-h-0 overflow-y-auto border-t border-line" style={detail ? { paddingBlockEnd: sheetFull ? 0 : 200 } : undefined}>
          {!devices.length ? empty : phoneTree}
          {overlay}
        </div>
        {detail && (
          <aside aria-label="Detail perangkat" className="absolute inset-x-0 bottom-0 z-6 flex flex-col overflow-y-auto overscroll-contain rounded-t-card border-t border-line bg-surface pb-4 shadow-modal" style={{ maxHeight: 'var(--sheet-max)' }}>
            {detail}
          </aside>
        )}
      </div>
    )
  }

  return (
    <div ref={rootRef} className="flex h-full min-h-0 bg-canvas text-fg">
      {!panelHidden && (
        <aside aria-label="Panel topologi" style={{ width: panelWidth }} className="flex shrink-0 min-h-0 flex-col border-r border-line bg-canvas">
          <div className="flex-none px-4 pt-4 pb-2">
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1">{search}</div>
              {onClosePanel && (
                <span data-twin="panel-close" className="shrink-0">
                  <IconButton
                    label="Sembunyikan panel"
                    tooltip="Sembunyikan panel (Ctrl+\)"
                    variant="ghost"
                    size="sm"
                    icon={<PanelLeftClose aria-hidden="true" className="size-4 shrink-0" />}
                    onClick={onClosePanel}
                  />
                </span>
              )}
            </div>
            {summary}
          </div>
          <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto nm-scroll-fade-y px-4 pt-2 pb-4">
            {spotList}
            {toggles}
            {attentionList}
          </div>
          {sync}
        </aside>
      )}
      <div ref={boxRef} className="relative flex-1 min-w-0 bg-surface-subtle">
        {!devices.length ? empty : (
          <Act.Provider value={act}>
            <ReactFlowProvider>
              <ReactFlow aria-label="Pohon topologi" nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} nodesDraggable={false} nodesConnectable={false} nodesFocusable={false} edgesFocusable={false} elementsSelectable={false} minZoom={0.05} maxZoom={1.8} zoomOnDoubleClick={false} onlyRenderVisibleElements={nodes.length > 200} proOptions={{ hideAttribution: true }} onPaneClick={() => setSel(null)} onEdgeClick={sim ? (_, e) => { const id = (e.data as WireData).link; if (id) useAnalysis.getState().toggleSimLink(id) } : undefined}>
                <Background variant={BackgroundVariant.Dots} gap={24} size={1} color="var(--color-line-strong)" />
                <Camera at={at} inset={detail ? CARD_W + 24 : 0} focus={(sel && at.has(sel) ? sel : undefined) ?? [...(match ?? [])].find((id) => at.has(id)) ?? downIds.find((id) => at.has(id)) ?? shown[0]?.p.id} shape={`${spot}|${kw}|${seen}|${foldAp}|${jump}`} box={boxRef} />
                <ZoomButtons className={detail ? 'end-90' : 'end-4'} onFull={fullscreen} />
              </ReactFlow>
            </ReactFlowProvider>
          </Act.Provider>
        )}
        <div data-topo-chips className="absolute start-4 top-4 z-5 flex flex-wrap items-center gap-2" style={{ maxWidth: `calc(100% - ${detail ? CARD_W + 48 : 32}px)` }}>
          {panelHidden && onOpenPanel && (
            <span data-twin="panel-open" className="relative inline-flex pointer-events-auto">
              <Button label="Panel" variant="secondary" size="sm" className="h-8 rounded-pill border border-line bg-surface" tooltip="Tampilkan panel (Ctrl+\)" icon={<PanelLeftOpen aria-hidden="true" className="size-4 shrink-0" />} onClick={onOpenPanel} />
            </span>
          )}
          <span className={cn(chipCls, 'font-emphasis text-fg')}>
            <MapIcon aria-hidden="true" size={16} className="size-4 shrink-0 text-fg-subtle" />
            {spot ? `Sorot: ${bName(spot)}` : 'Semua gedung'}
            {spot && <IconButton label="Hapus sorotan gedung" size="sm" variant="ghost" icon={<X aria-hidden="true" size={16} />} className="-me-2" onClick={() => setSpot(null)} />}
          </span>
          <span className={cn(chipCls, 'text-fg-muted', NUM)} role="status">{facts}{folded.length > 0 && `, ${new Set(folded.map((f) => f.building)).size} gedung dilipat`}</span>
          {clearHl}
        </div>
        {overlay}
        {legend}
        {detail && (
          <div className={cn('pointer-events-none absolute end-4 bottom-4 z-6 flex flex-col', overlay ? 'top-16' : 'top-4')} style={{ width: CARD_W }}>
            <aside aria-label="Detail perangkat" className="pointer-events-auto max-h-full overflow-y-auto rounded-card border border-line bg-surface shadow-popover">{detail}</aside>
          </div>
        )}
      </div>
    </div>
  )
}

