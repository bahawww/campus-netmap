import { useEffect, useMemo, useState } from 'react'
import type { Data } from '../dataStore'
import { coverageCached } from '../coverage'
import { history, useLive, type HourStat } from '../live'
import { useMapStore } from '../store'
import { usePinUi } from '../pins'
import { check, chip, chk, cx, hint, label, range } from '../ui'
import { DeviceHistorySkeleton } from './Skeletons'
import { MAP } from '../mapPalette'
import { useTheme } from '../theme'
import { pct, unit } from '../format'
import { TelemetryControls } from './TelemetryControls'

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

// Isi lipatan "Tampilan peta" di sidebar: lapisan, pewarnaan, sumber status, dan coverage WiFi
export function MapDisplay({ data }: { data: Data }) {
  const { devices, buildings } = data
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
  const enabled = useLive((s) => s.enabled)
  const setEnabled = useLive((s) => s.setEnabled)

  const dark = useTheme((s) => s.dark)
  const rssi = (dark ? MAP.dark : MAP.light).rssi
  const building = buildings.find((x) => x.id === buildingId)
  const cov = useMemo(() => (showCoverage && building ? coverageCached(building, level, data.rooms, devices, wallDb) : null), [showCoverage, building, level, data.rooms, devices, wallDb])

  return (
    <div className="space-y-2.5 text-body">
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
                      {cov.cciPct !== undefined && cov.cciPct > 0 && <>Interferensi kanal sama (CCI): <strong className="font-title text-(--color-warning)">{pct(cov.cciPct, 0)}</strong></>}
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
      <label className={cx(chk, 'mb-0')}>
        <input type="checkbox" className={check} checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> Pakai status hasil ping
      </label>
    </div>
  )
}
