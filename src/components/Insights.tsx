import { ToggleButton } from '@astryxdesign/core/ToggleButton'
import { useEffect, useMemo, useState } from 'react'
import * as stylex from '@stylexjs/stylex'
import type { Data } from '../dataStore'
import { coverageCached } from '../coverage'
import { history, useLive, type HourStat } from '../live'
import { useMapStore } from '../store'
import { usePinUi } from '../pins'
import { bp, c, motion, r } from '../styles/app.stylex'
import { fw, t, u } from '../styles/ui'
import { kit } from '../styles/kit'
import { DeviceHistorySkeleton } from './Skeletons'
import { MAP } from '../mapPalette'
import { useTheme } from '../theme'
import { pct, unit } from '../format'
import { TelemetryControls } from './TelemetryControls'

// Baris daftar yang bisa diklik (D4): padding baris padat + hover 120ms
export const rowBtnStyle = stylex.create({
  btn: {
    width: '100%',
    cursor: 'pointer',
    borderRadius: r.ctl,
    paddingInline: '0.5rem',
    paddingBlock: '0.625rem',
    textAlign: 'left',
    transitionProperty: 'background-color',
    transitionDuration: motion.fast,
    transitionTimingFunction: motion.ease,
    backgroundColor: { default: null, ':hover': { default: null, [bp.hover]: c.surface } },
    outlineStyle: { default: null, ':focus-visible': 'solid' },
    outlineWidth: { default: null, ':focus-visible': 2 },
    outlineColor: { default: null, ':focus-visible': c.accent },
  },
}).btn
// Sama dengan rowBtnStyle, untuk pemanggil lama yang masih memakai className string
export const rowBtn = stylex.props(rowBtnStyle).className ?? ''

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
      <div {...stylex.props(s.grid)}>
        <div {...stylex.props(s.cell)}>
          <div {...stylex.props(t.micro, fw.title, s.muted)}>Uptime 24j</div>
          <div {...stylex.props(t.caption, fw.title, s.fg)}>{uptimePct(h24)}</div>
        </div>
        <div {...stylex.props(s.cell)}>
          <div {...stylex.props(t.micro, fw.title, s.muted)}>Uptime 7h</div>
          <div {...stylex.props(t.caption, fw.title, s.fg)}>{uptimePct(rows)}</div>
        </div>
        <div>
          <div {...stylex.props(t.micro, fw.title, s.muted)}>RTT 24j</div>
          <div {...stylex.props(t.caption, fw.title, s.fg)}>{avg(h24)}</div>
        </div>
      </div>
    )
  }
  return (
    <p {...stylex.props(u.ruleT, t.caption, s.hist)}>
      <span {...stylex.props(fw.title, s.fg)}>{name}</span>: <span {...stylex.props(s.nowrap)}>uptime 24 jam {uptimePct(since(24))}</span> · <span {...stylex.props(s.nowrap)}>7 hari {uptimePct(rows)}</span> · <span {...stylex.props(s.nowrap)}>RTT {avg(since(24))}</span>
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
    <div {...stylex.props(t.body)}>
      {view !== 'peta' ? (
        <p {...stylex.props(kit.hint, s.sp)}>Lapisan peta &amp; coverage WiFi aktif di tampilan Peta.</p>
      ) : (
        <>
          <div {...stylex.props(s.toggles, s.sp)} role="group" aria-label="Lapisan peta">
            {([['Kabel', showLinks, () => toggleView('showLinks')], ['Label', showLabels, () => toggleView('showLabels')], ['Pin isu', showPins, toggleShowPins], ['Coverage WiFi', showCoverage, () => setCoverage(!showCoverage)]] as const).map(([text, on, flip]) => (
              <ToggleButton key={text} size="sm" label={text} isPressed={on} onPressedChange={flip} />
            ))}
          </div>
          <TelemetryControls xstyle={s.gap} />
          {showCoverage && (
            <div {...stylex.props(s.cov, s.gap)}>
              <label {...stylex.props(kit.label, s.mt0)}>
                Redaman tembok: <span {...stylex.props(s.tab)}>{unit(wallDb, 'dB')}</span>
                {/* native: Astryx tidak punya slider; satu-satunya rentang di panel peta */}
                <input type="range" {...stylex.props(kit.range, kit.labelField)} min={0} max={12} value={wallDb} onChange={(e) => setWallDb(Number(e.target.value))} />
              </label>
              {!building ? (
                <p {...stylex.props(kit.hint, s.my15)}>Pilih gedung dulu.</p>
              ) : cov ? (
                <>
                  <p {...stylex.props(kit.hint, s.my15, s.tab)}>{cov.apCount} AP di lantai ini · area tanpa sinyal layak (&lt; −75 dBm): <strong {...stylex.props(fw.title, s.fg)}>{pct(cov.deadPct, 0)}</strong></p>
                  {(cov.secondaryPct !== undefined || (cov.cciPct !== undefined && cov.cciPct > 0)) && (
                    <p {...stylex.props(kit.hint, s.my1, s.tab)}>
                      {cov.secondaryPct !== undefined && <>Sinyal sekunder (≥ −75 dBm): <strong {...stylex.props(fw.title, s.fg)}>{pct(cov.secondaryPct, 0)}</strong></>}
                      {cov.secondaryPct !== undefined && cov.cciPct !== undefined && cov.cciPct > 0 && ' · '}
                      {cov.cciPct !== undefined && cov.cciPct > 0 && <>Interferensi kanal sama (CCI): <strong {...stylex.props(fw.title, s.warn)}>{pct(cov.cciPct, 0)}</strong></>}
                    </p>
                  )}
                </>
              ) : (
                <p {...stylex.props(kit.hint, s.my15)}>Tidak ada AP di lantai ini.</p>
              )}
              <div {...stylex.props(t.micro, s.legend)}>
                <i {...stylex.props(s.sw)} style={{ background: rssi[0] }} />≥−60 <i {...stylex.props(s.sw)} style={{ background: rssi[1] }} />≥−70 <i {...stylex.props(s.sw)} style={{ background: rssi[2] }} />≥−75 <i {...stylex.props(s.sw)} style={{ background: rssi[3] }} />lemah
              </div>
              <p {...stylex.props(kit.hint)}>Perkiraan model log-distance (bukan hasil ukur). Atur daya pancar AP di mode edit.</p>
            </div>
          )}
        </>
      )}
      <label {...stylex.props(kit.chk, s.mb0)}>
        {/* native: di dalam baris kit.chk sidebar peta (kit.chk + kit.check), tidak tertangkap gate */}
        <input type="checkbox" {...stylex.props(kit.check)} checked={enabled} onChange={(e) => setEnabled(e.target.checked)} /> Pakai status hasil ping
      </label>
    </div>
  )
}

