import type { Data } from '../dataStore'
import { effStatus, useLiveDevices } from '../live'
import { useMapStore } from '../store'
import Insights from './Insights'
import { chip, check, cx, dot, hint, input, item, list as listCls, panel, select as selectCls, stDown, sub } from '../ui'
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
    .filter((d) => types[d.type] && (q ? `${d.name} ${d.ip} ${d.room} ${d.mac ?? ''} ${d.model ?? ''} ${d.notes ?? ''}`.toLowerCase().includes(q) : d.building === building.id && d.level === level))
  const floorName = (d: { building: string; level: number }) => {
    const b = buildings.find((x) => x.id === d.building)
    return `${buildings.length > 1 ? `${b?.name} · ` : ''}${b?.floors.find((f) => f.level === d.level)?.name ?? d.level}`
  }

  return (
    <aside className={panel}>
      <div className="mb-3 flex items-center gap-2 pr-9">
        <span className="flex size-7 items-center justify-center rounded-lg bg-primary-600 text-sm text-white shadow-sm">⌖</span>
        <span className="text-sm font-semibold tracking-tight text-slate-900">Peta Jaringan Kampus</span>
      </div>
      <select className={cx(selectCls, 'text-[15px] font-semibold')} value={buildingId} onChange={(e) => setBuilding(e.target.value)}>
        <option value="">Semua gedung</option>
        {buildings.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
      </select>
      <input className={cx(input, 'mt-2')} type="search" placeholder="Cari perangkat (nama, IP, MAC, model) atau ruangan..." value={query} onChange={(e) => setQuery(e.target.value)} />
      <div className="my-3 flex flex-wrap gap-1.5">
        {(Object.keys(LABEL) as DeviceType[]).map((t) => (
          <label key={t} className={chip}>
            <input type="checkbox" className="sr-only" checked={types[t]} onChange={() => toggleType(t)} /><span className={cx(dot(t), !types[t] && 'opacity-30')} /> {LABEL[t]}
          </label>
        ))}
      </div>
      <div className="my-3 flex flex-wrap gap-1.5">
        <label className={chip}><input type="checkbox" className={cx(check, 'size-3.5')} checked={showLinks} onChange={() => toggleView('showLinks')} /> Kabel</label>
        <label className={chip}><input type="checkbox" className={cx(check, 'size-3.5')} checked={showLabels} onChange={() => toggleView('showLabels')} /> Label</label>
      </div>
      {overview && !q ? (
        <>
          <p className={cx(hint, 'mb-2')}>Ringkasan: {buildings.length} gedung · {devices.features.length} perangkat{devices.features.some((f) => isDown(f.properties)) ? ` · ${devices.features.filter((f) => isDown(f.properties)).length} DOWN` : ''}. Zoom dekat untuk melihat isi lantai dasar semua gedung; pilih gedung di daftar atau klik gedung di peta untuk masuk.</p>
          <ul className={cx(listCls, 'space-y-0.5')}>
            {buildings.map((b) => {
              const ds = devices.features.filter((f) => f.properties.building === b.id)
              const down = ds.filter((f) => isDown(f.properties)).length
              return (
                <li key={b.id} className={item()} onClick={() => setBuilding(b.id)}>
                  <b className="font-semibold text-slate-900">{b.name}</b>
                  <small className={sub}>{b.floors.length} lantai · {ds.length} perangkat{down ? <> · <span className={stDown}>{down} DOWN</span></> : ''}</small>
                </li>
              )
            })}
          </ul>
        </>
      ) : (
      <>
      <p className={cx(hint, 'mb-2')}>{q ? 'Hasil pencarian di semua lantai' : `Perangkat di ${floorName({ building: building.id, level })}`}</p>
      <ul className={cx(listCls, 'space-y-0.5')}>
        {list.map((d) => (
          <li key={d.id} className={item(d.id === selectedId)} onClick={() => select(d.id, d.level, d.building)}>
            <span className="flex items-center gap-2 font-medium"><span className={dot(d.type)} /> {d.name}</span>
            <small className={cx(sub, 'ml-4.5 font-mono')}>{d.ip} · {floorName(d)}{isDown(d) ? <> · <span className={stDown}>DOWN</span></> : ''}</small>
          </li>
        ))}
      </ul>
      {q && (() => {
        const rooms = data.rooms.features.map((f) => f.properties).filter((r) => r.kind !== 'stair' && `${r.name} ${r.code ?? ''} ${r.use ?? ''}`.toLowerCase().includes(q)).slice(0, 30)
        return rooms.length > 0 && <>
          <p className={cx(hint, 'mt-3 mb-2')}>Ruangan</p>
          <ul className={cx(listCls, 'space-y-0.5')}>
            {rooms.map((r) => (
              <li key={r.id} className={item()} onClick={() => { setBuilding(r.building); useMapStore.getState().setLevel(r.level) }}>
                <span className="font-medium">{r.code ? `${r.code} · ` : ''}{r.name || '(tanpa nama)'}</span>
                <small className={cx(sub, 'ml-0')}>{floorName(r)}{r.use ? ` · ${r.use}` : ''}</small>
              </li>
            ))}
          </ul>
        </>
      })()}
      </>
      )}
      <Insights data={data} />
    </aside>
  )
}
