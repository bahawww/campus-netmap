import { createPortal } from 'react-dom'
import { Fragment, Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { ChevronDown, ChevronUp, Eye, FlaskConical, History, MapPin, MoreHorizontal, Network, PanelLeftOpen, PencilRuler } from '../icons'
import { useShallow } from 'zustand/react/shallow'
import { buildGraph, impactOf, useAnalysis } from '../analysis'
import { countStatus, useLiveDevices, useReplay } from '../live'
import { canEdit, follow, useFollow, useMe, usePeerList } from '../collab'
import DevicePanel from '../components/DevicePanel'
import DeviceDetail from '../components/DeviceDetail'
import DiffBar from '../components/DiffBar'
import ReplayBar from '../components/ReplayBar'
import FloorSwitcher from '../components/FloorSwitcher'
import MapView from '../components/MapView'
import { retryData, useDataStore } from '../dataStore'
import { useDiffStore } from '../diffStore'
import { useEditor } from '../editorStore'
import { useMapStore } from '../store'
import { usePinUi } from '../pins'
import { rectAround } from '../geo'
import { Button } from '@astryxdesign/core/Button'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { EmptyFigure } from '../components/EmptyFigure'
import { IconButton } from '@astryxdesign/core/IconButton'
import { ToggleButton } from '@astryxdesign/core/ToggleButton'
import { ConnectionStatus } from '../components/ConnectionStatus'
import { DataState } from '../components/DataState'
import { PanelSkeleton } from '../components/Skeletons'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import type { Data } from '../dataStore'
import Shell from '../shell/Shell'
import { useEditRail } from '../shell/editRail'
import { useMedia } from '../shell/phone'
import MobileNav from '../components/editor/MobileNav'
import { useMobileEdit } from '../components/editor/mobileTab'
import { devicePath, navigate, useQueryState, useRoute } from '../router'
import { decodeTwinView, type TwinViewState } from '../twinView'
import * as stylex from '@stylexjs/stylex'
import { bp, c, motion, r } from '../styles/app.stylex'
import { t, fw, u, withClass } from '../styles/ui'
import { mf } from '../components/mapFloat'
import { TWIN_FOCUS, refocus } from '../components/refocus'

const MOBILE = '@media (width < 700px)'
// Sama dengan MOBILE untuk JS: di sini alat peta pindah dari header ke tumpukan kontrol peta
const PHONE_CTL_MQ = '(width < 700px)'
const WIDE = '@media (width >= 701px)'
const outline = {
  outlineStyle: { default: null, ':focus-visible': 'solid' },
  outlineWidth: { default: null, ':focus-visible': 2 },
  outlineColor: { default: null, ':focus-visible': c.accent },
} as const
const outlineOff = { ...outline, outlineOffset: { default: null, ':focus-visible': 2 } } as const
const fade = 'color, background-color, border-color, outline-color, text-decoration-color, fill, stroke'

const styles = stylex.create({
  icon: { width: 16, height: 16, flexShrink: 0 },
  icon20: { width: 20, height: 20, flexShrink: 0 },
  // Ponsel: latar polos + garis atas; desktop memakai permukaan padat mf.float (dipasang sesudahnya: kunci null di sini akan menimpanya)
  sheetEdge: {
    backgroundColor: { default: null, [MOBILE]: c.bg },
    borderStyle: { default: null, [MOBILE]: 'solid' },
    borderColor: { default: null, [MOBILE]: c.border },
    borderTopWidth: { default: null, [MOBILE]: 1 },
  },
  // Bulat 32 px seperti lonceng/tema di bilah atas; area sentuh 44 px lewat ::after di layar sentuh
  menuBtn: {
    position: 'relative',
    display: 'inline-flex',
    width: '2rem',
    height: '2rem',
    flexShrink: 0,
    cursor: { default: 'pointer', ':disabled': 'not-allowed' },
    opacity: { default: null, ':disabled': 0.5 },
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: r.pill,
    borderWidth: 0,
    '::after': { content: { default: null, [bp.coarse]: '""' }, position: 'absolute', inset: '-0.375rem' },
    transitionProperty: 'background-color, border-color, color',
    transitionDuration: motion.fast,
    transitionTimingFunction: motion.ease,
    ...outline,
  },
  menuBtnOn: { backgroundColor: c.surfaceAccent, color: c.accent },
  menuBtnOff: { backgroundColor: { default: 'transparent', ':hover': { default: 'transparent', [bp.hover]: c.surface2 } }, color: c.fg },
  menuWrap: { position: 'relative' },
  // Ponsel: tombol 44 px di tumpukan kontrol peta (kanan bawah); area sentuh sudah 44, jadi ::after pelebar dimatikan agar tidak menimpa tetangga (jarak 8)
  ctlPhone: { width: '2.75rem', height: '2.75rem', borderWidth: 1, color: c.fg, '::after': { content: 'none' } },
  ctlPhoneOn: { color: c.accent },
  // Desktop: alat peta melayang di kanan atas, sebaris dengan kontrol kamera (kapsul 40 px); tanpa bilah alat di atas peta
  ctlFloat: { width: '2.5rem', height: '2.5rem', borderWidth: 1, color: c.fg },
  tools: { pointerEvents: 'none', position: 'absolute', top: '0.75rem', right: '4rem', zIndex: 6, display: { default: 'none', [bp.lg]: 'flex' }, alignItems: 'center', gap: '0.5rem' },
  toolsFull: { pointerEvents: 'auto', display: { default: 'none', [bp.xl]: 'contents' } },
  toolsCompact: { pointerEvents: 'auto', display: { default: 'contents', [bp.xl]: 'none' } },
  toolsAuto: { pointerEvents: 'auto', display: 'contents' },
  ctlHost: { position: 'absolute', right: '1rem', bottom: '1rem', zIndex: 6, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: '0.5rem' },
  menu: { position: 'fixed', zIndex: 60, display: 'flex', width: '13rem', flexDirection: 'column', gap: '0.25rem', borderRadius: r.tile, padding: '0.25rem' },
  item: {
    display: 'flex',
    minHeight: { default: '2.25rem', [bp.coarse]: '2.75rem' },
    width: '100%',
    cursor: 'pointer',
    alignItems: 'center',
    gap: '0.5rem',
    borderRadius: r.ctl,
    paddingInline: '0.75rem',
    paddingBlock: '0.5rem',
    textAlign: 'left',
    transitionProperty: fade,
    transitionDuration: motion.fast,
    transitionTimingFunction: motion.ease,
    ...outlineOff,
  },
  itemTopo: { display: { default: 'flex', [bp.sm]: 'none' } },
  itemOnAccent: { backgroundColor: c.surfaceAccent, color: c.accent },
  itemOnWarn: { backgroundColor: c.surfaceWarning, color: c.warning },
  itemOff: { color: c.fg, backgroundColor: { default: null, ':hover': { default: null, [bp.hover]: c.surface } } },
  grow: { flex: 1 },
  simPanel: { pointerEvents: 'auto', display: 'flex', maxWidth: '100%', flexWrap: 'wrap', alignItems: 'center', columnGap: '0.75rem', rowGap: '0.5rem', paddingInline: '1rem', paddingBlock: '0.75rem', color: c.fg, borderColor: 'color-mix(in oklab, var(--color-warning) 45%, transparent)' },
  simDot: { width: 8, height: 8, flexShrink: 0, borderRadius: r.pill, backgroundColor: c.warning },
  num: { fontVariantNumeric: 'tabular-nums' },
  simTools: { marginLeft: 'auto', display: 'flex', gap: '0.5rem' },
  pill: { pointerEvents: 'none', display: 'flex', maxWidth: '100%', alignItems: 'center', minHeight: '2.25rem', paddingInline: '1rem' },
  pillName: { minWidth: '4rem', color: c.fg },
  pillFloor: { color: c.muted },
  switchWide: { display: { default: 'none', [bp.sm]: 'inline-flex' } },
  fill: { display: 'flex', height: '100%' },
  loader: { margin: 'auto', width: '100%', maxWidth: '28rem', padding: '1rem' },
  skelSide: { width: '20rem', borderRightWidth: 1, borderStyle: 'solid', borderColor: c.border, backgroundColor: c.bg, display: { default: null, [MOBILE]: 'none' } },
  skelMain: { flex: 1, backgroundColor: c.surface },
  empty: { display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 1, minHeight: 0, padding: '1rem' },
  side: {
    position: { default: 'relative', [WIDE]: 'absolute' },
    zIndex: 6,
    display: 'flex',
    flex: 'none',
    flexDirection: 'column',
    height: { default: null, [MOBILE]: 'var(--sheet-h)' },
    width: { default: null, [MOBILE]: '100%', [WIDE]: 'var(--side-w)' },
    maxWidth: { default: null, [MOBILE]: '100%' },
    maxHeight: { default: null, [MOBILE]: '90dvh' },
    borderTopLeftRadius: { default: null, [MOBILE]: 20 },
    borderTopRightRadius: { default: null, [MOBILE]: 20 },
    minWidth: { default: null, [MOBILE]: 0 },
    overflow: { default: null, [MOBILE]: 'hidden' },
    top: { default: null, [WIDE]: '0.75rem' },
    bottom: { default: null, [WIDE]: '0.75rem' },
    left: { default: null, [WIDE]: '0.75rem' },
  },
  // ponsel, lembar terbuka: tombol bulat navigasi bawah menonjol ke atas lembar; isi terakhir (Edit peta) tidak boleh tertutup
  sheetPad: { paddingBottom: { default: null, [MOBILE]: '1.25rem' } },
  sideHidden: { display: { default: 'flex', [WIDE]: 'none' } },
  grab: { display: { default: 'none', [MOBILE]: 'flex' }, touchAction: 'none', flexDirection: 'column', backgroundColor: c.bg, paddingInline: '1rem', userSelect: 'none' },
  grabPeek: { minHeight: '3.5rem', justifyContent: 'center', gap: '0.25rem', paddingBlock: '0.5rem' },
  grabOpen: { position: 'relative', height: '2.75rem', alignItems: 'center', justifyContent: 'center' },
  handle: { marginInline: 'auto', marginTop: { default: null, [MOBILE]: '0.5rem' }, height: 4, width: 32, borderRadius: 2, backgroundColor: c.borderStrong },
  // Astryx IconButton md berpojok persegi; kapsul/lingkaran seperti kontrol peta di sebelahnya
  capsule: { borderRadius: r.pill },
  peekRow: { display: 'flex', width: '100%', alignItems: 'center', gap: '0.5rem' },
  peekName: { minWidth: 0, flex: 1, color: c.fg, overflowWrap: 'break-word' },
  // Status hanya lewat titik dan angka merah; latar netral (design-rules §4)
  badge: { display: 'inline-flex', alignItems: 'center', gap: '0.5rem', borderRadius: r.pill, backgroundColor: 'var(--fill-tertiary)', paddingInline: '0.75rem', paddingBlock: '0.125rem', color: c.error, fontVariantNumeric: 'tabular-nums' },
  badgeDot: { width: 6, height: 6, borderRadius: r.pill, backgroundColor: c.error },
  noShrink: { flexShrink: 0 },
  // Tombol ubah tinggi lembar: terlihat (bukan hanya saat fokus), 44 px di kanan baris pegangan
  cycle: {
    position: 'absolute',
    right: '0.25rem',
    top: 0,
    display: 'inline-flex',
    width: '2.75rem',
    height: '2.75rem',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 0,
    borderRadius: r.pill,
    cursor: 'pointer',
    color: c.muted,
    backgroundColor: { default: 'transparent', ':hover': { default: null, [bp.hover]: c.surface } },
    ...outline,
  },
  body: { display: 'flex', minHeight: 0, flex: 1, flexDirection: 'column', overflow: { default: null, [WIDE]: 'hidden' }, borderRadius: { default: null, [WIDE]: r.card } },
  bodyPeek: { display: { default: 'flex', [MOBILE]: 'none' } },
  sep: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: '-0.25rem',
    zIndex: 5,
    width: '0.5rem',
    cursor: 'col-resize',
    touchAction: 'none',
    transitionProperty: fade,
    transitionDuration: motion.fast,
    transitionTimingFunction: motion.ease,
    backgroundColor: {
      default: null,
      ':hover': { default: null, [bp.hover]: 'color-mix(in oklab, var(--color-accent) 30%, transparent)' },
      ':focus-visible': 'color-mix(in oklab, var(--color-accent) 40%, transparent)',
      ':active': 'color-mix(in oklab, var(--color-accent) 40%, transparent)',
    },
    display: { default: null, [MOBILE]: 'none' },
    ...outline,
  },
  main: { position: 'relative', minHeight: 0, minWidth: 0, flex: 1, overflow: 'hidden' },
  topo: { position: 'absolute', top: 0, bottom: 0, right: 0, zIndex: 5 },
  topoFallback: { position: 'absolute', inset: 0, backgroundColor: c.bg, padding: '1.5rem', paddingTop: '4rem' },
  panelBtn: { display: 'inline-flex', position: 'absolute', top: '0.75rem', left: '0.75rem', zIndex: 6, boxShadow: r.float },
  dock: { pointerEvents: 'none', position: 'absolute', bottom: '0.75rem', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem', paddingInline: '0.75rem', right: 0, zIndex: 6 },
  // ponsel: 16 di atas navbar; kanan disisakan untuk tumpukan kontrol peta (44 + jarak 16 + 8), kiri untuk tombol atribusi 44 + 12
  dockMobile: { bottom: { default: '0.75rem', [MOBILE]: '1rem' }, paddingRight: { default: null, [MOBILE]: 'calc(1rem + 2.75rem + 0.5rem)' }, paddingLeft: { default: null, [MOBILE]: '3.5rem' } },
  dockEdit: { zIndex: 7 },
  follow: { pointerEvents: 'auto', display: 'flex', maxWidth: '100%', flexWrap: 'wrap', alignItems: 'center', gap: '0.75rem', borderRadius: r.card, backgroundColor: c.ink, paddingInline: '1rem', paddingBlock: '0.5rem', color: c.onInk, boxShadow: r.float },
  followName: { display: 'inline-flex', minWidth: 0, alignItems: 'center', gap: '0.5rem' },
  followDot: { width: 8, height: 8, flexShrink: 0, borderRadius: r.pill },
  followStop: {
    display: 'inline-flex',
    minHeight: { default: '1.75rem', [bp.coarse]: '2.75rem' },
    cursor: 'pointer',
    alignItems: 'center',
    borderRadius: r.pill,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'color-mix(in oklab, var(--color-on-ink) 35%, transparent)',
    paddingInline: '0.75rem',
    paddingBlock: '0.125rem',
    color: c.onInk,
    transitionProperty: fade,
    transitionDuration: motion.fast,
    transitionTimingFunction: motion.ease,
    backgroundColor: { default: null, ':hover': { default: null, [bp.hover]: 'color-mix(in oklab, var(--color-on-ink) 15%, transparent)' } },
    ...outlineOff,
  },
  mobTop: { pointerEvents: 'none', position: 'absolute', insetInline: '0.75rem', top: '0.75rem', zIndex: 6, display: 'flex', flexDirection: 'column', gap: '0.5rem' },
  mobTopTab: { right: { default: null, [bp.short]: 'calc(min(380px,55vw) + 12px)' } },
  auto: { pointerEvents: 'auto' },
  // Rata kiri di samping panel: di tengah atas pil menutupi label gedung (GSG di tablet)
  pillBox: { pointerEvents: 'none', position: 'absolute', top: '0.75rem', zIndex: 6, display: 'flex', justifyContent: 'flex-start', paddingInline: '0.75rem' },
  pillBoxCenter: { justifyContent: { default: null, '@media (width >= 96rem)': 'center' } }, // panel tersembunyi: pojok kiri dipakai tombol Panel
  insp: { pointerEvents: 'none', position: 'absolute', top: { default: '0.75rem', [bp.lg]: '4rem' }, right: '4rem', bottom: '9rem', zIndex: 6, display: 'flex', width: '20rem', flexDirection: 'column' },
  inspHidden: { display: 'none' },
  inspCard: { pointerEvents: 'auto', display: 'flex', maxHeight: '100%', minHeight: 0, flexDirection: 'column', overflow: 'hidden' },
  inspScroll: { minHeight: 0, flex: 1, overflowX: 'hidden', overflowY: 'auto', padding: '1rem' },
  mobRoot: { position: 'relative', display: 'flex', height: '100%', width: '100%', minWidth: 0, flexDirection: 'column', overflow: 'hidden', overscrollBehavior: 'none' },
  root: { position: 'relative', display: 'flex', height: '100%', width: '100%', minWidth: 0, overflow: 'hidden', flexDirection: { default: null, [MOBILE]: 'column' } },
  rootWide: { position: 'relative', display: 'flex', minWidth: 0, flex: 1, overflow: 'hidden' },
  contents: { display: 'contents' },
})

// Chunk topologi (React Flow) dimuat lebih awal: saat idle setelah data siap, dan saat kursor/jari menyentuh tab, jadi klik tidak menunggu unduhan
const loadTopology = () => import('../components/Topology')
const Topology = lazy(loadTopology)
// Alat edit (panel, toolbar, HUD) satu chunk terpisah: pengguna mode lihat tidak mengunduhnya. Dimuat saat kursor/jari menyentuh tombol Edit.
const loadEditor = () => Promise.all([import('../components/EditorPanel'), import('../components/Toolbar'), import('../components/Hud'), import('../components/editor/SelectionBar')])
const EditorPanel = lazy(() => loadEditor().then(([m]) => m))
const Toolbar = lazy(() => loadEditor().then(([, m]) => m))
const Hud = lazy(() => loadEditor().then(([, , m]) => m))
const SelectionBar = lazy(() => loadEditor().then(([, , , m]) => m))

const SIDE_MIN = 256, SIDE_DEFAULT = 280
const sideMax = () => Math.max(SIDE_MIN, Math.floor(window.innerWidth * 0.7))
const lsGet = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const lsSet = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* abaikan */ } }
// Peta (MapLibre) perlu tahu kontainernya berubah ukuran
const refitMap = () => window.dispatchEvent(new Event('resize'))

