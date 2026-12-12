import { Fragment, Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { ChevronDown, ChevronUp, Eye, FlaskConical, History, MapPin, MoreHorizontal, PanelLeftOpen, PencilRuler } from '../icons'
import { useShallow } from 'zustand/react/shallow'
import { buildGraph, impactOf, useAnalysis } from '../analysis'
import { countStatus, useLiveDevices, useReplay } from '../live'
import { canEdit, follow, useFollow, useMe, usePeerList } from '../collab'
import DevicePanel from '../components/DevicePanel'
import TwinNav, { TwinNavToggle } from '../components/TwinNav'
import { useTwinNav } from '../components/twinNavStore'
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
import { cx, floating } from '../ui'
import { Button } from '@astryxdesign/core/Button'
import { IconButton } from '@astryxdesign/core/IconButton'
import { ToggleButton } from '@astryxdesign/core/ToggleButton'
import { ConnectionStatus } from '../components/ConnectionStatus'
import { DataState } from '../components/DataState'
import { PanelSkeleton } from '../components/Skeletons'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import type { Data } from '../dataStore'
import Shell from '../shell/Shell'
import { useEditRail } from '../shell/editRail'
import { usePhone } from '../shell/phone'
import MobileNav from '../components/editor/MobileNav'
import { useMobileEdit } from '../components/editor/mobileTab'
import { devicePath, navigate, useQueryState, useRoute } from '../router'
import { decodeTwinView, type TwinViewState } from '../twinView'

// Chunk topologi (React Flow) dimuat lebih awal: saat idle setelah data siap, dan saat kursor/jari menyentuh tab, jadi klik tidak menunggu unduhan
const loadTopology = () => import('../components/Topology')
const Topology = lazy(loadTopology)
// Alat edit (panel, toolbar, HUD) satu chunk terpisah: pengguna mode lihat tidak mengunduhnya. Dimuat saat kursor/jari menyentuh tombol Edit.
const loadEditor = () => Promise.all([import('../components/EditorPanel'), import('../components/Toolbar'), import('../components/Hud'), import('../components/editor/SelectionBar')])
const EditorPanel = lazy(() => loadEditor().then(([m]) => m))
const Toolbar = lazy(() => loadEditor().then(([, m]) => m))
const Hud = lazy(() => loadEditor().then(([, , m]) => m))
const SelectionBar = lazy(() => loadEditor().then(([, , , m]) => m))

const SIDE_MIN = 256, SIDE_DEFAULT = 312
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
    <span onPointerEnter={() => void loadTopology()} onFocus={() => void loadTopology()}>
      <SegmentedControl label="Tampilan" size="sm" value={view} isDisabled={!ready} disabledMessage={NOT_READY_TIP} onChange={(v) => onChange(v as 'peta' | 'topologi')}>
        <SegmentedControlItem value="peta" label="Peta" />
        <SegmentedControlItem value="topologi" label="Topologi" />
      </SegmentedControl>
    </span>
  )
}

// Tombol mode simulasi "bagaimana jika" di header, di samping Peta/Topologi. Disembunyikan saat mengedit.
function SimSwitch() {
  const sim = useAnalysis((s) => s.sim), setSim = useAnalysis((s) => s.setSim)
  const editing = useEditor((s) => s.editing)
  const ready = useMapReady()
  if (editing) return null
  return (
    <ToggleButton label="Simulasi" size="sm" isPressed={sim} isDisabled={!ready} tooltip={ready ? 'Klik perangkat atau kabel untuk menganggapnya mati; tidak mengubah data peta' : NOT_READY_TIP} icon={<FlaskConical aria-hidden="true" className="size-4 shrink-0" />} onPressedChange={() => { if (!sim) exitReplay(); setSim(!sim) }} />
  )
}

