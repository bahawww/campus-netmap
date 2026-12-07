import { useEffect, useMemo, useState } from 'react'
import { ArrowRight, Cable, Server } from '../icons'
import type { Data } from '../dataStore'
import { buildGraph, impactOf, shortestPath, spofRisks, useAnalysis } from '../analysis'
import { coverageCached } from '../coverage'
import { SOURCE_NAME, effStatus, fmtAgo, history, useLive, useLiveFull, type HourStat } from '../live'
import { linkMeta } from '../links'
import { exportLabels, exportPdf, exportXlsx } from '../report'
import { useMapStore } from '../store'
import { usePinUi } from '../pins'
import { check, chip, chk, cx, hint, label, range, select as selectCls } from '../ui'
import { Badge } from '@astryxdesign/core/Badge'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Button } from '@astryxdesign/core/Button'
import { DeviceHistorySkeleton } from './Skeletons'
import { DeviceStatus } from './DeviceStatus'
import { floorLabel } from '../dataUtil'
import { onLinkClick } from '../router'
import { MAP } from '../mapPalette'
import { useTheme } from '../theme'
import { pct, unit } from '../format'
import { TelemetryControls } from './TelemetryControls'
import { ListRow, Meta } from './Row'
import { enterCls, enterDelay } from '../formwork/styles'

const secHead = 'mb-2 flex items-center justify-between gap-2 text-micro font-title text-(--color-muted)'
// Baris daftar yang bisa diklik (D4): padding baris padat + hover 120ms
export const rowBtn = 'w-full cursor-pointer rounded-ctl px-2 py-2.5 text-left transition-[background-color] duration-(--motion-dur-fast) ease-(--motion-ease-out) hover:bg-(--color-surface) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:-outline-offset-2'

