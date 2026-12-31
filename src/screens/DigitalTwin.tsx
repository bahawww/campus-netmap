import { createPortal, flushSync } from 'react-dom'
import { Fragment, Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ComponentType } from 'react'
import { Building2, Check, ChevronDown, ChevronUp, Copy, Eye, FlaskConical, History, Layers, Map as MapIcon, MoreHorizontal, Network, PanelLeftOpen, PencilRuler, Tag, X } from '../icons'
import { useShallow } from 'zustand/react/shallow'
import { buildGraph, impactOf, useAnalysis } from '../analysis'
import { effStatus, useLiveDevices, useReplay } from '../live'
import { canEdit, follow, useFollow, useMe, usePeerList } from '../collab'
import DevicePanel, { LayerToggles, useVlanFilter } from '../components/DevicePanel'
import DeviceDetail from '../components/DeviceDetail'
import DiffBar from '../components/DiffBar'
import ReplayBar from '../components/ReplayBar'
import FloorSwitcher from '../components/FloorSwitcher'
import MapView from '../components/MapView'
import { retryData, useDataStore } from '../dataStore'
import { COLLAB_SYNC_CONNECTED_MS } from '../collab'
import { useDiffStore } from '../diffStore'
import { useEditor } from '../editorStore'
import { useMapStore } from '../store'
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
import { Slide } from '../components/editor/Slide'
import { glide } from '../components/editor/glide'
import { devicePath, navigate, replaceSearch, useQueryState, useRoute, withViewTransition } from '../router'
import { decodeTwinView, mergeTwinViewQuery, type TwinViewState } from '../twinView'
import { INSPECTOR_PAD, initialCameraFrom } from '../twinLevel'
import { useColorMode } from '../telemetry'
import { toast } from '../toast'
import { TWIN_FOCUS, refocus } from '../components/refocus'
import { cn } from '../ui/cn'
import { useWarnIds } from '../components/twinWarn'
import { CampusCardSlot, TwinCrumbs, TwinLegendDock } from '../components/twin/TwinLevelChrome'
import { Button, DropdownMenu, EmptyState, IconButton, Popover, SegmentedControl, SegmentedControlItem, Skeleton, type MenuItem } from '../ui'

// Sama dengan phone: untuk JS: di sini alat peta pindah dari header ke tumpukan kontrol peta
const PHONE_CTL_MQ = '(width < 700px)'
// Tombol bulat alat peta. Float: kapsul melayang bermaterial (kartu 18 px, bukan pil: urutan lama mf.float menimpa pil); polos: pil di header
const MENU_BTN = 'relative inline-flex shrink-0 cursor-pointer items-center justify-center transition-colors duration-fast ease-out focus-visible:outline-2 focus-visible:outline-interactive disabled:cursor-not-allowed disabled:opacity-50'
const CTL_FLOAT = 'nm-material nm-float-hover rounded-card border border-line shadow-popover'
const menuCls = (kind: 'phone' | 'float' | 'plain', on: boolean) => cn(
  MENU_BTN,
  kind === 'phone' && cn(CTL_FLOAT, 'h-11 w-11', on ? 'text-interactive' : 'text-fg'),
  kind === 'float' && cn(CTL_FLOAT, 'h-10 w-10 coarse:nm-hit', on ? 'text-interactive' : 'text-fg'),
  kind === 'plain' && cn('h-8 w-8 rounded-pill border-0 coarse:nm-hit', on ? 'bg-surface-selected text-interactive' : 'bg-transparent text-fg hover:bg-surface-subtle'),
)
// Item menu aksi peta
const ITEM = 'flex min-h-9 coarse:min-h-11 w-full cursor-pointer items-center gap-2 rounded-control px-3 py-2 text-left text-body transition-colors duration-fast ease-out focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive'
const itemCls = (on: 'accent' | 'warn' | false, topo?: boolean) => cn(ITEM, topo && 'sm:hidden', on === 'accent' && 'bg-surface-selected font-emphasis text-interactive', on === 'warn' && 'bg-status-warn-surface font-emphasis text-status-warn', !on && 'text-fg hover:bg-surface')
// Status hanya lewat titik dan angka merah; latar netral (design-rules §4). py 2 px: koreksi optik di luar kisi
const BADGE_PAD = { paddingBlock: 2 }

// lazy() selalu menampilkan fallback sekali walau chunk sudah ada (dan React menahannya ~300 ms): bila sudah dimuat, komponennya dipakai langsung
function preloadable<P extends object>(load: () => Promise<{ default: ComponentType<P> }>) {
  let ready: ComponentType<P> | null = null
  const preload = () => load().then((m) => { ready = m.default; return m })
  const Lazy = lazy(preload) as unknown as ComponentType<P>
  function View(props: P) {
    const [Now] = useState<ComponentType<P>>(() => ready ?? Lazy)
    return <Now {...props} />
  }
  return [View, preload] as const
}
// Chunk topologi (React Flow) dimuat lebih awal: saat idle setelah data siap, dan saat kursor/jari menyentuh tab, jadi klik tidak menunggu unduhan
const [Topology, loadTopology] = preloadable(() => import('../components/Topology'))
// Alat edit (panel, toolbar, HUD) satu chunk terpisah: pengguna mode lihat tidak mengunduhnya. Dimuat saat kursor/jari menyentuh tombol Edit.
const [EditorPanel, loadPanel] = preloadable(() => import('../components/EditorPanel'))
const [Toolbar, loadToolbar] = preloadable(() => import('../components/Toolbar'))
const [Hud, loadHud] = preloadable(() => import('../components/Hud'))
const [SelectionBar, loadSelectionBar] = preloadable(() => import('../components/editor/SelectionBar'))
const loadEditor = () => Promise.all([loadPanel(), loadToolbar(), loadHud(), loadSelectionBar()])

export const SIDE_MIN = 256, SIDE_DEFAULT = 288 // panel gedung, lantai, dan lapisan 288 px (token B)
export const sideMax = (vw = typeof window === 'undefined' ? 1440 : window.innerWidth) => Math.max(SIDE_MIN, Math.floor(vw * 0.7))
export const clampSideWidth = (w: number, vw = typeof window === 'undefined' ? 1440 : window.innerWidth) => Math.min(sideMax(vw), Math.max(SIDE_MIN, w))
const lsGet = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const lsSet = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* abaikan */ } }
// Peta (MapLibre) perlu tahu kontainernya berubah ukuran
const refitMap = () => window.dispatchEvent(new Event('resize'))

type SheetSnap = 'closed' | 'half' | 'full'
const NEXT_SHEET: Record<SheetSnap, SheetSnap> = { closed: 'half', half: 'full', full: 'half' }

