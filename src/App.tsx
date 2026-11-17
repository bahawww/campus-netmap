import { Suspense, lazy, useEffect, useState } from 'react'
import { startLive } from './live'
import { canEdit, follow, useFollow, useMe, usePeerList } from './collab'
import DevicePanel from './components/DevicePanel'
import FloorSwitcher from './components/FloorSwitcher'
import MapView from './components/MapView'
import { useDataStore } from './dataStore'
import { useEditor } from './editorStore'
import { useMapStore } from './store'
import { rectAround } from './geo'
import { btn, cx, floating, mapBtn } from './ui'

// Chunk topologi (React Flow) dimuat lebih awal: saat idle setelah data siap, dan saat kursor/jari menyentuh tab, jadi klik tidak menunggu unduhan
const loadTopology = () => import('./components/Topology')
const Topology = lazy(loadTopology)
// Dashboard monitoring (NMS): chunk sendiri, dimuat saat tab dibuka
const loadMonitoring = () => import('./components/Monitoring')
const Monitoring = lazy(loadMonitoring)
// Alat edit (panel, toolbar, HUD) satu chunk terpisah: pengguna mode lihat tidak mengunduhnya. Dimuat saat kursor/jari menyentuh tombol Edit.
const loadEditor = () => Promise.all([import('./components/EditorPanel'), import('./components/Toolbar'), import('./components/Hud')])
const EditorPanel = lazy(() => loadEditor().then(([m]) => m))
const Toolbar = lazy(() => loadEditor().then(([, m]) => m))
const Hud = lazy(() => loadEditor().then(([, , m]) => m))

const SIDE_MIN = 240, SIDE_DEFAULT = 300
const sideMax = () => Math.max(SIDE_MIN, Math.floor(window.innerWidth * 0.7))
const lsGet = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const lsSet = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* abaikan */ } }
// Peta (MapLibre) perlu tahu kontainernya berubah ukuran
const refitMap = () => window.dispatchEvent(new Event('resize'))

// Sidebar: lebar bisa diseret (grip di tepi kanan), bisa disembunyikan; keduanya diingat di localStorage
function useSidebar() {
  const [width, setWidth] = useState(() => Math.min(sideMax(), Math.max(SIDE_MIN, Number(lsGet('side.w')) || SIDE_DEFAULT)))
  const [hidden, setHidden] = useState(() => lsGet('side.hidden') === '1')
  useEffect(() => { lsSet('side.w', String(width)) }, [width])
  useEffect(() => { lsSet('side.hidden', hidden ? '1' : '0'); refitMap() }, [hidden])
  const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault()
    const el = e.currentTarget
    el.setPointerCapture(e.pointerId)
    const x0 = e.clientX, w0 = width
    const move = (ev: PointerEvent) => { setWidth(Math.round(Math.min(sideMax(), Math.max(SIDE_MIN, w0 + ev.clientX - x0)))); refitMap() }
    const up = () => { el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); refitMap() }
    el.addEventListener('pointermove', move); el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up)
  }
  return { width, hidden, setHidden, startDrag, reset: () => setWidth(SIDE_DEFAULT) }
}

const tab = (on: boolean) => cx('cursor-pointer rounded-lg px-4 py-1.5 text-sm font-semibold transition-colors', on ? 'bg-primary-600 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100')