type SheetSnap = 'peek' | 'half' | 'full'
const NEXT_SHEET: Record<SheetSnap, SheetSnap> = { peek: 'half', half: 'full', full: 'peek' }

// Sidebar: lebar bisa diseret (grip di tepi kanan), bisa disembunyikan menjadi rail; di ponsel menjadi bottom sheet 3-snap
function useSidebar() {
  const [width, setWidth] = useState(() => Math.min(sideMax(), Math.max(SIDE_MIN, Number(lsGet('side.w')) || SIDE_DEFAULT)))
  const [hidden, setHidden] = useState(() => lsGet('side.hidden') === '1')
  // Ponsel: peta jadi pusat layar, panel mulai sebagai strip ringkas (peek); memilih gedung atau mencari membukanya ke setengah
  const [sheet, setSheet] = useState<SheetSnap>('peek')
  const [dragH, setDragH] = useState<number | null>(null)
  useEffect(() => { if (window.innerWidth > 700) lsSet('side.w', String(width)) }, [width])
  useEffect(() => { lsSet('side.hidden', hidden ? '1' : '0'); refitMap() }, [hidden])

  const cycleSheet = useCallback(() => {
    setSheet((s) => NEXT_SHEET[s])
  }, [])

  const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    const el = e.currentTarget
    el.setPointerCapture(e.pointerId)
    const x0 = e.clientX, w0 = width
    const move = (ev: PointerEvent) => { setWidth(Math.round(Math.min(sideMax(), Math.max(SIDE_MIN, w0 + ev.clientX - x0)))); refitMap() }
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); refitMap() }
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up)
  }

  const startSheetDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest('button, a')) return
    e.preventDefault()
    const el = e.currentTarget
    el.setPointerCapture(e.pointerId)
    const y0 = e.clientY
    const h0 = el.parentElement?.getBoundingClientRect().height ?? Math.round(window.innerHeight * 0.45)
    let moved = false
    let latestH = h0
    const clamp = (h: number) => Math.round(Math.min(window.innerHeight * 0.9, Math.max(56, h)))
    const move = (ev: PointerEvent) => {
      const dy = y0 - ev.clientY
      if (!moved && Math.abs(dy) <= 6) return
      moved = true
      latestH = clamp(h0 + dy)
      setDragH(latestH)
    }
    const up = () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
      if (!moved) cycleSheet()
      else {
        const vh = window.innerHeight || 800
        setSheet(latestH <= 0.22 * vh ? 'peek' : latestH <= 0.65 * vh ? 'half' : 'full')
      }
      setDragH(null)
      refitMap()
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
  }

  const sheetHeightCss = dragH !== null ? `${dragH}px` : sheet === 'peek' ? '56px' : sheet === 'half' ? '56%' : '85%'
  // Grip bisa dipakai dari keyboard: panah kiri/kanan mengubah lebar 16 px
  const resizeBy = (d: number) => { setWidth((w) => Math.min(sideMax(), Math.max(SIDE_MIN, w + d))); requestAnimationFrame(refitMap) }
  return { width, hidden, setHidden, sheet, setSheet, cycleSheet, sheetHeightCss, startDrag, startSheetDrag, resizeBy, reset: () => setWidth(SIDE_DEFAULT) }
}