// Tombol alat "Pin isu" di header mode lihat (khusus editor/admin). Disembunyikan saat mengedit.
function PinSwitch() {
  const placing = usePinUi((s) => s.placing), togglePlacing = usePinUi((s) => s.togglePlacing)
  const editing = useEditor((s) => s.editing)
  const role = useMe((s) => s.role)
  const ready = useMapReady()
  if (editing || !canEdit(role)) return null
  return (
    <ToggleButton label="Pin isu" size="sm" isPressed={placing} isDisabled={!ready} tooltip={ready ? 'Klik titik di peta 2D/3D untuk menaruh pin isu bersama' : NOT_READY_TIP} icon={<MapPin aria-hidden="true" className="size-4 shrink-0" />} onPressedChange={() => { if (!placing) { exitReplay(); useAnalysis.getState().setSim(false) } togglePlacing() }} />
  )
}

// Tombol mode "Putar ulang" di header: slider waktu status historis (components/ReplayBar). Disembunyikan saat mengedit.
const exitReplay = () => useReplay.setState({ on: false, t: null, devices: {} })
function ReplaySwitch() {
  const on = useReplay((s) => s.on)
  const editing = useEditor((s) => s.editing)
  const ready = useMapReady()
  if (editing) return null
  return (
    <ToggleButton label="Putar ulang" size="sm" isPressed={on} isDisabled={!ready} tooltip={ready ? 'Lihat status perangkat pada waktu lampau' : NOT_READY_TIP} icon={<History aria-hidden="true" className="size-4 shrink-0" />} onPressedChange={() => { if (on) exitReplay(); else { useAnalysis.getState().setSim(false); useReplay.setState({ on: true }) } }} />
  )
}

// Menu overflow mobile (< lg): pindahkan Putar ulang & Simulasi (dan ganti tampilan di < sm) ke popover agar header 390px lega tanpa scroll horizontal.
function MapActionsMenu() {
  const [open, setOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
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
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false)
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
        aria-label={sim || replayOn || placing ? 'Aksi peta lainnya (aktif)' : 'Aksi peta lainnya'}
        aria-describedby={ready ? undefined : 'twin-not-ready'}
        title={ready ? 'Aksi peta lainnya' : NOT_READY_TIP}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={!ready}
        onClick={() => setOpen((v) => !v)}
        className={cx(
          'inline-flex size-8 shrink-0 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 items-center justify-center rounded-ctl border transition-[background-color,border-color,color] duration-(--motion-dur-fast) ease-(--motion-ease-out) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2 pointer-coarse:size-11',
          sim || replayOn || placing
            ? 'border-(--color-accent) bg-(--color-surface-accent) text-(--color-accent)'
            : 'border-(--color-border) bg-(--color-bg) text-(--color-fg) hover:bg-(--color-surface)',
        )}
      >
        <MoreHorizontal aria-hidden="true" className="size-4 shrink-0" />
      </button>
      {!ready && <span id="twin-not-ready" className="sr-only">{NOT_READY_TIP}</span>}
      {open && (
        <div
          ref={menuRef}
          role="menu"
          aria-label="Aksi peta lainnya"
          onKeyDown={onMenuKey}
          className="glass enter absolute top-full right-0 z-40 mt-2 flex w-48 flex-col gap-0.5 rounded-card p-1"
        >
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={viewParam === 'topologi'}
            onClick={toggleView}
            className={cx(
              'flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-ctl px-3 py-2 text-left text-body transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2 pointer-coarse:min-h-11 sm:hidden',
              viewParam === 'topologi' ? 'bg-(--color-surface-accent) font-title text-(--color-accent)' : 'text-(--color-fg) hover:bg-(--color-surface)',
            )}
          >
            <span className="flex-1">Tampilan Topologi</span>
            {viewParam === 'topologi' && <span className="text-micro">Aktif</span>}
          </button>
          {canEdit(role) && (
            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={placing}
              onClick={togglePin}
              className={cx(
                'flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-ctl px-3 py-2 text-left text-body transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2 pointer-coarse:min-h-11',
                placing ? 'bg-(--color-surface-warning) font-title text-(--color-warning)' : 'text-(--color-fg) hover:bg-(--color-surface)',
              )}
            >
              <MapPin aria-hidden="true" className="size-4 shrink-0" />
              <span className="flex-1">Pin isu</span>
              {placing && <span className="text-micro">Aktif</span>}
            </button>
          )}
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={replayOn}
            onClick={toggleReplay}
            className={cx(
              'flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-ctl px-3 py-2 text-left text-body transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2 pointer-coarse:min-h-11',
              replayOn ? 'bg-(--color-surface-accent) font-title text-(--color-accent)' : 'text-(--color-fg) hover:bg-(--color-surface)',
            )}
          >
            <History aria-hidden="true" className="size-4 shrink-0" />
            <span className="flex-1">Putar ulang</span>
            {replayOn && <span className="text-micro">Aktif</span>}
          </button>
          <button
            type="button"
            role="menuitemcheckbox"
            aria-checked={sim}
            onClick={toggleSim}
            className={cx(
              'flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-ctl px-3 py-2 text-left text-body transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2 pointer-coarse:min-h-11',
              sim ? 'bg-(--color-surface-warning) font-title text-(--color-warning)' : 'text-(--color-fg) hover:bg-(--color-surface)',
            )}
          >
            <FlaskConical aria-hidden="true" className="size-4 shrink-0" />
            <span className="flex-1">Simulasi</span>
            {sim && <span className="text-micro">Aktif</span>}
          </button>
        </div>
      )}
    </div>
  )
}

