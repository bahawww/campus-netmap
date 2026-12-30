// Topologi (pola UniFi, opsi B): panel kiri 288 (cari, sorot gedung, tampilan, perlu perhatian), kanvas pohon atas-bawah yang bisa
// digeser dan di-zoom, kartu perangkat melayang 336 di kanan. Ponsel (< 700 px): segmen Peta | Topologi, kapsul gedung dan status, pohon berindentasi baris 48 (masalah dulu), lembar ringkas di bawah.
// Status Terputus: perangkat di hilir perangkat mati (jalur ke atas lewat perangkat mati) tampil abu putus-putus, tidak dihitung mati.
// Mode simulasi: klik perangkat atau kabel untuk menganggapnya mati.
import { createContext, memo, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { useCriticalFloat } from '../shell/CriticalAlarm'
import { Background, BackgroundVariant, BaseEdge, EdgeLabelRenderer, Handle, MiniMap, Position, ReactFlow, ReactFlowProvider, useReactFlow, type Edge, type EdgeProps, type Node, type NodeProps } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { useAlarms } from '../alarms'
import { buildGraph, findSpof, impactOf, shortestPath, spofRisks, useAnalysis } from '../analysis'
import type { Data } from '../dataStore'
import { floorName } from '../dataUtil'
import { Building2, Cable, ChevronDown, ChevronRight, CircleAlert, Copy, Download, Focus, Gauge, Layers, Map as MapIcon, MapPin, Maximize2, Minus, Network, PanelLeftClose, PanelLeftOpen, Plus, Route, Scissors, Search, Server, ShieldAlert, Wifi, X } from '../icons'
import { refocus } from './refocus'
import { pct, time, unit } from '../format'
import { EmptyFigure } from './EmptyFigure'
import { effStatus, fmtAgo, history, useLive, useLiveDevices, type HourStat } from '../live'
import { useStoreWithEqualityFn } from 'zustand/traditional'
import { sameJson, useMetrics } from '../metrics/client'
import type { Anomaly } from '../metrics/types'
import { portNum } from '../ports'
import { useMedia, usePhone } from '../shell/phone'
import { useMapStore } from '../store'
import { LINK_KIND_LABEL, STATUS_LABEL } from '../labels'
import { buildTree, fold, linkSpeed, type Folded, type TreeNode } from '../topology/tree'
import { tidy } from '../topology/tidy'
import { LATENCY_MAX_MS, LOSS_MAX_PCT, WARN_LATENCY_MS, WARN_LOSS_PCT } from '../telemetry'
import type { DeviceProps, Link } from '../types'
import { navigate, replaceSearch, useQueryState, writeQueryParam } from '../router'
import { toast } from '../toast'
import DeviceIcon from './DeviceIcon'
import PortGrid from './PortGrid'
import { LazyRackElevation } from './RackSection'
import { useWarnIds } from './twinWarn'
import { Slide } from './editor/Slide'
import { glide } from './editor/glide'
import { cn } from '../ui/cn'
import { Button, DropdownMenu, EmptyState, IconButton, SegmentedControl, SegmentedControlItem, Selector, StatusDot, Switch, TextInput } from '../ui'

const KIND = LINK_KIND_LABEL
const TYPE = { router: 'Router', switch: 'Switch', server: 'Server', ap: 'Access point', ups: 'UPS', patch: 'Patch panel' } as const
// 'cut' = Terputus: jalur ke atas melewati perangkat mati. Status ketiga, tidak dihitung mati.
type TreeTone = 'up' | 'warning' | 'down' | 'unknown' | 'cut'
type TopoColorMode = 'status' | 'util' | 'latency'
type HlKind = 'path' | 'impact'
const CUT_LABEL = 'Terputus'
const STATE: Record<TreeTone, string> = { up: STATUS_LABEL.up, warning: STATUS_LABEL.warning, down: STATUS_LABEL.down, unknown: STATUS_LABEL.unknown, cut: CUT_LABEL }
const DOT: Record<Exclude<TreeTone, 'cut'>, 'success' | 'warning' | 'error' | 'neutral'> = { up: 'success', warning: 'warning', down: 'error', unknown: 'neutral' }
const VIEW_OPTS = ['peta', 'topologi'] as const
const SPOF_OPTS = ['0', '1'] as const
const ALL = 'semua'
// Kartu perangkat hanya menampilkan judul anomali perangkat terpilih; cap waktu poll tidak mengubah kanvas.
const sameAnomalies = (a: Anomaly[] | undefined, b: Anomaly[] | undefined) => {
  if (a === b) return true
  if (!a || !b || a.length !== b.length) return false
  return a.every((x, i) => x.device === b[i]!.device && x.title === b[i]!.title && x.severity === b[i]!.severity)
}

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

const escXml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!)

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

// Leaf terpisah agar pembaruan timestamp poll live tidak merender ulang seluruh kanvas topologi
const SyncFooter = memo(function SyncFooter() {
  const liveOk = useLive((l) => l.ok)
  const liveAt = useLive((l) => l.at)
  const enabled = useLive((l) => l.enabled)
  const stale = useLive((l) => l.stale)
  const variant = !enabled || !liveOk ? 'neutral' : stale ? 'warning' : 'success'
  const dotLabel = !enabled ? 'Status ping dimatikan' : !liveOk ? 'Belum tersambung' : stale ? 'Data basi' : 'Tersambung'
  const text = !enabled
    ? 'Pemantauan langsung dimatikan'
    : !liveOk
      ? 'Data langsung belum tersambung'
      : stale
        ? `Data langsung basi${liveAt ? `, terakhir ${time(liveAt)}` : ''}`
        : `Data langsung, tersinkron ${liveAt ? time(liveAt) : ''}`
  return (
    <p className={cn('m-0 flex flex-none items-center gap-2 px-4 py-3 rule-t text-caption text-fg-muted', NUM)}>
      <StatusDot variant={variant} label={dotLabel} />
      {text}
    </p>
  )
})

// ---- Pemetaan warna metrik ke token tema CSS (tanpa literal hex)
type MetricTone = 'ok' | 'warn' | 'danger' | 'none'
const METRIC_STROKE: Record<MetricTone, string> = {
  ok: 'var(--color-status-ok)',
  warn: 'var(--color-status-warn-dot)',
  danger: 'var(--color-status-danger)',
  none: 'var(--color-fg-subtle)',
}
const utilMetricTone = (u: number | null | undefined): MetricTone =>
  u == null || !Number.isFinite(u) ? 'none' : u >= 80 ? 'danger' : u >= 50 ? 'warn' : 'ok'
const latencyMetricTone = (lat: number | null | undefined, loss: number | null | undefined): MetricTone => {
  const hasLat = lat != null && Number.isFinite(lat)
  const hasLoss = loss != null && Number.isFinite(loss)
  if (!hasLat && !hasLoss) return 'none'
  if ((hasLat && lat >= LATENCY_MAX_MS) || (hasLoss && loss >= LOSS_MAX_PCT)) return 'danger'
  if ((hasLat && lat >= WARN_LATENCY_MS) || (hasLoss && loss >= WARN_LOSS_PCT)) return 'warn'
  return 'ok'
}

// ---- Simpul dan kabel kanvas
interface DevData extends Record<string, unknown> {
  p: DeviceProps
  tone: TreeTone
  on: boolean
  hlKind?: HlKind
  spof?: boolean
  metricTone?: MetricTone
  dim: boolean
  gateway: boolean
  sub: string
  note?: string
  noteTone?: 'error' | 'warning' | 'muted'
}
interface FoldData extends Record<string, unknown> { building: string; title: string; summary: string; down: number }
interface PillData extends Record<string, unknown> { parent: string; count: number }
interface ZoneData extends Record<string, unknown> { name: string; ap: number; total: number }
type WireState = 'ok' | 'warn' | 'down' | 'cut' | 'fold'
interface WireData extends Record<string, unknown> {
  link?: string
  sim?: boolean
  extra?: boolean
  parallelIdx?: number
  extraIdx?: number
  clearY?: number
  trunk?: number
  labelShift?: number
  label?: string
  trunkLabel?: string
  wireless?: boolean
  fiber?: boolean
  state: WireState
  on?: boolean
  hlKind?: HlKind
  spof?: boolean
  metricColor?: string
}

const NODE = 'flex flex-col items-center gap-1 w-24 p-0 bg-transparent border-0 cursor-pointer text-fg outline-none'
const BOX_CLS = 'relative grid place-items-center rounded-panel border bg-surface outline-none group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-interactive'
const NAME = 'max-w-24 truncate text-caption font-emphasis'
const SUB = 'max-w-24 truncate text-caption'

const Act = createContext({ pick: (() => {}) as (id: string) => void, open: (() => {}) as (b: string) => void, more: (() => {}) as (id: string) => void })

const Ports = () => (
  <>
    <Handle type="target" position={Position.Top} isConnectable={false} className="opacity-0 pointer-events-none" />
    <Handle type="source" position={Position.Bottom} isConnectable={false} className="opacity-0 pointer-events-none" />
    <Handle id="extra-in" type="target" position={Position.Bottom} isConnectable={false} className="opacity-0 pointer-events-none" />
  </>
)