// Ponsel (<= 700px): peta di atas, panel jadi bottom sheet di bawah. Urutan DOM mengikuti urutan visual supaya Tab tidak melompat.
// Mode edit memakai EDIT_MQ: ponsel miring (layar pendek + jari) dan tablet tegak (jari, <= 900 px) juga dapat tata letak ponsel, bukan dua kolom desktop.
const VIEW_MQ = '(max-width: 700px)'
const EDIT_MQ = '(max-width: 700px), (pointer: coarse) and (max-width: 900px), (pointer: coarse) and (max-height: 500px)'
function useMobile(q = VIEW_MQ) {
  // dibaca sinkron: saat query berganti (masuk/keluar edit) render pertama sudah memakai hasil query baru
  const sub = useCallback((cb: () => void) => { const mq = window.matchMedia(q); mq.addEventListener('change', cb); return () => mq.removeEventListener('change', cb) }, [q])
  return useSyncExternalStore(sub, () => window.matchMedia(q).matches)
}

const VIEW_OPTS = ['peta', 'topologi'] as const

// L9/H6: alat di header baru aktif setelah data peta ada; sebelum itu dinonaktifkan dengan alasan di tooltip
const NOT_READY_TIP = 'Tersedia setelah peta selesai dimuat'
const useMapReady = () => useDataStore((s) => !!s.data && s.data.buildings.length > 0)

// Peta/Topologi di header shell: tampilan halaman ini tersinkron ke ?view=peta|topologi (tanpa mengganggu ?node=). Disembunyikan saat mengedit.
function ViewSwitch() {
  const [view, setViewParam] = useQueryState<'peta' | 'topologi'>('view', 'peta', VIEW_OPTS)
  const setView = useMapStore((s) => s.setView)
  const editing = useEditor((s) => s.editing)
  const ready = useMapReady()
  if (editing) return null
  const onChange = (next: 'peta' | 'topologi') => {
    setViewParam(next)
    setView(next)
  }
  return (
    <span className="nm-seg36" onPointerEnter={() => void loadTopology()} onFocus={() => void loadTopology()}>
      <SegmentedControl label="Tampilan" size="md" value={view} isDisabled={!ready} disabledMessage={NOT_READY_TIP} onChange={(v) => onChange(v as 'peta' | 'topologi')}>
        <SegmentedControlItem value="peta" label="Peta" />
        <SegmentedControlItem value="topologi" label="Topologi" />
      </SegmentedControl>
    </span>
  )
}

// Ponsel (< 700 px): Peta/Topologi jadi satu tombol 44 px di tumpukan kontrol peta (menggantikan segmen di header)
function ViewToggleBtn() {
  const [view, setViewParam] = useQueryState<'peta' | 'topologi'>('view', 'peta', VIEW_OPTS)
  const setView = useMapStore((s) => s.setView)
  const editing = useEditor((s) => s.editing)
  const ready = useMapReady()
  if (editing) return null
  const topo = view === 'topologi'
  return (
    <button
      type="button"
      aria-label="Tampilan topologi"
      aria-pressed={topo}
      title={ready ? 'Tampilan topologi' : NOT_READY_TIP}
      disabled={!ready}
      onPointerEnter={() => void loadTopology()}
      onFocus={() => void loadTopology()}
      onClick={() => { const next = topo ? 'peta' : 'topologi'; setViewParam(next); setView(next) }}
      {...withClass('nm-material nm-float-hover', stylex.props(styles.menuBtn, mf.float, mf.press, styles.ctlPhone, topo && styles.ctlPhoneOn))}
    >
      <Network aria-hidden="true" size={20} {...stylex.props(styles.icon20)} />
    </button>
  )
}

