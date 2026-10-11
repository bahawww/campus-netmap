import { useEffect } from 'react'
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

export default function App() {
  const { data, load } = useDataStore()
  const { editing, setEditing } = useEditor()
  const buildingId = useMapStore((s) => s.buildingId)
  useEffect(() => { load() }, [load])
  if (!data) return <p style={{ padding: 16 }}>Memuat data...</p>
  // Semua gedung terhapus (mis. dua orang menghapus bersamaan): beri satu gedung kosong supaya peta tetap bisa dipakai
  if (!data.buildings.length) return <p style={{ padding: 16 }}>Belum ada gedung. <button onClick={() => useDataStore.getState().addBuilding('Gedung 1', rectAround([110.43417, -7.05281], 40, 30))}>Buat gedung</button></p>
  return (
    <div className="app">
      {editing ? <EditorPanel /> : <DevicePanel buildings={data.buildings} devices={data.devices} />}
      <main>
        <MapView {...data} />
        {editing && <Toolbar />}
        {editing && <Hud />}
        {buildingId && <FloorSwitcher floors={(data.buildings.find((b) => b.id === buildingId) ?? data.buildings[0]).floors} />}
        {!editing && <a href="/logout" style={{ position: 'absolute', left: 12, bottom: 12, padding: '4px 10px', border: '1px solid #bbb', borderRadius: 8, background: '#fff', color: '#212529', fontSize: 13, textDecoration: 'none', zIndex: 1 }}>Keluar</a>}
        {!editing && <button className="edit-btn" onClick={() => { if (!buildingId) useMapStore.getState().setBuilding(data.buildings[0].id); setEditing(true) }}>✎ Edit peta</button>}
      </main>
    </div>
  )
}
