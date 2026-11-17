import { useEffect, useMemo, useState } from 'react'
import type { Data } from '../dataStore'
import { buildGraph, impactOf, shortestPath, useAnalysis } from '../analysis'
import { coverageCached } from '../coverage'
import { SOURCE_NAME, effStatus, fmtAgo, history, useLive, useLiveFull, type HourStat } from '../live'
import { linkMeta } from '../links'
import { exportLabels, exportPdf, exportXlsx } from '../report'
import { useMapStore } from '../store'
import { btn, check, chk, cx, hint, label, list as listCls, range, section, select as selectCls, stDown, stUp, sub, summary } from '../ui'

// Uptime & RTT perangkat terpilih: 24 jam dan 7 hari terakhir (agregat per jam dari server)
function DeviceHistory({ id, name }: { id: string; name: string }) {
  const [res, setRes] = useState<{ id: string; rows: HourStat[] } | null>(null)
  useEffect(() => { let on = true; history(id).then((rows) => { if (on) setRes({ id, rows }) }, () => { if (on) setRes({ id, rows: [] }) }); return () => { on = false } }, [id])
  const rows = res?.id === id ? res.rows : null
  if (!rows) return null
  const since = (h: number) => rows.filter((r) => r.t > Date.now() - h * 3_600_000)
  const pct = (rs: HourStat[]) => { const n = rs.reduce((s, r) => s + r.n, 0); return n ? `${((100 * rs.reduce((s, r) => s + r.up, 0)) / n).toFixed(1)}%` : '–' }
  const avg = (rs: HourStat[]) => { const v = rs.filter((r) => r.avg !== null); return v.length ? `${(v.reduce((s, r) => s + r.avg!, 0) / v.length).toFixed(1)} ms` : '–' }
  return <p className={cx(hint, 'my-1.5')}><b className="text-slate-700">{name}</b>: uptime 24 jam {pct(since(24))} · 7 hari {pct(rows)} · RTT rata-rata {avg(since(24))}</p>
}