// Sidebar: lebar bisa diseret (grip di tepi kanan), bisa disembunyikan menjadi rail; di ponsel menjadi lembar bawah (tertutup, setengah, penuh)
function useSidebar() {
  const [width, setWidth] = useState(() => clampSideWidth(Number(lsGet('twin.side.w')) || SIDE_DEFAULT))
  const [hidden, setHidden] = useState(() => lsGet('side.hidden') === '1')
  // Ponsel: peta jadi pusat layar, panel tertutup penuh (tanpa strip di atas navbar); chip status, memilih perangkat, atau mencari membukanya ke setengah
  const [sheet, setSheet] = useState<SheetSnap>('closed')
  const [dragH, setDragH] = useState<number | null>(null)
  useEffect(() => { if (window.innerWidth >= 700) lsSet('twin.side.w', String(width)) }, [width])
  useEffect(() => { lsSet('side.hidden', hidden ? '1' : '0'); refitMap() }, [hidden])
  useEffect(() => {
    const onResize = () => {
      setWidth((w) => {
        const next = clampSideWidth(w, window.innerWidth)
        return next === w ? w : next
      })
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const cycleSheet = useCallback(() => {
    setSheet((s) => NEXT_SHEET[s])
  }, [])

  const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    const el = e.currentTarget
    el.setPointerCapture(e.pointerId)
    const x0 = e.clientX, w0 = width
    const move = (ev: PointerEvent) => { setWidth(Math.round(clampSideWidth(w0 + ev.clientX - x0))); refitMap() }
    const up = () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
      try { if (el.hasPointerCapture?.(e.pointerId)) el.releasePointerCapture(e.pointerId) } catch { /* abaikan */ }
      refitMap()
    }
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
    const clamp = (h: number) => Math.round(Math.min(window.innerHeight * 0.9, Math.max(0, h)))
    const move = (ev: PointerEvent) => {
      const dy = y0 - ev.clientY
      if (!moved && Math.abs(dy) <= 6) return
      moved = true
      latestH = clamp(h0 + dy)
      setDragH(latestH)
    }
    const cleanup = () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', cancel)
      try { if (el.hasPointerCapture?.(e.pointerId)) el.releasePointerCapture(e.pointerId) } catch { /* abaikan */ }
    }
    const cancel = () => {
      cleanup()
      setDragH(null)
      refitMap()
    }
    const up = () => {
      cleanup()
      if (!moved) cycleSheet()
      else {
        const vh = window.innerHeight || 800
        setSheet(latestH <= 0.22 * vh ? 'closed' : latestH <= 0.65 * vh ? 'half' : 'full')
      }
      setDragH(null)
      refitMap()
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', cancel)
  }

  const sheetHeightCss = dragH !== null ? `${dragH}px` : sheet === 'half' ? '56%' : '85%'
  // Grip bisa dipakai dari keyboard: panah kiri/kanan mengubah lebar 16 px
  const resizeBy = (d: number) => { setWidth((w) => clampSideWidth(w + d)); requestAnimationFrame(refitMap) }
  return { width, hidden, setHidden, sheet, setSheet, cycleSheet, sheetHeightCss, startDrag, startSheetDrag, resizeBy, reset: () => setWidth(clampSideWidth(SIDE_DEFAULT)) }
}

// Ponsel (< 700px): peta di atas, panel jadi bottom sheet di bawah. Urutan DOM mengikuti urutan visual supaya Tab tidak melompat.
// Mode edit memakai EDIT_MQ: ponsel miring (layar pendek + jari) dan tablet tegak (jari, <= 900 px) juga dapat tata letak ponsel, bukan dua kolom desktop.
export const VIEW_MQ = '(max-width: 699.98px)'
export const TABLET_MQ = '(min-width: 700px) and (max-width: 1023.98px)'
const EDIT_MQ = '(max-width: 699.98px), (pointer: coarse) and (max-width: 900px), (pointer: coarse) and (max-height: 500px)'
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
  const onChange = (next: 'peta' | 'topologi') => withViewTransition(() => {
    setViewParam(next)
    setView(next)
  })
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
      onClick={() => { const next = topo ? 'peta' : 'topologi'; withViewTransition(() => { setViewParam(next); setView(next) }) }}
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
// Salin URL tampilan 2D aktif ke clipboard (status gedung, lantai, lapisan, warna)
function copyViewFallback(text: string): boolean {
  if (typeof document === 'undefined') return false
  const prev = document.activeElement as HTMLElement | null
  const ta = document.createElement('textarea')
  ta.value = text
  ta.setAttribute('readonly', '')
  ta.style.position = 'fixed'
  ta.style.opacity = '0'
  document.body.appendChild(ta)
  ta.select()
  try {
    return typeof document.execCommand === 'function' && document.execCommand('copy')
  } catch {
    return false
  } finally {
    ta.remove()
    prev?.focus()
  }
}

export function copyTwinViewLink(): Promise<boolean> {
  const ms = useMapStore.getState()
  const snap: Partial<TwinViewState> = {
    bid: ms.buildingId,
    level: ms.buildingId ? ms.level : 0,
    is3d: false,
    showCoverage: ms.showCoverage,
    showLinks: ms.showLinks,
    colorMode: useColorMode.getState().mode,
  }
  const nextSearch = mergeTwinViewQuery(typeof location === 'undefined' ? '' : location.search, snap)
  replaceSearch(nextSearch)
  const fullUrl = typeof location === 'undefined' ? nextSearch : `${location.origin}${location.pathname}${nextSearch}${location.hash}`
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    return navigator.clipboard.writeText(fullUrl).then(() => true, () => copyViewFallback(fullUrl))
  }
  return Promise.resolve(copyViewFallback(fullUrl))
}

/** Tentukan apakah tombol keyboard di Digital twin harus diabaikan (Escape tetap boleh dari input range). */
export function shouldIgnoreTwinKey(target: EventTarget | null, key: string): boolean {
  if (target instanceof HTMLInputElement) {
    return target.type === 'range' ? key !== 'Escape' : true
  }
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true
  if (target instanceof HTMLElement && target.isContentEditable) return true
  return false
}

/** Escape di Peta hanya mengonsumsi pilihan bila tampilan aktif bukan Topologi (pilihan Peta tersembunyi tidak boleh menelan Escape Topologi). */
export function shouldPetaConsumeEscape(view: 'peta' | 'topologi', inspecting: boolean, selectedId: string | null): boolean {
  return view !== 'topologi' && (inspecting || !!selectedId)
}