// Tombol mode simulasi "bagaimana jika" di header, di samping Peta/Topologi. Disembunyikan saat mengedit.
function SimSwitch() {
  const sim = useAnalysis((s) => s.sim), setSim = useAnalysis((s) => s.setSim)
  const editing = useEditor((s) => s.editing)
  const ready = useMapReady()
  if (editing) return null
  return (
    <span data-twin="sim" {...stylex.props(styles.contents)}><ToggleButton className="nm-pill" label="Simulasi" size="md" isPressed={sim} isDisabled={!ready} tooltip={ready ? 'Klik perangkat atau kabel untuk menganggapnya mati; tidak mengubah data peta' : NOT_READY_TIP} icon={<FlaskConical aria-hidden="true" {...stylex.props(styles.icon)} />} onPressedChange={() => { if (!sim) exitReplay(); setSim(!sim) }} /></span>
  )
}

// Pin isu dan Putar ulang hanya berlaku di peta; Topologi tidak membaca keduanya, jadi tombolnya disembunyikan di sana
const useTopoView = () => useQueryState<'peta' | 'topologi'>('view', 'peta', VIEW_OPTS)[0] === 'topologi'

// Tombol alat "Pin isu" di header mode lihat (khusus editor/admin). Disembunyikan saat mengedit.
function PinSwitch() {
  const placing = usePinUi((s) => s.placing), togglePlacing = usePinUi((s) => s.togglePlacing)
  const editing = useEditor((s) => s.editing)
  const role = useMe((s) => s.role)
  const ready = useMapReady()
  const topo = useTopoView()
  if (editing || topo || !canEdit(role)) return null
  return (
    <ToggleButton className="nm-pill" label="Pin isu" size="md" isPressed={placing} isDisabled={!ready} tooltip={ready ? 'Klik titik di peta 2D/3D untuk menaruh pin isu bersama' : NOT_READY_TIP} icon={<MapPin aria-hidden="true" {...stylex.props(styles.icon)} />} onPressedChange={() => { if (!placing) { exitReplay(); useAnalysis.getState().setSim(false) } togglePlacing() }} />
  )
}

// Tombol mode "Putar ulang" di header: slider waktu status historis (components/ReplayBar). Disembunyikan saat mengedit.
const exitReplay = () => useReplay.setState({ on: false, t: null, devices: {} })
// Keluar dari bilah putar ulang / simulasi (tombol atau Escape): fokus kembali ke sakelar header, di ponsel ke menu "..."
export const leaveReplay = () => { exitReplay(); refocus(TWIN_FOCUS.replay, TWIN_FOCUS.more) }
const exitSim = () => { useAnalysis.getState().setSim(false); refocus(TWIN_FOCUS.sim, TWIN_FOCUS.more) }
function ReplaySwitch() {
  const on = useReplay((s) => s.on)
  const editing = useEditor((s) => s.editing)
  const ready = useMapReady()
  const topo = useTopoView()
  if (editing || topo) return null
  return (
    <span data-twin="replay" {...stylex.props(styles.contents)}><ToggleButton className="nm-pill" label="Putar ulang" size="md" isPressed={on} isDisabled={!ready} tooltip={ready ? 'Lihat status perangkat pada waktu lampau' : NOT_READY_TIP} icon={<History aria-hidden="true" {...stylex.props(styles.icon)} />} onPressedChange={() => { if (on) exitReplay(); else { useAnalysis.getState().setSim(false); useReplay.setState({ on: true }) } }} /></span>
  )
}

// Menu overflow mobile (< lg): pindahkan Putar ulang & Simulasi (dan ganti tampilan di < sm) ke popover agar header 390px lega tanpa scroll horizontal.
function MapActionsMenu({ phone = false, float = false }: { phone?: boolean; float?: boolean }) {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  // Menu dipasang ke <body> (posisi tetap di bawah pemicu): bilah atas shell berada di bawah lapisan peta dan lembar
  const [at, setAt] = useState<{ top: number; right: number } | null>(null)
  const sim = useAnalysis((s) => s.sim), setSim = useAnalysis((s) => s.setSim)
  const replayOn = useReplay((s) => s.on)
  const editing = useEditor((s) => s.editing)
  const placing = usePinUi((s) => s.placing)
  const role = useMe((s) => s.role)
  const [viewParam, setViewParam] = useQueryState<'peta' | 'topologi'>('view', 'peta', VIEW_OPTS)
  const setView = useMapStore((s) => s.setView)
  const ready = useMapReady()

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node
      if (!wrapRef.current?.contains(t) && !menuRef.current?.contains(t)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open]')) return
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  if (editing) return null

  const toggleReplay = () => {
    if (replayOn) exitReplay()
    else { useAnalysis.getState().setSim(false); useReplay.setState({ on: true }) }
    setOpen(false)
    triggerRef.current?.focus()
  }

  const toggleSim = () => {
    if (!sim) exitReplay()
    setSim(!sim)
    setOpen(false)
    triggerRef.current?.focus()
  }

  // Sama dengan PinSwitch di header lebar: hanya editor/admin
  const togglePin = () => {
    if (!placing) { exitReplay(); setSim(false) }
    usePinUi.getState().togglePlacing()
    setOpen(false)
    triggerRef.current?.focus()
  }

  const toggleView = () => {
    const next = viewParam === 'peta' ? 'topologi' : 'peta'
    if (next === 'topologi') void loadTopology()
    setViewParam(next)
    setView(next)
    setOpen(false)
    triggerRef.current?.focus()
  }

  const onMenuKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return
    const items = [...(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role^="menuitem"]') ?? [])]
      .filter((el) => el.offsetParent !== null)
    if (!items.length) return
    e.preventDefault()
    const cur = items.indexOf(document.activeElement as HTMLButtonElement)
    const next = e.key === 'Home' ? 0
      : e.key === 'End' ? items.length - 1
        : e.key === 'ArrowDown' ? (cur + 1 + items.length) % items.length
          : (cur <= 0 ? items.length - 1 : cur - 1)
    items[next]?.focus()
  }

  return (
    <div ref={wrapRef} {...stylex.props(styles.menuWrap)}>
      <button
        ref={triggerRef}
        type="button"
        data-twin="more"
        aria-label={sim || replayOn || placing ? 'Aksi peta lainnya (aktif)' : 'Aksi peta lainnya'}
        aria-describedby={ready ? undefined : 'twin-not-ready'}
        title={ready ? 'Aksi peta lainnya' : NOT_READY_TIP}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={!ready}
        onClick={() => {
          const r = triggerRef.current?.getBoundingClientRect()
          // Ponsel: pemicu ada di tumpukan kanan, menu terbuka ke kiri pemicu supaya tidak menutupi tombol di bawahnya
          if (r) setAt(phone ? { top: Math.max(8, Math.min(r.top, window.innerHeight - 248)), right: window.innerWidth - r.left + 8 } : { top: r.bottom + 8, right: Math.max(8, window.innerWidth - r.right) })
          setOpen((v) => !v)
        }}
        {...(phone || float
          ? withClass('nm-material nm-float-hover', stylex.props(styles.menuBtn, mf.float, mf.press, phone ? styles.ctlPhone : styles.ctlFloat, (sim || replayOn || placing) && styles.ctlPhoneOn))
          : stylex.props(styles.menuBtn, sim || replayOn || placing ? styles.menuBtnOn : styles.menuBtnOff))}
      >
        <MoreHorizontal aria-hidden="true" size={20} {...stylex.props(styles.icon20)} />
      </button>
      {!ready && <span id="twin-not-ready" {...stylex.props(u.srOnly)}>{NOT_READY_TIP}</span>}
      {open && at && createPortal(
        <div
          ref={menuRef}
          role="menu"
          aria-label="Aksi peta lainnya"
          onKeyDown={onMenuKey}
          style={{ top: at.top, right: at.right }}
          {...stylex.props(u.enter, mf.float, styles.menu)}
        >
          {!phone && <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={viewParam === 'topologi'}
            onClick={toggleView}
            {...stylex.props(styles.item, t.body, styles.itemTopo, viewParam === 'topologi' ? [styles.itemOnAccent, fw.title] : styles.itemOff)}
          >
            <Network aria-hidden="true" {...stylex.props(styles.icon)} />
            <span {...stylex.props(styles.grow)}>Tampilan Topologi</span>
            {viewParam === 'topologi' && <span {...stylex.props(t.micro)}>Aktif</span>}
          </button>}
          {canEdit(role) && viewParam !== 'topologi' && (
            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={placing}
              onClick={togglePin}
              {...stylex.props(styles.item, t.body, placing ? [styles.itemOnWarn, fw.title] : styles.itemOff)}
            >
              <MapPin aria-hidden="true" {...stylex.props(styles.icon)} />
              <span {...stylex.props(styles.grow)}>Pin isu</span>
              {placing && <span {...stylex.props(t.micro)}>Aktif</span>}
            </button>
          )}
          {viewParam !== 'topologi' && <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={replayOn}
            onClick={toggleReplay}
            {...stylex.props(styles.item, t.body, replayOn ? [styles.itemOnAccent, fw.title] : styles.itemOff)}
          >
            <History aria-hidden="true" {...stylex.props(styles.icon)} />
            <span {...stylex.props(styles.grow)}>Putar ulang</span>
            {replayOn && <span {...stylex.props(t.micro)}>Aktif</span>}
          </button>}
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={sim}
            onClick={toggleSim}
            {...stylex.props(styles.item, t.body, sim ? [styles.itemOnWarn, fw.title] : styles.itemOff)}
          >
            <FlaskConical aria-hidden="true" {...stylex.props(styles.icon)} />
            <span {...stylex.props(styles.grow)}>Simulasi</span>
            {sim && <span {...stylex.props(t.micro)}>Aktif</span>}
          </button>
        </div>,
        document.body,
      )}
    </div>
  )
}

