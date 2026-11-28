import { useEffect, useMemo, useState } from 'react'
import type { Data } from '../dataStore'
import { buildGraph, impactOf, shortestPath, spofRisks, useAnalysis } from '../analysis'
import { coverageCached } from '../coverage'
import { SOURCE_NAME, effStatus, fmtAgo, history, useLive, useLiveFull, type HourStat } from '../live'
import { linkMeta } from '../links'
import { exportLabels, exportPdf, exportXlsx } from '../report'
import { useMapStore } from '../store'
import { btn, check, chip, chk, cx, hint, label, range, select as selectCls, stDown, stUp, sub } from '../ui'
import { DeviceHistorySkeleton } from './ui/Skeleton'
import { StatusBadge } from './ui/StatusBadge'
import { floorLabel } from '../dataUtil'
import { onLinkClick } from '../router'
import { MAP } from '../mapPalette'
import { useTheme } from '../theme'

const secHead = 'mb-2 flex items-center justify-between gap-2 text-[11px] font-medium text-slate-500'

// Uptime & RTT perangkat terpilih: 24 jam dan 7 hari terakhir (agregat per jam dari server)
export function DeviceHistory({ id, name, layout = 'inline' }: { id: string; name: string; layout?: 'inline' | 'grid' }) {
  const [res, setRes] = useState<{ id: string; rows: HourStat[]; now: number } | null>(null)
  useEffect(() => { let on = true; history(id).then((rows) => { if (on) setRes({ id, rows, now: Date.now() }) }, () => { if (on) setRes({ id, rows: [], now: Date.now() }) }); return () => { on = false } }, [id])
  const rows = res?.id === id ? res.rows : null
  if (!rows || !res) return <DeviceHistorySkeleton />
  const since = (h: number) => rows.filter((r) => r.t > res.now - h * 3_600_000)
  const pct = (rs: HourStat[]) => { const n = rs.reduce((s, r) => s + r.n, 0); return n ? `${((100 * rs.reduce((s, r) => s + r.up, 0)) / n).toFixed(1)}%` : '–' }
  // rata-rata berbobot jumlah sampel (n) per jam, bukan rata-rata dari rata-rata
  const avg = (rs: HourStat[]) => { const v = rs.filter((r) => r.avg !== null && r.n > 0); const n = v.reduce((s, r) => s + r.n, 0); return n ? `${(v.reduce((s, r) => s + r.avg! * r.n, 0) / n).toFixed(1)} ms` : '–' }
  if (layout === 'grid') {
    const h24 = since(24)
    return (
      <div className="mt-2.5 grid grid-cols-3 divide-x divide-slate-200 rounded-lg border border-slate-200 bg-white py-1.5 text-center tabular-nums">
        <div>
          <div className="text-[11px] font-medium text-slate-500">Uptime 24j</div>
          <div className="text-xs font-semibold text-slate-900">{pct(h24)}</div>
        </div>
        <div>
          <div className="text-[11px] font-medium text-slate-500">Uptime 7h</div>
          <div className="text-xs font-semibold text-slate-900">{pct(rows)}</div>
        </div>
        <div>
          <div className="text-[11px] font-medium text-slate-500">RTT 24j</div>
          <div className="text-xs font-semibold text-slate-900">{avg(h24)}</div>
        </div>
      </div>
    )
  }
  return (
    <p className="mt-2 border-t border-slate-200/80 pt-2 text-xs leading-relaxed text-slate-600 tabular-nums">
      <span className="font-semibold text-slate-800">{name}</span>: uptime 24 jam {pct(since(24))} · 7 hari {pct(rows)} · RTT {avg(since(24))}
    </p>
  )
}

