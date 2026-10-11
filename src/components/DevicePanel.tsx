import { useMapStore } from '../store'
import type { Building, DeviceType, Devices } from '../types'

const LABEL: Record<DeviceType, string> = { router: 'Router', switch: 'Switch', ap: 'Access Point' }

export default function DevicePanel({ building, devices }: { building: Building; devices: Devices }) {
  const { level, types, query, selectedId, toggleType, setQuery, select } = useMapStore()
  const q = query.toLowerCase()
  const list = devices.features
    .map((f) => f.properties)
    .filter((d) => types[d.type] && (q ? `${d.name} ${d.ip} ${d.room}`.toLowerCase().includes(q) : d.level === level))
  const floorName = (l: number) => building.floors.find((f) => f.level === l)?.name ?? l

  return (
    <aside className="panel">
      <h1>{building.name}</h1>
      <input placeholder="Cari nama, IP, ruang..." value={query} onChange={(e) => setQuery(e.target.value)} />
      <div className="types">
        {(Object.keys(LABEL) as DeviceType[]).map((t) => (
          <label key={t} className={`chip ${t}`}>
            <input type="checkbox" checked={types[t]} onChange={() => toggleType(t)} /> {LABEL[t]}
          </label>
        ))}
      </div>
      <p className="hint">{q ? 'Hasil pencarian di semua lantai' : `Perangkat di ${floorName(level)}`}</p>
      <ul>
        {list.map((d) => (
          <li key={d.id} className={d.id === selectedId ? 'sel' : ''} onClick={() => select(d.id, d.level)}>
            <span className={`dot ${d.type}`} /> {d.name}
            <small>{d.ip} · {floorName(d.level)}{d.status === 'down' ? ' · DOWN' : ''}</small>
          </li>
        ))}
      </ul>
    </aside>
  )
}
