import DevicePanel from './components/DevicePanel'
import FloorSwitcher from './components/FloorSwitcher'
import MapView from './components/MapView'
import { useData } from './useData'

export default function App() {
  const data = useData()
  if (!data) return <p style={{ padding: 16 }}>Memuat data...</p>
  return (
    <div className="app">
      <DevicePanel building={data.building} devices={data.devices} />
      <main>
        <MapView {...data} />
        <FloorSwitcher floors={data.building.floors} />
      </main>
    </div>
  )
}
