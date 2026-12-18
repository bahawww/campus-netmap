import { ToggleButton } from '../ui'
import { cn } from '../ui/cn'
import { useEffect, useMemo, useState } from 'react'
import type { Data } from '../dataStore'
import { coverageCached } from '../coverage'
import { history, useLive, type HourStat } from '../live'
import { useMapStore } from '../store'
import { usePinUi } from '../pins'
import { DeviceHistorySkeleton } from './Skeletons'
import { MAP } from '../mapPalette'
import { useTheme } from '../theme'
import { pct, unit } from '../format'
import { TelemetryControls } from './TelemetryControls'

// Uptime & RTT perangkat terpilih: 24 jam dan 7 hari terakhir (agregat per jam dari server)
export function DeviceHistory({ id, name, layout = 'inline' }: { id: string; name: string; layout?: 'inline' | 'grid' }) {
  const [res, setRes] = useState<{ id: string; rows: HourStat[]; now: number } | null>(null)
  useEffect(() => { let on = true; history(id).then((rows) => { if (on) setRes({ id, rows, now: Date.now() }) }, () => { if (on) setRes({ id, rows: [], now: Date.now() }) }); return () => { on = false } }, [id])
  const rows = res?.id === id ? res.rows : null
  if (!rows || !res) return <DeviceHistorySkeleton />
  const since = (h: number) => rows.filter((r) => r.t > res.now - h * 3_600_000)
  const uptimePct = (rs: HourStat[]) => { const n = rs.reduce((s, r) => s + r.n, 0); return n ? `${pct((100 * rs.reduce((s, r) => s + r.up, 0)) / n, 1)}` : '—' }
  // rata-rata berbobot jumlah sampel (n) per jam, bukan rata-rata dari rata-rata
  const avg = (rs: HourStat[]) => { const v = rs.filter((r) => r.avg !== null && r.n > 0); const n = v.reduce((s, r) => s + r.n, 0); return n ? `${unit((v.reduce((s, r) => s + r.avg! * r.n, 0) / n), 'ms', 1)}` : '—' }
  if (layout === 'grid') {
    const h24 = since(24)
    return (
      <div className="mt-3 grid grid-cols-3 rounded-tile border-0 bg-fill-tertiary py-2 text-center tabular-nums">
        <div className="border-e border-hairline">
          <div className="text-micro font-title text-muted">Uptime 24 jam</div>
          <div className="text-caption font-title text-fg">{uptimePct(h24)}</div>
        </div>
        <div className="border-e border-hairline">
          <div className="text-micro font-title text-muted">Uptime 7 hari</div>
          <div className="text-caption font-title text-fg">{uptimePct(rows)}</div>
        </div>
        <div>
          <div className="text-micro font-title text-muted">RTT 24 jam</div>
          <div className="text-caption font-title text-fg">{avg(h24)}</div>
        </div>
      </div>
    )
  }
  return (
    <p className="rule-t mt-2 pt-2 text-caption leading-relaxed text-muted tabular-nums">
      <span className="font-title text-fg">{name}</span>: <span className="whitespace-nowrap">uptime 24 jam {uptimePct(since(24))}</span> · <span className="whitespace-nowrap">7 hari {uptimePct(rows)}</span> · <span className="whitespace-nowrap">RTT {avg(since(24))}</span>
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
    <div className="text-body">
      {view !== 'peta' ? (
        <p className="mb-2 text-caption leading-relaxed text-muted">Lapisan peta &amp; coverage WiFi aktif di tampilan Peta.</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2 mb-2" role="group" aria-label="Lapisan peta">
            {([['Kabel', showLinks, () => toggleView('showLinks')], ['Label', showLabels, () => toggleView('showLabels')], ['Pin isu', showPins, toggleShowPins], ['Coverage WiFi', showCoverage, () => setCoverage(!showCoverage)]] as const).map(([text, on, flip]) => (
              <ToggleButton key={text} className={cn(on ? '!bg-surface-accent ring-1 ring-inset ring-accent' : 'bg-fill-secondary-btn')} size="sm" label={text} isPressed={on} onPressedChange={flip} />
            ))}
          </div>
          <TelemetryControls className="my-2" />
          {showCoverage && (
            <div className="rounded-ctl bg-surface p-2 mt-2 mb-2">
              <label className="text-caption block text-muted mt-0">
                Redaman tembok: <span className="tabular-nums">{unit(wallDb, 'dB')}</span>
                {/* native: Astryx tidak punya slider; satu-satunya rentang di panel peta */}
                <input type="range" className="w-full cursor-pointer accent-accent mt-1" min={0} max={12} value={wallDb} onChange={(e) => setWallDb(Number(e.target.value))} />
              </label>
              {!building ? (
                <p className="my-1 text-caption leading-relaxed text-muted">Pilih gedung dulu.</p>
              ) : cov ? (
                <>
                  <p className="my-1 text-caption leading-relaxed text-muted tabular-nums">{cov.apCount} AP di lantai ini · area tanpa sinyal layak (&lt; −75 dBm): <strong className="font-title text-fg">{pct(cov.deadPct, 0)}</strong></p>
                  {(cov.secondaryPct !== undefined || (cov.cciPct !== undefined && cov.cciPct > 0)) && (
                    <p className="my-1 text-caption leading-relaxed text-muted tabular-nums">
                      {cov.secondaryPct !== undefined && <>Sinyal sekunder (≥ −75 dBm): <strong className="font-title text-fg">{pct(cov.secondaryPct, 0)}</strong></>}
                      {cov.secondaryPct !== undefined && cov.cciPct !== undefined && cov.cciPct > 0 && ' · '}
                      {cov.cciPct !== undefined && cov.cciPct > 0 && <>Interferensi kanal sama (CCI): <strong className="font-title text-warning">{pct(cov.cciPct, 0)}</strong></>}
                    </p>
                  )}
                </>
              ) : (
                <p className="my-1 text-caption leading-relaxed text-muted">Tidak ada AP di lantai ini.</p>
              )}
              <div className="text-micro my-1 flex flex-wrap items-center gap-1 text-muted">
                <i className="inline-block w-3 h-3 rounded-none" style={{ background: rssi[0] }} />≥−60 <i className="inline-block w-3 h-3 rounded-none" style={{ background: rssi[1] }} />≥−70 <i className="inline-block w-3 h-3 rounded-none" style={{ background: rssi[2] }} />≥−75 <i className="inline-block w-3 h-3 rounded-none" style={{ background: rssi[3] }} />lemah
              </div>
              <p className="text-caption leading-relaxed text-muted">Perkiraan model log-distance (bukan hasil ukur). Atur daya pancar AP di mode edit.</p>
            </div>
          )}
        </>
      )}
      <label className="text-caption mt-2 mb-0 flex cursor-pointer items-center gap-2 text-muted">
        {/* native: di dalam baris kit.chk sidebar peta (kit.chk + kit.check), tidak tertangkap gate */}
        <input type="checkbox" className="w-4 h-4 shrink-0 cursor-pointer accent-accent" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> Pakai status hasil ping
      </label>
    </div>
  )
}
