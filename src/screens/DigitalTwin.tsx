import { createPortal } from 'react-dom'
import { Fragment, Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Building2, ChevronDown, ChevronRight, ChevronUp, Eye, FlaskConical, History, Layers, Map as MapIcon, MapPin, MoreHorizontal, Network, PanelLeftOpen, PencilRuler } from '../icons'
import { useShallow } from 'zustand/react/shallow'
import { buildGraph, impactOf, useAnalysis } from '../analysis'
import { countStatus, effStatus, useLiveDevices, useReplay } from '../live'
import { canEdit, follow, useFollow, useMe, usePeerList } from '../collab'
import DevicePanel, { LayerToggles } from '../components/DevicePanel'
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
import { EmptyFigure } from '../components/EmptyFigure'
import { ConnectionStatus } from '../components/ConnectionStatus'
import { DataState } from '../components/DataState'
import { PanelSkeleton } from '../components/Skeletons'
import type { Data } from '../dataStore'
import Shell from '../shell/Shell'
import { useEditRail } from '../shell/editRail'
import { useCriticalFloat } from '../shell/CriticalAlarm'
import { useMedia, usePhone } from '../shell/phone'
import MobileNav from '../components/editor/MobileNav'
import { useMobileEdit } from '../components/editor/mobileTab'
import { devicePath, navigate, useQueryState, useRoute } from '../router'
import { decodeTwinView, type TwinViewState } from '../twinView'
import { TWIN_FOCUS, refocus } from '../components/refocus'
import { cn } from '../ui/cn'
import { useWarnIds } from '../components/twinWarn'
import { Button, DropdownMenu, EmptyState, IconButton, Popover, SegmentedControl, SegmentedControlItem, type MenuItem } from '../ui'

// Sama dengan phone: untuk JS: di sini alat peta pindah dari header ke tumpukan kontrol peta
const PHONE_CTL_MQ = '(width < 700px)'
// Tombol bulat alat peta. Float: kapsul melayang bermaterial (kartu 18 px, bukan pil: urutan lama mf.float menimpa pil); polos: pil di header
const MENU_BTN = 'relative inline-flex shrink-0 cursor-pointer items-center justify-center transition-colors duration-fast ease-out focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-50'
const CTL_FLOAT = 'nm-material nm-float-hover rounded-card border border-hairline shadow-2'
const menuCls = (kind: 'phone' | 'float' | 'plain', on: boolean) => cn(
  MENU_BTN,
  kind === 'phone' && cn(CTL_FLOAT, 'h-11 w-11', on ? 'text-accent' : 'text-fg'),
  kind === 'float' && cn(CTL_FLOAT, 'h-10 w-10 coarse:nm-hit', on ? 'text-accent' : 'text-fg'),
  kind === 'plain' && cn('h-8 w-8 rounded-pill border-0 coarse:nm-hit', on ? 'bg-surface-accent text-accent' : 'bg-transparent text-fg hover:bg-surface-2'),
)
// Item menu aksi peta
const ITEM = 'flex min-h-9 coarse:min-h-11 w-full cursor-pointer items-center gap-2 rounded-ctl px-3 py-2 text-left text-body transition-colors duration-fast ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'
const itemCls = (on: 'accent' | 'warn' | false, topo?: boolean) => cn(ITEM, topo && 'sm:hidden', on === 'accent' && 'bg-surface-accent font-title text-accent', on === 'warn' && 'bg-surface-warning font-title text-warning', !on && 'text-fg hover:bg-surface')
// Status hanya lewat titik dan angka merah; latar netral (design-rules §4). py 2 px: koreksi optik di luar kisi
const BADGE = 'inline-flex items-center gap-2 rounded-pill bg-fill-tertiary px-3 font-title text-error tabular-nums'
const BADGE_PAD = { paddingBlock: 2 }

// Chunk topologi (React Flow) dimuat lebih awal: saat idle setelah data siap, dan saat kursor/jari menyentuh tab, jadi klik tidak menunggu unduhan
const loadTopology = () => import('../components/Topology')
const Topology = lazy(loadTopology)
// Alat edit (panel, toolbar, HUD) satu chunk terpisah: pengguna mode lihat tidak mengunduhnya. Dimuat saat kursor/jari menyentuh tombol Edit.
const loadEditor = () => Promise.all([import('../components/EditorPanel'), import('../components/Toolbar'), import('../components/Hud'), import('../components/editor/SelectionBar')])
const EditorPanel = lazy(() => loadEditor().then(([m]) => m))
const Toolbar = lazy(() => loadEditor().then(([, m]) => m))
const Hud = lazy(() => loadEditor().then(([, , m]) => m))
const SelectionBar = lazy(() => loadEditor().then(([, , , m]) => m))