// Hasil simulasi: sorotan dampak + panel kecil di dock status bawah. State hanya di useAnalysis (lokal), bukan dokumen Yjs.
function SimPanel({ data }: { data: Data }) {
  const { simDevices, simLinks, resetSim, setSim, setHl } = useAnalysis(useShallow((s) => ({ simDevices: s.simDevices, simLinks: s.simLinks, resetSim: s.resetSim, setSim: s.setSim, setHl: s.set })))
  const g = useMemo(() => buildGraph(data.devices, data.links), [data.devices, data.links])
  const imp = useMemo(() => (simDevices.length || simLinks.length ? impactOf(g, data.devices, simDevices, simLinks) : null), [g, data.devices, simDevices, simLinks])
  useEffect(() => { setHl(imp ? { kind: 'impact', devices: [...simDevices, ...imp.affected], links: imp.lostLinks } : null) }, [imp, simDevices, setHl])
  const buildings = useMemo(() => {
    if (!imp) return 0
    const b = new Map(data.devices.features.map((f) => [f.properties.id, f.properties.building]))
    return new Set([...simDevices, ...imp.affected].map((id) => b.get(id))).size
  }, [imp, simDevices, data.devices])
  return (
    <div role="status" className={cx(floating, 'enter pointer-events-auto flex max-w-full flex-wrap items-center gap-x-3 gap-y-2 border-(--color-warning)/45 px-3 py-2 text-caption text-(--color-fg)')}>
      <span className="font-title text-(--color-warning)">Mode simulasi</span>
      {imp ? (
        <span className="tabular-nums">{simDevices.length} mati, {simLinks.length} kabel putus, <span className="font-title">{imp.affected.length}</span> perangkat terdampak, {buildings} gedung, {imp.lostLinks.length} kabel hilang</span>
      ) : <span>Klik perangkat atau kabel untuk menganggapnya mati. Bukan insiden nyata.</span>}
      <span className="ml-auto flex gap-2">
        <Button label="Reset" size="sm" variant="secondary" isDisabled={!imp} onClick={resetSim} />
        <Button label="Keluar" size="sm" variant="secondary" onClick={() => setSim(false)} />
      </span>
    </div>
  )
}

