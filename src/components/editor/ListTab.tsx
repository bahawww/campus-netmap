import { btn, cx, h2, hint, input, item, tools } from '../../ui'
import DeviceIcon from '../DeviceIcon'
import { type EditorCtx } from './ctx'

export default function ListTab({ ctx }: { ctx: EditorCtx }) {
  const { data, routeLinks, setTool, selectedIds, select, query, setQuery, rooms, devs, lenOf, scopeOf, SCOPE, crossLinks, floorLabel, floorLinks, totals, devName, floorDoors, goTo } = ctx
  return (
    <>
      <input className={cx(input, 'mt-2 mb-1')} type="search" placeholder="Cari ruangan, kode, perangkat, IP, MAC… (semua gedung)" value={query} onChange={(e) => setQuery(e.target.value)} />
      {query.trim() && (() => {
        const q = query.trim().toLowerCase()
        const hitR = data.rooms.features.filter((f) => [f.properties.name, f.properties.code, f.properties.use].some((v) => v?.toLowerCase().includes(q))).slice(0, 50)
        const hitD = data.devices.features.filter((f) => [f.properties.name, f.properties.ip, f.properties.mac, f.properties.model, f.properties.room].some((v) => v?.toLowerCase().includes(q))).slice(0, 50)
        return <>
          {!hitR.length && !hitD.length && <p className={hint}>Tidak ada yang cocok.</p>}
          {hitR.length > 0 && <><h2 className={h2}>Ruangan ({hitR.length})</h2><div className="space-y-0.5">{hitR.map((f) => (
            <button key={f.properties.id} type="button" className={cx(item(), 'block w-full text-left')} onClick={() => goTo(f.properties.building, f.properties.level, [f.properties.id])}>
              {f.properties.code ? <b>{f.properties.code} </b> : null}{f.properties.name || '(tanpa nama)'} <small className="ml-1 text-xs text-slate-400">{floorLabel(f)}{f.properties.use ? ` · ${f.properties.use}` : ''}</small>
            </button>))}</div></>}
          {hitD.length > 0 && <><h2 className={h2}>Perangkat ({hitD.length})</h2><div className="space-y-0.5">{hitD.map((f) => (
            <button key={f.properties.id} type="button" className={cx(item(), 'block w-full text-left')} onClick={() => goTo(f.properties.building, f.properties.level, [f.properties.id])}>
              <DeviceIcon type={f.properties.type} className="mr-1.5" /> {f.properties.name} <small className="ml-1 text-xs text-slate-400">{f.properties.ip} · {floorLabel(f)}</small>
            </button>))}</div></>}
        </>
      })()}
      {!query.trim() && <>
      <h2 className={h2}>Perangkat di lantai ini ({devs.length})</h2>
      <div className="space-y-0.5">
        {devs.map((f) => (
          <button key={f.properties.id} type="button" className={cx(item(selectedIds.includes(f.properties.id)), 'block w-full text-left')} onClick={(e) => {
            setTool('select')
            select(e.shiftKey ? [...selectedIds, f.properties.id] : [f.properties.id])
          }}>
            <DeviceIcon type={f.properties.type} className="mr-1.5" /> {f.properties.name} <small className="ml-1 text-xs text-slate-400">{f.properties.ip}{f.properties.status === 'down' ? ' · DOWN' : ''}</small>
          </button>
        ))}
      </div>

      <h2 className={h2}>Kabel di lantai ini ({floorLinks.length})</h2>
      <p className={hint}>Total semua gedung: {Object.entries(totals).map(([k, v]) => `${k} ${v.toFixed(0)} m`).join(' · ') || 'belum ada'}</p>
      {floorLinks.length > 0 && (
        <div className={tools}>
          <button className={btn()} title="Rute siku otomatis untuk semua kabel di lantai ini" onClick={() => routeLinks(floorLinks.map((l) => l.id), 'orth')}>Rapikan semua</button>
          <button className={btn()} title="Lurus semua, buang belokan manual" onClick={() => routeLinks(floorLinks.map((l) => l.id), 'straight')}>Luruskan semua</button>
        </div>
      )}
      {crossLinks.length > 0 && (
        <>
          <h2 className={h2}>Kabel antar lantai / gedung ({crossLinks.length})</h2>
          <div className="space-y-0.5">
            {crossLinks.map((l) => (
              <button key={l.id} type="button" className={cx(item(selectedIds.includes(l.id)), 'block w-full text-left')} onClick={() => { setTool('select'); select([l.id]) }}>
                {devName(l.a)} ↔ {devName(l.b)} <small className="ml-1 text-xs text-slate-400">{SCOPE[scopeOf(l)]} · {l.kind} · {lenOf(l).toFixed(1)} m{l.label ? ` · ${l.label}` : ''}</small>
              </button>
            ))}
          </div>
        </>
      )}
      <div className="space-y-0.5">
        {floorLinks.map((l) => (
          <button key={l.id} type="button" className={cx(item(selectedIds.includes(l.id)), 'block w-full text-left')} onClick={() => { setTool('select'); select([l.id]) }}>
            {devName(l.a)} ↔ {devName(l.b)} <small className="ml-1 text-xs text-slate-400">{l.kind} · {lenOf(l).toFixed(1)} m{l.label ? ` · ${l.label}` : ''}</small>
          </button>
        ))}
      </div>

      <h2 className={h2}>Ruangan di lantai ini ({rooms.length})</h2>
      <div className="space-y-0.5">
        {rooms.map((f) => (
          <button key={f.properties.id} type="button" className={cx(item(selectedIds.includes(f.properties.id)), 'block w-full text-left')} onClick={(e) => {
            setTool('select')
            select(e.shiftKey ? [...selectedIds, f.properties.id] : [f.properties.id])
          }}>
            {f.properties.locked ? '🔒 ' : ''}{f.properties.code ? <b>{f.properties.code} </b> : null}{f.properties.name || '(tanpa nama)'} <small className="ml-1 text-xs text-slate-400">{f.properties.kind === 'corridor' ? 'koridor' : f.properties.kind === 'stair' ? 'tangga' : f.properties.kind === 'void' ? 'void' : 'ruang'}</small>
          </button>
        ))}
      </div>

      <h2 className={h2}>Pintu di lantai ini ({floorDoors.length})</h2>
      <div className="space-y-0.5">
        {floorDoors.map((f) => (
          <button key={f.properties.id} type="button" className={cx(item(selectedIds.includes(f.properties.id)), 'block w-full text-left')} onClick={() => { setTool('select'); select([f.properties.id]) }}>
            Pintu {f.properties.width} m <small className="ml-1 text-xs text-slate-400">{data.rooms.features.find((r) => r.properties.id === f.properties.room)?.properties.name ?? ''}</small>
          </button>
        ))}
      </div>
      </>}
    </>
  )
}