export default function App() {
  const { data, load } = useDataStore()
  const editing = useEditor((s) => s.editing), setEditing = useEditor((s) => s.setEditing)
  const buildingId = useMapStore((s) => s.buildingId)
  const { view, setView } = useMapStore()
  const side = useSidebar()
  const followId = useFollow((s) => s.id)
  const role = useMe((s) => s.role), myName = useMe((s) => s.name)
  const followed = usePeerList().find((p) => p.id === followId)
  useEffect(() => { load(); startLive() }, [load])
  const ready = !!data
  useEffect(() => {
    if (!ready) return
    const idle = window.requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 800))
    const id = idle(() => { void loadTopology() })
    return () => { (window.cancelIdleCallback ?? window.clearTimeout)(id) }
  }, [ready])
  useEffect(() => { if (editing && view !== 'peta') setView('peta') }, [editing, view, setView])
  // Tautan langsung ke perangkat (/d/<id>, mis. dari label QR): buka gedung/lantainya dan pilih perangkatnya
  useEffect(() => {
    if (!ready) return
    const m = /^\/d\/([^/]+)$/.exec(location.pathname)
    if (!m) return
    const p = useDataStore.getState().data?.devices.features.find((f) => f.properties.id === decodeURIComponent(m[1]))?.properties
    history.replaceState(null, '', '/')
    if (p) useMapStore.getState().select(p.id, p.level, p.building)
  }, [ready])
  if (!data) return <p className="p-4 text-sm text-slate-500">Memuat data...</p>
  // Semua gedung terhapus (mis. dua orang menghapus bersamaan): beri satu gedung kosong supaya peta tetap bisa dipakai
  if (!data.buildings.length) return <p className="flex items-center gap-2 p-4 text-sm text-slate-600">Belum ada gedung. <button className={btn('primary')} onClick={() => useDataStore.getState().addBuilding('Gedung 1', rectAround([110.43417, -7.05281], 40, 30))}>Buat gedung</button></p>
  return (
    <div className="flex h-full max-[700px]:flex-col-reverse">
      <div className={cx('relative z-4 h-full w-(--side-w) flex-none max-[700px]:h-2/5 max-[700px]:w-full', side.hidden && 'hidden')} style={{ '--side-w': `${side.width}px` } as React.CSSProperties}>
        {editing ? <Suspense fallback={<p className="p-4 text-sm text-slate-500">Memuat editor...</p>}><EditorPanel /></Suspense> : <DevicePanel buildings={data.buildings} devices={data.devices} data={data} />}
        <button className={cx(mapBtn, 'absolute top-2.5 right-2.5 z-6 size-7 rounded-lg text-sm shadow-sm')} title="Sembunyikan sidebar" aria-label="Sembunyikan sidebar" onClick={() => side.setHidden(true)}>«</button>
        <div className="absolute inset-y-0 -right-1 z-5 w-2 cursor-col-resize touch-none transition-colors hover:bg-primary-500/30 active:bg-primary-500/40 max-[700px]:hidden" title="Seret: ubah lebar. Klik dua kali: lebar awal" onPointerDown={side.startDrag} onDoubleClick={side.reset} />
      </div>
      <main className="relative flex-1">
        {side.hidden && <button className={cx(mapBtn, 'absolute top-16 left-3 z-6 size-8 rounded-lg text-sm')} title="Tampilkan sidebar" aria-label="Tampilkan sidebar" onClick={() => side.setHidden(false)}>»</button>}
        <MapView {...data} />
        {view === 'monitoring' && !editing && <Suspense fallback={<p className="absolute inset-0 z-5 bg-slate-50 p-4 pt-16 text-sm text-slate-500">Memuat dashboard...</p>}><Monitoring data={data} /></Suspense>}
        {view === 'topologi' && !editing && <Suspense fallback={<p className="absolute inset-0 z-5 bg-white p-4 text-sm text-slate-500">Memuat diagram...</p>}><Topology data={data} /></Suspense>}
        {!editing && <div className={cx(floating, 'absolute top-3 left-1/2 z-8 flex -translate-x-1/2 gap-1 p-1')}><button className={tab(view === 'peta')} onClick={() => setView('peta')}>Peta</button><button className={tab(view === 'topologi')} onPointerEnter={() => void loadTopology()} onFocus={() => void loadTopology()} onClick={() => setView('topologi')}>Topologi</button><button className={tab(view === 'monitoring')} onPointerEnter={() => void loadMonitoring()} onFocus={() => void loadMonitoring()} onClick={() => setView('monitoring')}>Monitoring</button></div>}
        {followId !== null && followed && <div className="absolute bottom-18 left-1/2 z-6 flex -translate-x-1/2 items-center gap-2.5 rounded-full bg-slate-900/90 px-4 py-1.5 text-[13px] text-slate-100 shadow-lg backdrop-blur">👁 Menonton <b style={{ color: followed.user.color }}>{followed.user.name}</b> <button className="cursor-pointer rounded-full border border-slate-500 px-2.5 py-0.5 text-xs hover:bg-white/10" onClick={() => follow(null)}>Berhenti</button></div>}
        {editing && <Suspense fallback={null}><Toolbar /><Hud /></Suspense>}
        {buildingId && <FloorSwitcher floors={(data.buildings.find((b) => b.id === buildingId) ?? data.buildings[0]).floors} />}
        {!editing && view !== 'monitoring' && <div className="absolute bottom-3 left-3 z-7 flex gap-1.5">
          {view === 'peta' && <a href="/account" className={cx(mapBtn, 'px-3 py-1.5 text-[13px] font-medium')} title="Akun & kata sandi">{myName}</a>}
          {view === 'peta' && role === 'admin' && <a href="/admin" className={cx(mapBtn, 'px-3 py-1.5 text-[13px] font-medium')}>Pengguna</a>}
          <a href="/logout" className={cx(mapBtn, 'px-3 py-1.5 text-[13px] font-medium')}>Keluar</a>
        </div>}
        {!editing && canEdit(role) && <button className={cx(mapBtn, 'absolute top-3 left-3 z-3 gap-1.5 px-3.5 py-2 text-sm font-semibold')} onPointerEnter={() => void loadEditor()} onFocus={() => void loadEditor()} onClick={() => { if (!buildingId) useMapStore.getState().setBuilding(data.buildings[0].id); setEditing(true) }}>✎ Edit peta</button>}
      </main>
    </div>
  )
}