// Pil judul tipis di atas peta: gedung + lantai aktif, hint Ctrl K (mode lihat; saat mengedit diganti bilah atas editor)
function TitlePill({ name, floor }: { name: string; floor?: string }) {
  return (
    <div className="map-float pointer-events-auto flex max-w-full items-center gap-3 p-1.5 pl-4 text-caption">
      <span className="min-w-16 truncate font-title text-(--color-fg)">{name}{floor ? <span className="font-body text-(--color-muted)"> · {floor}</span> : null}</span>
      <kbd className="hidden rounded-chip bg-(--color-surface-2) px-1.5 py-0.5 font-mono text-micro text-(--color-muted) min-[900px]:inline" title="Cari dan buka perintah">Ctrl K</kbd>
    </div>
  )
}

// Kamera & state 3D dari query (?lat=&lng=&z=&p=&br=&3d=&m=&ex=&cov=&lnk=&tr=), divalidasi ketat; kompatibel URL lama
function cameraFrom(v: Partial<TwinViewState>) {
  return v.center ? { center: v.center, zoom: v.zoom, pitch: v.pitch, bearing: v.bearing } : undefined
}

export default function DigitalTwin() {
  return (
    <Shell
      crumbs={[{ label: 'NetTwin Kampus', href: '/' }, { label: 'Digital twin' }]}
      actions={<><TwinNavSwitch /><PinSwitch /><ReplaySwitch /><SimSwitch /><ViewSwitch /></>}
      mobileActions={<><span className="hidden sm:inline-flex"><ViewSwitch /></span><MapActionsMenu /></>}
      bleed
    >
      <TwinBody />
    </Shell>
  )
}