/** Terapkan TwinViewState lengkap dari navigasi / popstate; URL ringkasan membersihkan buildingId & selectedId. */
export function applyTwinViewState(tv: Partial<TwinViewState>, node: string | null, data: Data): void {
  const ms = useMapStore.getState()
  if (tv.showCoverage !== undefined && ms.showCoverage !== tv.showCoverage) ms.setCoverage(tv.showCoverage)
  if (tv.showLinks !== undefined && ms.showLinks !== tv.showLinks) ms.toggleView('showLinks')
  if (tv.colorMode !== undefined) useColorMode.getState().setMode(tv.colorMode)
  const targetNode = node ?? (tv.traceSel?.kind === 'dev' ? tv.traceSel.id : null)
  const p = targetNode ? data.devices.features.find((f) => f.properties.id === targetNode)?.properties : undefined
  if (p) {
    ms.select(p.id, p.level, p.building)
    return
  }
  if (tv.bid && data.buildings.some((x) => x.id === tv.bid)) {
    if (tv.bid !== ms.buildingId) ms.setBuilding(tv.bid)
    const bld = data.buildings.find((x) => x.id === tv.bid)
    if (tv.level !== undefined && bld?.floors.some((f) => f.level === tv.level)) {
      if (useMapStore.getState().level !== tv.level) useMapStore.getState().setLevel(tv.level)
    } else if (useMapStore.getState().selectedId || useMapStore.getState().inspecting) {
      useMapStore.getState().select(null)
    }
    return
  }
  if (useMapStore.getState().buildingId) useMapStore.getState().setBuilding('')
  if (useMapStore.getState().selectedId || useMapStore.getState().inspecting) useMapStore.getState().select(null)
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
  const role = useMe((s) => s.role)
  const [viewParam, setViewParam] = useQueryState<'peta' | 'topologi'>('view', 'peta', VIEW_OPTS)
  const setView = useMapStore((s) => s.setView)
  const data = useDataStore((s) => s.data)
  const vlans = useMemo(() => [...(data?.vlans ?? [])].sort((a, b) => a.vid - b.vid), [data?.vlans])
  const [vlanFilter, setVlanFilter] = useVlanFilter()
  const ready = useMapReady()

  useEffect(() => {
    if (!open) return
    const dismiss = () => setOpen(false)
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node
      if (!wrapRef.current?.contains(t) && !menuRef.current?.contains(t)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('dialog[open], [role="dialog"], [role="alertdialog"]')) return
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    window.addEventListener('resize', dismiss)
    window.addEventListener('scroll', dismiss, { capture: true, passive: true })
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', dismiss)
      window.removeEventListener('scroll', dismiss, true)
    }
  }, [open])

  if (editing) return null

  const toggleReplay = () => {
    if (replayOn) exitReplay()
    else { useDiffStore.getState().exit(); useAnalysis.getState().setSim(false); useReplay.setState({ on: true }) }
    setOpen(false)
    triggerRef.current?.focus()
  }

  const toggleSim = () => {
    if (!sim) { useDiffStore.getState().exit(); exitReplay() }
    setSim(!sim)
    setOpen(false)
    triggerRef.current?.focus()
  }

  const toggleView = () => {
    const next = viewParam === 'peta' ? 'topologi' : 'peta'
    if (next === 'topologi') void loadTopology()
    withViewTransition(() => {
      setViewParam(next)
      setView(next)
    })
    setOpen(false)
    triggerRef.current?.focus()
  }

  const onCopyView = () => {
    setOpen(false)
    triggerRef.current?.focus()
    void copyTwinViewLink().then((ok) => {
      if (ok) toast.success('Tautan tampilan disalin')
      else toast.error('Gagal menyalin tautan tampilan')
    })
  }

  const pickVlan = (vid: number | null) => {
    setVlanFilter(vid)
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
        aria-label={sim || replayOn || vlanFilter !== null ? 'Aksi peta lainnya (aktif)' : 'Aksi peta lainnya'}
        aria-describedby={ready ? undefined : 'twin-not-ready'}
        title={ready ? 'Aksi peta lainnya' : NOT_READY_TIP}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={!ready}
        onClick={() => {
          const r = triggerRef.current?.getBoundingClientRect()
          // Ponsel: pemicu ada di tumpukan kanan, menu terbuka ke kiri pemicu supaya tidak menutupi tombol di bawahnya
          if (r) setAt(phone ? { top: Math.max(8, Math.min(r.top, window.innerHeight - 392)), right: window.innerWidth - r.left + 8 } : { top: r.bottom + 8, right: Math.max(8, window.innerWidth - r.right) })
          setOpen((v) => !v)
        }}
        className={menuCls(phone ? 'phone' : float ? 'float' : 'plain', sim || replayOn || vlanFilter !== null)}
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
          className="enter bg-surface border border-line shadow-popover text-fg fixed z-40 flex max-h-96 w-52 flex-col gap-1 overflow-y-auto rounded-panel p-1"
        >
          {phone && viewParam !== 'topologi' && canEdit(role) && (
            <button type="button" role="menuitem" onPointerEnter={() => twinBridge.preload()} onFocus={() => twinBridge.preload()} onClick={() => { setOpen(false); twinBridge.enterEdit?.() }} className={itemCls(false)}>
              <PencilRuler aria-hidden="true" className="w-4 h-4 shrink-0" />
              <span className="flex-1">Edit peta</span>
            </button>
          )}
          {!phone && <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={viewParam === 'topologi'}
            onClick={toggleView}
            className={itemCls(viewParam === 'topologi' && 'accent', true)}
          >
            <Network aria-hidden="true" className="w-4 h-4 shrink-0" />
            <span className="flex-1">Tampilan Topologi</span>
            {viewParam === 'topologi' && <span className="text-caption">Aktif</span>}
          </button>}
          {viewParam !== 'topologi' && <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={replayOn}
            onClick={toggleReplay}
            className={itemCls(replayOn && 'accent')}
          >
            <History aria-hidden="true" className="w-4 h-4 shrink-0" />
            <span className="flex-1">Putar ulang</span>
            {replayOn && <span className="text-caption">Aktif</span>}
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
            {sim && <span className="text-caption">Aktif</span>}
          </button>
          {viewParam !== 'topologi' && (
            <button
              type="button"
              role="menuitem"
              onClick={onCopyView}
              className={itemCls(false)}
            >
              <Copy aria-hidden="true" className="w-4 h-4 shrink-0" />
              <span className="flex-1">Salin tautan tampilan</span>
            </button>
          )}
          {vlans.length > 0 && (
            <div role="group" aria-label="Filter VLAN" className="mt-1 flex flex-col gap-1 border-t border-line pt-1">
              <span className="flex items-center gap-2 px-3 py-1 text-caption text-fg-muted">
                <Tag aria-hidden="true" className="size-3 shrink-0" />
                Filter VLAN
              </span>
              <button
                type="button"
                role="menuitemradio"
                aria-checked={vlanFilter === null}
                onClick={() => pickVlan(null)}
                className={itemCls(vlanFilter === null && 'accent')}
              >
                <span className="flex-1 truncate">Semua VLAN</span>
                {vlanFilter === null && <Check aria-hidden="true" className="size-4 shrink-0" />}
              </button>
              {vlans.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={vlanFilter === v.vid}
                  onClick={() => pickVlan(v.vid)}
                  className={itemCls(vlanFilter === v.vid && 'accent')}
                >
                  <span className="flex-1 truncate tabular-nums">VLAN {v.vid}, {v.name}</span>
                  {vlanFilter === v.vid && <Check aria-hidden="true" className="size-4 shrink-0" />}
                </button>
              ))}
            </div>
          )}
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
    <div role="status" className={cn('nm-material', 'enter text-caption border rounded-card shadow-popover pointer-events-auto flex max-w-full flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3 text-fg')}>
      <span aria-hidden="true" className="w-2 h-2 shrink-0 rounded-pill bg-status-warn" />
      <span className="font-emphasis">Mode simulasi</span>
      {imp ? (
        <span className="tabular-nums">{simDevices.length} mati, {simLinks.length} kabel putus, <span className="font-emphasis">{imp.affected.length}</span> perangkat terdampak, {buildings} gedung, {imp.lostLinks.length} kabel hilang</span>
      ) : <span>Klik perangkat atau kabel untuk menganggapnya mati. Bukan insiden nyata.</span>}
      <span className="ml-auto flex gap-2">
        <Button label="Reset" size="sm" variant="secondary" isDisabled={!imp} onClick={resetSim} />
        <Button label="Keluar" size="sm" variant="secondary" onClick={exitSim} />
      </span>
    </div>
  )
}

// Pil di atas peta (mode lihat; saat mengedit diganti bilah atas editor): kapsul 32 px permukaan padat + garis rambut, tanpa bayangan
const MAP_PILL = 'flex h-8 max-w-full items-center gap-2 rounded-pill border border-line bg-surface px-3 text-caption text-fg'

