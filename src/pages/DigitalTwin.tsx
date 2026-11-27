import { Fragment, Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronDown, ChevronUp, PencilRuler } from 'lucide-react'
import { useShallow } from 'zustand/react/shallow'
import { effStatus, useLiveDevices } from '../live'
import { canEdit, follow, useFollow, useMe, usePeerList } from '../collab'
import DevicePanel from '../components/DevicePanel'
import FloorSwitcher from '../components/FloorSwitcher'
import MapView from '../components/MapView'
import SidebarRail from '../components/SidebarRail'
import { useDataStore } from '../dataStore'
import { useEditor } from '../editorStore'
import { useMapStore, type SideTab } from '../store'
import { rectAround } from '../geo'
import { btn, cx, floating } from '../ui'
import { Toaster } from '../components/ui/Toast'
import { ConfirmHost } from '../components/ui/ConfirmDialog'
import { ConnectionStatus } from '../components/ui/ConnectionStatus'
import { ErrorState } from '../components/ui/ErrorState'
import { MonitoringSkeleton, PanelSkeleton } from '../components/ui/Skeleton'
import Shell from '../shell/Shell'
import { devicePath, navigate, useRoute } from '../router'

// Chunk topologi (React Flow) dimuat lebih awal: saat idle setelah data siap, dan saat kursor/jari menyentuh tab, jadi klik tidak menunggu unduhan
const loadTopology = () => import('../components/Topology')
const Topology = lazy(loadTopology)
// Dashboard monitoring (NMS): chunk sendiri, dimuat saat tab dibuka
const loadMonitoring = () => import('../components/Monitoring')
const Monitoring = lazy(loadMonitoring)
// Alat edit (panel, toolbar, HUD) satu chunk terpisah: pengguna mode lihat tidak mengunduhnya. Dimuat saat kursor/jari menyentuh tombol Edit.
const loadEditor = () => Promise.all([import('../components/EditorPanel'), import('../components/Toolbar'), import('../components/Hud')])
const EditorPanel = lazy(() => loadEditor().then(([m]) => m))
const Toolbar = lazy(() => loadEditor().then(([, m]) => m))
const Hud = lazy(() => loadEditor().then(([, , m]) => m))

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
  const [sheet, setSheet] = useState<SheetSnap>('half')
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
function useMobile() {
  const [m, setM] = useState(() => window.matchMedia('(max-width: 700px)').matches)
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 700px)')
    const on = () => setM(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return m
}

const tab = (on: boolean) => cx('cursor-pointer rounded-lg px-4 py-1.5 text-sm font-semibold transition-colors', on ? 'bg-primary-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100')

// Kamera dari query (?lat=&lng=&z=), divalidasi; tidak lengkap = kamera bawaan gedung
export function cameraFrom(search: string) {
  const q = new URLSearchParams(search)
  const lat = Number(q.get('lat')), lng = Number(q.get('lng')), z = Number(q.get('z'))
  return q.get('lat') && q.get('lng') && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180
    ? { center: [lng, lat] as [number, number], zoom: Number.isFinite(z) && q.get('z') ? Math.min(22, Math.max(1, z)) : undefined }
    : undefined
}

export default function DigitalTwin() {
  return (
    <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Digital twin' }]} bleed>
      <TwinBody />
    </Shell>
  )
}