// Bagian bawah panel kiri (mode lihat): status live, analisis jalur & dampak, coverage WiFi, laporan
export default function Insights({ data }: { data: Data }) {
  const { devices, links, buildings } = data
  const live = useLiveFull()
  const enabled = useLive((s) => s.enabled)
  const setEnabled = useLive((s) => s.setEnabled)
  const events = useLive((s) => s.events)
  const ok = useLive((s) => s.ok)
  const { source, stale, seen } = useLive()
  const { hl, set: setHl } = useAnalysis()
  const { buildingId, level, showCoverage, wallDb, setCoverage, setWallDb, select, selectedId } = useMapStore()
  const [a, setA] = useState(''), [b, setB] = useState(''), [imp, setImp] = useState('')
  const [busy, setBusy] = useState('')
  const g = useMemo(() => buildGraph(devices, links), [devices, links])
  const name = (id: string) => devices.features.find((f) => f.properties.id === id)?.properties.name ?? id
  const list = [...devices.features].map((f) => f.properties).sort((x, y) => x.name.localeCompare(y.name))
  const up = list.filter((d) => effStatus(d, live) === 'up').length
  const monitored = Object.keys(live).length


  // Backbone & riser: kabel antar gedung / antar lantai. Status = status kedua ujung (ping); salah satu DOWN = terganggu.
  const bb = useMemo(() => {
    const dev = new Map(devices.features.map((f) => [f.properties.id, f]))
    return links.flatMap((l) => {
      const x = dev.get(l.a), y = dev.get(l.b)
      if (!x || !y) return []
      const m = linkMeta(l, x, y)
      if (m.scope === 'floor') return []
      const bn = (f: typeof x) => buildings.find((q) => q.id === f.properties.building)
      const fl = (f: typeof x) => `${bn(f)?.name} · ${bn(f)?.floors.find((q) => q.level === f.properties.level)?.name.trim() ?? f.properties.level}`
      const down = [x, y].filter((f) => effStatus(f.properties, live) === 'down').map((f) => f.properties.name)
      const rtts = [x, y].map((f) => live[f.properties.id]?.rtt).filter((v): v is number => v !== undefined)
      return [{ l, m, x, y, down, where: `${fl(x)} ↔ ${fl(y)}`, rtt: rtts.length ? rtts.reduce((s, v) => s + v, 0) / rtts.length : undefined }]
    }).sort((p, q) => Number(q.m.scope === 'backbone') - Number(p.m.scope === 'backbone') || q.down.length - p.down.length)
  }, [links, devices, buildings, live])
  const bbDown = bb.filter((r) => r.down.length).length

  const path = a && b && a !== b ? shortestPath(g, a, b) : null
  const runPath = () => { if (path) setHl({ kind: 'path', devices: path.nodes, links: path.links }) }
  const impact = imp ? impactOf(g, devices, [imp]) : null
  const runImpact = () => { if (impact) setHl({ kind: 'impact', devices: [imp, ...impact.affected], links: impact.lostLinks, source: imp }) }

  const building = buildings.find((x) => x.id === buildingId)
  const cov = useMemo(() => (showCoverage && building ? coverageCached(building, level, data.rooms, devices, wallDb) : null), [showCoverage, building, level, data.rooms, devices, wallDb])
  const run = async (k: string, fn: () => Promise<void>) => { setBusy(k); try { await fn() } finally { setBusy('') } }

  return (
    <div className="mt-4 text-[13px]">
      <details className={section}>
        <summary className={summary}>Status live {ok ? '' : '(server tidak merespons)'}</summary>
        <label className={chk}><input type="checkbox" className={check} checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> Pakai status hasil ping</label>
        {enabled && stale && <p className="my-1.5 rounded-md bg-amber-50 px-2 py-1.5 text-xs text-amber-800">{source === 'librenms' ? 'LibreNMS tidak bisa diakses' : 'Probe kampus tidak melapor'}{seen ? ` sejak ${fmtAgo(seen)} lalu` : ''}. Status live tidak diketahui; yang tampil adalah status manual.</p>}
        <p className={cx(hint, 'my-1.5')}>{up}/{list.length} UP{!enabled ? ' · status ping dimatikan (memakai status manual)' : monitored ? ` · ${monitored} dipantau ${SOURCE_NAME[source]} tiap ${source === 'librenms' ? '60' : '15'} dtk` : stale ? '' : ' · belum ada perangkat dengan IP valid'}</p>
        {enabled && selectedId && <DeviceHistory id={selectedId} name={name(selectedId)} />}
        <ul className={cx(listCls, 'mt-1 divide-y divide-slate-100')}>
          {events.length === 0 && <li className={cx(sub, 'py-1.5')}>Belum ada perubahan status.</li>}
          {[...events].reverse().slice(0, 8).map((e, i) => (
            <li key={i} className="-mx-1.5 cursor-pointer rounded-md px-1.5 py-1.5 hover:bg-slate-50" onClick={() => { const d = devices.features.find((f) => f.properties.id === e.id)?.properties; if (d) select(d.id, d.level, d.building) }}>
              <span className={cx('text-xs', e.status === 'up' ? stUp : stDown)}>{e.status === 'up' ? '▲ UP' : '▼ DOWN'}</span> <span className="font-medium">{e.name}</span> <small className="text-xs text-slate-400">{fmtAgo(e.t)} lalu</small>
            </li>
          ))}
        </ul>
      </details>

      <details className={section}>
        <summary className={summary}>Backbone & antar lantai {bb.length ? `(${bb.length}${bbDown ? `, ${bbDown} terganggu` : ''})` : ''}</summary>
        {bb.length === 0 && <p className={cx(hint, 'my-1.5')}>Belum ada kabel antar gedung / lantai. Di mode edit: pilih perangkat → "Sambung kabel ke perangkat (lantai / gedung lain)".</p>}
        <ul className={cx(listCls, 'mt-1 divide-y divide-slate-100')}>
          {bb.map((r) => (
            <li key={r.l.id} className="-mx-1.5 cursor-pointer rounded-md px-1.5 py-1.5 hover:bg-slate-50" onClick={() => select(r.x.properties.id, r.x.properties.level, r.x.properties.building)}>
              <span className={cx('text-xs', r.down.length ? stDown : stUp)}>{r.down.length ? '▼ TERGANGGU' : '▲ NORMAL'}</span> <b>{r.x.properties.name} ↔ {r.y.properties.name}</b>
              <small className={sub}>{r.m.scope === 'backbone' ? 'Backbone' : 'Antar lantai'} · {r.l.kind} · {r.m.meters.toFixed(0)} m{r.rtt !== undefined ? ` · ~${r.rtt.toFixed(1)} ms` : ''} · {r.where}{r.down.length ? ` · ${r.down.join(', ')} DOWN` : ''}</small>
            </li>
          ))}
        </ul>
      </details>

      <details className={section}>
        <summary className={summary}>Analisis jaringan</summary>
        <label className={label}>Jalur dari
          <select className={selectCls} value={a} onChange={(e) => setA(e.target.value)}><option value="">(pilih)</option>{list.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
        </label>
        <label className={label}>ke
          <select className={selectCls} value={b} onChange={(e) => setB(e.target.value)}><option value="">(pilih)</option>{list.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
        </label>
        {a && b && a !== b && (path
          ? <p className={cx(hint, 'my-1.5')}><b>{path.meters.toFixed(1)} m</b> · {path.links.length} kabel · {path.nodes.map(name).join(' → ')} <button className={cx(btn('default', 'sm'), 'ml-1')} onClick={runPath}>Sorot</button></p>
          : <p className={cx(hint, 'my-1.5')}>Tidak ada jalur kabel antara keduanya.</p>)}
        <label className={label}>Dampak jika mati
          <select className={selectCls} value={imp} onChange={(e) => setImp(e.target.value)}><option value="">(pilih)</option>{list.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
        </label>
        {impact && <p className={cx(hint, 'my-1.5')}><b>{impact.affected.length}</b> perangkat ikut terputus{impact.affected.length ? `: ${impact.affected.map(name).join(', ')}` : ''}. {impact.lostLinks.length} kabel hilang. <button className={cx(btn('default', 'sm'), 'ml-1')} onClick={runImpact}>Sorot</button></p>}
        {hl && <button className={cx(btn('ghost', 'sm'), 'mt-1')} onClick={() => { setHl(null) }}>Hapus sorotan ({hl.kind === 'path' ? 'jalur' : 'dampak'})</button>}
      </details>

      <details className={section}>
        <summary className={summary}>Coverage WiFi</summary>
        <label className={chk}><input type="checkbox" className={check} checked={showCoverage} onChange={(e) => setCoverage(e.target.checked)} /> Tampilkan sinyal AP lantai ini</label>
        <label className={label}>Redaman tembok: {wallDb} dB <input type="range" className={range} min={0} max={12} value={wallDb} onChange={(e) => setWallDb(Number(e.target.value))} /></label>
        {showCoverage && (!building ? <p className={cx(hint, 'my-1.5')}>Pilih gedung dulu.</p> : cov
          ? <p className={cx(hint, 'my-1.5')}>{cov.apCount} AP di lantai ini · area tanpa sinyal layak (&lt; −75 dBm): <b>{cov.deadPct.toFixed(0)}%</b></p>
          : <p className={cx(hint, 'my-1.5')}>Tidak ada AP di lantai ini.</p>)}
        {showCoverage && <div className="my-1.5 flex flex-wrap items-center gap-1 text-[11px] text-slate-600 [&>i]:inline-block [&>i]:size-3 [&>i]:rounded-sm"><i style={{ background: '#2b8a3e' }} />≥−50 <i style={{ background: '#82c91e' }} />≥−60 <i style={{ background: '#fcc419' }} />≥−70 <i style={{ background: '#fd7e14' }} />≥−75 <i style={{ background: '#e03131' }} />lemah</div>}
        {showCoverage && <p className={cx(hint, 'my-1.5')}>Perkiraan model log-distance (bukan hasil ukur). Atur daya pancar AP di mode edit.</p>}
      </details>

      <details className={section}>
        <summary className={summary}>Laporan</summary>
        <div className="my-2 flex flex-wrap gap-1.5">
          <button className={btn()} disabled={!!busy} onClick={() => run('pdf', () => exportPdf(data, buildingId ? { building: buildingId } : undefined))}>{busy === 'pdf' ? '…' : `PDF ${buildingId ? 'gedung ini' : 'semua gedung'}`}</button>
          <button className={btn()} disabled={!!busy} onClick={() => run('xlsx', () => exportXlsx(data))}>{busy === 'xlsx' ? '…' : 'Excel inventaris'}</button>
          <button className={btn()} disabled={!!busy} title="Label tempel dengan QR: dipindai membuka peta di perangkat itu" onClick={() => run('qr', () => exportLabels(data, location.origin, buildingId ? { building: buildingId } : undefined))}>{busy === 'qr' ? '…' : `Label QR ${buildingId ? 'gedung ini' : 'semua'}`}</button>
        </div>
        <p className={cx(hint, 'my-1.5')}>PDF: denah per lantai + tabel perangkat dan kabel. Excel: sheet Perangkat dan Kabel.</p>
      </details>
    </div>
  )
}