const SIDE_MIN = 256, SIDE_DEFAULT = 288 // panel gedung, lantai, dan lapisan 288 px (token B)
const sideMax = () => Math.max(SIDE_MIN, Math.floor(window.innerWidth * 0.7))
const lsGet = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const lsSet = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* abaikan */ } }
// Peta (MapLibre) perlu tahu kontainernya berubah ukuran
const refitMap = () => window.dispatchEvent(new Event('resize'))

type SheetSnap = 'peek' | 'half' | 'full'
const NEXT_SHEET: Record<SheetSnap, SheetSnap> = { peek: 'half', half: 'full', full: 'peek' }

// Sidebar: lebar bisa diseret (grip di tepi kanan), bisa disembunyikan menjadi rail; di ponsel menjadi bottom sheet 3-snap
function useSidebar() {
  const [width, setWidth] = useState(() => Math.min(sideMax(), Math.max(SIDE_MIN, Number(lsGet('twin.side.w')) || SIDE_DEFAULT)))
  const [hidden, setHidden] = useState(() => lsGet('side.hidden') === '1')
  // Ponsel: peta jadi pusat layar, panel mulai sebagai strip ringkas (peek); memilih gedung atau mencari membukanya ke setengah
  const [sheet, setSheet] = useState<SheetSnap>('peek')
  const [dragH, setDragH] = useState<number | null>(null)
  useEffect(() => { if (window.innerWidth > 700) lsSet('twin.side.w', String(width)) }, [width])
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
    <span className="inline-flex" title={ready ? undefined : NOT_READY_TIP} onPointerEnter={() => void loadTopology()} onFocus={() => void loadTopology()}>
      <SegmentedControl label="Tampilan" size="sm" value={view} isDisabled={!ready} onChange={(v) => onChange(v as 'peta' | 'topologi')}>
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
      className={menuCls('phone', topo)}
    >
      <Network aria-hidden="true" size={20} className="w-5 h-5 shrink-0" />
    </button>
  )
}

// Masuk mode edit dipegang TwinBody (perlu data, gedung aktif, dan panel); tombol di bilah atas memanggilnya lewat jembatan ini
const twinBridge: { enterEdit: (() => void) | null; preload: () => void } = { enterEdit: null, preload: () => {} }

// Bilah atas varian twin: Edit peta (editor/admin), lalu menu aksi peta (Pin isu, Putar ulang, Simulasi).
// Peta/Topologi di desktop pindah ke sidebar (Digital twin & Topologi); tablet (showView) tetap menampilkannya di bilah atas.
function TwinTopActions({ showView = false }: { showView?: boolean }) {
  const editing = useEditor((s) => s.editing)
  const role = useMe((s) => s.role)
  const ready = useMapReady()
  if (editing) return null
  return (
    <div className="flex items-center gap-2">
      {showView && <ViewSwitch />}
      {canEdit(role) && (
        <span data-twin="edit" className="contents">
          <Button label="Edit peta" variant="secondary" size="sm" isDisabled={!ready} tooltip={ready ? undefined : NOT_READY_TIP} icon={<PencilRuler aria-hidden="true" className="size-4 shrink-0" />} onPointerEnter={() => twinBridge.preload()} onFocus={() => twinBridge.preload()} onClick={() => twinBridge.enterEdit?.()} />
        </span>
      )}
      <MapActionsMenu />
    </div>
  )
}