// Uptime & RTT perangkat terpilih: 24 jam dan 7 hari terakhir (agregat per jam dari server)
export function DeviceHistory({ id, name, layout = 'inline' }: { id: string; name: string; layout?: 'inline' | 'grid' }) {
  const [res, setRes] = useState<{ id: string; rows: HourStat[]; now: number } | null>(null)
  useEffect(() => { let on = true; history(id).then((rows) => { if (on) setRes({ id, rows, now: Date.now() }) }, () => { if (on) setRes({ id, rows: [], now: Date.now() }) }); return () => { on = false } }, [id])
  const rows = res?.id === id ? res.rows : null
  if (!rows || !res) return <DeviceHistorySkeleton />
  const since = (h: number) => rows.filter((r) => r.t > res.now - h * 3_600_000)
  const uptimePct = (rs: HourStat[]) => { const n = rs.reduce((s, r) => s + r.n, 0); return n ? `${pct((100 * rs.reduce((s, r) => s + r.up, 0)) / n, 1)}` : '–' }
  // rata-rata berbobot jumlah sampel (n) per jam, bukan rata-rata dari rata-rata
  const avg = (rs: HourStat[]) => { const v = rs.filter((r) => r.avg !== null && r.n > 0); const n = v.reduce((s, r) => s + r.n, 0); return n ? `${unit((v.reduce((s, r) => s + r.avg! * r.n, 0) / n), 'ms', 1)}` : '–' }
  if (layout === 'grid') {
    const h24 = since(24)
    return (
      <div className="mt-3 grid grid-cols-3 divide-x divide-(--color-hairline) rounded-ctl border border-(--color-hairline) bg-(--color-bg) py-2 text-center tabular-nums">
        <div>
          <div className="text-micro font-title text-(--color-muted)">Uptime 24j</div>
          <div className="text-caption font-title text-(--color-fg)">{uptimePct(h24)}</div>
        </div>
        <div>
          <div className="text-micro font-title text-(--color-muted)">Uptime 7h</div>
          <div className="text-caption font-title text-(--color-fg)">{uptimePct(rows)}</div>
        </div>
        <div>
          <div className="text-micro font-title text-(--color-muted)">RTT 24j</div>
          <div className="text-caption font-title text-(--color-fg)">{avg(h24)}</div>
        </div>
      </div>
    )
  }
  return (
    <p className="mt-2 rule-t pt-2 text-caption leading-relaxed text-(--color-muted) tabular-nums">
      <span className="font-title text-(--color-fg)">{name}</span>: <span className="whitespace-nowrap">uptime 24 jam {uptimePct(since(24))}</span> · <span className="whitespace-nowrap">7 hari {uptimePct(rows)}</span> · <span className="whitespace-nowrap">RTT {avg(since(24))}</span>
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
    <div className="space-y-4 text-body">
      <section className="rounded-ctl bg-(--color-surface) p-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2 tabular-nums">
          <div className="flex flex-wrap items-baseline gap-2">
            <span className="text-body font-title text-(--color-fg)">{up}/{list.length} Normal</span>
            {down > 0 && <DeviceStatus tone="down" label={`${down} mati`} />}
            {none > 0 && <Badge variant="neutral" label={`${none} tidak dipantau`} />}
          </div>
          <span className="text-caption text-(--color-muted)">
            {!enabled ? 'Ping dimatikan' : monitored ? `${monitored} · ${SOURCE_NAME[source]} (${source === 'librenms' ? '60' : '15'} dtk)` : stale ? SOURCE_NAME[source] : 'belum ada IP valid'}
          </span>
        </div>
        {!ok && (
          <p className="mt-2 rounded-card border border-(--color-error)/40 bg-(--color-surface-error) px-2.5 py-1.5 text-caption text-(--color-error)">
            Server pemantau tidak merespons.
          </p>
        )}
        {enabled && stale && (
          <p className="mt-2 rounded-card border border-(--color-warning)/40 bg-(--color-surface-warning) px-2.5 py-1.5 text-caption text-(--color-warning)">
            {source === 'librenms' ? 'LibreNMS tidak bisa diakses' : 'Probe kampus tidak melapor'}{seen ? ` sejak ${fmtAgo(seen)} lalu` : ''}. Status live tidak diketahui; yang tampil adalah status terakhir yang diterima.
          </p>
        )}
        <label className={cx(chk, 'mt-2 mb-0')}>
          <input type="checkbox" className={check} checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> Pakai status hasil ping
        </label>
        {enabled && selectedId && <DeviceHistory id={selectedId} name={name(selectedId)} />}
      </section>

      {downList.length > 0 && (
        <section>
          <div className={secHead}>
            <span>Perangkat mati</span>
            <span className="text-caption text-(--color-error) tabular-nums">{downList.length}</span>
          </div>
          <div className="-mx-2 divide-rule">
            {downList.slice(0, 50).map((d) => {
              const b = buildings.find((q) => q.id === d.building)
              const fl = b?.floors.find((q) => q.level === d.level)?.name.trim() ?? `L${d.level + 1}`
              return (
                <ListRow
                  key={d.id}
                  as="button"
                  type="button"
                  className={rowBtn}
                  onClick={() => select(d.id, d.level, d.building)}
                  lead={<StatusDot variant="error" label="Mati" />}
                  title={d.name}
                  emphasis
                  meta={<Meta items={[b?.name.trim(), fl]} />}
                />
              )
            })}
          </div>
        </section>
      )}

      <section>
        <div className={secHead}>
          <span>Backbone &amp; antar lantai</span>
          <span className="flex items-center gap-1.5 tabular-nums">
            {bbDown > 0 && <Badge variant="error" label={`${bbDown} terganggu`} />}
            {bb.length > 0 && <span className="text-caption text-(--color-muted)">{bb.length}</span>}
          </span>
        </div>
        {bb.length === 0 ? (
          <p className={hint}>Belum ada kabel antar gedung / lantai. Di mode edit: pilih perangkat, lalu sambung kabel antar lantai / gedung.</p>
        ) : (
          <div className="-mx-2 divide-rule">
            {bb.map((r) => (
              <ListRow
                key={r.l.id}
                as="button"
                type="button"
                className={rowBtn}
                onClick={() => select(r.x.properties.id, r.x.properties.level, r.x.properties.building)}
                lead={<StatusDot variant={r.down.length ? 'error' : 'success'} label={r.down.length ? 'Terganggu' : 'Normal'} />}
                title={`${r.x.properties.name} ↔ ${r.y.properties.name}`}
                emphasis={r.down.length > 0}
                meta={<Meta items={[r.m.scope === 'backbone' ? 'Backbone' : 'Antar lantai', r.l.kind, r.down.length ? `${r.down.join(', ')} mati` : r.where]} />}
                trail={unit(r.m.meters, 'm', 0)}
              />
            ))}
          </div>
        )}
      </section>

      <section className="rule-t pt-3">
        <div className={secHead}><span>Kejadian terbaru</span></div>
        {events.length === 0 ? (
          <p className={hint}>Belum ada perubahan status.</p>
        ) : (
          <div className="-mx-2 divide-rule">
            {[...events].reverse().slice(0, 10).map((e, i) => (
              <ListRow
                key={`${e.t}-${e.id}-${i}`}
                as="button"
                type="button"
                className={rowBtn}
                onClick={() => { const d = devices.features.find((f) => f.properties.id === e.id)?.properties; if (d) select(d.id, d.level, d.building) }}
                lead={<StatusDot variant={e.status === 'up' ? 'success' : 'error'} label={e.status === 'up' ? 'Normal' : 'Mati'} />}
                title={e.name}
                meta={<Meta items={[e.status === 'up' ? 'Kembali normal' : 'Mati']} />}
                trail={<span className="text-caption text-(--color-muted)">{fmtAgo(e.t)} lalu</span>}
              />
            ))}
          </div>
        )}
        <Button href="/pemantauan" label="Buka pemantauan perangkat" variant="ghost" size="sm" width="100%" endContent={<ArrowRight aria-hidden="true" className="size-4 shrink-0" />} onClick={(e) => onLinkClick(e)} />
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
      return { ...r, n, title: dev.get(r.id)?.properties.name ?? r.id, meta: ['Titik tunggal'], hl: { kind: 'impact' as const, devices: [r.id, ...r.impact.affected], links: r.impact.lostLinks, source: r.id } }
    }
    const l = lk.get(r.id), x = l && dev.get(l.a), y = l && dev.get(l.b)
    const cab = l?.label?.trim() || (x && y ? `${x.properties.name} ↔ ${y.properties.name}` : r.id)
    const cutB = dev.get(r.impact.affected[0])?.properties.building
    const uplink = !!(x && y && l && linkMeta(l, x, y).scope === 'backbone' && cutB)
    const [title, meta] = uplink ? [`Gedung ${bName(cutB)}`, ['Uplink tunggal', `kabel ${cab}`]] : [cab, ['Tanpa cadangan']]
    return { ...r, n, title, meta, hl: { kind: 'impact' as const, devices: r.impact.affected, links: r.impact.lostLinks } }
  })
}