// Tombol panel gedung di aksi halaman desktop; disembunyikan saat mengedit (editor punya panel sendiri)
function TwinNavSwitch() {
  const editing = useEditor((s) => s.editing)
  if (editing) return null
  return <TwinNavToggle />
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
  const phone = usePhone()
  const twinNavHidden = useTwinNav((s) => s.hidden)
  const [topHost, setTopHost] = useState<HTMLElement | null>(null) // ponsel: slot bilah atas editor
  const [mainW, setMainW] = useState(1440)
  const mainRef = useRef<HTMLDivElement>(null)
  const [inspHidden, setInspHidden] = useState(false) // ] menyembunyikan kartu inspektor kanan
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
  const diffActive = useDiffStore((s) => !!s.active)
  const restoreLocked = useEditor((s) => s.locked) // terkunci = pemulihan tertunda; berubah bersamaan keluar mode edit, jadi tidak menambah render
  useEffect(() => { if (editing) { exitReplay(); usePinUi.getState().setPlacing(false) } }, [editing])
  useEffect(() => exitReplay, [])
  useEffect(() => () => useDiffStore.getState().exit(), [])
  useEffect(() => {
    const id = requestAnimationFrame(refitMap)
    return () => cancelAnimationFrame(id)
  }, [side.hidden, side.sheet, editing])

  const { setHidden, setSheet } = side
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
          if (st.inspecting || st.selectedId) {
            e.preventDefault()
            st.select(null)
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
      <div className="flex h-full">
        <h1 className="sr-only">Digital twin jaringan kampus</h1>
        <DataState
          label="data peta"
          loading
          error={error}
          onRetry={retryData}
          className="m-auto w-full max-w-md p-4"
          skeleton={
            <>
              <div className="w-80 border-r border-(--color-border) bg-(--color-bg) max-[700px]:hidden"><PanelSkeleton /></div>
              <div className="flex-1 bg-(--color-surface)" />
            </>
          }
        />
      </div>
    )
  }
  // Semua gedung terhapus (mis. dua orang menghapus bersamaan): beri satu gedung kosong supaya peta tetap bisa dipakai
  if (!data.buildings.length) {
    return (
      <div className="flex items-center gap-2 p-4 text-body text-(--color-muted)">
        <h1 className="sr-only">Digital twin jaringan kampus</h1>
        <span>Belum ada gedung.</span>
        <Button label="Buat gedung" variant="primary" onClick={() => useDataStore.getState().addBuilding('Gedung 1', rectAround([110.43417, -7.05281], 40, 30))} />
      </div>
    )
  }

  const enterEdit = () => {
    if (!buildingId) useMapStore.getState().setBuilding(data.buildings[0].id)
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
        className={cx('relative z-6 flex flex-none flex-col max-[700px]:bg-(--color-bg) max-[700px]:h-(--sheet-h) max-[700px]:w-full max-[700px]:max-w-full max-[700px]:min-w-0 max-[700px]:overflow-hidden max-[700px]:border-t max-[700px]:border-(--color-border) min-[701px]:absolute min-[701px]:inset-y-3 min-[701px]:left-3 min-[701px]:w-(--side-w) min-[701px]:map-float', side.hidden && 'min-[701px]:hidden')}
        style={{ '--side-w': `${side.width}px`, '--sheet-h': side.sheetHeightCss } as React.CSSProperties}
      >
        <div
          className={cx('hidden touch-none flex-col bg-(--color-bg) px-4 select-none max-[700px]:flex', side.sheet === 'peek' ? 'h-14 justify-center gap-1' : 'h-7 items-center justify-center rule-b')}
          onPointerDown={side.startSheetDrag}
        >
          <span className="mx-auto h-1 w-10 rounded-full bg-(--color-border-strong)" />
          {side.sheet === 'peek' && (
            <div className="flex w-full items-center gap-2 text-caption">
              <span className="min-w-0 flex-1 truncate font-title text-(--color-fg)">{peekLabel}</span>
              {downCount > 0 && <span className="shrink-0 rounded-full bg-(--color-error-fill) px-1.5 py-0.5 text-micro font-figure text-(--color-on-fill) tabular-nums">{downCount} Mati</span>}
              {!editing && canEdit(role) && (
                <IconButton label="Edit peta" variant="secondary" size="sm" icon={<PencilRuler aria-hidden="true" className="size-4 shrink-0" />} onPointerDown={(e) => e.stopPropagation()} onPointerEnter={() => void loadEditor()} onClick={enterEdit} />
              )}
              <IconButton label="Perluas panel" variant="ghost" size="sm" icon={<ChevronUp aria-hidden="true" className="size-4 shrink-0" />} onPointerDown={(e) => e.stopPropagation()} onClick={side.cycleSheet} />
            </div>
          )}
          {side.sheet !== 'peek' && (
            <button
              type="button"
              className="sr-only focus:not-sr-only focus:flex focus:size-6 focus:items-center focus:justify-center focus:rounded-chip focus:bg-(--color-surface) focus-visible:outline-2 focus-visible:outline-(--color-accent)"
              aria-label="Ubah tinggi panel"
              onClick={side.cycleSheet}
            >
              {side.sheet === 'full' ? <ChevronDown aria-hidden="true" className="size-4 shrink-0" /> : <ChevronUp aria-hidden="true" className="size-4" />}
            </button>
          )}
        </div>
        <div className={cx('flex min-h-0 flex-1 flex-col min-[701px]:overflow-hidden min-[701px]:rounded-card', side.sheet === 'peek' && 'max-[700px]:hidden')}>
          {editing
            ? <Suspense fallback={<PanelSkeleton label="Memuat editor…" />}><EditorPanel mobile topHost={topHost} /></Suspense>
            : <DevicePanel buildings={data.buildings} devices={data.devices} data={data} onCollapse={() => side.setHidden(true)} onEnterEdit={enterEdit} onEditDevice={enterEditDevice} onPreloadEditor={() => void loadEditor()} externalDetail={!mobile} />}
        </div>
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Ubah lebar sidebar"
          aria-valuenow={side.width}
          aria-valuemin={SIDE_MIN}
          aria-valuemax={sideMax()}
          tabIndex={0}
          className="absolute inset-y-0 -right-1 z-5 w-2 cursor-col-resize touch-none transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) hover:bg-(--color-accent)/30 focus-visible:bg-(--color-accent)/40 focus-visible:outline-2 focus-visible:outline-(--color-accent) active:bg-(--color-accent)/40 max-[700px]:hidden"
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
  const narrow = mainW - 288 - 320 < 700
  const padLeft = edDesk ? (edRooms && !side.hidden ? (narrow ? 68 : 288) : 0) : !mobile && !side.hidden ? side.width + 12 : 0
  const inspVisible = !mobile && !inspHidden && !editing && viewInspector
  // Editor desktop: rail lantai (44) di kiri kolom Properti (atau di tepi bila Properti disembunyikan) + jarak 12
  const edRailRight = inspHidden && !help ? 12 : 320
  const padRight = edDesk ? (buildingId ? edRailRight + 56 : edRailRight - 12) : inspVisible ? 396 : 0 // kartu inspektor 320 + jarak 12 + pil lantai 64
  const showFollow = followId !== null && !!followed
  const showBottomDock = showFollow || editing || (sim && !editing) || (replay && !editing) || ((diffActive || restoreLocked) && !editing)

  const mainEl = (
    <div key="main" ref={mainRef} className="relative min-h-0 min-w-0 flex-1 overflow-hidden" style={{ viewTransitionName: 'netmap-map' }}>
      {!editing && <ConnectionStatus />}
      <MapView {...data} mobileEdit={mobile && editing} padLeft={padLeft} padRight={padRight} ctlInset={edDesk && buildingId ? edRailRight + 5 : undefined} detailCta={detailCta} onOpenDetail={openDetailFromMap} initialCamera={camera} initialTwin={initialTwin} onDeviceDetail={(id) => navigate(devicePath(id))} />
      {view === 'topologi' && !editing && (
        <div className="absolute inset-y-0 right-0 z-5" style={{ left: padLeft }}>
          <Suspense fallback={<div className="absolute inset-0 bg-(--color-bg) p-6 pt-16"><PanelSkeleton label="Memuat diagram topologi…" /></div>}>
            <Topology data={data} />
          </Suspense>
        </div>
      )}
      {edDesk && <Suspense fallback={null}><EditorPanel mobile={false} lapisanHidden={side.hidden} propsHidden={inspHidden} narrow={narrow} /></Suspense>}
      {side.hidden && !mobile && !editing && (
        <span className="inline-flex absolute top-3 left-3 z-6 shadow-float"><Button label="Panel" variant="secondary" size="md" tooltip="Tampilkan panel (Ctrl+\)" icon={<PanelLeftOpen aria-hidden="true" className="size-4 shrink-0" />} onClick={() => side.setHidden(false)}><span>Panel</span>{downCount > 0 && <span className="rounded-full bg-(--color-error-fill) px-1.5 py-0.5 text-micro font-figure text-(--color-on-fill) tabular-nums">{downCount} Mati</span>}</Button></span>
      )}
      {showBottomDock && (
        <div
          ref={edDesk ? setDockEl : undefined}
          className={cx('pointer-events-none absolute bottom-3 flex flex-col items-center gap-2 px-3 right-0', !editing && 'max-[700px]:bottom-8', editing && mobile ? 'z-7 [@media(max-height:500px)]:pr-19' : 'z-6')}
          style={{ left: padLeft, right: edDesk ? padRight : 0 }}
        >
          {showFollow && (
            <div className="on-ink enter pointer-events-auto flex max-w-full flex-wrap items-center gap-3 rounded-card bg-(--color-ink) px-4 py-2 text-body text-(--color-on-ink) shadow-float">
              <Eye aria-hidden="true" className="size-4 shrink-0" />
              <span className="inline-flex min-w-0 items-center gap-2 truncate">
                <span>Menonton</span>
                <span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: followed.user.color }} />
                <span className="truncate font-title text-(--color-on-ink)">{followed.user.name}</span>
              </span>
              <button
                type="button"
                className="inline-flex min-h-7 cursor-pointer items-center rounded-ctl border border-(--color-on-ink)/35 px-3 py-0.5 text-caption font-title text-(--color-on-ink) transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) hover:bg-(--color-on-ink)/15 focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2 pointer-coarse:min-h-11"
                onClick={() => follow(null)}
              >
                Berhenti
              </button>
            </div>
          )}
          {editing && !mobile && <Suspense fallback={null}><Toolbar side="bottom" /><Hud /></Suspense>}
          {editing && mobile && edTab === null && <Suspense fallback={null}><SelectionBar /><Hud mobile /><Toolbar side="bottom" mobile /></Suspense>}
          {sim && !editing && <SimPanel data={data} />}
          {replay && !editing && <ReplayBar />}
          {/* DiffBar memilih sendiri kapan tampil (banding aktif / pemulihan tertunda) supaya halaman ini tidak render ulang */}
          {!editing && <DiffBar data={data} />}
        </div>
      )}
      {mobile && editing && (
        // ponsel miring + lembar terbuka: bilah atas memendek ke kiri panel kanan supaya Selesai tetap terlihat
        <div className={cx('pointer-events-none absolute inset-x-3 top-3 z-6 flex flex-col gap-2', edTab !== null && '[@media(max-height:500px)]:right-[calc(min(380px,55vw)+12px)]')}>
          <div ref={setTopHost} className="pointer-events-auto" />
        </div>
      )}
      {!mobile && !editing && (
        <>
          <div className="pointer-events-none absolute top-3 z-6 flex justify-center px-3" style={{ left: padLeft, right: inspVisible ? padRight : 64 }}>
            <TitlePill name={activeBuilding?.name ?? 'Semua gedung'} floor={activeFloor?.name.trim()} />
          </div>
          <div className={cx('pointer-events-none absolute top-3 right-16 bottom-36 z-6 flex w-80 flex-col', inspHidden && 'hidden')}>
            {viewInspector && selectedDevice && (
              <section aria-label="Detail perangkat" className="map-float pointer-events-auto flex max-h-full min-h-0 flex-col overflow-hidden">
                <div className="scroll-fade-y min-h-0 flex-1 overflow-x-hidden overflow-y-auto p-4">
                  <DeviceDetail device={selectedDevice} data={data} onBack={() => useMapStore.getState().select(null)} onEdit={enterEditDevice} onPreloadEditor={() => void loadEditor()} />
                </div>
              </section>
            )}
          </div>
        </>
      )}
      {buildingId && (!mobile || !editing || edTab === null) && <FloorSwitcher floors={(data.buildings.find((b) => b.id === buildingId) ?? data.buildings[0]).floors} right={edDesk ? edRailRight : undefined} mobileEdit={mobile && editing} />}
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
  // Desktop (lg ke atas, mode lihat): panel gedung opsi C di kiri; panel perangkat dan peta di wadah sendiri supaya panel melayang tidak menimpanya
  const twinNav = !phone && !mobile && !editing && !twinNavHidden
  return (
    <div className="relative flex h-full w-full min-w-0 overflow-hidden max-[700px]:flex-col">
      <h1 className="sr-only">Digital twin jaringan kampus</h1>
      {mobile ? [mainEl, sideEl] : (
        <>
          {twinNav && <TwinNav data={data} />}
          {/* Wadah tetap ada (juga saat mengedit dan saat panel gedung ditutup), jadi peta tidak dipasang ulang ketika panel dibuka atau ditutup */}
          <div className="relative flex min-w-0 flex-1 overflow-hidden">{editing ? mainEl : [sideEl, mainEl]}</div>
        </>
      )}
    </div>
  )
}