// Mode "Putar ulang": slider waktu status historis (components/ReplayBar), dibuka dari menu aksi peta. Disembunyikan saat mengedit.
const exitReplay = () => useReplay.setState({ on: false, t: null, devices: {} })
// Keluar dari bilah putar ulang / simulasi (tombol atau Escape): fokus kembali ke sakelar header, di ponsel ke menu "..."
export const leaveReplay = () => { exitReplay(); refocus(TWIN_FOCUS.replay, TWIN_FOCUS.more) }
const exitSim = () => { useAnalysis.getState().setSim(false); refocus(TWIN_FOCUS.sim, TWIN_FOCUS.more) }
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
    <div ref={wrapRef} className="relative">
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
        className={menuCls(phone ? 'phone' : float ? 'float' : 'plain', sim || replayOn || placing)}
      >
        <MoreHorizontal aria-hidden="true" size={20} className="w-5 h-5 shrink-0" />
      </button>
      {!ready && <span id="twin-not-ready" className="sr-only">{NOT_READY_TIP}</span>}
      {open && at && createPortal(
        <div
          ref={menuRef}
          role="menu"
          aria-label="Aksi peta lainnya"
          onKeyDown={onMenuKey}
          style={{ top: at.top, right: at.right }}
          className="enter bg-surface border border-hairline shadow-2 text-fg fixed z-60 flex w-52 flex-col gap-1 rounded-tile p-1"
        >
          {!phone && <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={viewParam === 'topologi'}
            onClick={toggleView}
            className={itemCls(viewParam === 'topologi' && 'accent', true)}
          >
            <Network aria-hidden="true" className="w-4 h-4 shrink-0" />
            <span className="flex-1">Tampilan Topologi</span>
            {viewParam === 'topologi' && <span className="text-micro">Aktif</span>}
          </button>}
          {canEdit(role) && viewParam !== 'topologi' && (
            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={placing}
              onClick={togglePin}
              className={itemCls(placing && 'warn')}
            >
              <MapPin aria-hidden="true" className="w-4 h-4 shrink-0" />
              <span className="flex-1">Pin isu</span>
              {placing && <span className="text-micro">Aktif</span>}
            </button>
          )}
          {viewParam !== 'topologi' && <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={replayOn}
            onClick={toggleReplay}
            className={itemCls(replayOn && 'accent')}
          >
            <History aria-hidden="true" className="w-4 h-4 shrink-0" />
            <span className="flex-1">Putar ulang</span>
            {replayOn && <span className="text-micro">Aktif</span>}
          </button>}
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={sim}
            onClick={toggleSim}
            className={itemCls(sim && 'warn')}
          >
            <FlaskConical aria-hidden="true" className="w-4 h-4 shrink-0" />
            <span className="flex-1">Simulasi</span>
            {sim && <span className="text-micro">Aktif</span>}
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
    <div role="status" className={cn('nm-material', 'enter text-caption border rounded-card shadow-2 pointer-events-auto flex max-w-full flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 text-fg')}>
      <span aria-hidden="true" className="w-2 h-2 shrink-0 rounded-pill bg-warning" />
      <span className="font-title">Mode simulasi</span>
      {imp ? (
        <span className="tabular-nums">{simDevices.length} mati, {simLinks.length} kabel putus, <span className="font-title">{imp.affected.length}</span> perangkat terdampak, {buildings} gedung, {imp.lostLinks.length} kabel hilang</span>
      ) : <span>Klik perangkat atau kabel untuk menganggapnya mati. Bukan insiden nyata.</span>}
      <span className="ml-auto flex gap-2">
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
    <div role="status" className={cn('nm-material', 'enter text-caption border rounded-card shadow-2 pointer-events-auto flex max-w-full flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 text-fg')}>
      <span aria-hidden="true" className="w-2 h-2 shrink-0 rounded-pill bg-warning" />
      <span className="font-title">Mode pin isu</span>
      <span>Klik titik di peta untuk menaruh pin.</span>
      <span className="ml-auto flex gap-2">
        <Button label="Batal" size="sm" variant="secondary" onClick={togglePlacing} />
      </span>
    </div>
  )
}

// Pil di atas peta (mode lihat; saat mengedit diganti bilah atas editor): kapsul 32 px permukaan padat + garis rambut, tanpa bayangan
const MAP_PILL = 'flex h-8 max-w-full items-center gap-2 rounded-pill border border-hairline bg-surface px-3 text-caption text-fg'

