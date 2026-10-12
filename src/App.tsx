import { Suspense, lazy, useEffect, useState } from 'react'
import { startLive } from './live'
import { follow, useFollow, usePeers } from './collab'
import DevicePanel from './components/DevicePanel'
import EditorPanel from './components/EditorPanel'
import FloorSwitcher from './components/FloorSwitcher'
import Hud from './components/Hud'
import MapView from './components/MapView'
import Toolbar from './components/Toolbar'
import { useDataStore } from './dataStore'
import { useEditor } from './editorStore'
import { useMapStore } from './store'
import { rectAround } from './geo'

// Chunk topologi (React Flow) dimuat lebih awal: saat idle setelah data siap, dan saat kursor/jari menyentuh tab, jadi klik tidak menunggu unduhan
const loadTopology = () => import('./components/Topology')
const Topology = lazy(loadTopology)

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

export default function App() {
  const { data, load } = useDataStore()
  const { editing, setEditing } = useEditor()
  const buildingId = useMapStore((s) => s.buildingId)
  const { view, setView } = useMapStore()
  const side = useSidebar()
  const followId = useFollow((s) => s.id)
  const followed = usePeers((s) => s.peers.find((p) => p.id === followId))
  useEffect(() => { load(); startLive() }, [load])
  const ready = !!data
  useEffect(() => {
    if (!ready) return
    const idle = window.requestIdleCallback ?? ((f: () => void) => window.setTimeout(f, 800))
    const id = idle(() => { void loadTopology() })
    return () => { (window.cancelIdleCallback ?? window.clearTimeout)(id) }
  }, [ready])
  useEffect(() => { if (editing && view !== 'peta') setView('peta') }, [editing, view, setView])
  if (!data) return <p style={{ padding: 16 }}>Memuat data...</p>
  // Semua gedung terhapus (mis. dua orang menghapus bersamaan): beri satu gedung kosong supaya peta tetap bisa dipakai
  if (!data.buildings.length) return <p style={{ padding: 16 }}>Belum ada gedung. <button onClick={() => useDataStore.getState().addBuilding('Gedung 1', rectAround([110.43417, -7.05281], 40, 30))}>Buat gedung</button></p>
  return (
    <div className="app">
      <div className={`side${side.hidden ? ' hidden' : ''}`} style={{ '--side-w': `${side.width}px` } as React.CSSProperties}>
        {editing ? <EditorPanel /> : <DevicePanel buildings={data.buildings} devices={data.devices} data={data} />}
        <button className="side-close" title="Sembunyikan sidebar" aria-label="Sembunyikan sidebar" onClick={() => side.setHidden(true)}>«</button>
        <div className="side-grip" title="Seret: ubah lebar. Klik dua kali: lebar awal" onPointerDown={side.startDrag} onDoubleClick={side.reset} />
      </div>
      <main>
        {side.hidden && <button className="side-open" title="Tampilkan sidebar" aria-label="Tampilkan sidebar" onClick={() => side.setHidden(false)}>»</button>}
        <MapView {...data} />
        {view === 'topologi' && !editing && <Suspense fallback={<p style={{ padding: 16 }}>Memuat diagram...</p>}><Topology data={data} /></Suspense>}
        {!editing && <div className="view-tabs"><button className={view === 'peta' ? 'on' : ''} onClick={() => setView('peta')}>Peta</button><button className={view === 'topologi' ? 'on' : ''} onPointerEnter={() => void loadTopology()} onFocus={() => void loadTopology()} onClick={() => setView('topologi')}>Topologi</button></div>}
        {followId !== null && followed && <div className="follow-bar">👁 Menonton <b style={{ color: followed.user.color }}>{followed.user.name}</b> <button onClick={() => follow(null)}>Berhenti</button></div>}
        {editing && <Toolbar />}
        {editing && <Hud />}
        {buildingId && <FloorSwitcher floors={(data.buildings.find((b) => b.id === buildingId) ?? data.buildings[0]).floors} />}
        {!editing && <a href="/logout" style={{ position: 'absolute', left: 12, bottom: 12, padding: '4px 10px', border: '1px solid #bbb', borderRadius: 8, background: '#fff', color: '#212529', fontSize: 13, textDecoration: 'none', zIndex: 7 }}>Keluar</a>}
        {!editing && <button className="edit-btn" onClick={() => { if (!buildingId) useMapStore.getState().setBuilding(data.buildings[0].id); setEditing(true) }}>✎ Edit peta</button>}
      </main>
    </div>
  )
}