function SpofSection({ data, g }: { data: Data; g: ReturnType<typeof buildGraph> }) {
  const setHl = useAnalysis((s) => s.set)
  const [all, setAll] = useState(false)
  const rows = useMemo(() => spofLines(data, g), [data, g])
  const shown = all ? rows : rows.slice(0, 15)
  return (
    <section className="rule-t pt-3">
      <div className={secHead}>
        <span>Risiko redundansi</span>
        {rows.length > 0 && <span className="text-caption text-(--color-warning) tabular-nums">{rows.length} SPOF</span>}
      </div>
      {rows.length === 0 ? (
        <p className={hint}>Tidak ada titik tunggal: setiap perangkat inti dan kabel punya jalur cadangan.</p>
      ) : (
        <div className="-mx-2 divide-rule">
          {shown.map((r, i) => (
            <ListRow
              key={r.id}
              as="button"
              type="button"
              className={cx(rowBtn, i >= 15 && enterCls)}
              style={i >= 15 ? enterDelay(i - 15) : undefined}
              onClick={() => setHl(r.hl)}
              // Lead ikon 16px (bukan badge teks 5rem) supaya nama kabel "Switch 19 ↔ Router 9" muat satu baris; jenis tetap terbaca pembaca layar
              lead={
                <span className="inline-flex text-(--color-warning)">
                  {r.kind === 'device' ? <Server aria-hidden="true" className="size-4" /> : <Cable aria-hidden="true" className="size-4" />}
                  <span className="sr-only">{r.kind === 'device' ? 'Perangkat' : 'Kabel'}</span>
                </span>
              }
              title={r.title}
              meta={<Meta items={r.meta} />}
              trail={<span className="font-title">{r.n}</span>}
              trailSub="perangkat"
            />
          ))}
          {rows.length > shown.length && <span className="flex pt-1"><Button label={`Tampilkan ${rows.length - shown.length} lainnya`} variant="ghost" size="sm" onClick={() => setAll(true)} width="100%" /></span>}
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
  const showPins = usePinUi((s) => s.showPins)
  const toggleShowPins = usePinUi((s) => s.toggleShowPins)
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
    <div className="space-y-4 text-body">
      <section>
        <div className={secHead}><span>Lapisan peta</span></div>
        {view !== 'peta' ? (
          <p className={hint}>Lapisan peta &amp; coverage WiFi aktif di tampilan Peta.</p>
        ) : (
          <>
            <div className="flex flex-wrap gap-1.5">
              <label className={chip}><input type="checkbox" className={cx(check, 'size-3.5')} checked={showLinks} onChange={() => toggleView('showLinks')} /> Kabel</label>
              <label className={chip}><input type="checkbox" className={cx(check, 'size-3.5')} checked={showLabels} onChange={() => toggleView('showLabels')} /> Label</label>
              <label className={chip}><input type="checkbox" className={cx(check, 'size-3.5')} checked={showPins} onChange={toggleShowPins} /> Pin isu</label>
              <label className={chip}><input type="checkbox" className={cx(check, 'size-3.5')} checked={showCoverage} onChange={(e) => setCoverage(e.target.checked)} /> Coverage WiFi</label>
            </div>
            <TelemetryControls className="mt-2.5" />
            {showCoverage && (
              <div className="mt-2.5 rounded-ctl bg-(--color-surface) p-2.5">
                <label className={cx(label, 'mt-0')}>
                  Redaman tembok: <span className="tabular-nums">{unit(wallDb, 'dB')}</span>
                  <input type="range" className={range} min={0} max={12} value={wallDb} onChange={(e) => setWallDb(Number(e.target.value))} />
                </label>
                {!building ? (
                  <p className={cx(hint, 'my-1.5')}>Pilih gedung dulu.</p>
                ) : cov ? (
                  <>
                    <p className={cx(hint, 'my-1.5 tabular-nums')}>{cov.apCount} AP di lantai ini · area tanpa sinyal layak (&lt; −75 dBm): <strong className="font-title text-(--color-fg)">{pct(cov.deadPct, 0)}</strong></p>
                    {(cov.secondaryPct !== undefined || (cov.cciPct !== undefined && cov.cciPct > 0)) && (
                      <p className={cx(hint, 'my-1 tabular-nums')}>
                        {cov.secondaryPct !== undefined && <>Sinyal sekunder (≥ −75 dBm): <strong className="font-title text-(--color-fg)">{pct(cov.secondaryPct, 0)}</strong></>}
                        {cov.secondaryPct !== undefined && cov.cciPct !== undefined && cov.cciPct > 0 && ' · '}
                        {cov.cciPct !== undefined && cov.cciPct > 0 && <>Interferensi kanal sama (CCI): <strong className="font-title text-(--color-warn)">{pct(cov.cciPct, 0)}</strong></>}
                      </p>
                    )}
                  </>
                ) : (
                  <p className={cx(hint, 'my-1.5')}>Tidak ada AP di lantai ini.</p>
                )}
                <div className="my-1.5 flex flex-wrap items-center gap-1 text-micro text-(--color-muted) [&>i]:inline-block [&>i]:size-3 [&>i]:rounded-chip">
                  <i style={{ background: rssi[0] }} />≥−60 <i style={{ background: rssi[1] }} />≥−70 <i style={{ background: rssi[2] }} />≥−75 <i style={{ background: rssi[3] }} />lemah
                </div>
                <p className={hint}>Perkiraan model log-distance (bukan hasil ukur). Atur daya pancar AP di mode edit.</p>
              </div>
            )}
          </>
        )}
      </section>

      <section className="rule-t pt-3">
        <div className={secHead}><span>Analisis jaringan</span></div>
        <label className={cx(label, 'mt-0')}>Jalur dari
          <select className={selectCls} value={a} onChange={(e) => setA(e.target.value)}><option value="">(pilih)</option>{list.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
        </label>
        <label className={label}>ke
          <select className={selectCls} value={b} onChange={(e) => setB(e.target.value)}><option value="">(pilih)</option>{list.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
        </label>
        {a && b && a !== b && (path
          ? <p className={cx(hint, 'my-1.5 tabular-nums')}><strong className="font-title text-(--color-fg)">{unit(path.meters, 'm', 1)}</strong> · {path.links.length} kabel · {path.nodes.map(name).join(' → ')} <span className="inline-flex ml-1"><Button label="Sorot" variant="secondary" size="sm" onClick={runPath} /></span></p>
          : <p className={cx(hint, 'my-1.5')}>Tidak ada jalur kabel antara keduanya.</p>)}
        <label className={label}>Dampak jika mati
          <select className={selectCls} value={imp} onChange={(e) => setImp(e.target.value)}><option value="">(pilih)</option>{list.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
        </label>
        {impact && <p className={cx(hint, 'my-1.5 tabular-nums')}><strong className="font-title text-(--color-fg)">{impact.affected.length}</strong> perangkat ikut terputus{impact.affected.length ? `: ${impact.affected.map(name).join(', ')}` : ''}. {impact.lostLinks.length} kabel hilang. <span className="inline-flex ml-1"><Button label="Sorot" variant="secondary" size="sm" onClick={runImpact} /></span></p>}
        {hl && <span className="inline-flex mt-1"><Button label={`Hapus sorotan (${hl.kind === 'path' ? 'jalur' : 'dampak'})`} variant="ghost" size="sm" onClick={() => setHl(null)} /></span>}
      </section>

      <SpofSection data={data} g={g} />

      <section className="rule-t pt-3">
        <div className={secHead}><span>Laporan &amp; ekspor</span></div>
        <div className="my-2 flex flex-wrap gap-1.5">
          <Button label={`PDF ${buildingId ? 'gedung ini' : 'semua gedung'}`} variant="secondary" size="sm" isLoading={busy === 'pdf'} isDisabled={!!busy} onClick={() => run('pdf', () => exportPdf(data, buildingId ? { building: buildingId } : undefined, live))} />
          <Button label="Excel inventaris" variant="secondary" size="sm" isLoading={busy === 'xlsx'} isDisabled={!!busy} onClick={() => run('xlsx', () => exportXlsx(data, live))} />
          <Button label={`Label QR ${buildingId ? 'gedung ini' : 'semua'}`} variant="secondary" size="sm" isLoading={busy === 'qr'} isDisabled={!!busy} tooltip="Label tempel dengan QR: dipindai membuka peta di perangkat itu" onClick={() => run('qr', () => exportLabels(data, location.origin, buildingId ? { building: buildingId } : undefined))} />
        </div>
        <p className={hint}>PDF: denah per lantai + tabel perangkat, kabel &amp; BOM. Excel: sheet Perangkat, Kabel &amp; BOM Kabel.</p>
      </section>
    </div>
  )
}