function DeviceNode({ data: { p, tone, on, hlKind, spof, metricTone, dim, gateway, sub, note, noteTone } }: NodeProps<Node<DevData>>) {
  const { pick } = useContext(Act)
  const cut = tone === 'cut', down = tone === 'down'
  const ringCls = hlKind === 'path'
    ? 'ring-2 ring-brand ring-offset-4 ring-offset-canvas'
    : hlKind === 'impact'
      ? 'ring-2 ring-status-danger ring-offset-4 ring-offset-canvas'
      : on
        ? 'ring-2 ring-interactive ring-offset-4 ring-offset-canvas'
        : spof
          ? 'ring-2 ring-status-warn ring-offset-2 ring-offset-canvas'
          : ''
  const metricBorder = metricTone === 'danger' ? 'border-status-danger' : metricTone === 'warn' ? 'border-status-warn' : metricTone === 'ok' ? 'border-status-ok' : ''
  return (
    <>
      <Ports />
      {/* native: simpul topologi di kanvas React Flow, bukan tombol aksi biasa */}
      <button type="button" data-dev={p.id} data-tone={tone} data-spof={spof ? '1' : undefined} className={cn(NODE, 'group', dim && 'opacity-40')} aria-pressed={on || Boolean(hlKind)} aria-label={`${p.name}, ${gateway ? 'Gateway' : TYPE[p.type]}, ${STATE[tone]}`} onClick={() => pick(p.id)}>
        {/* Mockup: kotak 48 (Terputus 40, garis putus-putus), cincin pilihan 2 px berjarak 4 */}
        <span className={cn(BOX_CLS, cut ? 'w-10 h-10 border-dashed border-line-strong' : 'w-12 h-12', down ? 'border-status-danger bg-status-danger-surface' : metricBorder ? metricBorder : !cut && 'border-line-strong', ringCls)}>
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

function computeWirePath(sourceX: number, sourceY: number, targetX: number, targetY: number, w: WireData): { path: string; hitPath: string; busY: number } {
  if (w.extra) {
    if (w.parallelIdx && w.parallelIdx > 0) {
      const sideOffset = (w.parallelIdx % 2 === 1 ? 1 : -1) * (20 + Math.ceil(w.parallelIdx / 2) * 14)
      const cx = (sourceX + targetX) / 2 + sideOffset
      const path = `M ${sourceX} ${sourceY} C ${cx} ${sourceY + 18}, ${cx} ${targetY - 18}, ${targetX} ${targetY}`
      return { path, hitPath: path, busY: (sourceY + targetY) / 2 }
    }
    const dip = Math.max(sourceY, targetY, w.clearY ?? 0) + 28 + (w.extraIdx ?? 0) * 18
    const path = `M ${sourceX} ${sourceY} C ${sourceX} ${dip}, ${targetX} ${dip}, ${targetX} ${targetY}`
    return { path, hitPath: path, busY: dip }
  }
  if (w.trunk !== undefined) {
    const midY = sourceY + 24
    const jogY = targetY - 12
    const path = `M ${sourceX} ${sourceY} V ${midY} H ${w.trunk} V ${jogY} H ${targetX} V ${targetY}`
    return { path, hitPath: `M ${w.trunk} ${jogY} H ${targetX} V ${targetY}`, busY: midY }
  }
  const busY = targetY - BUS
  const path = `M ${sourceX} ${sourceY} V ${busY} H ${targetX} V ${targetY}`
  return { path, hitPath: `M ${targetX} ${busY} V ${targetY}`, busY }
}

function Wire({ id, sourceX, sourceY, targetX, targetY, data }: EdgeProps<Edge<WireData>>) {
  const w = data!
  const { path, hitPath, busY } = computeWirePath(sourceX, sourceY, targetX, targetY, w)
  const hit = !w.sim || !w.link ? null : hitPath
  const dashed = w.extra || w.wireless || w.state === 'down' || w.state === 'cut' || w.state === 'fold' || w.hlKind === 'impact' || (w.spof && !w.on)
  const color = w.hlKind === 'path'
    ? 'var(--color-brand)'
    : w.hlKind === 'impact'
      ? 'var(--color-status-danger)'
      : w.on
        ? 'var(--color-brand)'
        : w.state === 'down'
          ? WIRE_COLOR.down
          : w.state === 'cut' || w.state === 'fold'
            ? WIRE_COLOR[w.state]
            : w.spof
              ? 'var(--color-status-warn-dot)'
              : w.metricColor
                ? w.metricColor
                : w.state === 'warn'
                  ? WIRE_COLOR.warn
                  : w.wireless
                    ? 'var(--color-status-ok)'
                    : w.fiber
                      ? 'var(--color-interactive)'
                      : WIRE_COLOR.ok
  const strokeWidth = w.hlKind === 'path' || w.on ? 3 : w.hlKind === 'impact' || w.spof ? 2.5 : w.state === 'down' || (w.fiber && w.state === 'ok') ? 2 : 1.25
  const dash = !dashed ? undefined : w.state === 'cut' || w.state === 'fold' ? '3 4' : w.spof && !w.on && w.state !== 'down' ? '6 3' : '5 4'
  const labelY = (w.trunk !== undefined ? targetY - 12 : targetY - BUS / 2) + (w.labelShift ?? 0)
  return (
    <>
      <BaseEdge id={id} path={path} interactionWidth={0} style={{ stroke: color, strokeWidth, strokeDasharray: dash }} />
      {hit && <path d={hit} data-link={w.link} fill="none" stroke="transparent" strokeWidth={24} style={{ cursor: 'pointer' }} />}
      {(w.label || w.trunkLabel) && (
        <EdgeLabelRenderer>
          {w.trunkLabel && <span className={LABEL_CLS} style={{ transform: `translate(-50%, -50%) translate(${sourceX}px, ${(sourceY + busY) / 2}px)` }}>{w.trunkLabel}</span>}
          {w.label && <span className={LABEL_CLS} style={{ transform: `translate(-50%, -50%) translate(${targetX}px, ${labelY}px)` }}>{w.label}</span>}
        </EdgeLabelRenderer>
      )}
    </>
  )
}

const nodeTypes = { dev: DeviceNode, fold: FoldNode, pill: PillNode, zone: ZoneNode }
const edgeTypes = { wire: Wire }

// ---- Tata letak: anak berdampingan dalam satu baris di bawah induknya (pola UniFi)
interface LNode { id: string; kids: LNode[] }
interface Placed { x: number; y: number; trunk?: number }
function rowLayout(roots: LNode[]): Map<string, Placed> {
  const at = new Map<string, Placed>()
  const memo = new Map<string, number>()
  const width = (n: LNode): number => {
    const cached = memo.get(n.id)
    if (cached !== undefined) return cached
    const w = Math.max(CELL, n.kids.reduce((s, k) => s + width(k), 0))
    memo.set(n.id, w)
    return w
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

// Zoom awal tidak mengecil sampai tak terbaca: bila pohon lebih lebar, pusatkan simpul fokus dan sisanya digeser.
// Math.min(top, ...) mengizinkan viewport bergeser naik saat simpul fokus berada jauh di bawah.
// leftInset dibaca lewat ref agar buka/tutup panel overlay tidak memicu ulang kamera dan tidak menggeser diagram.
function Camera({ at, focus, shape, box, leftInset, inset }: { at: Map<string, Placed>; focus?: string; shape: string; box: React.RefObject<HTMLDivElement | null>; leftInset: number; inset: number }) {
  const rf = useReactFlow()
  const ready = rf.viewportInitialized
  const [sizeKey, setSizeKey] = useState('')
  const done = useRef('')
  const leftRef = useRef(leftInset)
  leftRef.current = leftInset

  useEffect(() => {
    const el = box.current
    if (!el || typeof ResizeObserver !== 'function') return
    const update = () => setSizeKey(`${el.clientWidth}x${el.clientHeight}`)
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [box])

  const key = `${shape}|${inset}|${sizeKey}`
  useEffect(() => {
    const el = box.current
    if (!ready || !el || !at.size || done.current === key) return
    done.current = key
    const leftPad = leftRef.current
    const xs = [...at.values()].map((p) => p.x), ys = [...at.values()].map((p) => p.y)
    const left = Math.min(...xs) - NODE_W / 2, width = Math.max(...xs) + NODE_W / 2 - left, height = Math.max(...ys) + NODE_H
    const room = el.clientWidth - leftPad - inset - 48
    const zoom = Math.max(0.8, Math.min(1, room / width, (el.clientHeight - 128) / height))
    const f = focus ? at.get(focus) : undefined
    const overflows = width * zoom > room
    const cx = overflows && f ? f.x : left + width / 2
    const rawX = leftPad + (el.clientWidth - leftPad - inset) / 2 - cx * zoom
    // Saat pohon lebih lebar dari kanvas, jepit x agar tepi kiri/kanan pohon tidak tertarik masuk meninggalkan ruang kosong
    const x = overflows
      ? Math.min(leftPad + 24 - left * zoom, Math.max(el.clientWidth - inset - 24 - (left + width) * zoom, rawX))
      : rawX
    // Baris teratas mulai di bawah chip kanvas (16 px jarak)
    const chips = el.querySelector<HTMLElement>('[data-topo-chips]')
    const top = chips ? chips.offsetTop + chips.offsetHeight + 16 : 24
    const y = f && (f.y + NODE_H) * zoom > el.clientHeight - top - 72 ? Math.min(top, el.clientHeight / 2 - (f.y + BOX / 2) * zoom) : top
    void rf.setViewport({ x, y, zoom })
  }, [ready, key, at, focus, box, inset, rf])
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
  if (!rows) return <p className={cn('m-0 text-caption text-fg-muted', NUM)}>Memuat latency 24 jam…</p>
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
        <span>Latency 24 jam</span>
        <span>{down ? 'tidak merespons' : last != null ? `terakhir ${unit(last, 'ms')}` : ''}</span>
      </figcaption>
      <div className="relative flex items-end gap-1 h-10" role="img" aria-label={`Latency per jam, 24 jam: ${over} jam di atas ambang, ${downHours} jam tidak merespons`}>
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
  // Selaras dengan @custom-variant phone (width < 700px); menjaga mock tests/topologyTerputus.test.tsx (usePhone + useMedia=false)
  const phoneMq = usePhone()
  const tabletOrUp = useMedia('(min-width: 700px)')
  const phone = phoneMq && !tabletOrUp

  const live = useLiveDevices()
  // Poll 30 dtk menulis `at` dan throughput tiap kali. Kanvas hanya memakai kesehatan perangkat, metrik kabel, anomali terpilih, dan ambang latency.
  const metricDevices = useStoreWithEqualityFn(useMetrics, (s) => s.devices, sameJson)
  const metricLinks = useStoreWithEqualityFn(useMetrics, (s) => s.links, sameJson)
  const anomalies = useStoreWithEqualityFn(useMetrics, (s) => s.anomalies, sameAnomalies)
  const latencyTarget = useMetrics((s) => s.summary?.latencyTarget)
  const hl = useAnalysis((a) => a.hl)
  const sim = useAnalysis((a) => a.sim)
  const simDevices = useAnalysis((a) => a.simDevices) // kosong di luar mode simulasi
  const simLinks = useAnalysis((a) => a.simLinks)
  const alarms = useAlarms((a) => a.active)
  const setStoreView = useMapStore((m) => m.setView)
  const [, setViewParam] = useQueryState<'peta' | 'topologi'>('view', 'peta', VIEW_OPTS)
  const [spofParam, setSpofParam] = useQueryState<'0' | '1'>('spof', '0', SPOF_OPTS)
  const showSpof = spofParam === '1'

  const [query, setQuery] = useState('')
  const [vlanFilter, setVlanFilter] = useState('')
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false)
  const [speedOn, setSpeedOn] = useState(true)
  const [kindOn, setKindOn] = useState(true)
  const [foldAp, setFoldAp] = useState(true)
  const [showExtra, setShowExtra] = useState(false)
  const [compact, setCompact] = useState(false)
  const [showMiniMap, setShowMiniMap] = useState(false)
  const [colorMode, setColorMode] = useState<TopoColorMode>('status')
  const [more, setMore] = useState<Set<string>>(new Set())
  const [showPorts, setShowPorts] = useState(false)
  const [showRack, setShowRack] = useState(false)
  const [traceTo, setTraceTo] = useState('')
  const [sheetFull, setSheetFull] = useState(false)
  const [jump, setJump] = useState(0) // naik saat perangkat dipilih dari panel: kamera menuju simpulnya
  const [rowOpen, setRowOpen] = useState<Record<string, boolean>>({}) // ponsel: buka/tutup cabang manual
  const rootRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)
  const boxRef = useRef<HTMLDivElement>(null)

  // Perangkat yang dipilih di tempat lain (peta, palette, tautan ?node=<id>) juga terpilih di pohon (termasuk ponsel)
  const picked = useMapStore((m) => m.selectedId)
  const [sel, setSel] = useState<string | null>(picked)
  const [seen, setSeen] = useState(picked)

  const devices = useMemo(() => data.devices.features.map((f) => f.properties), [data.devices])
  const byId = useMemo(() => new Map(devices.map((p) => [p.id, p])), [devices])
  const devNames = useMemo(() => Object.fromEntries(devices.map((p) => [p.id, p.name])), [devices])
  const roomById = useMemo(() => new Map(data.rooms.features.map((r) => [r.properties.id, r.properties.name])), [data.rooms])
  const buildingById = useMemo(() => new Map(data.buildings.map((b) => [b.id, b])), [data.buildings])
  const tree = useMemo(() => buildTree(devices, data.links), [devices, data.links])
  const graph = useMemo(() => buildGraph(data.devices, data.links), [data.devices, data.links])
  const health = useMemo(() => new Map((metricDevices ?? []).map((m) => [m.id, m])), [metricDevices])
  const linkMetricById = useMemo(() => new Map((metricLinks ?? []).map((m) => [m.id, m])), [metricLinks])
  const warnSet = useWarnIds(devices)

  const statusOf = useCallback((p: DeviceProps) => (simDevices.includes(p.id) ? 'down' : effStatus(p, live)), [simDevices, live])
  const downIds = useMemo(() => devices.filter((p) => statusOf(p) === 'down').map((p) => p.id), [devices, statusOf])
  const cut = useMemo(
    () => new Set(downIds.length || simLinks.length ? impactOf(graph, data.devices, downIds, simLinks).affected : []),
    [graph, data.devices, downIds, simLinks],
  )
  const toneOf = useCallback((p: DeviceProps): TreeTone => {
    const st = statusOf(p)
    if (st === 'down') return 'down'
    if (cut.has(p.id)) return 'cut'
    if (warnSet.has(p.id)) return 'warning'
    return st === 'up' ? 'up' : 'unknown'
  }, [statusOf, cut, warnSet])

  const cutAp = useMemo(() => [...cut].filter((id) => byId.get(id)?.type === 'ap').length, [cut, byId])
  const cutOther = cut.size - cutAp
  const warnIds = useMemo(() => devices.filter((p) => toneOf(p) === 'warning').map((p) => p.id), [devices, toneOf])

  const building = useCallback((id: string) => buildingById.get(id), [buildingById])
  const bName = useCallback((id: string) => buildingById.get(id)?.name.trim() ?? id, [buildingById])
  // Kembalikan p.room langsung; cari ID ruangan hanya bila p.room cocok dengan r.properties.id
  const roomName = useCallback((p: DeviceProps) => (p.room ? roomById.get(p.room) ?? p.room : undefined), [roomById])
  const where = useCallback((p: DeviceProps) => [bName(p.building), floorName(building(p.building), p.level), roomName(p)].filter(Boolean).join(', '), [bName, building, roomName])

  // Sorot: null = semua gedung. Hapus spot basi bila gedungnya dihapus.
  const [spot, setSpot] = useState<string | null>(() => (picked ? byId.get(picked)?.building ?? null : null))
  if (picked !== seen) {
    setSeen(picked)
    setSel(picked)
    setTraceTo('')
    setShowPorts(false)
    setShowRack(false)
    const b = picked ? byId.get(picked)?.building : undefined
    if (spot && b) setSpot(b)
  }
  const activeSpot = spot && buildingById.has(spot) ? spot : null

  const vlanOptions = useMemo(() => {
    const tags = new Set<string>()
    for (const p of devices) {
      for (const info of Object.values(p.portInfo ?? {})) {
        const v = info?.vlan?.trim()
        if (v) tags.add(v)
      }
    }
    return [...tags].sort((a, b) => a.localeCompare(b, 'id', { numeric: true }))
  }, [devices])
  const activeVlan = vlanFilter && vlanOptions.includes(vlanFilter) ? vlanFilter : ''

  const kw = query.trim().toLowerCase()
  const match = useMemo(() => {
    if (!kw && !activeVlan) return null
    return new Set(
      devices
        .filter((p) => {
          const textOk = !kw || `${p.name} ${p.ip} ${p.room} ${bName(p.building)}`.toLowerCase().includes(kw)
          const vlanOk = !activeVlan || Object.values(p.portInfo ?? {}).some((info) => info?.vlan?.trim() === activeVlan)
          return textOk && vlanOk
        })
        .map((p) => p.id),
    )
  }, [devices, kw, activeVlan, bName])
  const noMatch = match !== null && match.size === 0

  const lit = useMemo(() => new Set(hl?.devices ?? []), [hl])
  const keep = useCallback(
    (p: DeviceProps) => (match ? match.has(p.id) : !activeSpot || p.building === activeSpot || p.id === sel || lit.has(p.id)),
    [match, activeSpot, sel, lit],
  )
  const { shown, folded } = useMemo(() => fold(tree.roots, keep), [tree.roots, keep])

  // Indeks pohon & induk tiap perangkat (jalur ke gateway)
  const { up, treeById } = useMemo(() => {
    const parent = new Map<string, { id: string; link: Link }>()
    const nodesMap = new Map<string, TreeNode>()
    const walk = (n: TreeNode) => {
      nodesMap.set(n.p.id, n)
      n.kids.forEach((k) => {
        if (k.link) parent.set(k.p.id, { id: n.p.id, link: k.link })
        walk(k)
      })
    }
    tree.roots.forEach(walk)
    return { up: parent, treeById: nodesMap }
  }, [tree])

  // SPOF dari findSpof + dampak/bridge non-leaf dari spofRisks
  const spof = useMemo(() => {
    if (!showSpof) return { devices: new Set<string>(), links: new Set<string>(), risks: new Map<string, number>() }
    const raw = findSpof(graph)
    const risks = spofRisks(graph, data.devices)
    const riskMap = new Map<string, number>()
    const linkSet = new Set<string>()
    for (const r of risks) {
      riskMap.set(`${r.kind}:${r.id}`, r.impact.affected.length)
      if (r.kind === 'link') linkSet.add(r.id)
    }
    return { devices: new Set(raw.devices), links: linkSet, risks: riskMap }
  }, [showSpof, graph, data.devices])

  // Jumlah AP dan masalah di bawah tiap simpul (untuk subjudul simpul yang dilipat)
  const below = useMemo(() => {
    const map = new Map<string, { ap: number; down: DeviceProps[]; warn: DeviceProps[]; cut: number }>()
    const tally = (n: TreeNode) => {
      const t = { ap: 0, down: [] as DeviceProps[], warn: [] as DeviceProps[], cut: 0 }
      for (const k of n.kids) {
        const s = tally(k), tone = toneOf(k.p)
        t.ap += s.ap + (k.p.type === 'ap' ? 1 : 0)
        t.down.push(...(tone === 'down' ? [k.p] : []), ...s.down)
        t.warn.push(...(tone === 'warning' ? [k.p] : []), ...s.warn)
        t.cut += s.cut + (tone === 'cut' ? 1 : 0)
      }
      map.set(n.p.id, t)
      return t
    }
    tree.roots.forEach(tally)
    return map
  }, [tree.roots, toneOf])

  // Simulasi: warna mati/terputus yang bicara, bukan sorotan jalur
  const path = useMemo(() => {
    const s = new Set<string>(sim ? [] : hl?.links ?? [])
    for (let x = !sim && sel ? up.get(sel) : undefined; x; x = up.get(x.id)) s.add(x.link.id)
    return s
  }, [sim, hl, sel, up])

  const hlLinks = useMemo(() => new Set<string>(sim ? [] : hl?.links ?? []), [sim, hl])
  const hlKind: HlKind | undefined = !sim && hl ? hl.kind : undefined

  // Cabang terbuka: jalur ke perangkat terpilih, sorotan, hasil cari, gedung yang disorot; tanpa pilihan, jalur ke perangkat mati
  const openSet = useMemo(() => {
    const s = new Set<string>(tree.roots.map((r) => r.p.id))
    const openTo = (id: string, self = true) => {
      if (self) s.add(id)
      for (let x = up.get(id); x; x = up.get(x.id)) s.add(x.id)
    }
    if (sel && byId.has(sel)) openTo(sel)
    else downIds.forEach((id) => openTo(id))
    lit.forEach((id) => openTo(id, false))
    match?.forEach((id) => openTo(id, false))
    if (activeSpot) devices.forEach((p) => { if (p.building === activeSpot) openTo(p.id) })
    more.forEach((id) => s.add(id))
    return s
  }, [tree.roots, up, sel, byId, downIds, lit, match, activeSpot, devices, more])

  const isOpen = useCallback((id: string) => !foldAp || openSet.has(id), [foldAp, openSet])
  const important = useCallback((p: DeviceProps) => p.id === sel || lit.has(p.id) || !!match?.has(p.id) || toneOf(p) !== 'up' || spof.devices.has(p.id), [sel, lit, match, toneOf, spof.devices])

  const subOf = useCallback((p: DeviceProps) => {
    const b = below.get(p.id)
    return b?.ap ? `${bName(p.building)}, ${b.ap} AP` : p.type === 'ap' ? p.ip || roomName(p) || bName(p.building) : `${bName(p.building)}, ${p.ip || 'tanpa IP'}`
  }, [below, bName, roomName])

  const noteOf = useCallback((p: DeviceProps, closed: boolean): Pick<DevData, 'note' | 'noteTone'> => {
    const tone = toneOf(p)
    if (tone === 'down' || tone === 'cut') return {}
    if (showSpof && spof.devices.has(p.id)) {
      const n = spof.risks.get(`device:${p.id}`)
      return { note: n ? `SPOF (${n})` : 'SPOF', noteTone: 'warning' }
    }
    const b = below.get(p.id)
    if (closed && b?.down.length) return { note: b.down.length === 1 ? `${b.down[0]!.name} mati` : `${b.down.length} mati`, noteTone: 'error' }
    if (tone === 'warning') return { note: STATUS_LABEL.warning, noteTone: 'warning' }
    if (closed && b?.warn.length) return { note: b.warn.length === 1 ? `${b.warn[0]!.name} peringatan` : `${b.warn.length} peringatan`, noteTone: 'warning' }
    return {}
  }, [toneOf, showSpof, spof, below])

  const speedOf = useCallback((l: Link) => {
    const s = linkSpeed(l)
    const load = linkMetricById.get(l.id)
    return [s, load ? pct(load.utilPct, 0) : null].filter(Boolean).join(', ') || null
  }, [linkMetricById])

  const devMetricTone = useCallback((p: DeviceProps): MetricTone | undefined => {
    if (colorMode === 'status') return undefined
    if (statusOf(p) === 'down') return 'danger'
    if (colorMode === 'util') {
      let maxUtil: number | null = null
      for (const l of data.links) {
        if (l.a !== p.id && l.b !== p.id) continue
        const u = linkMetricById.get(l.id)?.utilPct
        if (u != null && Number.isFinite(u) && (maxUtil === null || u > maxUtil)) maxUtil = u
      }
      return utilMetricTone(maxUtil)
    }
    const m = health.get(p.id)
    const lat = m?.latencyMs ?? live[p.id]?.rtt ?? null
    return latencyMetricTone(lat, m?.lossPct ?? null)
  }, [colorMode, statusOf, data.links, linkMetricById, health, live])

  const linkMetricColor = useCallback((l: Link): string | undefined => {
    if (colorMode === 'status') return undefined
    if (colorMode === 'util') return METRIC_STROKE[utilMetricTone(linkMetricById.get(l.id)?.utilPct)]
    const ma = health.get(l.a), mb = health.get(l.b)
    const latA = ma?.latencyMs ?? live[l.a]?.rtt ?? null
    const latB = mb?.latencyMs ?? live[l.b]?.rtt ?? null
    const tA = latencyMetricTone(latA, ma?.lossPct ?? null)
    const tB = latencyMetricTone(latB, mb?.lossPct ?? null)
    const rank: Record<MetricTone, number> = { danger: 3, warn: 2, ok: 1, none: 0 }
    return METRIC_STROKE[rank[tA] >= rank[tB] ? tA : tB]
  }, [colorMode, linkMetricById, health, live])

  // ---- Simpul dan kabel yang digambar (kanvas desktop) - di-memoize
  const { nodes, edges, at } = useMemo(() => {
    const outNodes: Node[] = []
    const outEdges: Edge<WireData>[] = []
    const layout: LNode[] = []
    const lnodes = new Map<string, LNode>()
    const pairCount = new Map<string, number>()
    const pKey = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`)

    const wire = (from: string, to: string, d: WireData) => {
      if (d.link) {
        const k = pKey(from, to)
        pairCount.set(k, (pairCount.get(k) ?? 0) + 1)
      }
      outEdges.push({ id: `${from}>${to}`, source: from, target: to, type: 'wire', data: { ...d, sim } })
    }
    const feeds = new Set(folded.map((f) => f.parent))
    const foldSummary = (f: Folded) => {
      const n = (type: string) => f.devices.filter((p) => p.type === type).length
      return [['router', 'router'], ['switch', 'switch'], ['server', 'server'], ['ap', 'AP']].flatMap(([t, word]) => (n(t!) ? `${n(t!)} ${word}` : [])).join(', ')
    }
    const add = (n: TreeNode): LNode => {
      const self: LNode = { id: n.p.id, kids: [] }
      lnodes.set(n.p.id, self)
      const opened = isOpen(n.p.id) || feeds.has(n.p.id)
      const drawn = opened ? n.kids : []
      const nodeHlKind = !sim && hl && lit.has(n.p.id) ? hl.kind : undefined
      outNodes.push({
        id: n.p.id,
        type: 'dev',
        position: { x: 0, y: 0 },
        data: {
          p: n.p,
          tone: toneOf(n.p),
          on: !sim && sel === n.p.id && !nodeHlKind,
          hlKind: nodeHlKind,
          spof: showSpof && spof.devices.has(n.p.id),
          metricTone: devMetricTone(n.p),
          dim: !!match && !match.has(n.p.id),
          gateway: n.p.id === tree.gateway,
          sub: subOf(n.p),
          ...noteOf(n.p, !opened && n.kids.length > 0),
        } satisfies DevData,
      })
      const hidden = foldAp && !more.has(n.p.id) ? drawn.filter((k) => k.p.type === 'ap' && !k.kids.length && !feeds.has(k.p.id) && !important(k.p)) : []
      const visible = drawn.filter((k) => !hidden.includes(k))
      const speeds = visible.map((k) => (k.link ? speedOf(k.link) : null))
      const shared = speedOn && visible.length > 1 && speeds[0] && speeds.every((s) => s === speeds[0]) ? speeds[0] : null
      const nonEmptyLabels = speeds.filter(Boolean).length
      visible.forEach((k, i) => {
        self.kids.push(add(k))
        const kTone = toneOf(k.p)
        const lid = k.link?.id
        const inHl = !!lid && hlLinks.has(lid)
        // Hindari tabrakan label saudara ketika beberapa saudara punya label masing-masing
        const labelShift = speedOn && !shared && nonEmptyLabels > 1 && speeds[i] ? (i % 2 === 1 ? -12 : 4) : 0
        wire(n.p.id, k.p.id, {
          link: lid,
          state: kTone === 'down' || (lid && simLinks.includes(lid)) ? 'down' : kTone === 'cut' ? 'cut' : kTone === 'warning' ? 'warn' : 'ok',
          wireless: k.link?.kind === 'wireless',
          fiber: kindOn && k.link?.kind === 'fiber',
          on: !!lid && path.has(lid),
          hlKind: inHl ? hlKind : undefined,
          spof: showSpof && !!lid && spof.links.has(lid),
          metricColor: k.link ? linkMetricColor(k.link) : undefined,
          trunkLabel: i === 0 && shared ? shared : undefined,
          label: speedOn && !shared && speeds[i] ? speeds[i]! : undefined,
          labelShift,
        })
      })
      if (hidden.length) {
        const id = `pill:${n.p.id}`
        self.kids.push({ id, kids: [] })
        outNodes.push({ id, type: 'pill', position: { x: 0, y: 0 }, data: { parent: n.p.id, count: hidden.length } satisfies PillData })
        wire(n.p.id, id, { state: 'ok' })
      }
      return self
    }
    shown.forEach((r) => layout.push(add(r)))
    for (const f of folded) {
      const id = `fold:${f.parent ?? ''}/${f.building}`
      const down = f.devices.filter((p) => statusOf(p) === 'down').length
      outNodes.push({ id, type: 'fold', position: { x: 0, y: 0 }, data: { building: f.building, title: bName(f.building), summary: foldSummary(f), down } satisfies FoldData })
      const parent = f.parent ? lnodes.get(f.parent) : undefined
      if (parent) { parent.kids.push({ id, kids: [] }); wire(f.parent!, id, { state: 'fold' }) }
      else layout.push({ id, kids: [] })
    }

    const laid = compact ? tidy(layout) : rowLayout(layout)
    // Tandai batang sisir dari tidy.ts pada kabel daun dua kolom
    if (compact) {
      for (const e of outEdges) {
        const t = laid.get(e.target)
        if (t?.trunk !== undefined && e.data) e.data.trunk = t.trunk
      }
    }

    // Jalur cadangan / ring: rute busur bawah bebas tabrakan simpul atau lengkung samping untuk kabel paralel
    let extraIdx = 0
    for (const l of tree.extra) {
      if (!laid.has(l.a) || !laid.has(l.b) || !(showExtra || sim || path.has(l.id) || l.a === sel || l.b === sel || (showSpof && spof.links.has(l.id)))) continue
      const pa = laid.get(l.a)!, pb = laid.get(l.b)!
      const [from, to] = pa.y <= pb.y ? [l.a, l.b] : [l.b, l.a]
      const pf = laid.get(from)!, pt = laid.get(to)!
      const pk = pKey(from, to)
      const pIdx = pairCount.get(pk) ?? 0
      pairCount.set(pk, pIdx + 1)
      const parallel = pIdx > 0
      const minX = Math.min(pf.x, pt.x) - NODE_W / 2
      const maxX = Math.max(pf.x, pt.x) + NODE_W / 2
      let clearY = Math.max(pf.y, pt.y) + NODE_H
      if (!parallel) {
        for (const p of laid.values()) {
          if (p.x >= minX && p.x <= maxX) clearY = Math.max(clearY, p.y + NODE_H)
        }
      }
      const toneA = toneOf(byId.get(l.a)!), toneB = toneOf(byId.get(l.b)!)
      const isDown = simLinks.includes(l.id) || toneA === 'down' || toneB === 'down'
      const isCut = !isDown && (toneA === 'cut' || toneB === 'cut')
      const isWarn = !isDown && !isCut && (toneA === 'warning' || toneB === 'warning')
      const extraState: WireState = isDown ? 'down' : isCut ? 'cut' : isWarn ? 'warn' : 'ok'
      const inHl = hlLinks.has(l.id)
      outEdges.push({
        id: `extra:${l.id}`,
        source: from,
        target: to,
        targetHandle: parallel ? undefined : 'extra-in',
        type: 'wire',
        data: {
          link: l.id,
          sim,
          state: extraState,
          extra: true,
          parallelIdx: parallel ? pIdx : 0,
          extraIdx: parallel ? 0 : extraIdx++,
          clearY,
          fiber: kindOn && l.kind === 'fiber',
          wireless: l.kind === 'wireless',
          on: path.has(l.id),
          hlKind: inHl ? hlKind : undefined,
          spof: showSpof && spof.links.has(l.id),
          metricColor: linkMetricColor(l),
          label: speedOn && showExtra ? speedOf(l) ?? undefined : undefined,
        },
      })
    }

    for (const node of outNodes) {
      const p = laid.get(node.id)!
      node.position = { x: p.x - NODE_W / 2, y: p.y }
      node.style = { pointerEvents: 'all' }
    }

    // Area dampak: kotak pembatas hanya membungkus simpul `cut`, lewati bila tidak ada simpul terdampak
    const kidsOf = new Map(layout.flatMap(function flat(n: LNode): [string, LNode][] { return [[n.id, n], ...n.kids.flatMap(flat)] }))
    const downSet = new Set(downIds)
    const underDown = (id: string) => { for (let x = up.get(id); x; x = up.get(x.id)) if (downSet.has(x.id)) return true; return false }
    for (const id of downIds) {
      const ln = kidsOf.get(id)
      const self = laid.get(id)
      if (!ln?.kids.length || !self || underDown(id)) continue
      const xs: number[] = [self.x], ys: number[] = [self.y]
      const shownCutIds: string[] = []
      const walk = (n: LNode) => n.kids.forEach((k) => {
        if (cut.has(k.id)) {
          shownCutIds.push(k.id)
          const q = laid.get(k.id)
          if (q) { xs.push(q.x); ys.push(q.y) }
        }
        walk(k)
      })
      walk(ln)
      const subHit: string[] = []
      const collectSub = (tn: TreeNode) => tn.kids.forEach((k) => { if (cut.has(k.p.id)) subHit.push(k.p.id); collectSub(k) })
      const rootTn = treeById.get(id)
      if (rootTn) collectSub(rootTn)
      const hit = subHit.length ? subHit : shownCutIds.filter((hid) => byId.has(hid))
      if (!hit.length || !shownCutIds.length) continue
      const left = Math.min(...xs) - CELL / 2 + 4, right = Math.max(...xs) + CELL / 2 - 4
      outNodes.unshift({
        id: `zone:${id}`,
        type: 'zone',
        position: { x: left, y: self.y - 16 },
        zIndex: -1,
        selectable: false,
        focusable: false,
        style: { width: right - left, height: Math.max(...ys) - self.y + NODE_H + 56, pointerEvents: 'none' },
        data: { name: byId.get(id)!.name, ap: hit.filter((h) => byId.get(h)?.type === 'ap').length, total: hit.length } satisfies ZoneData,
      })
    }

    return { nodes: outNodes, edges: outEdges, at: laid }
  }, [
    folded, isOpen, sim, hl, lit, toneOf, sel, showSpof, spof, devMetricTone, match, tree.gateway, tree.extra,
    subOf, noteOf, foldAp, more, important, speedOn, speedOf, simLinks, kindOn, path, hlLinks, hlKind,
    linkMetricColor, shown, statusOf, bName, compact, showExtra, byId, downIds, up, cut, treeById,
  ])

  const pick = useCallback((id: string) => {
    if (sim) return useAnalysis.getState().toggleSimDevice(id)
    setSel((cur) => {
      const next = cur === id ? null : id
      if (next) {
        const p = byId.get(next)
        useMapStore.getState().select(next, p?.level, p?.building)
      } else {
        useMapStore.getState().select(null)
      }
      return next
    })
    setTraceTo('')
    setShowPorts(false)
    setShowRack(false)
    setSheetFull(false)
  }, [sim, byId])

  // Sinkronkan tutup detail dengan useMapStore.selectedId di desktop dan ponsel, lalu pulihkan fokus ke simpul asal
  const close = useCallback(() => {
    const id = sel
    setSel(null)
    setTraceTo('')
    setShowPorts(false)
    setShowRack(false)
    setSheetFull(false)
    if (useMapStore.getState().selectedId === id) useMapStore.getState().select(null)
    if (id) refocus(`[data-dev="${CSS.escape(id)}"]`)
  }, [sel])

  const closeRef = useRef(close)
  useEffect(() => { closeRef.current = close })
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

  // Desktop: "/" memfokuskan kotak cari panel; membuka panel dulu bila sedang tersembunyi
  useEffect(() => {
    if (phone) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return
      const t = e.target as HTMLElement | null
      if ((t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) || document.querySelector('dialog[open]')) return
      e.preventDefault()
      e.stopPropagation()
      if (panelHidden && onOpenPanel) {
        onOpenPanel()
        setTimeout(() => searchRef.current?.focus(), 0)
      } else {
        searchRef.current?.focus()
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [phone, panelHidden, onOpenPanel])

  const openBuilding = useCallback((b: string) => { setQuery(''); setSpot(b) }, [])
  const expandMore = useCallback((id: string) => setMore((m) => new Set(m).add(id)), [])
  const act = useMemo(() => ({ pick, open: openBuilding, more: expandMore }), [pick, openBuilding, expandMore])

  const goMap = (id: string) => {
    const p = byId.get(id)
    if (!p) return
    useMapStore.getState().select(p.id, p.level, p.building)
    const curSearch = typeof location === 'undefined' ? '' : location.search
    const nextSearch = writeQueryParam(writeQueryParam(curSearch, 'node', '', ''), 'view', 'peta', 'peta')
    replaceSearch(nextSearch)
    setStoreView('peta')
  }
  const fullscreen = () => void (document.fullscreenElement ? document.exitFullscreen() : rootRef.current?.requestFullscreen?.())

  // Ekspor seluruh diagram pohon ke SVG mandiri (selalu memanggil URL.revokeObjectURL)
  const exportSvg = () => {
    if (!at.size) return
    const cs = rootRef.current ? getComputedStyle(rootRef.current) : null
    const tok = (name: string, fallback: string) => cs?.getPropertyValue(name).trim() || fallback
    const bg = tok('--color-canvas', 'white')
    const surf = tok('--color-surface', 'white')
    const fg = tok('--color-fg', 'black')
    const muted = tok('--color-fg-muted', 'gray')
    const line = tok('--color-line-strong', 'gray')
    const danger = tok('--color-status-danger', 'red')
    const warn = tok('--color-status-warn-dot', 'orange')
    const ok = tok('--color-status-ok', 'green')
    const brand = tok('--color-brand', 'blue')
    const pad = 40
    const pts = [...at.values()]
    const minX = Math.min(...pts.map((p) => p.x)) - NODE_W / 2 - pad
    const maxX = Math.max(...pts.map((p) => p.x)) + NODE_W / 2 + pad
    const minY = Math.min(...pts.map((p) => p.y)) - pad
    const maxY = Math.max(...pts.map((p) => p.y)) + NODE_H + pad + (tree.extra.length && showExtra ? 80 : 0)
    const w = Math.max(120, Math.ceil(maxX - minX))
    const h = Math.max(120, Math.ceil(maxY - minY))
    const wireSvg = edges.map((e) => {
      const ps = at.get(e.source), pt = at.get(e.target), d = e.data
      if (!ps || !pt || !d) return ''
      const sx = ps.x, sy = ps.y + BOX
      const tx = pt.x, ty = d.extra && !(d.parallelIdx && d.parallelIdx > 0) ? pt.y + BOX : pt.y
      const { path: pStr } = computeWirePath(sx, sy, tx, ty, d)
      const stroke = d.hlKind === 'path' || d.on ? brand : d.hlKind === 'impact' || d.state === 'down' ? danger : d.spof ? warn : d.wireless ? ok : d.fiber ? fg : line
      const dash = d.extra || d.wireless || d.state === 'down' || d.state === 'cut' || d.state === 'fold' ? ' stroke-dasharray="5 4"' : ''
      return `<path d="${pStr}" fill="none" stroke="${stroke}" stroke-width="${d.on ? 3 : 1.5}"${dash} />`
    }).join('')
    const nodeSvg = nodes.map((n) => {
      if (n.type === 'zone') {
        return `<rect x="${n.position.x}" y="${n.position.y}" width="${n.style?.width ?? 0}" height="${n.style?.height ?? 0}" rx="16" fill="${danger}" fill-opacity="0.08" stroke="${danger}" stroke-opacity="0.3" />`
      }
      const p = at.get(n.id)
      if (!p) return ''
      if (n.type === 'dev') {
        const d = n.data as DevData
        const stroke = d.tone === 'down' || d.hlKind === 'impact' ? danger : d.hlKind === 'path' ? brand : d.spof ? warn : line
        const dot = d.tone === 'down' ? danger : d.tone === 'warning' ? warn : d.tone === 'up' ? ok : muted
        return `<g transform="translate(${p.x - 24},${p.y})"><rect width="48" height="48" rx="12" fill="${surf}" stroke="${stroke}" stroke-width="1.5" /><circle cx="44" cy="4" r="4" fill="${dot}" /><text x="24" y="66" text-anchor="middle" font-family="sans-serif" font-size="12" fill="${fg}">${escXml(d.p.name)}</text><text x="24" y="82" text-anchor="middle" font-family="sans-serif" font-size="11" fill="${muted}">${escXml(d.sub)}</text></g>`
      }
      if (n.type === 'fold') {
        const d = n.data as FoldData
        return `<g transform="translate(${p.x - 48},${p.y})"><rect width="96" height="64" rx="12" fill="${surf}" stroke="${line}" stroke-dasharray="4 3" /><text x="48" y="28" text-anchor="middle" font-family="sans-serif" font-size="12" fill="${fg}">${escXml(d.title)}</text><text x="48" y="46" text-anchor="middle" font-family="sans-serif" font-size="11" fill="${muted}">${escXml(d.summary)}</text></g>`
      }
      if (n.type === 'pill') {
        const d = n.data as PillData
        return `<g transform="translate(${p.x - 36},${p.y})"><rect width="72" height="28" rx="14" fill="${surf}" stroke="${line}" /><text x="36" y="18" text-anchor="middle" font-family="sans-serif" font-size="12" fill="${fg}">${d.count} AP</text></g>`
      }
      return ''
    }).join('')
    const svg = `<?xml version="1.0" encoding="UTF-8"?><svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${minX} ${minY} ${w} ${h}"><rect x="${minX}" y="${minY}" width="${w}" height="${h}" fill="${bg}" />${wireSvg}${nodeSvg}</svg>`
    const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    try {
      const a = document.createElement('a')
      a.href = url
      a.download = 'topologi.svg'
      document.body.appendChild(a)
      a.click()
      a.remove()
    } finally {
      URL.revokeObjectURL(url)
    }
  }

  // Graf aktif untuk A-ke-B Path Trace (menghindari perangkat mati dan kabel yang diputus di simulasi)
  const activeGraph = useMemo(() => {
    if (!downIds.length && !simLinks.length) return graph
    const downSet = new Set(downIds)
    const cutSet = new Set(simLinks)
    return buildGraph(
      { ...data.devices, features: data.devices.features.filter((f) => !downSet.has(f.properties.id)) },
      data.links.filter((l) => !cutSet.has(l.id) && !downSet.has(l.a) && !downSet.has(l.b)),
    )
  }, [graph, data.devices, data.links, downIds, simLinks])

  const selDev = sel && !sim ? byId.get(sel) : undefined
  const hist = useHistory(selDev?.id)
  const trace = useMemo(
    () => (selDev && traceTo && traceTo !== selDev.id ? shortestPath(activeGraph, selDev.id, traceTo) : null),
    [selDev, traceTo, activeGraph],
  )
  const traceOptions = useMemo(
    () =>
      selDev
        ? devices
            .filter((p) => p.id !== selDev.id)
            .sort((a, b) => a.name.localeCompare(b.name, 'id', { numeric: true }))
            .map((p) => ({ value: p.id, label: `${p.name} (${bName(p.building)})` }))
        : [],
    [selDev, devices, bName],
  )

  // ---- Kartu perangkat (desktop: melayang 336 di kanan; ponsel: lembar ringkas di bawah)
  const detail = selDev && (() => {
    const tone = toneOf(selDev)
    const dead = tone === 'down' || tone === 'cut'
    const cables = data.links.filter((l) => l.a === selDev.id || l.b === selDev.id)
    const parent = up.get(selDev.id)
    const upDev = parent && byId.get(parent.id)
    const load = parent && linkMetricById.get(parent.link.id)
    const impact = impactOf(graph, data.devices, [selDev.id])
    const affected = impact.affected.map((id) => byId.get(id)).filter((p): p is DeviceProps => !!p)
    const affAp = affected.filter((p) => p.type === 'ap').length
    const alarm = alarms.find((a) => a.device === selDev.id && a.state !== 'resolved')
    const anomaly = anomalies?.find((a) => a.device === selDev.id)
    const lv = live[selDev.id]
    const downSince = lv?.since ?? alarm?.opened
    let cause: DeviceProps | undefined
    for (let x = up.get(selDev.id); x && !cause; x = up.get(x.id)) if (statusOf(byId.get(x.id)!) === 'down') cause = byId.get(x.id)
    const statusTail = tone === 'down' && downSince ? `sejak ${time(downSince)}, ${fmtAgo(downSince)}`
      : tone === 'cut' ? (cause ? `jalur ke atas lewat ${cause.name} yang mati` : 'jalur ke atas lewat perangkat yang mati')
        : anomaly ? anomaly.title : tone === 'warning' ? 'metrik di atas batas normal' : ''
    const channel = selDev.type === 'ap' ? (selDev.channel ? `${selDev.channel}${selDev.band ? `, ${selDev.band} GHz` : ''}` : '—') : null
    const upPort = parent && (parent.link.a === parent.id ? parent.link.portA : parent.link.portB)
    const uplink = parent && [upDev?.name, upPort ? `port ${upPort}` : null, KIND[parent.link.kind], linkSpeed(parent.link)].filter(Boolean).join(', ')
    const rackName = selDev.rack?.trim() || ''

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
    const pathTrace = (
      <section aria-label="Lacak jalur A ke B" className="flex flex-col gap-2 border-t border-line pt-3">
        <Selector
          size="sm"
          label="Lacak jalur ke"
          placeholder="Pilih perangkat tujuan…"
          value={traceTo || undefined}
          onChange={setTraceTo}
          options={traceOptions}
        />
        {traceTo && (trace ? (
          <div className="flex items-center justify-between gap-2 rounded-inset border border-line bg-surface-subtle px-3 py-2 text-caption">
            <span className={NUM}>
              {trace.links.length} lompatan, {unit(trace.meters, 'm', 1)}
            </span>
            <Button
              size="sm"
              variant="secondary"
              label="Sorot jalur"
              onClick={() => useAnalysis.getState().set({ kind: 'path', devices: trace.nodes, links: trace.links, source: selDev.id })}
            />
          </div>
        ) : (
          <p className="m-0 text-caption text-fg-muted">Tidak ada jalur aktif ke perangkat tujuan.</p>
        ))}
      </section>
    )
    const ports = (
      <section aria-label="Port" className="flex flex-col gap-1">
        <Button size="sm" variant="ghost" label={showPorts ? 'Sembunyikan port' : `Lihat port (${cables.length}${selDev.ports ? ` dari ${selDev.ports}` : ''})`} icon={showPorts ? <ChevronDown aria-hidden="true" size={16} /> : <ChevronRight aria-hidden="true" size={16} />} className="self-start" aria-expanded={showPorts} onClick={() => setShowPorts((v) => !v)} />
        {showPorts && (
          <div className="flex flex-col gap-2">
            {cables.length ? (
              <ul className="m-0 p-0 list-none">
                {cables.map((l) => {
                  const mine = l.a === selDev.id ? l.portA : l.portB
                  const other = byId.get(l.a === selDev.id ? l.b : l.a)
                  const pn = portNum(mine)
                  const vlan = mine ? (selDev.portInfo?.[mine]?.vlan ?? (pn !== null ? selDev.portInfo?.[String(pn)]?.vlan : undefined)) : undefined
                  return <li key={l.id} className="flex justify-between gap-3 py-2 border-b border-line last:border-b-0 text-body wrap-anywhere"><span>{mine ? `${mine} ke ` : ''}{other?.name ?? '?'}</span><span className={cn('text-caption text-fg-muted', NUM)}>{[KIND[l.kind], vlan && `VLAN ${vlan}`].filter(Boolean).join(', ')}</span></li>
                })}
              </ul>
            ) : <p className="m-0 text-caption text-fg-muted">Belum ada kabel di perangkat ini.</p>}
            <PortGrid dev={selDev} links={data.links} names={devNames} devices={devices} />
          </div>
        )}
      </section>
    )
    const rackSection = rackName && (
      <section aria-label="Elevasi rak" className="flex flex-col gap-1">
        <Button size="sm" variant="ghost" label={showRack ? 'Sembunyikan rak' : `Lihat rak (${rackName})`} icon={showRack ? <ChevronDown aria-hidden="true" size={16} /> : <Server aria-hidden="true" size={16} />} className="self-start" aria-expanded={showRack} onClick={() => setShowRack((v) => !v)} />
        {showRack && (
          <LazyRackElevation
            building={selDev.building}
            rack={rackName}
            devices={devices}
            links={data.links}
            selectedId={selDev.id}
            onSelect={(d) => pick(d.id)}
          />
        )}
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
          <Latency rows={hist} limit={latencyTarget} down={dead} />
          {pathTrace}
          {ports}
          {rackSection}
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
  const sectionTitle = (t: string) => <h2 className="sr-only">{t}</h2>
  const spotList = (
    <nav aria-label="Sorot gedung" className="-mx-2 flex flex-col">
      {sectionTitle('Sorot gedung')}
      {/* native: baris daftar panel (pilihan tunggal), bukan tombol aksi */}
      <button type="button" className={cn(ROW_BTN, !activeSpot && 'bg-surface-active font-emphasis')} aria-current={!activeSpot || undefined} onClick={() => setSpot(null)}>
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
          <button key={b.id} type="button" className={cn(ROW_BTN, 'ps-8', activeSpot === b.id && 'bg-surface-active font-emphasis')} aria-current={activeSpot === b.id || undefined} onClick={() => { setQuery(''); setSpot(b.id) }}>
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
    <section aria-label="Tampilan" className="-mx-2 flex flex-col gap-2 pt-3">
      {sectionTitle('Tampilan')}
      <div className="px-2 flex flex-col gap-2">
        <SegmentedControl label="Mode warna" size="sm" layout="fill" value={colorMode} onChange={(v) => setColorMode(v as TopoColorMode)}>
          <SegmentedControlItem value="status" label="Status" />
          <SegmentedControlItem value="util" label="Utilisasi" />
          <SegmentedControlItem value="latency" label="Latency" />
        </SegmentedControl>
        {vlanOptions.length > 0 && (
          <Selector
            label="Filter VLAN"
            size="sm"
            value={activeVlan || ALL}
            onChange={(v) => setVlanFilter(v === ALL ? '' : v)}
            options={[
              { value: ALL, label: 'Semua VLAN' },
              ...vlanOptions.map((v) => ({ value: v, label: `VLAN ${v}` })),
            ]}
          />
        )}
      </div>
      <div className="flex flex-col">
        {toggleRow(<Gauge aria-hidden="true" size={16} className="size-4 shrink-0 text-fg-subtle" />, <Switch size="sm" label="Kecepatan tautan" value={speedOn} onChange={setSpeedOn} className="flex-1 flex-row-reverse justify-between" />)}
        {toggleRow(<Cable aria-hidden="true" size={16} className="size-4 shrink-0 text-fg-subtle" />, <Switch size="sm" label="Jenis kabel" value={kindOn} onChange={setKindOn} className="flex-1 flex-row-reverse justify-between" />)}
        {toggleRow(<Wifi aria-hidden="true" size={16} className="size-4 shrink-0 text-fg-subtle" />, <Switch size="sm" label="Lipat access point" value={foldAp} onChange={(v) => { setFoldAp(v); setMore(new Set()) }} className="flex-1 flex-row-reverse justify-between" />)}
        {toggleRow(<Route aria-hidden="true" size={16} className="size-4 shrink-0 text-fg-subtle" />, <Switch size="sm" label="Jalur cadangan" value={showExtra} onChange={setShowExtra} className="flex-1 flex-row-reverse justify-between" />)}
        {toggleRow(<ShieldAlert aria-hidden="true" size={16} className="size-4 shrink-0 text-fg-subtle" />, <Switch size="sm" label="Sorot SPOF" value={showSpof} onChange={(v) => setSpofParam(v ? '1' : '0')} className="flex-1 flex-row-reverse justify-between" />)}
        {toggleRow(<Layers aria-hidden="true" size={16} className="size-4 shrink-0 text-fg-subtle" />, <Switch size="sm" label="Layout kompak" value={compact} onChange={setCompact} className="flex-1 flex-row-reverse justify-between" />)}
        {toggleRow(<MapIcon aria-hidden="true" size={16} className="size-4 shrink-0 text-fg-subtle" />, <Switch size="sm" label="Peta mini" value={showMiniMap} onChange={setShowMiniMap} className="flex-1 flex-row-reverse justify-between" />)}
      </div>
      <div className="px-2">
        <Button size="sm" variant="secondary" width="100%" label="Ekspor SVG" icon={<Download aria-hidden="true" size={16} />} isDisabled={!at.size} onClick={exportSvg} />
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
    <section aria-label="Perlu perhatian" className="-mx-2 flex flex-col pt-3">
      {sectionTitle('Perlu perhatian')}
      {attention.map(({ p, tone, meta }) => (
        // native: baris daftar panel (memilih perangkat), bukan tombol aksi
        <button key={p.id} type="button" className={cn(ROW_BTN, sel === p.id && 'bg-surface-active')} aria-current={sel === p.id || undefined} onClick={() => { if (!sim) { setSel(p.id); useMapStore.getState().select(p.id, p.level, p.building); setShowPorts(false); setShowRack(false); setJump((j) => j + 1) } }}>
          <StatusDot variant={DOT[tone as 'down' | 'warning']} label={STATE[tone]} />
          <span className="flex-1 truncate">{p.name}</span>
          <span className={cn('truncate text-caption text-fg-subtle', NUM)}>{meta}</span>
        </button>
      ))}
    </section>
  )
  const search = (
    <TextInput ref={searchRef} type="search" size={phone ? 'md' : 'sm'} label="Cari perangkat di topologi" isLabelHidden placeholder="Cari perangkat, IP, gedung" startIcon={<Search aria-hidden="true" size={16} />} shortcut={phone ? undefined : '/'} value={query} onChange={setQuery} hasClear />
  )
  const clearHl = hl && !sim && <Button size={phone ? 'md' : 'sm'} variant="secondary" label="Hapus sorotan" onClick={() => useAnalysis.getState().set(null)} />
  const chipCls = 'inline-flex h-8 items-center gap-2 px-3 rounded-pill border border-line bg-surface text-caption whitespace-nowrap'
  const legendLine = (label: string, cls: string) => <span className="inline-flex items-center gap-2"><i aria-hidden="true" className={cn('inline-block w-4', cls)} />{label}</span>
  const wireless = data.links.some((l) => l.kind === 'wireless')
  const sideShift = panelHidden ? panelWidth : 0
  const besideSide = { left: panelWidth + 16, translate: `${-sideShift}px`, transition: glide(!panelHidden, 'translate') }
  const leftPad = panelHidden ? 0 : panelWidth
  const legend = (
    <div
      className="absolute bottom-4 z-5 flex min-h-8 flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1 rounded-card border border-line bg-surface text-caption text-fg"
      style={{ ...besideSide, maxWidth: `calc(100% - ${leftPad + (detail ? CARD_W + 96 : 84)}px)` }}
      aria-label="Keterangan"
      role="group"
    >
      <span className="inline-flex items-center gap-2"><i aria-hidden="true" className="inline-block size-2 rounded-full bg-status-ok-dot" />{STATUS_LABEL.up}</span>
      <span className="inline-flex items-center gap-2"><i aria-hidden="true" className="inline-block size-2 rounded-full bg-status-warn" />{STATUS_LABEL.warning}</span>
      <span className="inline-flex items-center gap-2"><i aria-hidden="true" className="inline-block size-2 rounded-full bg-status-danger" />{STATUS_LABEL.down}</span>
      <span className="inline-flex items-center gap-2"><CutRing />{CUT_LABEL}</span>
      <span aria-hidden="true" className="w-px h-4 bg-line" />
      {kindOn && legendLine('Fiber', 'border-t-2 border-interactive')}
      {legendLine(kindOn ? 'UTP' : 'Kabel', 'border-t border-fg-subtle')}
      {wireless && legendLine('Nirkabel', 'border-t border-dashed border-status-ok')}
      {showExtra && legendLine('Cadangan', 'border-t border-dashed border-fg-subtle')}
      {showSpof && legendLine('SPOF', 'border-t-2 border-dashed border-status-warn')}
      {hlKind === 'path' && legendLine('Jalur', 'border-t-2 border-brand')}
      {(downIds.length > 0 || simLinks.length > 0 || hlKind === 'impact') && legendLine('Putus', 'border-t-2 border-dashed border-status-danger')}
    </div>
  )

  // ---- Ponsel: pohon berindentasi, masalah dulu
  const severity = (n: TreeNode) => { const t = toneOf(n.p), b = below.get(n.p.id); return t === 'down' || b?.down.length ? 3 : t === 'cut' || b?.cut ? 2 : t === 'warning' || b?.warn.length ? 1 : 0 }
  const foldsOf = new Map<string, Folded[]>()
  for (const f of folded) foldsOf.set(f.parent ?? '', [...(foldsOf.get(f.parent ?? '') ?? []), f])
  type Line = 'fiber' | 'utp' | 'air' | 'cut' | 'down'
  const lineOf = (n: TreeNode): Line => {
    const t = toneOf(n.p)
    if (t === 'down' || (n.link && simLinks.includes(n.link.id))) return 'down'
    if (t === 'cut') return 'cut'
    return n.link?.kind === 'wireless' ? 'air' : kindOn && n.link?.kind === 'fiber' ? 'fiber' : 'utp'
  }
  const V: Record<Line, string> = { fiber: 'border-s-2 border-interactive', utp: 'border-s border-fg-subtle', air: 'border-s border-dashed border-status-ok', cut: 'border-s border-dashed border-fg-subtle', down: 'border-s-2 border-dashed border-status-danger' }
  const H: Record<Line, string> = { fiber: 'border-t-2 border-interactive', utp: 'border-t border-fg-subtle', air: 'border-t border-dashed border-status-ok', cut: 'border-t border-dashed border-fg-subtle', down: 'border-t-2 border-dashed border-status-danger' }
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
  const INDENT = 24, PAD = 16, MID = 18
  const phoneTree = (
    <div className={sim ? 'pb-44' : 'pb-16'}>
      <ul aria-label="Pohon topologi" className="m-0 p-0 list-none">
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
                <button type="button" className="flex flex-1 min-h-12 items-center gap-3 py-1 pe-4 border-0 bg-transparent text-start text-fg cursor-pointer outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-interactive" style={pad} aria-label={`Sorot ${bName(r.f.building)}: ${r.f.devices.length} perangkat`} onClick={() => act.open(r.f.building)}>
                  <span className="grid place-items-center w-9 h-9 shrink-0 rounded-panel border border-dashed border-line-strong bg-surface"><Building2 aria-hidden="true" size={16} className="size-4 shrink-0 text-fg-subtle" /></span>
                  <span className="flex flex-col flex-1 min-w-0"><span className="truncate text-body font-emphasis">{bName(r.f.building)}</span><span className={cn('truncate text-caption text-fg-muted', NUM)}>{r.f.devices.length} perangkat</span></span>
                  {down > 0 && <span className={cn('text-caption text-status-danger', NUM)}>{down} mati</span>}
                </button>
              </li>
            )
          }
          const p = r.n.p, tone = toneOf(p), b = below.get(p.id)
          const nodeHlKind = !sim && hl && lit.has(p.id) ? hl.kind : undefined
          const on = !sim && (sel === p.id || lit.has(p.id))
          const isSpof = showSpof && spof.devices.has(p.id)
          const right = tone === 'down' ? <span className="text-caption text-status-danger">{STATUS_LABEL.down}</span>
            : tone === 'cut' ? <span className="text-caption text-fg-subtle">{CUT_LABEL}</span>
              : b?.down.length ? <span className={cn('text-caption text-status-danger', NUM)}>{b.down.length} mati</span>
                : b?.warn.length ? <span className={cn('text-caption text-status-warn', NUM)}>{b.warn.length} peringatan</span>
                  : isSpof ? <span className="text-caption text-status-warn">SPOF</span>
                    : speedOn && r.n.link && speedOf(r.n.link) ? <span className={cn('text-caption text-fg-muted', NUM)}>{speedOf(r.n.link)}</span> : null
          const sub = tone === 'down' && live[p.id]?.since ? `${roomName(p) ?? bName(p.building)}, sejak ${time(live[p.id]!.since)}` : subOf(p)
          const linkCut = !!r.n.link && simLinks.includes(r.n.link.id)
          return (
            <li key={r.key} className={cn('relative flex items-center', on && 'bg-surface-selected', match && !match.has(p.id) && 'opacity-40')}>
              {lines}
              {/* native: baris pohon topologi (memilih perangkat), bukan tombol aksi biasa */}
              <button type="button" data-dev={p.id} data-tone={tone} className="group flex flex-1 min-w-0 min-h-12 items-center gap-3 py-1 pe-3 border-0 bg-transparent text-start text-fg cursor-pointer outline-none" style={pad} aria-pressed={on} aria-label={`${p.name}, ${p.id === tree.gateway ? 'Gateway' : TYPE[p.type]}, ${STATE[tone]}`} onClick={() => pick(p.id)}>
                <span className={cn('relative grid place-items-center w-9 h-9 shrink-0 rounded-panel border bg-surface group-focus-visible:outline-2 group-focus-visible:outline-offset-2 group-focus-visible:outline-interactive', tone === 'down' ? 'border-status-danger bg-status-danger-surface' : tone === 'cut' ? 'border-dashed border-line-strong' : 'border-line-strong', nodeHlKind === 'path' ? 'ring-2 ring-brand ring-offset-2 ring-offset-canvas' : nodeHlKind === 'impact' ? 'ring-2 ring-status-danger ring-offset-2 ring-offset-canvas' : on && 'ring-2 ring-interactive ring-offset-2 ring-offset-canvas')}>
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
      {(showExtra || sim) && tree.extra.length > 0 && (
        <section aria-label="Jalur cadangan" className="mt-2 border-t border-line px-4 pt-3">
          <div className="mb-2 flex items-center justify-between text-caption font-emphasis text-fg-muted">
            <span>Jalur cadangan</span>
            <span className={NUM}>{tree.extra.length} kabel</span>
          </div>
          <ul className="m-0 p-0 list-none">
            {tree.extra.map((l) => {
              const a = byId.get(l.a), b = byId.get(l.b)
              if (!a || !b) return null
              const linkCut = simLinks.includes(l.id)
              const tA = toneOf(a), tB = toneOf(b)
              const down = linkCut || tA === 'down' || tB === 'down'
              return (
                <li key={l.id} className="flex min-h-11 items-center gap-2 border-b border-line py-1 last:border-b-0 text-caption">
                  <span className={cn('inline-block h-0 w-4 shrink-0 border-t border-dashed', down ? 'border-status-danger' : l.kind === 'fiber' ? 'border-interactive' : 'border-fg-subtle')} aria-hidden="true" />
                  <span className="flex-1 truncate text-fg">{a.name} ke {b.name}</span>
                  <span className={cn('shrink-0 text-caption', down ? 'text-status-danger' : 'text-fg-muted')}>{down ? 'Putus' : KIND[l.kind]}</span>
                  {sim && <IconButton size="md" variant="ghost" data-link={l.id} aria-pressed={linkCut} label={linkCut ? `Sambungkan lagi jalur ${a.name} ke ${b.name}` : `Putuskan jalur ${a.name} ke ${b.name}`} icon={<Scissors aria-hidden="true" size={16} />} onClick={() => useAnalysis.getState().toggleSimLink(l.id)} />}
                </li>
              )
            })}
          </ul>
        </section>
      )}
    </div>
  )

  const empty = (
    <div className="absolute inset-0 grid place-items-center p-6 text-center text-fg-muted">
      <EmptyState isCompact icon={<EmptyFigure name="Branches" label="Branches: belum ada topologi" />} title="Belum ada perangkat" description="Tambahkan perangkat dan kabel di mode edit untuk melihat pohon koneksi, jalur VLAN, dan titik rawan putus." />
    </div>
  )
  const emptySearch = (
    <div className="absolute inset-0 grid place-items-center p-6 text-center text-fg-muted">
      <EmptyState
        isCompact
        icon={<EmptyFigure name="Sieve" label="Sieve: filter tanpa hasil" />}
        title="Tidak ada perangkat yang cocok"
        description="Ubah kata kunci pencarian atau hapus filter aktif."
        actions={<Button size="sm" variant="secondary" label="Hapus filter" onClick={() => { setQuery(''); setVlanFilter('') }} />}
      />
    </div>
  )

  const topoKey = `${devices.length}:${data.links.length}`
  const moreKey = [...more].sort().join(',')
  const hlKey = hl ? `${hl.kind}:${hl.devices.join(',')}:${hl.links.join(',')}` : ''
  const cameraShape = `${activeSpot}|${kw}|${activeVlan}|${sel}|${moreKey}|${hlKey}|${foldAp}|${compact}|${showExtra}|${showSpof}|${topoKey}|${at.size}|${jump}`

  if (phone) {
    const spotItems = [
      { id: ALL, label: 'Semua gedung', isSelected: !activeSpot, endContent: <span className={NUM}>{devices.length}</span>, onClick: () => { setQuery(''); setSpot(null) } },
      ...buildings.map((b) => ({ id: b.id, label: b.name.trim(), isSelected: activeSpot === b.id, endContent: <span className={NUM}>{devices.filter((p) => p.building === b.id).length}</span>, onClick: () => { setQuery(''); setSpot(b.id) } })),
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
            <DropdownMenu hasChevron button={{ size: 'sm', variant: 'secondary', label: 'Sorot gedung', icon: <MapIcon aria-hidden="true" size={16} className="size-4 shrink-0 text-fg-subtle" />, children: activeSpot ? bName(activeSpot) : 'Semua gedung' }} items={spotItems} />
            <IconButton
              size="sm"
              variant="secondary"
              label={mobileSearchOpen ? 'Tutup pencarian' : 'Cari perangkat'}
              tooltip="Cari perangkat"
              aria-pressed={mobileSearchOpen || Boolean(kw)}
              icon={<Search aria-hidden="true" size={16} />}
              onClick={() => {
                setMobileSearchOpen((v) => {
                  const next = !v
                  if (next) setTimeout(() => searchRef.current?.focus(), 0)
                  return next
                })
              }}
            />
            {tree.extra.length > 0 && (
              <Button
                size="sm"
                variant="secondary"
                label="Jalur cadangan"
                aria-pressed={showExtra}
                onClick={() => setShowExtra((v) => !v)}
              />
            )}
            {phoneFacts && (
              <span className={cn('inline-flex h-8 coarse:h-11 items-center gap-2 px-3 rounded-pill border border-line bg-surface text-caption text-fg-muted whitespace-nowrap', NUM)} role="status">
                {downIds.length > 0 && <StatusDot variant="error" label={STATUS_LABEL.down} />}
                {phoneFacts}
              </span>
            )}
          </div>
          {(mobileSearchOpen || kw) && search}
          {clearHl}
          <div className="flex justify-between text-caption font-emphasis text-fg-muted"><span>Masalah dulu</span><span className={cn('text-fg-subtle', NUM)}>{devices.length} perangkat</span></div>
        </div>
        <div ref={boxRef} className={cn('relative flex-1 min-h-0 overflow-y-auto border-t border-line', sim && 'pb-44')} style={detail ? { paddingBlockEnd: sheetFull ? 0 : 200 } : undefined}>
          {!devices.length ? empty : noMatch ? emptySearch : phoneTree}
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
    <div ref={rootRef} className="relative flex h-full min-h-0 overflow-hidden bg-canvas text-fg">
      <aside
        aria-label="Panel topologi"
        inert={panelHidden || undefined}
        style={{ width: panelWidth, transition: panelHidden ? glide(false, 'translate', 'visibility') : glide(true, 'translate') }}
        className={cn(
          'absolute top-0 bottom-0 left-0 z-7 flex min-h-0 flex-col border-r border-line bg-canvas',
          panelHidden && 'invisible -translate-x-full',
        )}
      >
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
        <SyncFooter />
      </aside>
      <div ref={boxRef} className="relative flex-1 min-w-0 bg-surface-subtle">
        {!devices.length ? empty : noMatch ? emptySearch : (
          <Act.Provider value={act}>
            <ReactFlowProvider>
              <ReactFlow aria-label="Pohon topologi" nodes={nodes} edges={edges} nodeTypes={nodeTypes} edgeTypes={edgeTypes} nodesDraggable={false} nodesConnectable={false} nodesFocusable={false} edgesFocusable={false} elementsSelectable={false} minZoom={0.05} maxZoom={1.8} zoomOnDoubleClick={false} onlyRenderVisibleElements={nodes.length > 200} proOptions={{ hideAttribution: true }} onPaneClick={close} onEdgeClick={sim ? (_, e) => { const id = (e.data as WireData).link; if (id) useAnalysis.getState().toggleSimLink(id) } : undefined}>
                <Background variant={BackgroundVariant.Dots} gap={24} size={1} color="var(--color-line-strong)" />
                {showMiniMap && (
                  <MiniMap
                    pannable
                    zoomable
                    nodeColor="var(--color-line-strong)"
                    maskColor="var(--color-surface-subtle)"
                    className="rounded-panel border border-line bg-surface"
                    style={{ right: detail ? CARD_W + 72 : 68, bottom: 16 }}
                  />
                )}
                <Camera at={at} leftInset={leftPad} inset={detail ? CARD_W + 24 : 0} focus={(sel && at.has(sel) ? sel : undefined) ?? [...(match ?? [])].find((id) => at.has(id)) ?? downIds.find((id) => at.has(id)) ?? shown[0]?.p.id} shape={cameraShape} box={boxRef} />
                <ZoomButtons className={detail ? 'end-90' : 'end-4'} onFull={fullscreen} />
              </ReactFlow>
            </ReactFlowProvider>
          </Act.Provider>
        )}
        <div data-topo-chips className="absolute top-4 z-5 flex flex-wrap items-center gap-2" style={{ ...besideSide, maxWidth: `calc(100% - ${leftPad + (detail ? CARD_W + 48 : 32)}px)` }}>
          {panelHidden && onOpenPanel && (
            <span data-twin="panel-open" className="relative inline-flex pointer-events-auto">
              <Button label="Panel" variant="secondary" size="sm" className="h-8 rounded-pill border border-line bg-surface" tooltip="Tampilkan panel (Ctrl+\)" icon={<PanelLeftOpen aria-hidden="true" className="size-4 shrink-0" />} onClick={onOpenPanel} />
            </span>
          )}
          <span className={cn(chipCls, 'font-emphasis text-fg')}>
            <MapIcon aria-hidden="true" size={16} className="size-4 shrink-0 text-fg-subtle" />
            {activeSpot ? `Sorot: ${bName(activeSpot)}` : 'Semua gedung'}
            {activeSpot && <IconButton label="Hapus sorotan gedung" size="sm" variant="ghost" icon={<X aria-hidden="true" size={16} />} className="-me-2" onClick={() => setSpot(null)} />}
          </span>
          <span className={cn(chipCls, 'text-fg-muted', NUM)} role="status">{facts}{folded.length > 0 && `, ${new Set(folded.map((f) => f.building)).size} gedung dilipat`}</span>
          {clearHl}
        </div>
        {overlay}
        {legend}
        <Slide open={!!detail} from="right" className={cn('pointer-events-none absolute end-4 bottom-4 z-6 flex flex-col', overlay ? 'top-16' : 'top-4')} style={{ width: CARD_W }}>
          <aside aria-label="Detail perangkat" className="pointer-events-auto max-h-full overflow-y-auto rounded-card border border-line bg-surface shadow-popover">{detail}</aside>
        </Slide>
      </div>
    </div>
  )
}