function TwinBody() {
  const data = useDataStore((s) => s.data), load = useDataStore((s) => s.load), error = useDataStore((s) => s.error)
  const mobile = useMobile()
  const editing = useEditor((s) => s.editing), setEditing = useEditor((s) => s.setEditing)
  const buildingId = useMapStore((s) => s.buildingId)
  const level = useMapStore((s) => s.level)
  const inspecting = useMapStore((s) => s.inspecting)
  const { view, setView, setSideTab, focusSearch, openInspector } = useMapStore(useShallow((s) => ({ view: s.view, setView: s.setView, setSideTab: s.setSideTab, focusSearch: s.focusSearch, openInspector: s.openInspector })))
  const side = useSidebar()
  const live = useLiveDevices()
  const followId = useFollow((s) => s.id)
  const role = useMe((s) => s.role)
  const followed = usePeerList().find((p) => p.id === followId)
  const hideForView = !editing && view === 'monitoring'
  const downCount = useMemo(() => data ? data.devices.features.filter((f) => effStatus(f.properties, live) === 'down').length : 0, [data, live])

  const ready = !!data
  useEffect(() => {
    if (!ready) return
    const idle = window.requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 800))
    const id = idle(() => { void loadTopology() })
    return () => { (window.cancelIdleCallback ?? window.clearTimeout)(id) }
  }, [ready])
  useEffect(() => { if (editing && view !== 'peta') setView('peta') }, [editing, view, setView])
  useEffect(() => {
    const id = requestAnimationFrame(refitMap)
    return () => cancelAnimationFrame(id)
  }, [hideForView, side.hidden, side.sheet, editing])

  const { setHidden, setSheet } = side

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement || (t instanceof HTMLElement && t.isContentEditable)) return
      if (hideForView) return
      const mod = e.ctrlKey || e.metaKey
      if (mod && !e.altKey && e.key === '\\') {
        e.preventDefault()
        setHidden((h) => !h)
        return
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
        if (e.key === '[') {
          e.preventDefault()
          setHidden((h) => !h)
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
  }, [editing, hideForView, focusSearch, setHidden, setSheet])

  // Dibuka dari panel peta dashboard (atau tautan yang dibagikan): /digital-twin?b=..&floor=..&node=..&lat=..&lng=..&z=..
  // Gedung, lantai, dan perangkat terpilih diterapkan sekali saat data siap; kamera dibaca MapView lewat initialCamera.
  const search = useRoute((s) => s.search)
  const [camera] = useState(() => cameraFrom(search))
  useEffect(() => {
    if (!ready) return
    const q = new URLSearchParams(search)
    const ms = useMapStore.getState()
    const node = q.get('node'), b = q.get('b'), floor = q.get('floor')
    const p = node ? useDataStore.getState().data?.devices.features.find((f) => f.properties.id === node)?.properties : undefined
    if (p) ms.select(p.id, p.level, p.building)
    else {
      if (b && b !== ms.buildingId && data?.buildings.some((x) => x.id === b)) ms.setBuilding(b)
      if (floor !== null && Number.isFinite(Number(floor)) && useMapStore.getState().buildingId) useMapStore.getState().setLevel(Number(floor))
    }
  }, [ready]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!data && error) return <div className="flex h-full items-center justify-center p-4"><ErrorState className="w-full max-w-md" title="Gagal memuat data peta" description={error} retryLabel="Coba lagi" onRetry={() => void load()} /></div>
  if (!data) return <div className="flex h-full"><div className="w-80 border-r border-slate-200 bg-white max-[700px]:hidden"><PanelSkeleton /></div><div className="flex-1 bg-slate-50" /></div>
  // Semua gedung terhapus (mis. dua orang menghapus bersamaan): beri satu gedung kosong supaya peta tetap bisa dipakai
  if (!data.buildings.length) return <p className="flex items-center gap-2 p-4 text-sm text-slate-600">Belum ada gedung. <button className={btn('primary')} onClick={() => useDataStore.getState().addBuilding('Gedung 1', rectAround([110.43417, -7.05281], 40, 30))}>Buat gedung</button></p>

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
    const ed = useEditor.getState()
    ed.setMode('rooms')
    ed.setTool('select')
    ed.select([deviceId])
    side.setHidden(false)
    side.setSheet((s) => (s === 'peek' ? 'half' : s))
    setEditing(true)
  }

  const openDetailFromMap = () => {
    side.setHidden(false)
    side.setSheet((s) => (s === 'peek' ? 'half' : s))
    openInspector()
  }

  const detailCta: 'always' | 'desktop' | 'mobile' | 'none' = !inspecting
    ? 'always'
    : side.hidden && side.sheet === 'peek'
      ? 'always'
      : side.hidden
        ? 'desktop'
        : side.sheet === 'peek'
          ? 'mobile'
          : 'none'

  const openRailTab = (t: SideTab) => {
    setSideTab(t)
    side.setHidden(false)
  }

  const openRailSearch = () => {
    side.setHidden(false)
    focusSearch()
  }

  const activeBuilding = buildingId ? data.buildings.find((b) => b.id === buildingId) : undefined
  const activeFloor = activeBuilding?.floors.find((f) => f.level === level)
  const peekLabel = editing
    ? `Editor peta · ${activeBuilding?.name ?? data.buildings[0].name}`
    : activeBuilding
      ? `${activeBuilding.name}${activeFloor ? ` · ${activeFloor.name.trim()}` : ''}`
      : 'Semua gedung'

  const sideEl = hideForView ? null : (
      <Fragment key="side">
          {side.hidden && (
            <SidebarRail
              devices={data.devices}
              editing={editing}
              onExpand={() => side.setHidden(false)}
              onOpenTab={openRailTab}
              onFocusSearch={openRailSearch}
              onEnterEdit={enterEdit}
              onPreloadEditor={() => void loadEditor()}
            />
          )}
          <div
            className={cx('relative z-4 flex h-full w-(--side-w) flex-none flex-col bg-white max-[700px]:h-(--sheet-h) max-[700px]:w-full max-[700px]:border-t max-[700px]:border-slate-200', side.hidden && 'min-[701px]:hidden')}
            style={{ '--side-w': `${side.width}px`, '--sheet-h': side.sheetHeightCss } as React.CSSProperties}
          >
            <div
              className={cx('hidden touch-none flex-col bg-white px-3.5 select-none max-[700px]:flex', side.sheet === 'peek' ? 'h-14 justify-center gap-1' : 'h-7 items-center justify-center border-b border-slate-100')}
              onPointerDown={side.startSheetDrag}
            >
              <span className="mx-auto h-1 w-10 rounded-full bg-slate-300" />
              {side.sheet === 'peek' && (
                <div className="flex w-full items-center gap-2 text-xs">
                  <span className="min-w-0 flex-1 truncate font-semibold text-slate-800">{peekLabel}</span>
                  {downCount > 0 && <span className="shrink-0 rounded-full bg-red-600 px-1.5 py-0.5 text-[11px] font-bold text-white tabular-nums">{downCount} DOWN</span>}
                  {!editing && canEdit(role) && (
                    <button
                      type="button"
                      className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                      title="Edit peta"
                      aria-label="Edit peta"
                      onPointerDown={(e) => e.stopPropagation()}
                      onPointerEnter={() => void loadEditor()}
                      onClick={enterEdit}
                    >
                      <PencilRuler className="size-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    className="flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
                    title="Perluas panel"
                    aria-label="Perluas panel"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={side.cycleSheet}
                  >
                    <ChevronUp className="size-4" />
                  </button>
                </div>
              )}
              {side.sheet !== 'peek' && (
                <button
                  type="button"
                  className="sr-only focus:not-sr-only focus:flex focus:size-6 focus:items-center focus:justify-center focus:rounded-md focus:bg-slate-100 focus-visible:outline-2 focus-visible:outline-primary-500"
                  aria-label="Ubah tinggi panel"
                  onClick={side.cycleSheet}
                >
                  {side.sheet === 'full' ? <ChevronDown className="size-4" /> : <ChevronUp className="size-4" />}
                </button>
              )}
            </div>
            <div className={cx('flex min-h-0 flex-1 flex-col', side.sheet === 'peek' && 'max-[700px]:hidden')}>
              {editing
                ? <Suspense fallback={<PanelSkeleton label="Memuat editor…" />}><EditorPanel onCollapse={() => side.setHidden(true)} /></Suspense>
                : <DevicePanel buildings={data.buildings} devices={data.devices} data={data} onCollapse={() => side.setHidden(true)} onEnterEdit={enterEdit} onEditDevice={enterEditDevice} onPreloadEditor={() => void loadEditor()} />}
            </div>
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Ubah lebar sidebar"
              aria-valuenow={side.width}
              aria-valuemin={SIDE_MIN}
              aria-valuemax={sideMax()}
              tabIndex={0}
              className="absolute inset-y-0 -right-1 z-5 w-2 cursor-col-resize touch-none transition-colors hover:bg-primary-500/30 focus-visible:bg-primary-500/40 focus-visible:outline-2 focus-visible:outline-primary-500 active:bg-primary-500/40 max-[700px]:hidden"
              title="Seret atau tekan panah kiri/kanan: ubah lebar. Klik dua kali: lebar awal"
              onPointerDown={side.startDrag}
              onDoubleClick={side.reset}
              onKeyDown={(e) => { if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') { e.preventDefault(); side.resizeBy(e.key === 'ArrowLeft' ? -16 : 16) } }}
            />
          </div>
        </Fragment>
  )
  const mainEl = (
      <main key="main" className="relative min-w-0 flex-1" style={{ viewTransitionName: 'netmap-map' }}>
        <ConnectionStatus />
        <MapView {...data} detailCta={detailCta} onOpenDetail={openDetailFromMap} initialCamera={camera} onDeviceDetail={(id) => navigate(devicePath(id))} />
        {view === 'monitoring' && !editing && <Suspense fallback={<div className="absolute inset-0 z-5 bg-dash-bg"><MonitoringSkeleton /></div>}><Monitoring data={data} /></Suspense>}
        {view === 'topologi' && !editing && <Suspense fallback={<div className="absolute inset-0 z-5 bg-white p-6 pt-16"><PanelSkeleton label="Memuat diagram topologi…" /></div>}><Topology data={data} /></Suspense>}
        {!editing && (
          <nav aria-label="Tampilan utama" className={cx(floating, 'absolute top-3 z-8 flex gap-1 p-1 max-[640px]:left-3 min-[641px]:left-1/2 min-[641px]:-translate-x-1/2')}>
            <button type="button" aria-current={view === 'peta' ? 'page' : undefined} className={tab(view === 'peta')} onClick={() => setView('peta')}>Peta</button>
            <button type="button" aria-current={view === 'topologi' ? 'page' : undefined} className={tab(view === 'topologi')} onPointerEnter={() => void loadTopology()} onFocus={() => void loadTopology()} onClick={() => setView('topologi')}>Topologi</button>
            <button type="button" aria-current={view === 'monitoring' ? 'page' : undefined} className={tab(view === 'monitoring')} onPointerEnter={() => void loadMonitoring()} onFocus={() => void loadMonitoring()} onClick={() => setView('monitoring')}>Monitoring</button>
          </nav>
        )}
        {followId !== null && followed && <div className="absolute bottom-18 left-1/2 z-6 flex -translate-x-1/2 items-center gap-2.5 on-ink rounded-full bg-ink/90 px-4 py-1.5 text-[13px] text-slate-100 shadow-lg backdrop-blur">👁 Menonton <b style={{ color: followed.user.color }}>{followed.user.name}</b> <button className="cursor-pointer rounded-full border border-slate-500 px-2.5 py-0.5 text-xs hover:bg-white/10" onClick={() => follow(null)}>Berhenti</button></div>}
        {editing && <Suspense fallback={null}><Toolbar /><Hud /></Suspense>}
        {buildingId && <FloorSwitcher floors={(data.buildings.find((b) => b.id === buildingId) ?? data.buildings[0]).floors} />}
      </main>
  )

  return (
    <div className="flex h-full max-[700px]:flex-col">
      {mobile ? [mainEl, sideEl] : [sideEl, mainEl]}
      <ConfirmHost />
      <Toaster />
    </div>
  )
}
