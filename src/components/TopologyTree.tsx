// Topologi B (pola UniFi): pohon atas-bawah dari gateway di kanvas yang bisa digeser dan di-zoom, gedung lain dilipat
// selama sorot aktif, panel detail bertab (ponsel: panel sebaris di bawah kanvas, tanpa scrim). Mode simulasi: klik perangkat atau kabel untuk
// menganggapnya mati. Jumlah klien tidak digambar: belum ada sumber datanya.
import { Fragment, createContext, useContext, useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { BaseEdge, EdgeLabelRenderer, Handle, Position, ReactFlow, ReactFlowProvider, useReactFlow, type Edge, type EdgeProps, type Node, type NodeProps } from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { Button } from '@astryxdesign/core/Button'
import { IconButton } from '@astryxdesign/core/IconButton'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { Selector } from '@astryxdesign/core/Selector'
import { TextInput } from '@astryxdesign/core/TextInput'
import { ToggleButton } from '@astryxdesign/core/ToggleButton'
import { colorVars, spacingVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { useAlarms } from '../alarms'
import { buildGraph, impactOf, useAnalysis } from '../analysis'
import type { Data } from '../dataStore'
import { floorName } from '../dataUtil'
import { Focus, Maximize2, Minus, Plus, Search, X } from '../icons'
import { mf } from './mapFloat'
import { refocus } from './refocus'
import { pct, unit } from '../format'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { EmptyFigure } from './EmptyFigure'
import { effStatus, fmtAgo, history, useLive, useLiveDevices, type HourStat } from '../live'
import { useMetrics } from '../metrics/client'
import { usePhone } from '../shell/phone'
import { useMapStore } from '../store'
import { bp, c, mq, r } from '../styles/app.stylex'
import { LINK_KIND_LABEL, STATUS_LABEL } from '../labels'
import { NODE_H, NODE_W, tidy, type LNode, type Placed } from '../topology/tidy'
import { buildTree, fold, linkSpeed, type TreeNode } from '../topology/tree'
import type { DeviceProps, Link } from '../types'
import { useQueryState } from '../router'
import DeviceIcon from './DeviceIcon'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { StatusIcon, type StatusTone } from './StatusIcon'
import { cn } from '../ui/cn'

const KIND = LINK_KIND_LABEL
const TYPE = { router: 'Router', switch: 'Switch', server: 'Server', ap: 'Access point' } as const
// 'cut' = ikut terputus (jalur ke atas melewati perangkat mati); nada sendiri, bukan 'maintenance' (pemeliharaan terjadwal)
type TreeTone = Exclude<StatusTone, 'maintenance'> | 'cut'
const STATE: Record<TreeTone, string> = { up: STATUS_LABEL.up, warning: STATUS_LABEL.warning, down: STATUS_LABEL.down, unknown: STATUS_LABEL.unknown, cut: STATUS_LABEL.unknown }
const DOT: Record<Exclude<TreeTone, 'cut'>, 'success' | 'warning' | 'error' | 'neutral'> = { up: 'success', warning: 'warning', down: 'error', unknown: 'neutral' }
const MICRO = 'var(--text-micro)', CAPTION = 'var(--text-caption)'
const AP_MAX = 4 // daun AP per induk sebelum diringkas
const BOX = 56 // sisi kotak ikon
const VIEW_OPTS = ['peta', 'topologi'] as const

const s = stylex.create({
  // TODO(tw): xstyle
  devIcon: { width: '1.75rem', height: '1.75rem' },
  // TODO(tw): xstyle
  headIcon: { width: '2rem', height: '2rem', flexShrink: 0 },
  // TODO(tw): property:borderBottomStyle
  bar: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: spacingVars['--spacing-3'], rowGap: spacingVars['--spacing-2'], paddingInline: { default: spacingVars['--spacing-4'], [mq.phone]: spacingVars['--spacing-3'] }, paddingBlock: spacingVars['--spacing-2'], backgroundColor: colorVars['--color-background-surface'], borderBottomWidth: 1, borderBottomStyle: 'solid', borderBottomColor: colorVars['--color-border'] },
  // TODO(tw): off-grid:rowGap:2
  facts: { display: 'flex', flexWrap: { default: 'wrap', [mq.phone]: 'nowrap' }, columnGap: spacingVars['--spacing-3'], rowGap: 2, minWidth: 0, alignItems: 'center', whiteSpace: { default: null, [mq.phone]: 'nowrap' }, flexShrink: { default: null, [mq.phone]: 0 } },
  // Ponsel: spotlight + fakta status dalam satu baris geser, supaya grafik tidak terdorong ke bawah lipatan
  // TODO(tw): call:className-conflict
  phoneRow: { display: 'flex', alignItems: 'center', gap: spacingVars['--spacing-3'], width: '100%', overflowX: 'auto', scrollbarWidth: 'none' },
  // TODO(tw): off-grid:height:14
  sep: { width: 1, height: 14, backgroundColor: colorVars['--color-border'], display: { default: null, [mq.phone]: 'none' } },
  // TODO(tw): off-grid:paddingInlineEnd:2
  chip: { display: 'inline-flex', flexShrink: 0, whiteSpace: 'nowrap', alignItems: 'center', gap: spacingVars['--spacing-1'], minHeight: 28, paddingInlineStart: spacingVars['--spacing-3'], paddingInlineEnd: 2, borderRadius: r.pill, backgroundColor: 'color-mix(in srgb, var(--color-accent) 12%, transparent)', color: colorVars['--color-text-primary'], fontSize: CAPTION, fontWeight: 'var(--font-weight-title)', minWidth: 0 },
  // TODO(tw): call:entry:off-grid:marginBlockEnd:150
  canvas: { flex: 1, minWidth: 0, position: 'relative' },
  // TODO(tw): off-grid:marginBlockEnd:150
  simRoom: { marginBlockEnd: { default: 64, [mq.phone]: 150 } }, // ruang untuk panel simulasi: zoom dan legenda tidak tertutup
  // TODO(tw): value:height:42%
  canvasSplit: { flex: 'none', height: '42%' }, // ponsel + detail terbuka: kanvas di atas, detail sebaris di bawah
  // TODO(tw): value:backgroundColor:color-mix(in srgb, var(--color-text-primary) 8%, transparent)
  zoomBtn: {
    display: 'grid', placeItems: 'center', padding: 0, borderWidth: 0, cursor: 'pointer', color: colorVars['--color-text-primary'],
    width: { default: 40, [bp.coarse]: 44 }, height: { default: 40, [bp.coarse]: 44 },
    backgroundColor: { default: 'transparent', ':hover': { default: null, [bp.hover]: 'color-mix(in srgb, var(--color-text-primary) 8%, transparent)' } },
    outlineStyle: { default: null, ':focus-visible': 'solid' }, outlineWidth: 2, outlineOffset: -3, outlineColor: colorVars['--color-accent'],
  },
  // TODO(tw): value:maxWidth:calc(100% - 84px)
  legend: { position: 'absolute', insetInlineStart: spacingVars['--spacing-3'], insetBlockStart: spacingVars['--spacing-3'], maxWidth: 'calc(100% - 84px)', display: 'flex', flexWrap: 'wrap', columnGap: spacingVars['--spacing-4'], rowGap: 2, paddingInline: spacingVars['--spacing-3'], paddingBlock: spacingVars['--spacing-2'], fontSize: MICRO, color: colorVars['--color-text-secondary'], zIndex: 5 },
  // TODO(tw): off-grid:width:18
  line: { display: 'inline-block', width: 18, borderTopWidth: 2, borderTopStyle: 'solid', borderTopColor: colorVars['--color-text-secondary'] },
  // TODO(tw): property:borderTopStyle
  lineDashed: { borderTopStyle: 'dashed' },
  // TODO(tw): property:borderTopStyle
  lineGood: { borderTopStyle: 'dashed', borderTopColor: colorVars['--color-success'] },
  // TODO(tw): property:borderTopStyle
  lineWarn: { borderTopStyle: 'dashed', borderTopColor: colorVars['--color-warning'] },
  // TODO(tw): property:borderTopStyle
  lineDown: { borderTopStyle: 'dashed', borderTopColor: colorVars['--color-error'] },

  // TODO(tw): value:lineHeight:1.25
  node: { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2, width: 112, padding: 0, backgroundColor: 'transparent', borderWidth: 0, cursor: 'pointer', color: colorVars['--color-text-primary'], lineHeight: 1.25, outlineStyle: 'none' },
  // TODO(tw): call:entry:condition::is(button:focus-visible > *)
  box: { position: 'relative', display: 'grid', placeItems: 'center', width: BOX, height: BOX, borderRadius: r.tile, borderWidth: 1, borderStyle: 'solid', borderColor: colorVars['--color-border-emphasized'], backgroundColor: colorVars['--color-background-surface'] },
  // TODO(tw): call:entry:condition::is(button:focus-visible > *)
  boxOn: { borderColor: colorVars['--color-accent'], boxShadow: `0 0 0 2px ${colorVars['--color-accent']}` },
  // TODO(tw): condition::is(button:focus-visible > *)
  boxFocus: { outlineStyle: { default: 'none', ':is(button:focus-visible > *)': 'solid' }, outlineWidth: 2, outlineOffset: 3, outlineColor: colorVars['--color-accent'] },
  // TODO(tw): call:entry:condition::is(button:focus-visible > *)
  boxDown: { borderColor: colorVars['--color-error'] },
  // TODO(tw): call:entry:value:lineHeight:1.25
  cut: { opacity: 0.5 },
  // TODO(tw): call:entry:value:lineHeight:1.25
  dim: { opacity: 0.25 },
  // TODO(tw): off-grid:insetBlockStart:-5
  dot: { position: 'absolute', insetBlockStart: -5, insetInlineEnd: -5, display: 'grid', placeItems: 'center', width: 18, height: 18, borderRadius: r.pill, backgroundColor: colorVars['--color-background-surface'] },
  // Judul gedung terlipat: dua baris seimbang di dalam kartu, tanpa latar sendiri dan tanpa elipsis yang memotong kata
  // TODO(tw): value:display:-webkit-box
  foldName: { maxWidth: '100%', fontSize: CAPTION, fontWeight: 'var(--font-weight-title)', textAlign: 'center', textWrap: 'balance', display: '-webkit-box', WebkitBoxOrient: 'vertical', WebkitLineClamp: 2, overflow: 'hidden' },
  // TODO(tw): off-grid:paddingInline:2
  name: { maxWidth: 112, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: CAPTION, fontWeight: 'var(--font-weight-title)', paddingInline: 2, backgroundColor: colorVars['--color-background-body'] },
  // TODO(tw): off-grid:paddingInline:2
  sub: { maxWidth: 112, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', fontSize: MICRO, color: colorVars['--color-text-secondary'], paddingInline: 2, backgroundColor: colorVars['--color-background-body'] },
  // TODO(tw): value:fontFamily:var(--font-family-code)
  ip: { fontFamily: 'var(--font-family-code)' },
  // TODO(tw): call:entry:off-grid:paddingInline:2
  bad: { color: colorVars['--color-error'], fontWeight: 'var(--font-weight-figure)' },
  // TODO(tw): value:lineHeight:16px
  pill: { position: 'absolute', top: 0, left: 0, paddingInline: 8, borderRadius: r.pill, borderWidth: 1, borderStyle: 'solid', borderColor: colorVars['--color-border'], backgroundColor: colorVars['--color-background-surface'], color: colorVars['--color-text-secondary'], fontSize: MICRO, lineHeight: '16px', whiteSpace: 'nowrap', pointerEvents: 'none' },

  // TODO(tw): property:borderInlineStartStyle
  drawer: { width: 340, flexShrink: 0, overflowY: 'auto', borderInlineStartWidth: 1, borderInlineStartStyle: 'solid', borderInlineStartColor: colorVars['--color-border'], backgroundColor: colorVars['--color-background-surface'] },
  // ponsel: panel detail sebaris di bawah kanvas (bukan lembar modal); ruang bawah untuk tombol bulat navigasi bawah
  // TODO(tw): property:borderTopStyle
  drawerPhone: { width: 'auto', flex: 1, minHeight: 0, borderInlineStartWidth: 0, borderTopWidth: 1, borderTopStyle: 'solid', borderTopColor: colorVars['--color-border'], paddingBlockEnd: 32 },
  // Titik + kata, sama dengan DeviceStatus (bukan chip berwarna)
  // TODO(tw): value:lineHeight:24px
  state: { display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: CAPTION, lineHeight: '24px', fontWeight: 'var(--font-weight-body)', color: c.muted },
  // Ubin selebar isinya paling kecil (nilai satu baris, tidak dipotong); bila ketiganya tidak muat, ubin terakhir turun ke baris sendiri
  // TODO(tw): value:backgroundColor:color-mix(in srgb, var(--color-text-primary) 4%, transparent)
  card: { display: 'flex', flexDirection: 'column', gap: 2, flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 'max-content', maxWidth: '100%', paddingInline: spacingVars['--spacing-3'], paddingBlock: spacingVars['--spacing-2'], borderRadius: r.tile, backgroundColor: 'color-mix(in srgb, var(--color-text-primary) 4%, transparent)' },
  // Nilai utuh, membungkus (maks. dua baris): 'Switch 12' tidak boleh terpotong jadi 'Switch…'
  // Satu baris per ubin supaya ketiga ubin setinggi; nilai utuh di title
  // TODO(tw): off-grid:minHeight:2
  bar24: { flex: 1, minHeight: 2, borderRadius: 1, backgroundColor: colorVars['--color-accent'] },
  // TODO(tw): call:entry:off-grid:minHeight:2
  barOver: { backgroundColor: colorVars['--color-warning'] },
  // Jam mati bukan nilai latensi: batang arsir netral setinggi grafik, bukan batang merah yang terbaca sebagai angka
  // TODO(tw): property:backgroundImage
  barDown: { backgroundColor: 'transparent', backgroundImage: 'repeating-linear-gradient(135deg, color-mix(in srgb, var(--color-text-secondary) 45%, transparent) 0 2px, transparent 2px 5px)' },
  // TODO(tw): property:backgroundImage
  keySwatch: { display: 'inline-block', width: 8, height: 8, marginInlineEnd: 4, verticalAlign: 'middle', backgroundImage: 'repeating-linear-gradient(135deg, color-mix(in srgb, var(--color-text-secondary) 45%, transparent) 0 2px, transparent 2px 4px)', outlineWidth: 1, outlineStyle: 'solid', outlineColor: 'color-mix(in srgb, var(--color-text-secondary) 45%, transparent)' },
  // TODO(tw): call:entry:off-grid:minHeight:2
  barNone: { backgroundColor: colorVars['--color-border'] },
  // TODO(tw): property:borderTopStyle
  limit: { position: 'absolute', insetInline: 0, borderTopWidth: 1, borderTopStyle: 'dashed', borderTopColor: colorVars['--color-text-secondary'] },
  // TODO(tw): value:lineHeight:14px
  limitLabel: { position: 'absolute', insetInlineEnd: 0, top: 2, paddingInline: 4, fontSize: MICRO, fontStyle: 'normal', lineHeight: '14px', color: colorVars['--color-text-secondary'], backgroundColor: colorVars['--color-background-surface'], fontVariantNumeric: 'tabular-nums' },
  // TODO(tw): value:backgroundColor:color-mix(in srgb, var(--color-warning) 12%, transparent)
  warn: { margin: 0, borderRadius: r.tile, paddingInline: spacingVars['--spacing-3'], paddingBlock: spacingVars['--spacing-2'], backgroundColor: 'color-mix(in srgb, var(--color-warning) 12%, transparent)', fontSize: CAPTION },
  // TODO(tw): value:backgroundColor:color-mix(in srgb, var(--color-error) 12%, transparent)
  warnDown: { backgroundColor: 'color-mix(in srgb, var(--color-error) 12%, transparent)' },
  // TODO(tw): value:gridTemplateColumns:auto 1fr
  dl: { display: 'grid', gridTemplateColumns: 'auto 1fr', columnGap: spacingVars['--spacing-3'], rowGap: spacingVars['--spacing-1'], margin: 0, fontSize: CAPTION },
  // TODO(tw): property:borderBottomStyle
  row: { display: 'flex', justifyContent: 'space-between', gap: spacingVars['--spacing-3'], paddingBlock: spacingVars['--spacing-2'], borderBottomWidth: 1, borderBottomStyle: 'solid', borderBottomColor: colorVars['--color-border'], overflowWrap: 'anywhere' },
})

// ---- Simpul dan kabel kanvas
interface DevData extends Record<string, unknown> { p: DeviceProps; tone: TreeTone; on: boolean; dim: boolean; gateway: boolean }
interface FoldData extends Record<string, unknown> { building: string; title: string; summary: string; down: number }
interface MoreData extends Record<string, unknown> { parent: string; count: number; down: number }
type WireState = 'ok' | 'warn' | 'down' | 'cut' | 'fold'
interface WireData extends Record<string, unknown> { link?: string; sim?: boolean; trunk?: number; card?: boolean; extra?: boolean; label?: string; wireless?: boolean; fiber?: boolean; state: WireState; on?: boolean }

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
      <button type="button" data-dev={p.id} {...stylex.props(s.node, cut && s.cut, dim && s.dim)} aria-pressed={on} aria-label={`${p.name}, ${gateway ? 'Gateway' : TYPE[p.type]}, ${STATE[tone]}`} onClick={() => pick(p.id)}>
        <span {...stylex.props(s.box, tone === 'down' && s.boxDown, on && s.boxOn, s.boxFocus)}>
          <DeviceIcon type={p.type} label={false} xstyle={s.devIcon} />
          <span {...stylex.props(s.dot)}><StatusIcon tone={cut ? 'unknown' : tone} size={14} /></span>
        </span>
        <span {...stylex.props(s.name)} title={p.name}>{p.name}</span>
        <span {...stylex.props(s.sub, !cut && tone !== 'down' && s.ip, tone === 'down' && s.bad)}>{tone === 'down' || cut ? STATE[tone] : p.ip || 'tanpa IP'}</span>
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
      <button type="button" className="flex flex-col items-center justify-center gap-0.5 w-28 min-h-19 px-1 rounded-tile border border-dashed border-border-emphasized bg-surface text-fg cursor-pointer" aria-label={`Sorot ${data.title}: ${data.summary}${data.down ? `, ${data.down} mati` : ''}`} onClick={() => open(data.building)}>
        <span {...stylex.props(s.foldName)}>{data.title}</span>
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
      <button type="button" {...stylex.props(s.node)} aria-label={`Tampilkan ${data.count} AP lagi`} onClick={() => more(data.parent)}>
        <span {...stylex.props(s.box, s.boxFocus)}><b>+{data.count}</b></span>
        <span {...stylex.props(s.name)}>AP lain</span>
        {data.down > 0 && <span {...stylex.props(s.sub, s.bad)}>{data.down} mati</span>}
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
          <span {...stylex.props(s.pill)} style={{ transform: `translate(-50%, -50%) translate(${targetX}px, ${targetY - 13}px)` }}>{w.label}</span>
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
    <button type="button" aria-label={label} title={label} onClick={onClick} {...stylex.props(s.zoomBtn)}>{icon}</button>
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
    <figure style={{ margin: 0 }}>
      <figcaption className="text-caption text-muted tabular-nums">Latensi 24 jam{down ? ' · sekarang tidak merespons' : last != null ? ` · terakhir ${unit(last, 'ms')}` : ''}</figcaption>
      <div className="relative flex items-end gap-0.5 h-16" role="img" aria-label={`Latensi per jam, 24 jam: ${over} jam di atas ambang, ${downHours} jam tidak merespons`}>
        {slots.map((r, i) => <span key={i} {...stylex.props(s.bar24, !r && s.barNone, !!r && r.up === 0 && s.barDown, !!limit && !!r?.avg && r.avg > limit && s.barOver)} style={{ height: !r ? 2 : r.up === 0 ? '100%' : `${((r.avg ?? 0) / top) * 100}%` }} />)}
        {limit ? <i {...stylex.props(s.limit)} style={{ bottom: `${(limit / top) * 100}%` }}><i {...stylex.props(s.limitLabel)}>ambang {unit(limit, 'ms')}</i></i> : null}
      </div>
      <div className="text-micro flex justify-between mt-1 text-muted tabular-nums" aria-hidden="true"><span>24 jam lalu</span><span>0–{unit(top, 'ms')}</span><span>sekarang</span></div>
      {downHours > 0 && <div className="text-micro flex justify-between mt-1 text-muted tabular-nums"><span><span aria-hidden="true" {...stylex.props(s.keySwatch)} /> Arsir: jam tidak merespons</span></div>}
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
      <div {...stylex.props(s.card)}>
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
    const list = (rows: [string, string, string][]) => <ul className="text-caption list-none m-0 p-0">{rows.map(([key, a, b]) => <li key={key} {...stylex.props(s.row)}><span>{a}</span><span className="text-caption text-muted tabular-nums">{b}</span></li>)}</ul>
    return (
      <div className="flex flex-col gap-3 p-4 text-fg" role="region" aria-label={`Detail ${selDev.name}`}>
        <div className="flex items-start gap-2">
          <DeviceIcon type={selDev.type} label={false} xstyle={s.headIcon} />
          <div className="flex flex-col gap-0.5 flex-1 min-w-0">
            <h2 className="text-detail flex flex-wrap items-center gap-2 m-0 font-title">{selDev.name}<span {...stylex.props(s.state)}><StatusDot variant={tone === 'cut' ? 'neutral' : DOT[tone]} label={`${STATE[tone]}${since}`} /><span aria-hidden="true">{STATE[tone]}{since}</span></span></h2>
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
            {note && <p {...stylex.props(s.warn, tone === 'down' && s.warnDown)} role="status">{note}</p>}
            <dl {...stylex.props(s.dl)}>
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
            <dl {...stylex.props(s.dl)}>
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

  const key = (label: string, line: stylex.StyleXStyles | null) => <span className="inline-flex items-center gap-1"><i {...stylex.props(s.line, line)} />{label}</span>
  const wireless = data.links.some((l) => l.kind === 'wireless')
  const spotChip = spot && (
    <span {...stylex.props(s.chip)}>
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
  const sep = <span aria-hidden="true" {...stylex.props(s.sep)} />
  const facts = [alert, foldedNote, !phone && extra].filter(Boolean)
  const factRow = facts.length > 0 && <div {...stylex.props(s.facts)}>{facts.map((f, i) => <Fragment key={i}>{i > 0 && sep}{f}</Fragment>)}</div>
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
      <div {...stylex.props(s.bar)}>
        {phone ? (
          <>
            {/* Peta ⇄ Topologi: satu pintu di menu '…' (sama di kedua tampilan), bukan kontrol bersegmen yang hanya ada di sini */}
            {search}
            <div className="nm-scroll-fade-x" {...stylex.props(s.phoneRow)}>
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
        <div ref={boxRef} {...stylex.props(s.canvas, sim && s.simRoom, phone && !!detail && s.canvasSplit)}>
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
          <div data-topo-legend {...stylex.props(mf.float, mf.pill, s.legend)}>
            {key('Kabel', null)}
            {wireless && key('Nirkabel baik', s.lineGood)}
            {wireless && key('Nirkabel waspada', s.lineWarn)}
            {(downIds.length > 0 || simLinks.length > 0) && key('Putus', s.lineDown)}
            {folded.length > 0 && key('Dilipat', s.lineDashed)}
          </div>
        </div>
        {detail && <aside aria-label="Detail perangkat" {...stylex.props(s.drawer, phone && s.drawerPhone)}>{detail}</aside>}
      </div>
    </div>
  )
}