// Hasil simulasi: sorotan dampak + panel kecil di dock status bawah. State hanya di useAnalysis (lokal), bukan dokumen Yjs.
function SimPanel({ data }: { data: Data }) {
  const { simDevices, simLinks, resetSim, setHl } = useAnalysis(useShallow((s) => ({ simDevices: s.simDevices, simLinks: s.simLinks, resetSim: s.resetSim, setHl: s.set })))
  const g = useMemo(() => buildGraph(data.devices, data.links), [data.devices, data.links])
  const imp = useMemo(() => (simDevices.length || simLinks.length ? impactOf(g, data.devices, simDevices, simLinks) : null), [g, data.devices, simDevices, simLinks])
  useEffect(() => { setHl(imp ? { kind: 'impact', devices: [...simDevices, ...imp.affected], links: imp.lostLinks } : null) }, [imp, simDevices, setHl])
  const buildings = useMemo(() => {
    if (!imp) return 0
    const b = new Map(data.devices.features.map((f) => [f.properties.id, f.properties.building]))
    return new Set([...simDevices, ...imp.affected].map((id) => b.get(id))).size
  }, [imp, simDevices, data.devices])
  return (
    <div role="status" {...withClass('nm-material', stylex.props(u.enter, t.caption, mf.float, styles.simPanel))}>
      <span aria-hidden="true" {...stylex.props(styles.simDot)} />
      <span {...stylex.props(fw.title)}>Mode simulasi</span>
      {imp ? (
        <span {...stylex.props(styles.num)}>{simDevices.length} mati, {simLinks.length} kabel putus, <span {...stylex.props(fw.title)}>{imp.affected.length}</span> perangkat terdampak, {buildings} gedung, {imp.lostLinks.length} kabel hilang</span>
      ) : <span>Klik perangkat atau kabel untuk menganggapnya mati. Bukan insiden nyata.</span>}
      <span {...stylex.props(styles.simTools)}>
        <Button label="Reset" size="sm" variant="secondary" isDisabled={!imp} onClick={resetSim} />
        <Button label="Keluar" size="sm" variant="secondary" onClick={exitSim} />
      </span>
    </div>
  )
}

// Mode taruh pin: bilah yang sama dengan Simulasi, supaya mode terlihat dan bisa dibatalkan (bukan tombol yang tampak mati)
function PinPlaceBar() {
  const placing = usePinUi((s) => s.placing), togglePlacing = usePinUi((s) => s.togglePlacing)
  if (!placing) return null
  return (
    <div role="status" {...withClass('nm-material', stylex.props(u.enter, t.caption, mf.float, styles.simPanel))}>
      <span aria-hidden="true" {...stylex.props(styles.simDot)} />
      <span {...stylex.props(fw.title)}>Mode pin isu</span>
      <span>Klik titik di peta untuk menaruh pin.</span>
      <span {...stylex.props(styles.simTools)}>
        <Button label="Batal" size="sm" variant="secondary" onClick={togglePlacing} />
      </span>
    </div>
  )
}

// Pil judul di atas peta: gedung + lantai aktif (mode lihat; saat mengedit diganti bilah atas editor). Hanya label, tidak bisa diklik.
function TitlePill({ name, floor }: { name: string; floor?: string }) {
  return (
    <div {...withClass('nm-material', stylex.props(t.body, mf.float, mf.pill, styles.pill))}>
      <span {...stylex.props(fw.title, styles.pillName)}>{name}{floor ? <span {...stylex.props(fw.body, styles.pillFloor)}> · {floor}</span> : null}</span>
    </div>
  )
}

// Kamera & state 3D dari query (?lat=&lng=&z=&p=&br=&3d=&m=&ex=&cov=&lnk=&tr=), divalidasi ketat; kompatibel URL lama
function cameraFrom(v: Partial<TwinViewState>) {
  return v.center ? { center: v.center, zoom: v.zoom, pitch: v.pitch, bearing: v.bearing } : undefined
}

// Gedung yang dipilih otomatis saat 'Edit peta' dibuka dari ringkasan kampus (null = pengguna sudah memilih gedung sendiri)
let editAutoPick: string | null = null

export default function DigitalTwin() {
  const phone = useMedia(PHONE_CTL_MQ)
  return (
    <Shell
      crumbs={[{ label: 'Campus NetMap', href: '/' }, { label: 'Digital twin' }]}
      mobileActions={phone ? undefined : <><span {...stylex.props(styles.switchWide)}><ViewSwitch /></span><MapActionsMenu /></>}
      bleed
    >
      <TwinBody />
    </Shell>
  )
}