const s = stylex.create({
  grid: { marginTop: '0.75rem', display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', borderRadius: r.ctl, borderWidth: 1, borderStyle: 'solid', borderColor: c.hairline, backgroundColor: c.bg, paddingBlock: '0.5rem', textAlign: 'center', fontVariantNumeric: 'tabular-nums' },
  cell: { borderInlineEndWidth: 1, borderInlineEndStyle: 'solid', borderInlineEndColor: c.hairline },
  muted: { color: c.muted },
  fg: { color: c.fg },
  warn: { color: c.warning },
  hist: { marginTop: '0.5rem', paddingTop: '0.5rem', lineHeight: 1.625, color: c.muted, fontVariantNumeric: 'tabular-nums' },
  nowrap: { whiteSpace: 'nowrap' },
  toggles: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '0.375rem' },
  sp: { marginBottom: '0.625rem' },
  gap: { marginTop: '0.625rem', marginBottom: '0.625rem' },
  cov: { borderRadius: r.ctl, backgroundColor: c.surface, padding: '0.625rem' },
  mt0: { marginTop: 0 },
  mb0: { marginBottom: 0 },
  tab: { fontVariantNumeric: 'tabular-nums' },
  my15: { marginBlock: '0.375rem' },
  my1: { marginBlock: '0.25rem' },
  legend: { marginBlock: '0.375rem', display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.25rem', color: c.muted },
  sw: { display: 'inline-block', width: '0.75rem', height: '0.75rem', borderRadius: r.chip },
})