export function LiveTab({ data }: { data: Data }) {
  const { devices, links, buildings } = data
  const live = useLiveFull()
  const enabled = useLive((s) => s.enabled)
  const setEnabled = useLive((s) => s.setEnabled)
  const events = useLive((s) => s.events)
  const ok = useLive((s) => s.ok)
  const source = useLive((s) => s.source)
  const stale = useLive((s) => s.stale)
  const seen = useLive((s) => s.seen)
  const select = useMapStore((s) => s.select)
  const selectedId = useMapStore((s) => s.selectedId)

  const list = useMemo(() => [...devices.features].map((f) => f.properties).sort((x, y) => x.name.localeCompare(y.name)), [devices])
  const name = (id: string) => devices.features.find((f) => f.properties.id === id)?.properties.name ?? id
  const downList = useMemo(() => list.filter((d) => effStatus(d, live) === 'down'), [list, live])
  const down = downList.length
  const up = list.filter((d) => effStatus(d, live) === 'up').length
  const none = list.length - up - down // tidak dipantau: bukan UP, bukan DOWN
  const monitored = Object.keys(live).length

  // Backbone & riser: kabel antar gedung / antar lantai. Status = status kedua ujung (ping); salah satu DOWN = terganggu.
  const bb = useMemo(() => {
    const dev = new Map(devices.features.map((f) => [f.properties.id, f]))
    return links.flatMap((l) => {
      const x = dev.get(l.a), y = dev.get(l.b)
      if (!x || !y) return []
      const m = linkMeta(l, x, y)
      if (m.scope === 'floor') return []
      const fl = (f: typeof x) => floorLabel(buildings, f.properties)
      const downDevs = [x, y].filter((f) => effStatus(f.properties, live) === 'down').map((f) => f.properties.name)
      return [{ l, m, x, y, down: downDevs, where: `${fl(x)} ↔ ${fl(y)}` }]
    }).sort((p, q) => Number(q.m.scope === 'backbone') - Number(p.m.scope === 'backbone') || q.down.length - p.down.length)
  }, [links, devices, buildings, live])
  const bbDown = bb.filter((r) => r.down.length).length

  return (
    <div className="space-y-4 text-[13px]">
      <section className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2 tabular-nums">
          <div className="flex items-baseline gap-2">
            <span className="text-sm font-semibold text-slate-900">{up}/{list.length} UP</span>
            {down > 0 && <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-(--color-error)">{down} DOWN</span>}
            {none > 0 && <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-semibold text-slate-600">{none} tidak dipantau</span>}
          </div>
          <span className="text-xs text-slate-500">
            {!enabled ? 'Ping dimatikan' : monitored ? `${monitored} · ${SOURCE_NAME[source]} (${source === 'librenms' ? '60' : '15'} dtk)` : stale ? SOURCE_NAME[source] : 'belum ada IP valid'}
          </span>
        </div>
        {!ok && (
          <p className="mt-2 rounded-md bg-red-50 px-2 py-1.5 text-xs text-red-800">
            Server pemantau tidak merespons.
          </p>
        )}
        {enabled && stale && (
          <p className="mt-2 rounded-md bg-amber-50 px-2 py-1.5 text-xs text-amber-800">
            {source === 'librenms' ? 'LibreNMS tidak bisa diakses' : 'Probe kampus tidak melapor'}{seen ? ` sejak ${fmtAgo(seen)} lalu` : ''}. Status live tidak diketahui; yang tampil adalah status terakhir yang diterima.
          </p>
        )}
        <label className={cx(chk, 'mb-0 mt-2')}>
          <input type="checkbox" className={check} checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> Pakai status hasil ping
        </label>
        {enabled && selectedId && <DeviceHistory id={selectedId} name={name(selectedId)} />}
      </section>

      {downList.length > 0 && (
        <section>
          <div className={secHead}>
            <span>Perangkat DOWN</span>
            <span className="tabular-nums text-(--color-error)">{downList.length}</span>
          </div>
          <div className="divide-y divide-slate-100">
            {downList.slice(0, 50).map((d) => {
              const b = buildings.find((q) => q.id === d.building)
              const fl = b?.floors.find((q) => q.level === d.level)?.name.trim() ?? `L${d.level + 1}`
              return (
                <button
                  key={d.id}
                  type="button"
                  className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-slate-100"
                  onClick={() => select(d.id, d.level, d.building)}
                >
                  <StatusBadge status="down" compact />
                  <span className="min-w-0 flex-1 truncate font-medium text-slate-900">{d.name}</span>
                  <small className="shrink-0 font-mono text-xs text-slate-500">{b?.name ?? ''} · {fl}</small>
                </button>
              )
            })}
          </div>
        </section>
      )}

      <section>
        <div className={secHead}>
          <span>Backbone &amp; antar lantai</span>
          <span className="flex items-center gap-1.5 tabular-nums">
            {bbDown > 0 && <span className="rounded-full bg-red-100 px-1.5 py-0.5 text-[11px] font-semibold normal-case text-(--color-error)">{bbDown} terganggu</span>}
            {bb.length > 0 && <span className="text-slate-400">({bb.length})</span>}
          </span>
        </div>
        {bb.length === 0 ? (
          <p className={hint}>Belum ada kabel antar gedung / lantai. Di mode edit: pilih perangkat → "Sambung kabel ke perangkat (lantai / gedung lain)".</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {bb.map((r) => (
              <button key={r.l.id} type="button" className="flex w-full cursor-pointer flex-col items-start rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-slate-100" onClick={() => select(r.x.properties.id, r.x.properties.level, r.x.properties.building)}>
                <div className="flex w-full items-center gap-1.5">
                  {r.down.length ? <span className="shrink-0 rounded-md bg-red-50 px-1.5 py-px text-[11px] font-semibold text-(--color-error)">Terganggu</span> : <span className="size-2 shrink-0 rounded-full bg-emerald-500" role="img" aria-label="Normal" />}
                  <span className="min-w-0 flex-1 truncate font-semibold text-slate-800">{r.x.properties.name} ↔ {r.y.properties.name}</span>
                </div>
                <small className={cx(sub, 'tabular-nums')}>{r.m.scope === 'backbone' ? 'Backbone' : 'Antar lantai'} · {r.l.kind} · {r.m.meters.toFixed(0)} m · {r.where}{r.down.length ? ` · ${r.down.join(', ')} DOWN` : ''}</small>
              </button>
            ))}
          </div>
        )}
      </section>

      <section className="border-t border-slate-200 pt-3">
        <div className={secHead}><span>Kejadian terbaru</span></div>
        {events.length === 0 ? (
          <p className={hint}>Belum ada perubahan status.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {[...events].reverse().slice(0, 10).map((e, i) => (
              <button key={`${e.t}-${e.id}-${i}`} type="button" className="flex w-full cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-slate-100" onClick={() => { const d = devices.features.find((f) => f.properties.id === e.id)?.properties; if (d) select(d.id, d.level, d.building) }}>
                <span className={cx('shrink-0 text-xs', e.status === 'up' ? stUp : stDown)}>{e.status === 'up' ? '▲ UP' : '▼ DOWN'}</span>
                <span className="min-w-0 flex-1 truncate font-medium text-slate-800">{e.name}</span>
                <small className="shrink-0 text-xs text-slate-400 tabular-nums">{fmtAgo(e.t)} lalu</small>
              </button>
            ))}
          </div>
        )}
        <a href="/pemantauan" className={cx(btn('ghost', 'sm'), 'mt-2 w-full justify-between text-(--color-accent)')} onClick={(e) => onLinkClick(e)}>
          <span>Buka pemantauan perangkat</span>
          <span>→</span>
        </a>
      </section>
    </div>
  )
}

// Risiko redundansi: perangkat/kabel titik tunggal (SPOF), dampak terbesar dulu. Klik = sorot dampaknya di peta.
function spofLines(data: Data, g: ReturnType<typeof buildGraph>) {
  const dev = new Map(data.devices.features.map((f) => [f.properties.id, f]))
  const bName = (id?: string) => data.buildings.find((b) => b.id === id)?.name.trim() ?? '?'
  const lk = new Map(data.links.map((l) => [l.id, l]))
  return spofRisks(g, data.devices).map((r) => {
    const n = r.impact.affected.length
    if (r.kind === 'device') {
      return { ...r, text: `${dev.get(r.id)?.properties.name ?? r.id} titik tunggal: ${n} perangkat`, hl: { kind: 'impact' as const, devices: [r.id, ...r.impact.affected], links: r.impact.lostLinks, source: r.id } }
    }
    const l = lk.get(r.id), x = l && dev.get(l.a), y = l && dev.get(l.b)
    const cab = l?.label?.trim() || (x && y ? `${x.properties.name} ↔ ${y.properties.name}` : r.id)
    const cutB = dev.get(r.impact.affected[0])?.properties.building
    const text = x && y && l && linkMeta(l, x, y).scope === 'backbone' && cutB
      ? `Gedung ${bName(cutB)} hanya punya 1 uplink (kabel ${cab}): ${n} perangkat`
      : `Kabel ${cab} tanpa cadangan: ${n} perangkat`
    return { ...r, text, hl: { kind: 'impact' as const, devices: r.impact.affected, links: r.impact.lostLinks } }
  })
}

function SpofSection({ data, g }: { data: Data; g: ReturnType<typeof buildGraph> }) {
  const setHl = useAnalysis((s) => s.set)
  const [all, setAll] = useState(false)
  const rows = useMemo(() => spofLines(data, g), [data, g])
  const shown = all ? rows : rows.slice(0, 15)
  return (
    <section className="border-t border-slate-200 pt-3">
      <div className={secHead}>
        <span>Risiko redundansi</span>
        {rows.length > 0 && <span className="tabular-nums text-(--color-warning)">{rows.length} SPOF</span>}
      </div>
      {rows.length === 0 ? (
        <p className={hint}>Tidak ada titik tunggal: setiap perangkat inti dan kabel punya jalur cadangan.</p>
      ) : (
        <div className="divide-y divide-slate-100">
          {shown.map((r) => (
            <button key={r.id} type="button" className="flex w-full cursor-pointer items-start gap-2 rounded-lg px-2 py-1.5 text-left transition-colors hover:bg-slate-100" onClick={() => setHl(r.hl)}>
              <span className="shrink-0 rounded-md bg-amber-50 px-1.5 py-px text-[11px] font-semibold text-amber-800">{r.kind === 'device' ? 'Perangkat' : 'Kabel'}</span>
              <span className="min-w-0 flex-1 text-slate-800">{r.text}</span>
            </button>
          ))}
          {rows.length > shown.length && <button type="button" className={cx(btn('ghost', 'sm'), 'mt-1 w-full')} onClick={() => setAll(true)}>Tampilkan {rows.length - shown.length} lainnya</button>}
        </div>
      )}
    </section>
  )
}

export function ToolsTab({ data }: { data: Data }) {
  const live = useLiveFull()
  const { devices, links, buildings } = data
  const view = useMapStore((s) => s.view)
  const buildingId = useMapStore((s) => s.buildingId)
  const level = useMapStore((s) => s.level)
  const showLinks = useMapStore((s) => s.showLinks)
  const showLabels = useMapStore((s) => s.showLabels)
  const toggleView = useMapStore((s) => s.toggleView)
  const showCoverage = useMapStore((s) => s.showCoverage)
  const wallDb = useMapStore((s) => s.wallDb)
  const setCoverage = useMapStore((s) => s.setCoverage)
  const setWallDb = useMapStore((s) => s.setWallDb)

  const hl = useAnalysis((s) => s.hl)
  const setHl = useAnalysis((s) => s.set)
  const a = useAnalysis((s) => s.pathFrom)
  const b = useAnalysis((s) => s.pathTo)
  const imp = useAnalysis((s) => s.impactId)
  const setA = useAnalysis((s) => s.setPathFrom)
  const setB = useAnalysis((s) => s.setPathTo)
  const setImp = useAnalysis((s) => s.setImpactId)

  const [busy, setBusy] = useState('')
  const g = useMemo(() => buildGraph(devices, links), [devices, links])
  const list = useMemo(() => [...devices.features].map((f) => f.properties).sort((x, y) => x.name.localeCompare(y.name)), [devices])
  const name = (id: string) => devices.features.find((f) => f.properties.id === id)?.properties.name ?? id

  const path = a && b && a !== b ? shortestPath(g, a, b) : null
  const runPath = () => { if (path) setHl({ kind: 'path', devices: path.nodes, links: path.links }) }
  const impact = imp ? impactOf(g, devices, [imp]) : null
  const runImpact = () => { if (impact) setHl({ kind: 'impact', devices: [imp, ...impact.affected], links: impact.lostLinks, source: imp }) }

  const dark = useTheme((s) => s.dark)
  const rssi = (dark ? MAP.dark : MAP.light).rssi
  const building = buildings.find((x) => x.id === buildingId)
  const cov = useMemo(() => (showCoverage && building ? coverageCached(building, level, data.rooms, devices, wallDb) : null), [showCoverage, building, level, data.rooms, devices, wallDb])
  const run = async (k: string, fn: () => Promise<void>) => { setBusy(k); try { await fn() } finally { setBusy('') } }

  return (
    <div className="space-y-4 text-[13px]">
      <section>
        <div className={secHead}><span>Lapisan peta</span></div>
        {view !== 'peta' ? (
          <p className={hint}>Lapisan peta &amp; coverage WiFi aktif di tampilan Peta.</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-1.5">
              <label className={chip}><input type="checkbox" className={cx(check, 'size-3.5')} checked={showLinks} onChange={() => toggleView('showLinks')} /> Kabel</label>
              <label className={chip}><input type="checkbox" className={cx(check, 'size-3.5')} checked={showLabels} onChange={() => toggleView('showLabels')} /> Label</label>
              <label className={chip}><input type="checkbox" className={cx(check, 'size-3.5')} checked={showCoverage} onChange={(e) => setCoverage(e.target.checked)} /> Coverage WiFi</label>
            </div>
            {showCoverage && (
              <div className="mt-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-2.5">
                <label className={cx(label, 'mt-0')}>
                  Redaman tembok: <span className="tabular-nums">{wallDb} dB</span>
                  <input type="range" className={range} min={0} max={12} value={wallDb} onChange={(e) => setWallDb(Number(e.target.value))} />
                </label>
                {!building ? (
                  <p className={cx(hint, 'my-1.5')}>Pilih gedung dulu.</p>
                ) : cov ? (
                  <p className={cx(hint, 'my-1.5 tabular-nums')}>{cov.apCount} AP di lantai ini · area tanpa sinyal layak (&lt; −75 dBm): <b>{cov.deadPct.toFixed(0)}%</b></p>
                ) : (
                  <p className={cx(hint, 'my-1.5')}>Tidak ada AP di lantai ini.</p>
                )}
                <div className="my-1.5 flex flex-wrap items-center gap-1 text-[11px] text-slate-600 [&>i]:inline-block [&>i]:size-3 [&>i]:rounded-sm">
                  <i style={{ background: rssi[0] }} />≥−50 <i style={{ background: rssi[1] }} />≥−60 <i style={{ background: rssi[2] }} />≥−70 <i style={{ background: rssi[3] }} />≥−75 <i style={{ background: rssi[4] }} />lemah
                </div>
                <p className={hint}>Perkiraan model log-distance (bukan hasil ukur). Atur daya pancar AP di mode edit.</p>
              </div>
            )}
          </>
        )}
      </section>

      <section className="border-t border-slate-200 pt-3">
        <div className={secHead}><span>Analisis jaringan</span></div>
        <label className={cx(label, 'mt-0')}>Jalur dari
          <select className={selectCls} value={a} onChange={(e) => setA(e.target.value)}><option value="">(pilih)</option>{list.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
        </label>
        <label className={label}>ke
          <select className={selectCls} value={b} onChange={(e) => setB(e.target.value)}><option value="">(pilih)</option>{list.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
        </label>
        {a && b && a !== b && (path
          ? <p className={cx(hint, 'my-1.5 tabular-nums')}><b>{path.meters.toFixed(1)} m</b> · {path.links.length} kabel · {path.nodes.map(name).join(' → ')} <button type="button" className={cx(btn('default', 'sm'), 'ml-1')} onClick={runPath}>Sorot</button></p>
          : <p className={cx(hint, 'my-1.5')}>Tidak ada jalur kabel antara keduanya.</p>)}
        <label className={label}>Dampak jika mati
          <select className={selectCls} value={imp} onChange={(e) => setImp(e.target.value)}><option value="">(pilih)</option>{list.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
        </label>
        {impact && <p className={cx(hint, 'my-1.5 tabular-nums')}><b>{impact.affected.length}</b> perangkat ikut terputus{impact.affected.length ? `: ${impact.affected.map(name).join(', ')}` : ''}. {impact.lostLinks.length} kabel hilang. <button type="button" className={cx(btn('default', 'sm'), 'ml-1')} onClick={runImpact}>Sorot</button></p>}
        {hl && <button type="button" className={cx(btn('ghost', 'sm'), 'mt-1')} onClick={() => setHl(null)}>Hapus sorotan ({hl.kind === 'path' ? 'jalur' : 'dampak'})</button>}
      </section>

      <SpofSection data={data} g={g} />

      <section className="border-t border-slate-200 pt-3">
        <div className={secHead}><span>Laporan &amp; ekspor</span></div>
        <div className="my-2 flex flex-wrap gap-1.5">
          <button type="button" className={btn()} disabled={!!busy} onClick={() => run('pdf', () => exportPdf(data, buildingId ? { building: buildingId } : undefined, live))}>{busy === 'pdf' ? '…' : `PDF ${buildingId ? 'gedung ini' : 'semua gedung'}`}</button>
          <button type="button" className={btn()} disabled={!!busy} onClick={() => run('xlsx', () => exportXlsx(data, live))}>{busy === 'xlsx' ? '…' : 'Excel inventaris'}</button>
          <button type="button" className={btn()} disabled={!!busy} title="Label tempel dengan QR: dipindai membuka peta di perangkat itu" onClick={() => run('qr', () => exportLabels(data, location.origin, buildingId ? { building: buildingId } : undefined))}>{busy === 'qr' ? '…' : `Label QR ${buildingId ? 'gedung ini' : 'semua'}`}</button>
        </div>
        <p className={hint}>PDF: denah per lantai + tabel perangkat dan kabel. Excel: sheet Perangkat dan Kabel.</p>
      </section>
    </div>
  )
}