function TwinBody() {
  const data = useDataStore((s) => s.data), error = useDataStore((s) => s.error)
  const editing = useEditor((s) => s.editing), setEditing = useEditor((s) => s.setEditing)
  const mobile = useMobile(editing ? EDIT_MQ : VIEW_MQ)
  const edTab = useMobileEdit((s) => s.tab)
  // Ponsel: memilih alat gambar menutup lembar supaya peta lega; keluar edit = kembali ke tab Alat
  const edTool = useEditor((s) => s.tool)
  useEffect(() => { if (edTool !== 'select' || !editing) useMobileEdit.getState().setTab(null) }, [edTool, editing])
  const buildingId = useMapStore((s) => s.buildingId)
  const level = useMapStore((s) => s.level)
  const inspecting = useMapStore((s) => s.inspecting)
  const { view, setView, focusSearch, openInspector } = useMapStore(useShallow((s) => ({ view: s.view, setView: s.setView, focusSearch: s.focusSearch, openInspector: s.openInspector })))
  const [viewParam, setViewParam] = useQueryState<'peta' | 'topologi'>('view', 'peta', VIEW_OPTS)
  const side = useSidebar()
  const [topHost, setTopHost] = useState<HTMLElement | null>(null) // ponsel: slot bilah atas editor
  const phoneCtl = useMedia(PHONE_CTL_MQ) && !editing
  const [ctlHost, setCtlHost] = useState<HTMLElement | null>(null) // ponsel: kolom kanan bawah, berisi Tampilan, Aksi peta, lalu kontrol kamera dari MapView
  const [mainW, setMainW] = useState(1440)
  const mainRef = useRef<HTMLDivElement>(null)
  const [inspHidden, setInspHidden] = useState(false) // ] menyembunyikan kartu inspektor kanan
  const edPanel = useEditRail((st) => st.right) // editor desktop: kolom kanan sedang berisi panel
  const edRooms = useEditor((s) => s.mode !== 'building')
  const selectedId = useMapStore((s) => s.selectedId)
  const help = useEditor((s) => s.help)
  const { setHidden: setSideHidden, setSheet: setSideSheet } = side
  // Bantuan editor tampil di panel samping: buka panel/sheet bila sedang tersembunyi
  useEffect(() => { if (!help) return; setSideHidden(false); setSideSheet((s) => (s === 'peek' ? 'half' : s)) }, [help, setSideHidden, setSideSheet])
  // Sidebar aplikasi jadi rail ikon selama mengedit di desktop; pilihan tersimpan pengguna tidak disentuh
  useEffect(() => {
    useEditRail.setState({ on: editing && !mobile, phone: editing && mobile })
    return () => useEditRail.setState({ on: false, phone: false })
  }, [editing, mobile])
  // Masuk/keluar edit menukar seluruh panel: fokus ke bilah atas editor (Selesai) atau kembali ke tombol Edit peta
  const wasEditing = useRef(editing)
  useEffect(() => {
    if (wasEditing.current === editing) return
    wasEditing.current = editing
    if (editing) refocus('[data-editor-done] button', '[data-editor-done]')
    else {
      // Masuk edit dari 'Semua gedung' memilih gedung pertama; Selesai mengembalikan ringkasan kampus, kecuali pengguna pindah gedung
      if (editAutoPick && useMapStore.getState().buildingId === editAutoPick) useMapStore.getState().setBuilding('')
      editAutoPick = null
      refocus(TWIN_FOCUS.edit, TWIN_FOCUS.search)
    }
  }, [editing])
  const live = useLiveDevices()
  const followId = useFollow((s) => s.id)
  const role = useMe((s) => s.role)
  const followed = usePeerList().find((p) => p.id === followId)
  const downCount = useMemo(() => data ? countStatus(data.devices.features.map((f) => f.properties), live).down : 0, [data, live])

  const ready = !!data
  useEffect(() => {
    if (!ready) return
    const idle = window.requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 800))
    const id = idle(() => { void loadTopology() })
    return () => { (window.cancelIdleCallback ?? window.clearTimeout)(id) }
  }, [ready])
  // tautan langsung ?view=topologi: anggap baru berubah dari 'peta' supaya store mengikuti URL, bukan URL ditimpa store
  const prevViewParamRef = useRef<'peta' | 'topologi'>(viewParam === 'topologi' ? 'peta' : viewParam)
  useEffect(() => {
    if (editing) {
      prevViewParamRef.current = 'peta'
      if (view !== 'peta') setView('peta')
      if (viewParam !== 'peta') setViewParam('peta')
      return
    }
    if (prevViewParamRef.current !== viewParam) {
      prevViewParamRef.current = viewParam
      if (view !== viewParam) setView(viewParam)
    } else if (view !== viewParam) {
      prevViewParamRef.current = view
      setViewParam(view)
    }
  }, [editing, setView, setViewParam, view, viewParam])
  const sim = useAnalysis((s) => s.sim)
  useEffect(() => { if (editing && useAnalysis.getState().sim) useAnalysis.getState().setSim(false) }, [editing])
  useEffect(() => () => { if (useAnalysis.getState().sim) useAnalysis.getState().setSim(false) }, [])
  const replay = useReplay((s) => s.on)
  const placing = usePinUi((s) => s.placing)
  const diffActive = useDiffStore((s) => !!s.active)
  const restoreLocked = useEditor((s) => s.locked) // terkunci = pemulihan tertunda; berubah bersamaan keluar mode edit, jadi tidak menambah render
  useEffect(() => { if (editing || view === 'topologi') { exitReplay(); usePinUi.getState().setPlacing(false) } }, [editing, view])
  useEffect(() => exitReplay, [])
  useEffect(() => () => useDiffStore.getState().exit(), [])
  useEffect(() => {
    const id = requestAnimationFrame(refitMap)
    return () => cancelAnimationFrame(id)
  }, [side.hidden, side.sheet, editing])

  const { setHidden, setSheet } = side
  // Tombol pengubah tinggi berganti (Perluas panel <-> Ubah tinggi panel): fokus ikut ke tombol yang tampil
  const cycleSheetFocus = () => { side.cycleSheet(); refocus('[aria-label="Ubah tinggi panel"]', '[aria-label="Perluas panel"]') }
  // Ponsel, lembar penuh: strip peta tinggal ~100 px. Kontrol peta disembunyikan; putar ulang / simulasi butuh peta, jadi lembar turun ke setengah.
  const sheetFull = mobile && !editing && side.sheet === 'full'
  useEffect(() => { if (sheetFull && (replay || sim)) setSheet('half') }, [sheetFull, replay, sim, setSheet])
  // Lebar area peta menentukan tata letak editor (container, bukan viewport)
  useEffect(() => {
    const el = mainRef.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setMainW(Math.round(e.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [ready])
  // Tinggi dok+status editor sebagai --ed-dock-h: Lapisan yang dibuka dari strip sempit berakhir di atas dok
  const [dockEl, setDockEl] = useState<HTMLElement | null>(null)
  useEffect(() => {
    const host = mainRef.current
    if (!dockEl || !host) return
    const ro = new ResizeObserver(([e]) => host.style.setProperty('--ed-dock-h', `${Math.round(e.contentRect.height)}px`))
    ro.observe(dockEl)
    return () => ro.disconnect()
  }, [dockEl])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || (t instanceof HTMLElement && t.isContentEditable)) return
      const mod = e.ctrlKey || e.metaKey
      if (mod && !e.altKey && e.key === '\\') {
        e.preventDefault()
        setHidden((h) => !h)
        return
      }
      if (!mod && !e.altKey && !e.shiftKey) {
        if (e.key === '[') { e.preventDefault(); setHidden((h) => !h); return }
        if (e.key === ']') { e.preventDefault(); setInspHidden((h) => !h); return }
      }
      if (!mod && !e.altKey && !editing) {
        if (e.key === 'Escape') {
          const st = useMapStore.getState()
          if (e.defaultPrevented) return
          if (st.inspecting || st.selectedId) {
            e.preventDefault()
            const id = st.selectedId
            st.select(null)
            if (id) refocus(TWIN_FOCUS.row(id), TWIN_FOCUS.search)
          } else if (useReplay.getState().on) {
            e.preventDefault()
            leaveReplay()
          } else if (useAnalysis.getState().sim) {
            e.preventDefault()
            exitSim()
          }
          return
        }
        if (e.key === '/') {
          e.preventDefault()
          setHidden(false)
          setSheet((s) => (s === 'peek' ? 'half' : s))
          focusSearch()
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [editing, focusSearch, setHidden, setSheet, setInspHidden])

  // Dibuka dari panel peta dashboard, Command Palette, atau tautan yang dibagikan: /digital-twin?b=..&floor=..&node=..&lat=..&lng=..&z=..
  // navSeq naik pada navigate()/popstate (bukan pada useQueryState), sehingga memilih ulang target sama lewat Command Palette tetap berlaku, sementara ganti ?view= tidak ikut mereset.
  const search = useRoute((s) => s.search)
  const navSeq = useRoute((s) => s.navSeq)
  const [initialTwin] = useState(() => decodeTwinView(search))
  const [camera] = useState(() => cameraFrom(initialTwin))
  const lastTargetRef = useRef<string | null>(null)
  useEffect(() => {
    if (!ready) return
    const q = new URLSearchParams(search)
    const node = q.get('node')
    const tv = decodeTwinView(search)
    const targetKey = `${navSeq}|${node ?? ''}|${tv.bid ?? ''}|${tv.level ?? ''}|${tv.showCoverage ?? ''}|${tv.showLinks ?? ''}`
    if (lastTargetRef.current === targetKey) return
    lastTargetRef.current = targetKey
    const ms = useMapStore.getState()
    if (tv.showCoverage !== undefined && ms.showCoverage !== tv.showCoverage) ms.setCoverage(tv.showCoverage)
    if (tv.showLinks !== undefined && ms.showLinks !== tv.showLinks) ms.toggleView('showLinks')
    const p = node ? useDataStore.getState().data?.devices.features.find((f) => f.properties.id === node)?.properties : undefined
    if (p) ms.select(p.id, p.level, p.building)
    else {
      if (tv.bid && tv.bid !== ms.buildingId && useDataStore.getState().data?.buildings.some((x) => x.id === tv.bid)) ms.setBuilding(tv.bid)
      if (tv.level !== undefined && useMapStore.getState().buildingId) {
        const bld = useDataStore.getState().data?.buildings.find((x) => x.id === useMapStore.getState().buildingId)
        if (bld?.floors.some((f) => f.level === tv.level)) useMapStore.getState().setLevel(tv.level)
      }
    }
  }, [ready, search, navSeq])

  // H6: memuat dan gagal lewat DataState: ada alasan, batas tunggu 10 detik, dan hitungan percobaan
  // (setelah 3 kali Coba lagi, tombol berganti Muat ulang halaman), bukan kembali ke kerangka tanpa akhir.
  if (!data) {
    return (
      <div {...stylex.props(styles.fill)}>
        <h1 {...stylex.props(u.srOnly)}>Digital twin jaringan kampus</h1>
        <DataState
          label="data peta"
          loading
          error={error}
          onRetry={retryData}
          xstyle={styles.loader}
          skeleton={
            <>
              <div {...stylex.props(styles.skelSide)}><PanelSkeleton /></div>
              <div {...stylex.props(styles.skelMain)} />
            </>
          }
        />
      </div>
    )
  }
  // Semua gedung terhapus (mis. dua orang menghapus bersamaan): beri satu gedung kosong supaya peta tetap bisa dipakai
  if (!data.buildings.length) {
    return (
      <div {...stylex.props(t.body, styles.empty)}>
        <h1 {...stylex.props(u.srOnly)}>Digital twin jaringan kampus</h1>
        <EmptyState
          icon={<EmptyFigure name="Terrain" label="Terrain: belum ada gedung" page />}
          title="Belum ada gedung"
          description="Buat gedung pertama, lalu gambar ruangan dan pasang perangkat di mode edit."
          actions={<Button label="Buat gedung" variant="primary" size="md" onClick={() => useDataStore.getState().addBuilding('Gedung 1', rectAround([110.43417, -7.05281], 40, 30))} />}
        />
      </div>
    )
  }

  const enterEdit = () => {
    editAutoPick = !buildingId && data.buildings[0] ? data.buildings[0].id : null
    if (editAutoPick) useMapStore.getState().setBuilding(editAutoPick)
    side.setHidden(false)
    side.setSheet((s) => (s === 'peek' ? 'half' : s))
    setEditing(true)
  }

  const enterEditDevice = (deviceId: string) => {
    const f = data.devices.features.find((x) => x.properties.id === deviceId)
    if (f) {
      const ms = useMapStore.getState()
      if (ms.buildingId !== f.properties.building) ms.setBuilding(f.properties.building)
      if (useMapStore.getState().level !== f.properties.level) ms.setLevel(f.properties.level)
    }
    setEditing(true)
    const ed = useEditor.getState()
    ed.setMode('rooms')
    ed.setTool('select')
    ed.select([deviceId])
    setInspHidden(false)
    side.setHidden(false)
    side.setSheet((s) => (s === 'peek' ? 'half' : s))
  }

  const openDetailFromMap = () => {
    side.setHidden(false)
    side.setSheet((s) => (s === 'peek' ? 'half' : s))
    setInspHidden(false)
    openInspector()
  }

  const selectedDevice = selectedId ? data.devices.features.find((f) => f.properties.id === selectedId)?.properties : undefined
  const viewInspector = !mobile && !editing && inspecting && !!selectedDevice && !inspHidden
  // Detail perangkat ada di kartu kanan (desktop); CTA di popup peta hanya bila kartu belum tampil
  const detailCta: 'always' | 'desktop' | 'mobile' | 'none' = !inspecting
    ? 'always'
    : mobile
      ? (side.hidden && side.sheet === 'peek' ? 'always' : side.hidden ? 'desktop' : side.sheet === 'peek' ? 'mobile' : 'none')
      : inspHidden ? 'always' : 'none'

  const activeBuilding = buildingId ? data.buildings.find((b) => b.id === buildingId) : undefined
  const activeFloor = activeBuilding?.floors.find((f) => f.level === level)
  const peekLabel = editing
    ? `Editor peta · ${activeBuilding?.name ?? data.buildings[0].name}`
    : activeBuilding
      ? `${activeBuilding.name}${activeFloor ? ` · ${activeFloor.name.trim()}` : ''}`
      : 'Semua gedung'

  // Desktop: panel melayang di atas peta (bagian dari halaman, bukan sidebar kedua). Ponsel: bottom sheet di bawah peta.
  const sideEl = (
    <Fragment key="side">
      <div
        {...withClass(!mobile && 'nm-material', stylex.props(styles.side, styles.sheetEdge, !mobile && mf.float, mobile && side.sheet !== 'peek' && styles.sheetPad, side.hidden && styles.sideHidden))}
        style={{ '--side-w': `${side.width}px`, '--sheet-h': side.sheetHeightCss } as React.CSSProperties}
      >
        <div
          {...stylex.props(styles.grab, side.sheet === 'peek' ? styles.grabPeek : [styles.grabOpen, u.ruleB])}
          onPointerDown={side.startSheetDrag}
        >
          <span {...stylex.props(styles.handle)} />
          {side.sheet === 'peek' && (
            <div {...stylex.props(t.caption, styles.peekRow)}>
              <span {...stylex.props(fw.title, styles.peekName)}>{peekLabel}</span>
              {downCount > 0 && <span {...stylex.props(t.caption, fw.title, styles.badge, styles.noShrink)}><span aria-hidden="true" {...stylex.props(styles.badgeDot)} />{downCount} mati</span>}
              {!editing && canEdit(role) && (
                <IconButton label="Edit peta" variant="secondary" size="md" xstyle={styles.capsule} icon={<PencilRuler aria-hidden="true" {...stylex.props(styles.icon)} />} onPointerDown={(e) => e.stopPropagation()} onPointerEnter={() => void loadEditor()} onClick={enterEdit} />
              )}
              <IconButton label="Perluas panel" variant="ghost" size="md" icon={<ChevronUp aria-hidden="true" {...stylex.props(styles.icon)} />} onPointerDown={(e) => e.stopPropagation()} onClick={cycleSheetFocus} />
            </div>
          )}
          {side.sheet !== 'peek' && (
            <button
              type="button"
              {...stylex.props(styles.cycle)}
              aria-label="Ubah tinggi panel"
              onClick={cycleSheetFocus}
            >
              {side.sheet === 'full' ? <ChevronDown aria-hidden="true" size={20} {...stylex.props(styles.noShrink)} /> : <ChevronUp aria-hidden="true" size={20} {...stylex.props(styles.noShrink)} />}
            </button>
          )}
        </div>
        <div {...stylex.props(styles.body, side.sheet === 'peek' && styles.bodyPeek)}>
          {editing
            ? <Suspense fallback={<PanelSkeleton label="Memuat editor…" />}><EditorPanel mobile topHost={topHost} /></Suspense>
            : <DevicePanel buildings={data.buildings} devices={data.devices} data={data} onCollapse={() => { side.setHidden(true); refocus(TWIN_FOCUS.panelOpen) }} onEnterEdit={enterEdit} onEditDevice={enterEditDevice} onPreloadEditor={() => void loadEditor()} externalDetail={!mobile} />}
        </div>
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Ubah lebar sidebar"
          aria-valuenow={side.width}
          aria-valuemin={SIDE_MIN}
          aria-valuemax={sideMax()}
          tabIndex={0}
          {...stylex.props(styles.sep)}
          title="Seret atau tekan panah kiri/kanan: ubah lebar. Klik dua kali: lebar awal"
          onPointerDown={side.startDrag}
          onDoubleClick={side.reset}
          onKeyDown={(e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); side.resizeBy(e.key === 'ArrowLeft' ? -16 : 16) } }}
        />
      </div>
    </Fragment>
  )

  // Kamera, overlay, dan diagram topologi memberi ruang untuk panel melayang, jadi pusat peta = pusat area yang terlihat
  // Editor desktop: kolom kiri 264 (strip 44 bila kolom tengah < 700 px) dan kanan 296, masing-masing + jarak 12
  const edDesk = editing && !mobile
  const topo = view === 'topologi' && !editing // Topologi memakai seluruh area: panel peta, pil judul, dan kartu inspektor disembunyikan
  const narrow = mainW - 288 - 320 < 700
  const padLeft = edDesk ? (edRooms && !side.hidden ? (narrow ? 68 : 288) : 0) : !mobile && !side.hidden && view !== 'topologi' ? side.width + 12 : 0
  const inspVisible = !mobile && !inspHidden && !editing && viewInspector
  // Editor desktop: rail lantai (44) di kiri kolom Properti (atau di tepi bila Properti disembunyikan) + jarak 12
  // Rail dan kontrol mengikuti kolom kanan yang benar-benar tampil; padding peta tetap supaya peta tidak bergeser saat memilih
  const edRailRight = edPanel ? 320 : 12
  const edPad = inspHidden && !edPanel ? 12 : 320
  const padRight = edDesk ? (buildingId ? edPad + 56 : edPad - 12) : inspVisible ? 396 : 0 // kartu inspektor 320 + jarak 12 + pil lantai 64
  const showFollow = followId !== null && !!followed
  const showBottomDock = showFollow || editing || (sim && !editing) || (placing && !editing) || (replay && !editing) || ((diffActive || restoreLocked) && !editing)

  // Alat peta melayang (desktop): di peta di kanan atas kiri kontrol kamera; di Topologi masuk ke kanvasnya, di bawah bilah topologi
  const toolsEl = !mobile && !editing && (
    <div role="group" aria-label="Alat peta" {...withClass('nm-map-tools', stylex.props(styles.tools))}>
      <span {...stylex.props(styles.toolsCompact)}><MapActionsMenu float /></span>
      <span {...stylex.props(styles.toolsFull)}><PinSwitch /><ReplaySwitch /><SimSwitch /></span>
      <span {...stylex.props(styles.toolsAuto)}><ViewSwitch /></span>
    </div>
  )

  const mainEl = (
    <div key="main" ref={mainRef} {...stylex.props(styles.main)} style={{ viewTransitionName: 'netmap-map' }}>
      {!editing && <ConnectionStatus />}
      {/* Topologi menutupi peta: subtree peta inert supaya Tab tidak masuk ke kontrol yang tak terlihat */}
      <div inert={topo || undefined} {...stylex.props(styles.contents)}>
      <MapView {...data} ctlHost={phoneCtl && !topo ? ctlHost : null} noPopup={inspVisible || (mobile && side.sheet !== 'peek')} mobileEdit={mobile && editing} padLeft={padLeft} padRight={padRight} ctlInset={edDesk && buildingId ? edRailRight + 5 : undefined} ctlTop={edDesk && buildingId && !edPanel ? 132 : undefined} chromeHidden={sheetFull} detailCta={detailCta} onOpenDetail={openDetailFromMap} initialCamera={camera} initialTwin={initialTwin} onDeviceDetail={(id) => navigate(devicePath(id))} />
      </div>
      {phoneCtl && !sheetFull && (
        <div ref={setCtlHost} role="group" aria-label="Kontrol peta" {...stylex.props(styles.ctlHost)}>
          <ViewToggleBtn />
          <MapActionsMenu phone />
        </div>
      )}
      {topo && (
        <div {...stylex.props(styles.topo)} style={{ left: padLeft }}>
          <Suspense fallback={<div {...stylex.props(styles.topoFallback)}><PanelSkeleton label="Memuat diagram topologi…" /></div>}>
            <Topology data={data} overlay={toolsEl || undefined} />
          </Suspense>
        </div>
      )}
      {edDesk && <Suspense fallback={null}><EditorPanel mobile={false} lapisanHidden={side.hidden} propsHidden={inspHidden} narrow={narrow} /></Suspense>}
      {side.hidden && !mobile && !editing && !topo && (
        <span data-twin="panel-open" {...stylex.props(styles.panelBtn)}><Button label="Panel" variant="secondary" size="md" tooltip="Tampilkan panel (Ctrl+\)" icon={<PanelLeftOpen aria-hidden="true" {...stylex.props(styles.icon)} />} onClick={() => { side.setHidden(false); refocus(TWIN_FOCUS.panelClose) }}><span>Panel</span>{downCount > 0 && <span {...stylex.props(t.micro, fw.title, styles.badge)}><span aria-hidden="true" {...stylex.props(styles.badgeDot)} />{downCount} mati</span>}</Button></span>
      )}
      {!topo && toolsEl}
      {showBottomDock && (
        <div
          ref={edDesk ? setDockEl : undefined}
          {...stylex.props(styles.dock, !editing && styles.dockMobile, editing && mobile && styles.dockEdit)}
          style={{ left: padLeft, right: edDesk ? padRight : 0 }}
        >
          {showFollow && (
            <div {...stylex.props(u.enter, t.body, styles.follow)}>
              <Eye aria-hidden="true" {...stylex.props(styles.icon)} />
              <span {...stylex.props(u.truncate, styles.followName)}>
                <span>Menonton</span>
                <span aria-hidden="true" {...stylex.props(styles.followDot)} style={{ background: followed.user.color }} />
                <span {...stylex.props(u.truncate, fw.title)}>{followed.user.name}</span>
              </span>
              <button
                type="button"
                {...stylex.props(t.caption, fw.title, styles.followStop)}
                onClick={() => follow(null)}
              >
                Berhenti
              </button>
            </div>
          )}
          {editing && !mobile && <Suspense fallback={null}><Toolbar side="bottom" /><Hud /></Suspense>}
          {editing && mobile && edTab === null && <Suspense fallback={null}><SelectionBar /><Hud mobile /><Toolbar side="bottom" mobile /></Suspense>}
          {sim && !editing && <SimPanel data={data} />}
          {!sim && !replay && !editing && <PinPlaceBar />}
          {replay && !editing && <ReplayBar />}
          {/* DiffBar memilih sendiri kapan tampil (banding aktif / pemulihan tertunda) supaya halaman ini tidak render ulang */}
          {!editing && <DiffBar data={data} />}
        </div>
      )}
      {mobile && editing && (
        // ponsel miring + lembar terbuka: bilah atas memendek ke kiri panel kanan supaya Selesai tetap terlihat
        <div {...stylex.props(styles.mobTop, edTab !== null && styles.mobTopTab)}>
          <div ref={setTopHost} {...stylex.props(styles.auto)} />
        </div>
      )}
      {!mobile && !editing && !topo && (
        <>
          <div {...stylex.props(styles.pillBox, side.hidden && styles.pillBoxCenter)} style={{ left: padLeft, right: inspVisible ? padRight : 64 }}>
            <TitlePill name={activeBuilding?.name ?? 'Semua gedung'} floor={activeFloor?.name.trim()} />
          </div>
          <div {...stylex.props(styles.insp, inspHidden && styles.inspHidden)}>
            {viewInspector && selectedDevice && (
              <section aria-label="Detail perangkat" {...withClass('nm-material', stylex.props(mf.float, styles.inspCard))}>
                <div {...withClass('nm-scroll-fade-y', stylex.props(styles.inspScroll))}>
                  <DeviceDetail device={selectedDevice} data={data} onBack={() => { const id = useMapStore.getState().selectedId; useMapStore.getState().select(null); if (id) refocus(TWIN_FOCUS.row(id), TWIN_FOCUS.search) }} onEdit={enterEditDevice} onPreloadEditor={() => void loadEditor()} />
                </div>
              </section>
            )}
          </div>
        </>
      )}
      {/* Gedung satu lantai: tanpa pemilih lantai (lingkaran '1' yatim), kecuali saat menyunting (menambah lantai) */}
      {buildingId && !sheetFull && (!mobile || !editing || edTab === null) && (editing || (data.buildings.find((b) => b.id === buildingId) ?? data.buildings[0]).floors.length > 1) && <FloorSwitcher floors={(data.buildings.find((b) => b.id === buildingId) ?? data.buildings[0]).floors} right={edDesk ? edRailRight : undefined} below={edDesk && !edPanel ? 280 : undefined} mobileEdit={mobile && editing} />}
    </div>
  )

  // Editor ponsel: peta, lembar tab (bila terbuka), navbar bawah
  if (editing && mobile) return (
    <div {...stylex.props(styles.mobRoot)}>
      <h1 {...stylex.props(u.srOnly)}>Digital twin jaringan kampus</h1>
      {mainEl}
      <Suspense fallback={null}><EditorPanel mobile topHost={topHost} /></Suspense>
      <MobileNav />
    </div>
  )
  return (
    <div {...stylex.props(styles.root)}>
      <h1 {...stylex.props(u.srOnly)}>Digital twin jaringan kampus</h1>
      {mobile ? [mainEl, !topo && sideEl] : (
        <>
          {/* Wadah tetap ada (juga saat mengedit dan di Topologi), jadi peta tidak dipasang ulang ketika panel hilang atau muncul */}
          <div {...stylex.props(styles.rootWide)}>{editing ? mainEl : [!topo && sideEl, mainEl]}</div>
        </>
      )}
    </div>
  )
}
