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

export default function App() {
  const { data, load } = useDataStore()
  const { editing, setEditing } = useEditor()
  const buildingId = useMapStore((s) => s.buildingId)
  useEffect(() => { load() }, [load])
  if (!data) return <p style={{ padding: 16 }}>Memuat data...</p>
  return (
    <div className="app">
      {editing ? <EditorPanel /> : <DevicePanel buildings={data.buildings} devices={data.devices} />}
      <main>
        <MapView {...data} />
        {editing && <Toolbar />}
        {editing && <Hud />}
        {buildingId && <FloorSwitcher floors={(data.buildings.find((b) => b.id === buildingId) ?? data.buildings[0]).floors} />}
        {!editing && <button className="edit-btn" onClick={() => { if (!buildingId) useMapStore.getState().setBuilding(data.buildings[0].id); setEditing(true) }}>✎ Edit peta</button>}
      </main>
    </div>
  )
}