// Breadcrumb lokasi: gedung > lantai aktif. Hanya label, tidak bisa diklik (gedung dipilih dari panel).
// Teks ringkas "N perangkat · N mati · N peringatan" (bagian nol tidak ditulis). Status dari data langsung, bukan teks tetap.
const summaryText = (total: number, down: number, warn: number) =>
  [`${total} perangkat`, down > 0 && `${down} mati`, warn > 0 && `${warn} peringatan`].filter(Boolean).join(', ')

// Ringkasan isi yang terlihat (lantai aktif atau kampus): satu teks abu dalam pil
function SummaryPill({ total, down, warn }: { total: number; down: number; warn: number }) {
  return (
    <div role="status" className={cn(MAP_PILL, 'pointer-events-none shrink-0 text-fg-muted tabular-nums')}>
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
  const here = b ? `${b.name.trim()}${floor ? `, ${floor.name.trim()}` : ''}` : 'Semua gedung'
  const pick = (bid: string, lv?: number) => { const ms = useMapStore.getState(); if (ms.buildingId !== bid) ms.setBuilding(bid); if (lv !== undefined) useMapStore.getState().setLevel(lv) }
  const items: MenuItem[] = [
    { id: 'all', label: 'Semua gedung', icon: <MapIcon aria-hidden="true" className="size-4 shrink-0" />, isSelected: !buildingId, onClick: () => pick('') },
    ...data.buildings.flatMap((x): MenuItem[] => [
      { type: 'label', label: x.name.trim() },
      ...[...x.floors].sort((p, q) => p.level - q.level).map((f): MenuItem => ({ id: `${x.id}:${f.level}`, label: `${x.name.trim()}, ${f.name.trim()}`, isSelected: x.id === buildingId && f.level === level, onClick: () => pick(x.id, f.level) })),
    ]),
  ]
  const tone = down > 0 ? 'down' : warn > 0 ? 'warn' : null
  return (
    <div role="group" aria-label="Lokasi dan lapisan peta" className="pointer-events-none absolute inset-x-4 top-3 z-6 flex min-w-0 items-center gap-2">
      <span className="pointer-events-auto inline-flex min-w-0">
        <DropdownMenu hasChevron button={{ size: 'md', variant: 'secondary', label: `Gedung dan lantai: ${here}`, icon: <Building2 aria-hidden="true" className="size-4 shrink-0 text-fg-subtle" />, children: here }} items={items} />
      </span>
      <span data-twin="panel-status" className="pointer-events-auto inline-flex shrink-0">
        <Button
          label={tone === 'down' ? `${down} mati` : tone === 'warn' ? `${warn} peringatan` : `${total} perangkat`}
          variant="secondary"
          size="md"
          className="text-fg-muted tabular-nums"
          tooltip="Buka panel"
          icon={tone ? <span aria-hidden="true" className={cn('size-2 shrink-0 rounded-full', tone === 'down' ? 'bg-status-danger-dot' : 'bg-status-warn-dot')} /> : undefined}
          onClick={onStatus}
        />
      </span>
      <span className="flex-1" />
      <span className="pointer-events-auto inline-flex shrink-0">
        <Popover label="Lapisan peta" placement="below" alignment="end" width={280} content={<div className="py-1">
          <LayerToggles />
          {/* Kredit wajib lisensi data peta: tombol "i" bawaan MapLibre disembunyikan di ponsel (index.css) */}
          <p className="mt-1 border-t border-line px-2 pt-2 text-caption text-fg-muted">Peta: OpenFreeMap, ©&nbsp;OpenMapTiles, ©&nbsp;<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="underline underline-offset-2">OpenStreetMap</a></p>
        </div>}>
          <span className="inline-flex"><IconButton label="Lapisan peta" variant="secondary" size="md" icon={<Layers aria-hidden="true" className="size-4 shrink-0" />} /></span>
        </Popover>
      </span>
    </div>
  )
}

// Kerangka muat Topologi: menyamai tata letak TopologyTree (desktop: panel kiri selebar panelWidth + kanvas diagram + chip;
// ponsel: segmen Peta|Topologi, bar alat, dan baris pohon berindentasi min-h-12).
function TopologyFallback({ mobile, panelWidth, panelHidden }: { mobile: boolean; panelWidth: number; panelHidden: boolean }) {
  if (mobile) {
    return (
      <div role="status" aria-label="Memuat diagram topologi…" className="absolute inset-0 z-5 flex flex-col bg-canvas">
        <div className="flex flex-none flex-col gap-3 px-4 pt-3 pb-2">
          <Skeleton width="100%" radius={4} className="h-ctl" />
          <div className="flex items-center gap-2">
            <Skeleton width={144} radius={4} className="h-ctl-sm" />
            <Skeleton radius={4} className="h-ctl-sm w-8 coarse:w-11" />
            <Skeleton width={112} radius={4} className="h-ctl-sm" />
          </div>
          <div className="flex items-center justify-between">
            <Skeleton width={88} height={16} radius={1} />
            <Skeleton width={80} height={16} radius={1} />
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-hidden border-t border-line">
          {(['pl-4', 'pl-10', 'pl-16', 'pl-10', 'pl-16', 'pl-10'] as const).map((pad, i) => (
            <div key={i} className={cn('flex min-h-12 items-center gap-3 py-1 pe-4', pad)}>
              <Skeleton width={36} height={36} radius={2} index={i} className="shrink-0" />
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <Skeleton width={i % 2 === 0 ? 112 : 96} height={16} radius={1} index={i} />
                <Skeleton width={80} height={12} radius={1} index={i} />
              </div>
            </div>
          ))}
        </div>
        <span className="sr-only">Memuat diagram topologi…</span>
      </div>
    )
  }
  return (
    <div role="status" aria-label="Memuat diagram topologi…" className="absolute inset-0 z-5 flex bg-canvas">
      {!panelHidden && (
        <div className="flex h-full shrink-0 flex-col border-r border-line bg-canvas" style={{ width: panelWidth }}>
          <PanelSkeleton label="Memuat panel topologi…" />
        </div>
      )}
      <div className="relative min-w-0 flex-1 bg-surface-subtle">
        <div className="pointer-events-none absolute start-4 top-4 flex items-center gap-2">
          {panelHidden && <Skeleton width={80} height={32} radius={4} />}
          <Skeleton width={132} height={32} radius={4} />
          <Skeleton width={196} height={32} radius={4} />
        </div>
        <div className="pointer-events-none absolute start-4 bottom-4">
          <Skeleton width={360} height={32} radius={4} />
        </div>
      </div>
      <span className="sr-only">Memuat diagram topologi…</span>
    </div>
  )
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
  const tablet = useMedia(TABLET_MQ)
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
  const [inspHidden, setInspHidden] = useState(false) // ] menyembunyikan kartu detail perangkat (mode lihat)
  const [edPropsHidden, setEdPropsHidden] = useState(false) // ] menyembunyikan kartu Properti kanan (mode edit)
  const edPanel = useEditRail((st) => st.right) // editor desktop: kolom kanan sedang berisi panel
  const edRooms = useEditor((s) => s.mode !== 'building')
  const edFocus = useEditor((s) => s.focus)
  const selectedId = useMapStore((s) => s.selectedId)
  const help = useEditor((s) => s.help)
  const { setHidden: setSideHidden, setSheet: setSideSheet } = side
  // Tampilkan kembali detail perangkat bila pengguna memilih perangkat baru saat inspektor sedang disembunyikan
  const prevSelectedIdRef = useRef<string | null>(selectedId)
  useEffect(() => {
    if (selectedId && selectedId !== prevSelectedIdRef.current) setInspHidden(false)
    prevSelectedIdRef.current = selectedId
  }, [selectedId])
  // Tablet 700..1023px: tutup sidebar otomatis saat panel detail perangkat terbuka agar peta tetap lega
  const tabletDetail = tablet && !editing && inspecting && !!selectedId
  const prevTabletDetailRef = useRef(false)
  useEffect(() => {
    if (tabletDetail && !prevTabletDetailRef.current) setSideHidden(true)
    prevTabletDetailRef.current = tabletDetail
  }, [tabletDetail, setSideHidden])
  // Bantuan editor tampil di panel samping: buka panel/sheet bila sedang tersembunyi
  useEffect(() => { if (!help) return; setSideHidden(false); setSideSheet((s) => (s === 'closed' ? 'half' : s)) }, [help, setSideHidden, setSideSheet])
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
    if (editing) {
      setEdPropsHidden(false)
      refocus('[data-editor-done] button', '[data-editor-done]')
    } else {
      // Masuk edit dari 'Semua gedung' memilih gedung pertama; Selesai mengembalikan ringkasan kampus, kecuali pengguna pindah gedung
      if (editAutoPick && useMapStore.getState().buildingId === editAutoPick) useMapStore.getState().setBuilding('')
      editAutoPick = null
      refocus(TWIN_FOCUS.edit, TWIN_FOCUS.search)
    }
  }, [editing])
  const live = useLiveDevices()
  const followId = useFollow((s) => s.id)
  const followed = usePeerList().find((p) => p.id === followId)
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
    const id = idle(() => { void loadTopology() }, { timeout: 2000 }) // peta yang sibuk tidak pernah idle
    return () => { (window.cancelIdleCallback ?? window.clearTimeout)(id) }
  }, [ready])
  // Tandai halaman Digital twin terpasang untuk restore lock editor
  useEffect(() => {
    useEditor.getState().setTwinMounted(true)
    return () => {
      useEditor.getState().setTwinMounted(false)
    }
  }, [])
  // tautan langsung ?view=topologi: anggap baru berubah dari 'peta' supaya store mengikuti URL, bukan URL ditimpa store
  const prevViewParamRef = useRef<'peta' | 'topologi'>(viewParam === 'topologi' ? 'peta' : viewParam)
  // Keluar dari halaman Digital twin: matikan mode edit, reset tampilan ke 'peta', bersihkan editAutoPick & mode follow
  useEffect(() => () => {
    if (useEditor.getState().editing) useEditor.getState().setEditing(false)
    editAutoPick = null
    follow(null)
    prevViewParamRef.current = 'peta'
    if (useMapStore.getState().view !== 'peta') useMapStore.getState().setView('peta')
  }, [])
  const prevEditingRef = useRef(editing)
  useEffect(() => {
    const justEnteredEdit = editing && !prevEditingRef.current
    prevEditingRef.current = editing
    const liveView = useMapStore.getState().view
    if (editing) {
      // Pengguna pindah ke menu Topologi (/digital-twin?view=topologi) saat sedang mengedit: keluar mode edit lalu tampilkan Topologi
      if (!justEnteredEdit && prevViewParamRef.current !== viewParam && viewParam === 'topologi') {
        prevViewParamRef.current = 'topologi'
        setEditing(false)
        if (liveView !== 'topologi') setView('topologi')
        return
      }
      prevViewParamRef.current = 'peta'
      if (liveView !== 'peta') setView('peta')
      if (viewParam !== 'peta') setViewParam('peta')
      return
    }
    if (prevViewParamRef.current !== viewParam) {
      prevViewParamRef.current = viewParam
      if (liveView !== viewParam) setView(viewParam)
    } else if (liveView !== viewParam) {
      prevViewParamRef.current = liveView
      setViewParam(liveView)
    }
  }, [editing, setEditing, setView, setViewParam, view, viewParam])
  const sim = useAnalysis((s) => s.sim)
  useEffect(() => { if (editing && useAnalysis.getState().sim) useAnalysis.getState().setSim(false) }, [editing])
  useEffect(() => () => { if (useAnalysis.getState().sim) useAnalysis.getState().setSim(false) }, [])
  const replay = useReplay((s) => s.on)
  const diffActive = useDiffStore((s) => !!s.active)
  const restoreLocked = useEditor((s) => s.locked) // terkunci = pemulihan tertunda; berubah bersamaan keluar mode edit, jadi tidak menambah render
  const prevModesRef = useRef({ replay, sim, diffActive })
  useEffect(() => {
    const prev = prevModesRef.current
    prevModesRef.current = { replay, sim, diffActive }
    if (diffActive && !prev.diffActive) {
      if (useReplay.getState().on) exitReplay()
      if (useAnalysis.getState().sim) useAnalysis.getState().setSim(false)
    } else if (replay && !prev.replay) {
      if (useDiffStore.getState().active) useDiffStore.getState().exit()
      if (useAnalysis.getState().sim) useAnalysis.getState().setSim(false)
    } else if (sim && !prev.sim) {
      if (useDiffStore.getState().active) useDiffStore.getState().exit()
      if (useReplay.getState().on) exitReplay()
    }
  }, [diffActive, replay, sim])
  useEffect(() => { if (editing || view === 'topologi') exitReplay() }, [editing, view])
  useEffect(() => exitReplay, [])
  useEffect(() => () => useDiffStore.getState().exit(), [])
  useEffect(() => {
    const id = requestAnimationFrame(refitMap)
    return () => cancelAnimationFrame(id)
  }, [side.hidden, side.sheet, editing])

  const { setHidden, setSheet } = side
  const closeSheet = () => { setSheet('closed'); refocus('[data-twin="panel-status"] button') }
  // Ponsel: kartu gedung dan lembar panel bergantian di dasar peta, tidak bertumpuk
  const campusSel = useMapStore((s) => s.campusSel)
  useEffect(() => { if (campusSel) setSheet('closed') }, [campusSel, setSheet])
  // Ponsel, lembar penuh: strip peta tinggal ~100 px. Kontrol peta disembunyikan; putar ulang / simulasi butuh peta, jadi lembar turun ke setengah.
  const sheetFull = mobile && !editing && side.sheet === 'full'
  useEffect(() => { if (sheetFull && (replay || sim)) setSheet('half') }, [sheetFull, replay, sim, setSheet])
  // Lebar area peta menentukan tata letak editor (container, bukan viewport)
  useEffect(() => {
    const el = mainRef.current
    if (!el) return
    // flushSync: tata letak editor (strip atau panel Lapisan) sudah benar sebelum frame pertama dilukis
    const ro = new ResizeObserver(([e]) => flushSync(() => setMainW(Math.round(e.contentRect.width))))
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
      if (shouldIgnoreTwinKey(e.target, e.key)) return
      const mod = e.ctrlKey || e.metaKey
      // Panel meluncur sebagai overlay di peta maupun topologi tanpa menggeser kanvas
      const toggleSide = () => setHidden((h) => !h)
      if (mod && !e.altKey && e.key === '\\') {
        e.preventDefault()
        toggleSide()
        return
      }
      if (!mod && !e.altKey && !e.shiftKey) {
        if (e.key === '[') { e.preventDefault(); toggleSide(); return }
        if (e.key === ']') { e.preventDefault(); (editing ? setEdPropsHidden : setInspHidden)((h) => !h); return }
      }
      if (!mod && !e.altKey && !editing) {
        if (e.key === 'Escape') {
          const st = useMapStore.getState()
          if (e.defaultPrevented) return
          if (document.querySelector('dialog[open], [role="dialog"], [role="alertdialog"]')) return
          if (st.view === 'topologi') {
            if (useAnalysis.getState().sim) {
              e.preventDefault()
              exitSim()
            }
            return
          }
          if (shouldPetaConsumeEscape(st.view, st.inspecting, st.selectedId)) {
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
          } else if (st.view === 'peta' && st.buildingId) {
            // Esc naik satu level: Gedung -> Kampus
            e.preventDefault()
            st.setBuilding('')
          } else if (st.view === 'peta' && st.campusSel) {
            e.preventDefault()
            st.setCampusSel(null)
          }
          return
        }
        if (e.key === '/') {
          e.preventDefault()
          setHidden(false)
          setSheet((s) => (s === 'closed' ? 'half' : s))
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
  // Kamera & state 3D dari query (?lat=&lng=&z=&p=&br=&3d=&m=&ex=&cov=&lnk=&tr=), divalidasi ketat; kompatibel URL lama
  // Data baru ada setelah mount; MapView hanya membaca kamera awal saat dipasang (sesudah data siap), jadi hitung ulang sekali saat data tiba.
  const hasData = !!data
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const camera = useMemo(() => initialCameraFrom(initialTwin, data?.buildings), [initialTwin, hasData])
  const lastNavSeqRef = useRef<number | null>(null)
  useEffect(() => {
    if (!ready) return
    if (lastNavSeqRef.current === navSeq) return
    lastNavSeqRef.current = navSeq
    const d = useDataStore.getState().data
    if (!d) return
    const q = new URLSearchParams(search)
    const node = q.get('node')
    const tv = decodeTwinView(search)
    applyTwinViewState(tv, node, d)
  }, [ready, search, navSeq])

  const enterEdit = () => {
    editAutoPick = !buildingId && data?.buildings[0] ? data.buildings[0].id : null
    if (editAutoPick) useMapStore.getState().setBuilding(editAutoPick)
    side.setHidden(false)
    side.setSheet((s) => (s === 'closed' ? 'half' : s))
    setEdPropsHidden(false)
    setEditing(true)
  }

  // Bilah atas (Edit peta) memanggil fungsi masuk edit halaman ini
  useEffect(() => {
    twinBridge.enterEdit = enterEdit
    twinBridge.preload = () => void loadEditor()
    return () => { twinBridge.enterEdit = null }
  })

  // H6: memuat dan gagal lewat DataState: ada alasan, batas tunggu mengikuti sinkron /collab, dan hitungan percobaan
  // (setelah 3 kali Coba lagi, tombol berganti Muat ulang halaman), bukan kembali ke kerangka tanpa akhir.
  if (!data) {
    return (
      <div className="relative flex h-full">
        {/* h1-bersyarat: cabang saling lepas (memuat, gedung kosong, editor ponsel, tampilan utama) */}
        <h1 className="sr-only">Digital twin jaringan kampus</h1>
        <DataState
          label="data peta"
          loading
          error={error}
          onRetry={retryData}
          timeoutMs={COLLAB_SYNC_CONNECTED_MS}
          className="m-auto w-full max-w-112 p-4"
          skeleton={
            viewParam === 'topologi' ? (
              <TopologyFallback mobile={mobile} panelWidth={side.width} panelHidden={side.hidden} />
            ) : (
              <>
                {!side.hidden && (
                  <div className="h-full shrink-0 border-r border-line bg-canvas phone:hidden" style={{ width: side.width }}>
                    <PanelSkeleton />
                  </div>
                )}
                <div className="relative flex-1 bg-map-ground" data-vt-map>
                  {/* Desktop: pil lokasi, ringkasan, petunjuk, dan legenda di posisi akhir */}
                  <div className="pointer-events-none absolute top-4 left-4 flex items-center gap-2 phone:hidden">
                    {side.hidden && <Skeleton width={80} height={32} radius={4} />}
                    <Skeleton width={132} height={32} radius={4} />
                    <Skeleton width={184} height={32} radius={4} />
                  </div>
                  <div className="pointer-events-none absolute bottom-4 left-4 flex flex-col items-start gap-2 phone:hidden">
                    <Skeleton width={280} height={32} radius={4} />
                    <Skeleton width={336} height={32} radius={4} />
                  </div>
                  {side.hidden && <span role="status" className="sr-only">Memuat peta…</span>}
                  {/* Ponsel: baris chip lokasi, status, dan lapisan (PhoneChips) di atas peta */}
                  <div role="status" aria-label="Memuat peta…" className="pointer-events-none absolute inset-x-4 top-3 hidden items-center gap-2 phone:flex">
                    <Skeleton width={144} radius={4} className="h-ctl" />
                    <Skeleton width={88} radius={4} className="h-ctl" />
                    <span className="flex-1" />
                    <Skeleton radius={4} className="h-ctl w-10 coarse:w-11" />
                    <span className="sr-only">Memuat peta…</span>
                  </div>
                </div>
              </>
            )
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
          description="Buat gedung pertama untuk melihat peta lantai, penempatan perangkat, dan status jaringan kampus secara langsung."
          actions={<Button label="Buat gedung" variant="primary" size="md" onClick={() => useDataStore.getState().addBuilding('Gedung 1', rectAround([110.43417, -7.05281], 40, 30))} />}
        />
      </div>
    )
  }

  const enterEditDevice = (deviceId: string) => {
    editAutoPick = null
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
    setEdPropsHidden(false)
    side.setHidden(false)
    side.setSheet((s) => (s === 'closed' ? 'half' : s))
  }

  const openDetailFromMap = () => {
    if (!tablet) side.setHidden(false)
    side.setSheet((s) => (s === 'closed' ? 'half' : s))
    setInspHidden(false)
    openInspector()
  }


  const selectedDevice = selectedId ? data.devices.features.find((f) => f.properties.id === selectedId)?.properties : undefined
  const viewInspector = !mobile && !editing && inspecting && !!selectedDevice && !inspHidden
  // Detail perangkat ada di kartu kanan (desktop); CTA di popup peta hanya bila kartu belum tampil
  const detailCta: 'always' | 'desktop' | 'mobile' | 'none' = !inspecting
    ? 'always'
    : mobile
      ? (side.hidden && side.sheet === 'closed' ? 'always' : side.hidden ? 'desktop' : side.sheet === 'closed' ? 'mobile' : 'none')
      : inspHidden ? 'always' : 'none'

  // Desktop: panel 288 px menempel di kiri peta (garis rambut kanan, permukaan padat). Ponsel: bottom sheet di bawah peta.
  const sideEl = (
    <Fragment key="side">
      <div
        inert={(mobile ? side.sheet === 'closed' : side.hidden) || undefined}
        className={cn(
          'flex flex-none flex-col',
          mobile ? cn('relative z-6 w-full max-w-full min-w-0 overflow-hidden border-t border-line bg-surface', side.sheet === 'closed' ? 'hidden' : 'enter pb-5') : 'absolute top-0 bottom-0 left-0 z-7 h-full border-r border-line bg-canvas text-fg',
          !mobile && side.hidden && 'invisible -translate-x-full',
        )}
        style={{
          '--side-w': `${side.width}px`,
          // ponsel: tinggi lembar dari state seret, pojok atas kartu 16 px; desktop: lebar dari grip
          ...(mobile ? { height: side.sheetHeightCss, maxHeight: 'var(--sheet-max, 85svh)', borderTopLeftRadius: 'var(--radius-card)', borderTopRightRadius: 'var(--radius-card)' } : { width: `${side.width}px`, transition: side.hidden ? glide(false, 'translate', 'visibility') : glide(true, 'translate') }),
        } as unknown as React.CSSProperties}
      >
        <div
          className="hidden phone:flex rule-b relative h-11 shrink-0 touch-none select-none flex-col items-center justify-center bg-surface px-4"
          onPointerDown={side.startSheetDrag}
        >
          <span aria-hidden="true" className="mx-auto h-1 w-9 rounded-full bg-line-strong phone:mt-2" />
          <span className="absolute top-0 right-2 inline-flex">
            <IconButton label={side.sheet === 'full' ? 'Kecilkan panel' : 'Perluas panel'} variant="ghost" size="md" icon={side.sheet === 'full' ? <ChevronDown aria-hidden="true" className="size-4 shrink-0" /> : <ChevronUp aria-hidden="true" className="size-4 shrink-0" />} onClick={side.cycleSheet} />
            <IconButton label="Tutup panel" variant="ghost" size="md" icon={<X aria-hidden="true" className="size-4 shrink-0" />} onClick={closeSheet} />
          </span>
        </div>
        <div className="flex min-h-0 flex-1 flex-col wide:overflow-hidden">
          {editing
            ? <Suspense fallback={<PanelSkeleton label="Memuat editor…" />}><EditorPanel mobile topHost={topHost} /></Suspense>
            : <DevicePanel buildings={data.buildings} devices={data.devices} data={data} onEnterEdit={enterEdit} onEditDevice={enterEditDevice} onPreloadEditor={() => void loadEditor()} externalDetail={!mobile} onClosePanel={() => { side.setHidden(true); refocus(TWIN_FOCUS.panelOpen) }} />}
        </div>
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Ubah lebar sidebar"
          aria-valuenow={side.width}
          aria-valuemin={SIDE_MIN}
          aria-valuemax={sideMax()}
          tabIndex={0}
          className="absolute top-0 bottom-0 -right-1 z-5 w-2 cursor-col-resize touch-none transition-colors duration-fast ease-out hover:bg-interactive/30 focus-visible:bg-interactive/40 focus-visible:outline-2 focus-visible:outline-interactive active:bg-interactive/40 phone:hidden"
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
  const padLeft = topo ? 0 : edDesk ? (edRooms && !side.hidden ? (narrow ? 68 : 288) : 0) : !mobile && !side.hidden ? side.width : 0
  const inspVisible = !mobile && !inspHidden && !editing && viewInspector
  // Editor desktop: rail kanan 40 px di right-4 (16..56 px), kartu Properti 336 px di right-17 (68..404 px)
  // Mode lihat desktop: rail kanan 40 px di right-4, kartu Detail perangkat 336 px di right-17 (sama seperti mode edit)
  // Padding peta tetap ketika memilih supaya kanvas tidak bergeser; Kontrol 3D melayang di kiri Properti / rail
  const edPad = edPropsHidden && !edPanel ? 68 : INSPECTOR_PAD
  const padRight = edDesk ? edPad : inspVisible ? INSPECTOR_PAD : !mobile && !topo ? 68 : 0
  const activeFloors = buildingId ? (data.buildings.find((b) => b.id === buildingId) ?? data.buildings[0]).floors : null
  const floorRail = !mobile && !topo && !sheetFull && activeFloors && (editing || activeFloors.length > 1)
    ? <FloorSwitcher inline floors={activeFloors} />
    : undefined
  const showFollow = !topo && followId !== null && !!followed
  const showBottomDock = showFollow || editing || (sim && !editing) || (replay && !editing) || ((diffActive || restoreLocked) && !editing)
  const dockLeft = topo
    ? (!mobile && !side.hidden ? side.width : 0)
    : edDesk && edFocus && !!buildingId && padLeft === 0
      ? 24
      : padLeft

  // Chip kiri ikut meluncur bersama panel. Lebar panel ada di `left`, buka/tutup di `translate`: seret lebar tetap seketika.
  const sideShift = side.hidden ? side.width : 0
  const besideSide: CSSProperties = { left: side.width + 16, translate: `${-sideShift}px`, transition: glide(!side.hidden, 'translate') }

  // Ponsel, level Kampus: kartu gedung menempati dasar peta; kolom kontrol menyingkir supaya tidak tertutup separuh
  const campusCard = mobile && !editing && !topo && !buildingId && !!campusSel && side.sheet === 'closed'

  const mainEl = (
    <div key="main" ref={mainRef} className="relative min-h-0 min-w-0 flex-1 overflow-hidden" data-vt-map>
      {!editing && <ConnectionStatus />}
      {/* Topologi menutupi peta: subtree peta inert supaya Tab tidak masuk ke kontrol yang tak terlihat */}
      <div inert={topo || undefined} className="contents">
      <MapView {...data} ctlHost={phoneCtl && !topo ? ctlHost : null} noPopup={inspVisible || (mobile && side.sheet !== 'closed')} mobileEdit={mobile && editing} padLeft={padLeft} padRight={padRight} besideSide={mobile ? undefined : besideSide} ctlInset={edDesk ? (edPanel ? 416 : 68) : undefined} floorRail={floorRail} chromeHidden={sheetFull || topo} detailCta={detailCta} onOpenDetail={openDetailFromMap} initialCamera={camera} initialTwin={initialTwin} onDeviceDetail={(id) => navigate(devicePath(id))} />
      </div>
      {mobile && !editing && !topo && !sheetFull && <PhoneChips data={data} total={inView.total} down={inView.down} warn={inView.warn} onStatus={() => { side.setHidden(false); setSheet((s) => (s === 'closed' ? 'half' : s)) }} />}
      {/* Lembar terbuka memendekkan peta: kolom kontrol tidak boleh naik menimpa pil atas (Kontrol 3D), jadi melipat ke kolom kiri */}
      {phoneCtl && !sheetFull && (
        <div ref={setCtlHost} role="group" aria-label="Kontrol peta" className={cn('absolute right-4 bottom-4 z-6 flex flex-col flex-wrap-reverse items-end gap-2', campusCard && 'hidden')} style={{ maxHeight: 'calc(100% - 11rem)' }}>
          {/* Topologi ponsel punya segmen Peta | Topologi sendiri (topo-light-390); menu aksi tetap untuk Simulasi */}
          {!topo && <ViewToggleBtn />}
          <MapActionsMenu phone />
        </div>
      )}
      {topo && (
        <div className="absolute top-0 bottom-0 right-0" style={{ left: padLeft }}>
          <Suspense fallback={<TopologyFallback mobile={mobile} panelWidth={side.width} panelHidden={side.hidden} />}>
            <Topology data={data} panelWidth={side.width} panelHidden={side.hidden} onClosePanel={() => { side.setHidden(true); refocus(TWIN_FOCUS.panelOpen) }} onOpenPanel={() => { side.setHidden(false); refocus(TWIN_FOCUS.panelClose) }} />
          </Suspense>
        </div>
      )}
      {edDesk && (
        <Suspense fallback={edRooms && !side.hidden && !narrow ? <div className="pointer-events-auto absolute top-0 bottom-0 left-0 z-6 flex w-72 flex-col border-r border-line bg-canvas"><PanelSkeleton label="Memuat editor…" /></div> : null}>
          <EditorPanel mobile={false} lapisanHidden={side.hidden} propsHidden={edPropsHidden} onPropsHiddenChange={setEdPropsHidden} narrow={narrow} />
        </Suspense>
      )}
      {showBottomDock && (
        <div
          ref={edDesk ? setDockEl : undefined}
          // Toast alarm kritis desktop (kanan bawah, 400 + 24) tidak boleh menutupi tombol dok (Keluar simulasi, Selesai putar ulang)
          // Editor desktop: rata kiri sejajar HintPill & sejajar garis dasar SnapBar (bottom-4); Hud di atas Toolbar supaya Toolbar tak melompat
          className={cn(
            'pointer-events-none absolute right-0 flex flex-col gap-2',
            edDesk ? 'bottom-4 items-start px-4' : 'bottom-3 items-center px-3',
            editing && mobile ? 'z-7' : 'z-6',
            !editing && 'phone:bottom-4 phone:pr-17 phone:pl-14',
            toastFloat && !mobile && !editing && 'pr-106',
          )}
          style={{ left: dockLeft, right: edDesk ? padRight : 0 }}
        >
          {showFollow && (
            <div className="enter text-body pointer-events-auto flex max-w-full flex-wrap items-center gap-3 rounded-card bg-action px-4 py-2 text-on-action shadow-popover">
              <Eye aria-hidden="true" className="w-4 h-4 shrink-0" />
              <span className="truncate inline-flex min-w-0 items-center gap-2">
                <span>Menonton</span>
                <span aria-hidden="true" className="w-2 h-2 shrink-0 rounded-pill" style={{ background: followed.user.color }} />
                <span className="truncate font-emphasis">{followed.user.name}</span>
              </span>
              <button
                type="button"
                className="inline-flex min-h-7 coarse:min-h-11 cursor-pointer items-center rounded-pill border border-on-action/35 px-3 text-caption font-emphasis text-on-action transition-colors duration-fast ease-out hover:bg-on-action/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive"
                style={BADGE_PAD}
                onClick={() => follow(null)}
              >
                Berhenti
              </button>
            </div>
          )}
          {editing && !mobile && <Suspense fallback={null}><Hud /><Toolbar side="bottom" /></Suspense>}
          {editing && mobile && edTab === null && <Suspense fallback={null}><SelectionBar /><Hud mobile /><Toolbar side="bottom" mobile /></Suspense>}
          {sim && !editing && <SimPanel data={data} />}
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
          {/* Kiri atas peta: tombol Panel (bila tersembunyi), breadcrumb lokasi, ringkasan, dan tombol pulihkan detail bila disembunyikan */}
          <div className="pointer-events-none absolute top-4 z-6 flex min-w-0 items-center gap-2" style={{ ...besideSide, right: (inspVisible ? padRight : 68) - sideShift }}>
            {side.hidden && <span data-twin="panel-open" className={cn('nm-map-tools', 'relative inline-flex pointer-events-auto')}><Button label="Panel" variant="secondary" size="sm" className="h-8 rounded-pill border border-line bg-surface" tooltip="Tampilkan panel (Ctrl+\)" icon={<PanelLeftOpen aria-hidden="true" className="w-4 h-4 shrink-0" />} onClick={() => { side.setHidden(false); refocus(TWIN_FOCUS.panelClose) }} /></span>}
            <TwinCrumbs data={data} />
            <SummaryPill total={inView.total} down={inView.down} warn={inView.warn} />
            {inspHidden && inspecting && selectedDevice && (
              <span data-twin="inspector-open" className="pointer-events-auto ml-auto inline-flex shrink-0">
                <Button
                  label="Detail perangkat"
                  variant="secondary"
                  size="sm"
                  className="h-8 rounded-pill border border-line bg-surface"
                  tooltip="Tampilkan detail perangkat (])"
                  onClick={() => setInspHidden(false)}
                />
              </span>
            )}
          </div>
          {/* Level Kampus: kartu status gedung yang dipilih satu klik (kanan atas) */}
          {!buildingId && (
            <div className="pointer-events-none absolute top-4 right-17 z-6 flex flex-col items-end">
              <CampusCardSlot data={data} variant="panel" />
            </div>
          )}
          {/* Legenda status (kiri bawah) selalu tampil; petunjuk interaksi disembunyikan saat dok bawah tampil */}
          <div className="pointer-events-none absolute bottom-4 z-5" style={besideSide}>
            <TwinLegendDock data={data} hint={!showBottomDock} />
          </div>
          {/* Kartu detail perangkat melayang 336 px di kiri rail kanan (sejajar dengan Properti di mode edit) */}
          <Slide open={viewInspector} from="right" className="pointer-events-none absolute top-4 right-17 bottom-4 z-6 flex w-84 flex-col">
            {selectedDevice && (
              <section aria-label="Detail perangkat" className="pointer-events-auto flex max-h-full min-h-0 flex-col overflow-hidden rounded-card border border-line bg-surface text-fg shadow-popover">
                <div className="min-h-0 flex-1 overflow-x-hidden overflow-y-auto">
                  <DeviceDetail device={selectedDevice} data={data} onBack={() => { const id = useMapStore.getState().selectedId; useMapStore.getState().select(null); if (id) refocus(TWIN_FOCUS.row(id), TWIN_FOCUS.search) }} onEdit={enterEditDevice} onPreloadEditor={() => void loadEditor()} />
                </div>
              </section>
            )}
          </Slide>
        </>
      )}
      {/* Ponsel mode lihat: rail lantai melayang di kiri (desktop memakai floorRail satu kolom dengan kontrol kamera) */}
      {mobile && !editing && !topo && !sheetFull && activeFloors && activeFloors.length > 1 && <FloorSwitcher floors={activeFloors} />}
      {/* Ponsel, level Kampus: kartu status gedung sebagai lembar bawah */}
      {campusCard && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-7">
          <div className="enter pointer-events-auto rounded-t-card border-t border-line bg-surface pt-4 shadow-popover empty:hidden">
            <CampusCardSlot data={data} variant="sheet" />
          </div>
        </div>
      )}
    </div>
  )

  // Editor ponsel: peta, lembar tab (bila terbuka), navbar bawah
  if (editing && mobile) return (
    <div className="relative flex h-full w-full min-w-0 flex-col overflow-hidden overscroll-none">
      <h1 className="sr-only">Digital twin jaringan kampus</h1>
      {/* Larik seperti di mode lihat: posisi dan key sama, jadi peta tidak dipasang ulang (kosong ~0,3 detik) saat masuk/keluar edit */}
      {[mainEl]}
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