// Breadcrumb lokasi: gedung > lantai aktif. Hanya label, tidak bisa diklik (gedung dipilih dari panel).
function LocationPill({ name, floor }: { name: string; floor?: string }) {
  return (
    <nav aria-label="Lokasi peta" className={cn(MAP_PILL, 'pointer-events-none min-w-0')}>
      <Building2 aria-hidden="true" className="size-4 shrink-0 text-text-tertiary" />
      <span className={cn('truncate', !floor && 'font-title')}>{name}</span>
      {floor && <ChevronRight aria-hidden="true" className="size-3 shrink-0 text-text-tertiary" />}
      {floor && <span aria-current="location" className="truncate font-title">{floor}</span>}
    </nav>
  )
}

// Teks ringkas "N perangkat · N mati · N peringatan" (bagian nol tidak ditulis). Status dari data langsung, bukan teks tetap.
const summaryText = (total: number, down: number, warn: number) =>
  [`${total} perangkat`, down > 0 && `${down} mati`, warn > 0 && `${warn} peringatan`].filter(Boolean).join(' · ')

// Ringkasan isi yang terlihat (lantai aktif atau kampus): satu teks abu dalam pil
function SummaryPill({ total, down, warn }: { total: number; down: number; warn: number }) {
  return (
    <div role="status" className={cn(MAP_PILL, 'pointer-events-none shrink-0 text-muted tabular-nums')}>
      <span>{summaryText(total, down, warn)}</span>
    </div>
  )
}

