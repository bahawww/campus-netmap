import type { Data } from '../dataStore'
import { effStatus, useLiveDevices } from '../live'
import { useMapStore } from '../store'
import Insights from './Insights'
import type { Building, DeviceType, Devices } from '../types'

const LABEL: Record<DeviceType, string> = { router: 'Router', switch: 'Switch', ap: 'Access Point', server: 'Server' }

export default function DevicePanel({ buildings, devices, data }: { buildings: Building[]; devices: Devices; data: Data }) {
  const live = useLiveDevices()
  const isDown = (d: { id: string; status: 'up' | 'down'; sim?: boolean }) => effStatus(d, live) === 'down'
  const { level, buildingId, types, query, selectedId, toggleType, setQuery, select, setBuilding, showLinks, showLabels, toggleView } = useMapStore()
  const building = buildings.find((b) => b.id === buildingId) ?? buildings[0]
  const overview = !buildingId
  const q = query.toLowerCase()
  const list = devices.features
    .map((f) => f.properties)
    .filter((d) => types[d.type] && (q ? `${d.name} ${d.ip} ${d.room}`.toLowerCase().includes(q) : d.building === building.id && d.level === level))
  const floorName = (d: { building: string; level: number }) => {
    const b = buildings.find((x) => x.id === d.building)
    return `${buildings.length > 1 ? `${b?.name} · ` : ''}${b?.floors.find((f) => f.level === d.level)?.name ?? d.level}`
  }

  return (
    <aside className="panel">
      <select className="bsel" value={buildingId} onChange={(e) => setBuilding(e.target.value)}>
        <option value="">Semua gedung (ringkasan)</option>
        {buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
      </select>
      <input placeholder="Cari nama, IP, ruang..." value={query} onChange={(e) => setQuery(e.target.value)} />
      <div className="types">
        {(Object.keys(LABEL) as DeviceType[]).map((t) => (
          <label key={t} className={`chip ${t}`}>
            <input type="checkbox" checked={types[t]} onChange={() => toggleType(t)} /> {LABEL[t]}
          </label>
        ))}
      </div>
      <div className="types">
        <label className="chip"><input type="checkbox" checked={showLinks} onChange={() => toggleView('showLinks')} /> Kabel</label>
        <label className="chip"><input type="checkbox" checked={showLabels} onChange={() => toggleView('showLabels')} /> Label</label>
      </div>
      {overview && !q ? (
        <>
          <p className="hint">Ringkasan: {buildings.length} gedung · {devices.features.length} perangkat{devices.features.some((f) => isDown(f.properties)) ? ` · ${devices.features.filter((f) => isDown(f.properties)).length} DOWN` : ''}. Zoom dekat untuk melihat isi lantai dasar semua gedung; pilih gedung di daftar atau klik gedung di peta untuk masuk.</p>
          <ul>
            {buildings.map((b) => {
              const ds = devices.features.filter((f) => f.properties.building === b.id)
              const down = ds.filter((f) => isDown(f.properties)).length
              return (
                <li key={b.id} onClick={() => setBuilding(b.id)}>
                  <b>{b.name}</b>
                  <small>{b.floors.length} lantai · {ds.length} perangkat{down ? ` · ${down} DOWN` : ''}</small>
                </li>
              )
            })}
          </ul>
        </>
      ) : (
      <>
      <p className="hint">{q ? 'Hasil pencarian di semua lantai' : `Perangkat di ${floorName({ building: building.id, level })}`}</p>
      <ul>
        {list.map((d) => (
          <li key={d.id} className={d.id === selectedId ? 'sel' : ''} onClick={() => select(d.id, d.level, d.building)}>
            <span className={`dot ${d.type}`} /> {d.name}
            <small>{d.ip} · {floorName(d)}{isDown(d) ? ' · DOWN' : ''}</small>
          </li>
        ))}
      </ul>
      </>
      )}
      <Insights data={data} />
    </aside>
  )
}