// Ponsel, mode lihat: baris chip di atas peta (mockup twin-light-390): pilih gedung dan lantai (menu), ringkasan status
// lantai/kampus yang membuka panel, lalu tombol Lapisan (popover sakelar lapisan) di kanan. Kapsul 40 dari primitive.
function PhoneChips({ data, total, down, warn, onStatus }: { data: Data; total: number; down: number; warn: number; onStatus: () => void }) {
  const buildingId = useMapStore((s) => s.buildingId), level = useMapStore((s) => s.level)
  const b = buildingId ? data.buildings.find((x) => x.id === buildingId) : undefined
  const floor = b?.floors.find((f) => f.level === level)
  const here = b ? `${b.name.trim()}${floor ? ` · ${floor.name.trim()}` : ''}` : 'Semua gedung'
  const pick = (bid: string, lv?: number) => { const ms = useMapStore.getState(); if (ms.buildingId !== bid) ms.setBuilding(bid); if (lv !== undefined) useMapStore.getState().setLevel(lv) }
  const items: MenuItem[] = [
    { id: 'all', label: 'Semua gedung', icon: <MapIcon aria-hidden="true" className="size-4 shrink-0" />, isSelected: !buildingId, onClick: () => pick('') },
    ...data.buildings.flatMap((x): MenuItem[] => [
      { type: 'label', label: x.name.trim() },
      ...[...x.floors].sort((p, q) => p.level - q.level).map((f): MenuItem => ({ id: `${x.id}:${f.level}`, label: `${x.name.trim()} · ${f.name.trim()}`, isSelected: x.id === buildingId && f.level === level, onClick: () => pick(x.id, f.level) })),
    ]),
  ]
  const tone = down > 0 ? 'down' : warn > 0 ? 'warn' : null
  return (
    <div role="group" aria-label="Lokasi dan lapisan peta" className="pointer-events-none absolute inset-x-4 top-3 z-6 flex min-w-0 items-center gap-2">
      <span className="pointer-events-auto inline-flex min-w-0">
        <DropdownMenu hasChevron button={{ size: 'md', variant: 'secondary', label: `Gedung dan lantai: ${here}`, icon: <Building2 aria-hidden="true" className="size-4 shrink-0 text-text-tertiary" />, children: <span className="block truncate">{here}</span> }} items={items} />
      </span>
      <span className="pointer-events-auto inline-flex shrink-0">
        <Button
          label={tone === 'down' ? `${down} mati` : tone === 'warn' ? `${warn} peringatan` : `${total} perangkat`}
          variant="secondary"
          size="md"
          className="text-muted tabular-nums"
          tooltip="Buka panel"
          icon={tone ? <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', tone === 'down' ? 'bg-error-dot' : 'bg-warning-dot')} /> : undefined}
          onClick={onStatus}
        />
      </span>
      <span className="flex-1" />
      <span className="pointer-events-auto inline-flex shrink-0">
        <Popover label="Lapisan peta" placement="below" alignment="end" width={280} content={<div className="py-1"><LayerToggles /></div>}>
          <span className="inline-flex"><IconButton label="Lapisan peta" variant="secondary" size="md" icon={<Layers aria-hidden="true" className="size-4 shrink-0" />} /></span>
        </Popover>
      </span>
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
  // Shell menaruh actions di bilah atas hanya >= lg; di bawah itu (700 sampai 1023 px) memakai slot mobileActions.
  // Hanya satu slot yang diisi, agar tidak ada tombol ganda di DOM.
  const narrow = usePhone()
  return (
    <Shell
      crumbs={[{ label: 'Campus NetMap', href: '/' }, { label: 'Digital twin' }]}
      actions={phone || narrow ? undefined : <TwinTopActions />}
      mobileActions={phone || !narrow ? undefined : <TwinTopActions showView />}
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
  const shortScreen = useMedia('(max-height: 500px)')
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
  const toastFloat = useCriticalFloat((s) => s.on)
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
  // Pil ringkasan peta: perangkat di lantai aktif (atau seluruh kampus) dan yang mati
  const allDevs = useMemo(() => data ? data.devices.features.map((f) => f.properties) : [], [data])
  const warnIds = useWarnIds(allDevs)
  const inView = useMemo(() => {
    const ds = allDevs.filter((d) => !buildingId || (d.building === buildingId && d.level === level))
    return { total: ds.length, down: ds.filter((d) => effStatus(d, live) === 'down').length, warn: ds.filter((d) => warnIds.has(d.id)).length }
  }, [allDevs, live, buildingId, level, warnIds])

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

  const enterEdit = () => {
    editAutoPick = !buildingId && data?.buildings[0] ? data.buildings[0].id : null
    if (editAutoPick) useMapStore.getState().setBuilding(editAutoPick)
    side.setHidden(false)
    side.setSheet((s) => (s === 'peek' ? 'half' : s))
    setEditing(true)
  }

  // Bilah atas (Edit peta) memanggil fungsi masuk edit halaman ini
  useEffect(() => {
    twinBridge.enterEdit = enterEdit
    twinBridge.preload = () => void loadEditor()
    return () => { twinBridge.enterEdit = null }
  })

  // H6: memuat dan gagal lewat DataState: ada alasan, batas tunggu 10 detik, dan hitungan percobaan
  // (setelah 3 kali Coba lagi, tombol berganti Muat ulang halaman), bukan kembali ke kerangka tanpa akhir.
  if (!data) {
    return (
      <div className="flex h-full">
        {/* h1-bersyarat: cabang saling lepas (memuat, gedung kosong, editor ponsel, tampilan utama) */}
        <h1 className="sr-only">Digital twin jaringan kampus</h1>
        <DataState
          label="data peta"
          loading
          error={error}
          onRetry={retryData}
          className="m-auto w-full max-w-112 p-4"
          skeleton={
            <>
              <div className="w-80 border-r border-border bg-bg phone:hidden"><PanelSkeleton /></div>
              <div className="flex-1 bg-surface" />
            </>
          }
        />
      </div>
    )
  }
  // Semua gedung terhapus (mis. dua orang menghapus bersamaan): beri satu gedung kosong supaya peta tetap bisa dipakai
  if (!data.buildings.length) {
    return (
      <div className="text-body flex items-center justify-center flex-1 min-h-0 p-4">
        <h1 className="sr-only">Digital twin jaringan kampus</h1>
        <EmptyState
          icon={<EmptyFigure name="Terrain" label="Terrain: belum ada gedung" page />}
          title="Belum ada gedung"
          description="Buat gedung pertama, lalu gambar ruangan dan pasang perangkat di mode edit."
          actions={<Button label="Buat gedung" variant="primary" size="md" onClick={() => useDataStore.getState().addBuilding('Gedung 1', rectAround([110.43417, -7.05281], 40, 30))} />}
        />
      </div>
    )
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

  // Desktop: panel 288 px menempel di kiri peta (garis rambut kanan, permukaan padat). Ponsel: bottom sheet di bawah peta.
  const sideEl = (
    <Fragment key="side">
      <div
        className={cn(
          'z-6 flex flex-none flex-col',
          mobile ? cn('relative w-full max-w-full min-w-0 overflow-hidden border-t border-hairline bg-surface', side.sheet !== 'peek' && 'pb-5') : 'relative h-full border-r border-hairline bg-bg text-fg',
          side.hidden && 'wide:hidden',
        )}
        style={{
          '--side-w': `${side.width}px`, '--sheet-h': side.sheetHeightCss,
          // ponsel: tinggi lembar dari state seret, pojok atas kartu 16 px; desktop: lebar dari grip
          ...(mobile ? { height: side.sheetHeightCss, maxHeight: 'var(--sheet-max, 85svh)', borderTopLeftRadius: 'var(--radius-card)', borderTopRightRadius: 'var(--radius-card)' } : { width: `${side.width}px` }),
        } as unknown as React.CSSProperties}
      >
        <div
          className={cn('hidden phone:flex touch-none select-none flex-col bg-surface px-4', side.sheet === 'peek' ? 'min-h-14 justify-center gap-1 py-2' : 'rule-b relative h-11 items-center justify-center')}
          onPointerDown={side.startSheetDrag}
        >
          <span aria-hidden="true" className="mx-auto h-1 w-9 rounded-full bg-border-emphasized phone:mt-2" />
          {side.sheet === 'peek' && (
            <div className="text-caption flex w-full items-center gap-2">
              <span className="font-title min-w-0 flex-1 text-fg wrap-break-word">{peekLabel}</span>
              {downCount > 0 && <span className={cn(BADGE, 'text-caption shrink-0')} style={BADGE_PAD}><span aria-hidden="true" className="h-1.5 w-1.5 rounded-pill bg-error" />{downCount} mati</span>}
              {!editing && canEdit(role) && (
                <IconButton label="Edit peta" variant="secondary" size="md" icon={<PencilRuler aria-hidden="true" className="w-4 h-4 shrink-0" />} onPointerDown={(e) => e.stopPropagation()} onPointerEnter={() => void loadEditor()} onClick={enterEdit} />
              )}
              <IconButton label="Perluas panel" variant="ghost" size="md" icon={<ChevronUp aria-hidden="true" className="w-4 h-4 shrink-0" />} onPointerDown={(e) => e.stopPropagation()} onClick={cycleSheetFocus} />
            </div>
          )}
          {side.sheet !== 'peek' && (
            <button
              type="button"
              className="absolute right-1 top-0 inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-pill border-0 bg-transparent text-muted hover:bg-surface focus-visible:outline-2 focus-visible:outline-accent"
              aria-label="Ubah tinggi panel"
              onClick={cycleSheetFocus}
            >
              {side.sheet === 'full' ? <ChevronDown aria-hidden="true" size={20} className="shrink-0" /> : <ChevronUp aria-hidden="true" size={20} className="shrink-0" />}
            </button>
          )}
        </div>
        <div className={cn('flex min-h-0 flex-1 flex-col wide:overflow-hidden', side.sheet === 'peek' && 'phone:hidden')}>
          {editing
            ? <Suspense fallback={<PanelSkeleton label="Memuat editor…" />}><EditorPanel mobile topHost={topHost} /></Suspense>
            : <DevicePanel buildings={data.buildings} devices={data.devices} data={data} onEnterEdit={enterEdit} onEditDevice={enterEditDevice} onPreloadEditor={() => void loadEditor()} externalDetail={!mobile} />}
        </div>
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Ubah lebar sidebar"
          aria-valuenow={side.width}
          aria-valuemin={SIDE_MIN}
          aria-valuemax={sideMax()}
          tabIndex={0}
          className="absolute top-0 bottom-0 -right-1 z-5 w-2 cursor-col-resize touch-none transition-colors duration-fast ease-out hover:bg-accent/30 focus-visible:bg-accent/40 focus-visible:outline-2 focus-visible:outline-accent active:bg-accent/40 phone:hidden"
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
  const padLeft = edDesk ? (edRooms && !side.hidden ? (narrow ? 68 : 288) : 0) : 0 // mode lihat: panel di luar area peta, jadi tanpa bantalan kiri
  const inspVisible = !mobile && !inspHidden && !editing && viewInspector
  // Editor desktop: rail lantai (44) di kiri kolom Properti (atau di tepi bila Properti disembunyikan) + jarak 12
  // Rail dan kontrol mengikuti kolom kanan yang benar-benar tampil; padding peta tetap supaya peta tidak bergeser saat memilih
  const edRailRight = edPanel ? 320 : 12
  const edPad = inspHidden && !edPanel ? 12 : 320
  const padRight = edDesk ? (buildingId ? edPad + 56 : edPad - 12) : inspVisible ? 368 : 0 // kartu detail 336 + jarak 16 di kedua sisi
  const showFollow = followId !== null && !!followed
  const showBottomDock = showFollow || editing || (sim && !editing) || (placing && !editing) || (replay && !editing) || ((diffActive || restoreLocked) && !editing)

  const mainEl = (
    <div key="main" ref={mainRef} className="relative min-h-0 min-w-0 flex-1 overflow-hidden" style={{ viewTransitionName: 'netmap-map' }}>
      {!editing && <ConnectionStatus />}
      {/* Topologi menutupi peta: subtree peta inert supaya Tab tidak masuk ke kontrol yang tak terlihat */}
      <div inert={topo || undefined} className="contents">
      <MapView {...data} ctlHost={phoneCtl && !topo ? ctlHost : null} noPopup={inspVisible || (mobile && side.sheet !== 'peek')} mobileEdit={mobile && editing} padLeft={padLeft} padRight={padRight} ctlInset={edDesk && buildingId ? edRailRight + 5 : undefined} ctlTop={edDesk && buildingId && !edPanel ? 132 : undefined} chromeHidden={sheetFull} detailCta={detailCta} onOpenDetail={openDetailFromMap} initialCamera={camera} initialTwin={initialTwin} onDeviceDetail={(id) => navigate(devicePath(id))} />
      </div>
      {mobile && !editing && !topo && !sheetFull && <PhoneChips data={data} total={inView.total} down={inView.down} warn={inView.warn} onStatus={() => { side.setHidden(false); setSheet((s) => (s === 'peek' ? 'half' : s)) }} />}
      {phoneCtl && !sheetFull && (
        <div ref={setCtlHost} role="group" aria-label="Kontrol peta" className="absolute right-4 bottom-4 z-6 flex flex-col items-end gap-2">
          {/* Topologi ponsel punya segmen Peta | Topologi sendiri (topo-light-390); menu aksi tetap untuk Simulasi */}
          {!topo && <ViewToggleBtn />}
          <MapActionsMenu phone />
        </div>
      )}
      {topo && (
        <div className="absolute top-0 bottom-0 right-0 z-5" style={{ left: padLeft }}>
          <Suspense fallback={<div className="absolute inset-0 bg-bg p-6 pt-16"><PanelSkeleton label="Memuat diagram topologi…" /></div>}>
            <Topology data={data} panelWidth={side.width} />
          </Suspense>
        </div>
      )}
      {edDesk && <Suspense fallback={null}><EditorPanel mobile={false} lapisanHidden={side.hidden} propsHidden={inspHidden} narrow={narrow} /></Suspense>}
      {showBottomDock && (
        <div
          ref={edDesk ? setDockEl : undefined}
          // Toast alarm kritis desktop (kanan bawah, 400 + 24) tidak boleh menutupi tombol dok (Keluar simulasi, Selesai putar ulang)
          className={cn('pointer-events-none absolute right-0 bottom-3 flex flex-col items-center gap-2 px-3', editing && mobile ? 'z-7' : 'z-6', !editing && 'phone:bottom-4 phone:pr-17 phone:pl-14', toastFloat && !mobile && !editing && 'pr-106')}
          style={{ left: padLeft, right: edDesk ? padRight : 0 }}
        >
          {showFollow && (
            <div className="enter text-body pointer-events-auto flex max-w-full flex-wrap items-center gap-3 rounded-card bg-ink px-4 py-2 text-on-ink shadow-float">
              <Eye aria-hidden="true" className="w-4 h-4 shrink-0" />
              <span className="truncate inline-flex min-w-0 items-center gap-2">
                <span>Menonton</span>
                <span aria-hidden="true" className="w-2 h-2 shrink-0 rounded-pill" style={{ background: followed.user.color }} />
                <span className="truncate font-title">{followed.user.name}</span>
              </span>
              <button
                type="button"
                className="inline-flex min-h-7 coarse:min-h-11 cursor-pointer items-center rounded-pill border border-on-ink/35 px-3 text-caption font-title text-on-ink transition-colors duration-fast ease-out hover:bg-on-ink/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
                style={BADGE_PAD}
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
        <div className="pointer-events-none absolute inset-x-3 top-3 z-6 flex flex-col gap-2" style={edTab !== null && shortScreen ? { right: 'calc(min(380px,55vw) + 12px)' } : undefined}>
          <div ref={setTopHost} className="pointer-events-auto" />
        </div>
      )}
      {!mobile && !editing && !topo && (
        <>
          {/* Kiri atas peta: tombol Panel (bila tersembunyi), breadcrumb lokasi, dan ringkasan; satu baris, tidak saling menimpa */}
          <div className="pointer-events-none absolute top-4 left-4 z-6 flex min-w-0 items-center gap-2" style={{ right: inspVisible ? padRight : 16 }}>
            {side.hidden && <span data-twin="panel-open" className={cn('nm-map-tools', 'relative inline-flex pointer-events-auto')}><Button label="Panel" variant="secondary" size="sm" className="h-8 rounded-pill border border-hairline bg-surface" tooltip="Tampilkan panel (Ctrl+\)" icon={<PanelLeftOpen aria-hidden="true" className="w-4 h-4 shrink-0" />} onClick={() => { side.setHidden(false); refocus(TWIN_FOCUS.panelClose) }} /></span>}
            <LocationPill name={activeBuilding?.name ?? 'Semua gedung'} floor={activeFloor?.name.trim()} />
            <SummaryPill total={inView.total} down={inView.down} warn={inView.warn} />
          </div>
          {/* Kartu detail perangkat melayang 336 px di kanan atas peta; bawah menyisakan kontrol kamera */}
          <div className={cn('pointer-events-none absolute top-4 right-4 bottom-36 z-6 w-84 flex-col', !inspHidden && 'flex', inspHidden && 'hidden')}>
            {viewInspector && selectedDevice && (
              <section aria-label="Detail perangkat" className="pointer-events-auto flex max-h-full min-h-0 flex-col overflow-hidden rounded-card border border-hairline bg-surface text-fg shadow-2">
                <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
                  <DeviceDetail device={selectedDevice} data={data} onBack={() => { const id = useMapStore.getState().selectedId; useMapStore.getState().select(null); if (id) refocus(TWIN_FOCUS.row(id), TWIN_FOCUS.search) }} onEdit={enterEditDevice} onPreloadEditor={() => void loadEditor()} />
                </div>
              </section>
            )}
          </div>
        </>
      )}
      {/* Gedung satu lantai: tanpa pemilih lantai (lingkaran '1' yatim), kecuali saat menyunting (menambah lantai) */}
      {/* Mode edit: lantai dipilih di bilah editor (mockup edit-light-1440/390 tanpa rel lantai) */}
      {buildingId && !editing && !sheetFull && (!mobile || !editing || edTab === null) && (editing || mobile || (side.hidden && !topo)) && (editing || (data.buildings.find((b) => b.id === buildingId) ?? data.buildings[0]).floors.length > 1) && <FloorSwitcher floors={(data.buildings.find((b) => b.id === buildingId) ?? data.buildings[0]).floors} right={edDesk ? edRailRight : undefined} below={edDesk && !edPanel ? 280 : undefined} mobileEdit={mobile && editing} side={!editing && !mobile ? 'left' : undefined} />}
    </div>
  )

  // Editor ponsel: peta, lembar tab (bila terbuka), navbar bawah
  if (editing && mobile) return (
    <div className="relative flex h-full w-full min-w-0 flex-col overflow-hidden overscroll-none">
      <h1 className="sr-only">Digital twin jaringan kampus</h1>
      {mainEl}
      <Suspense fallback={null}><EditorPanel mobile topHost={topHost} /></Suspense>
      <MobileNav />
    </div>
  )
  return (
    <div className="relative flex h-full w-full min-w-0 overflow-hidden phone:flex-col">
      <h1 className="sr-only">Digital twin jaringan kampus</h1>
      {mobile ? [mainEl, !topo && sideEl] : (
        <>
          {/* Wadah tetap ada (juga saat mengedit dan di Topologi), jadi peta tidak dipasang ulang ketika panel hilang atau muncul */}
          <div className="relative flex min-w-0 flex-1 overflow-hidden">{editing ? mainEl : [!topo && sideEl, mainEl]}</div>
        </>
      )}
    </div>
  )
}
