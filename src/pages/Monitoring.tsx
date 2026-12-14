// Halaman /pemantauan: telemetri ping/RTT, dampak perangkat down, pola topologi, kejadian, dan integrasi LibreNMS.
// Dibangun di atas primitif bersama dan token peran --color-* (PLAN.md §6, §10 Q3).
import { usePhone } from '../shell/phone'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowRight, Download, ExternalLink, MapPin } from '../icons'
import { retryData, useDataStore, type Data } from '../dataStore'
import { buildGraph, impactOf } from '../analysis'
import {
  SOURCE_NAME,
  buildingHealth,
  countStatus,
  effStatus,
  fmtAgo,
  librenms as fetchLnms,
  nms as fetchNms,
  useLive,
  useLiveDevices,
  type HourPoint,
  type Lnms,
  type Nms,
} from '../live'
import { exportEventsCsv, exportXlsx } from '../report'
import Shell from '../shell/Shell'
import { navigate, onLinkClick, useQueryState } from '../router'
import { KIND_NAME, classifyTopology, patternHealth, type Health, type Pattern } from '../topology/classify'
import type { DeviceProps, DeviceType } from '../types'
import { floorName } from '../dataUtil'
import { AreaChart } from '../formwork/AreaChart'
import { StatStrip } from '../formwork/StatStrip'
import { PageHeader } from '../components/PageHeader'
import { TrafficSection } from './NetworkPressure'
import { MonitoringSkeleton } from '../components/Skeletons'
import { ErrorState } from '../components/ErrorState'
import { DataState } from '../components/DataState'
import { toast } from '../toast'
import { Panel, RouterLink, StatusText, type Tone } from '../components/Panel'
import { Button } from '@astryxdesign/core/Button'
import { IconButton } from '@astryxdesign/core/IconButton'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { Table } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { num, pct, unit, THIN_SP } from '../format'
import { flatNote, hhmm } from '../availNote'
import { ListRow, Meta, Ticker } from '../components/Row'
import { EmptyFigure } from '../components/EmptyFigure'
import { enterDelay } from '../formwork/styles'
import * as stylex from '@stylexjs/stylex'
import { bp, c, motion, r } from '../styles/app.stylex'
import { fw, t, u, withClass } from '../styles/ui'

const styles = stylex.create({
  page: { display: 'flex', flexDirection: 'column', gap: '1.5rem', maxWidth: 1440, marginInline: 'auto', color: c.fg },
  shrink0: { flexShrink: 0 },
  fg: { color: c.fg },
  muted: { color: c.muted },
  tabular: { fontVariantNumeric: 'tabular-nums' },
  minW0: { minWidth: 0 },
  grow: { minWidth: 0, flex: 1 },
  col: { display: 'flex', flexDirection: 'column' },
  alert: {
    borderRadius: r.card,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: 'color-mix(in oklab, var(--color-warning) 40%, transparent)',
    backgroundColor: c.surfaceWarning,
    paddingInline: '1rem',
    paddingBlock: '0.75rem',
    color: c.warning,
  },
  grid: { display: 'grid', alignItems: 'flex-start', gap: '1rem', gridTemplateColumns: { default: 'repeat(1, minmax(0, 1fr))', [bp.xl]: 'repeat(12, minmax(0, 1fr))' } },
  span7: { gridColumn: { default: null, [bp.xl]: 'span 7 / span 7' } },
  span5: { gridColumn: { default: null, [bp.xl]: 'span 5 / span 5' } },
  span6: { gridColumn: { default: null, [bp.xl]: 'span 6 / span 6' } },
  chart: { display: 'flex', flexDirection: 'column', gap: '0.5rem' },
  downItem: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.75rem',
    paddingTop: { default: '0.75rem', ':first-child': 0 },
    paddingBottom: { default: '0.75rem', ':nth-last-child(1)': 0 },
  },
  underlineHover: { textDecorationLine: { default: null, ':hover': { default: null, [bp.hover]: 'underline' } } },
  wide: { display: { default: 'none', '@container (width >= 48rem)': 'block' } },
  narrow: { display: { default: 'flex', '@container (width >= 48rem)': 'none' }, flexDirection: 'column' },
  cell: { display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  listRow: {
    paddingTop: { default: '0.625rem', ':first-child': 0 },
    paddingBottom: { default: '0.625rem', ':nth-last-child(1)': 0 },
  },
  evMeta: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem' },
  time: { fontVariantNumeric: 'tabular-nums', color: c.subtle },
  scroll: { maxHeight: '20rem', overflowY: 'auto' },
  alertItem: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '0.75rem',
    paddingTop: { default: '0.75rem', ':first-child': 0 },
    paddingBottom: { default: '0.75rem', ':nth-last-child(1)': 0 },
  },
  alertMain: { display: 'flex', minWidth: 0, flex: 1, alignItems: 'flex-start', gap: '0.75rem' },
  alertName: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: c.fg },
  trunc: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  stack3: { display: 'flex', flexDirection: 'column', gap: '0.75rem' },
  h3: { marginBottom: '0.5rem' },
  unmatched: { maxHeight: '9rem', overflowY: 'auto' },
  unmatchedItem: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', paddingBlock: '0.5rem' },
  mono: { flexShrink: 0, fontFamily: 'var(--font-mono)', color: c.muted },
  bldGrid: {
    display: 'grid',
    gap: '0.5rem',
    gridTemplateColumns: {
      default: 'repeat(1, minmax(0, 1fr))',
      '@container (32rem <= width < 56rem)': 'repeat(2, minmax(0, 1fr))',
      '@container (width >= 56rem)': 'repeat(3, minmax(0, 1fr))',
    },
  },
  bld: {
    display: 'flex',
    minHeight: '2.75rem',
    width: '100%',
    cursor: 'pointer',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '0.75rem',
    borderRadius: r.ctl,
    backgroundColor: { default: c.bg, ':hover': { default: c.bg, [bp.hover]: c.surface2 } },
    paddingInline: '0.75rem',
    paddingBlock: '0.5rem',
    textAlign: 'left',
    transitionProperty: 'background-color',
    transitionDuration: motion.fast,
    transitionTimingFunction: motion.ease,
    outlineStyle: { default: null, ':focus-visible': 'solid' },
    outlineWidth: { default: null, ':focus-visible': 2 },
    outlineColor: { default: null, ':focus-visible': c.accent },
    outlineOffset: { default: null, ':focus-visible': 2 },
  },
  bldName: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: c.fg },
  foot: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', columnGap: '0.75rem', rowGap: '0.25rem', paddingTop: '0.75rem', color: c.subtle },
  footLink: {
    display: 'inline-flex',
    alignItems: 'center',
    gap: '0.25rem',
    color: c.accent,
    textDecorationLine: { default: null, ':hover': { default: null, [bp.hover]: 'underline' } },
  },
  loading: { marginInline: 'auto', width: '100%', maxWidth: '28rem' },
})

type ChartMode = 'avail' | 'rtt'
type EventFilter = 'semua' | 'down' | 'up'

const CHART_MODES: readonly ChartMode[] = ['avail', 'rtt']
const EVENT_FILTERS: readonly EventFilter[] = ['semua', 'down', 'up']
const EVENTS_SHOWN = 8 // sisanya lewat "Tampilkan semua" (M11), tanpa scroll dalam panel

const TIER: Record<DeviceType, number> = { router: 0, switch: 1, server: 1, ap: 2 }

const HEALTH_TONE: Record<Health, { tone: Tone; label: string }> = {
  ok: { tone: 'up', label: 'Normal' },
  degraded: { tone: 'warning', label: 'Sebagian mati' },
  split: { tone: 'down', label: 'Terputus' },
  down: { tone: 'down', label: 'Mati' },
  unknown: { tone: 'unknown', label: 'Tak diketahui' },
}

const BLD_TONE: Record<'online' | 'warning' | 'down' | 'unknown', { tone: Tone; label: string }> = {
  online: { tone: 'up', label: 'Normal' },
  warning: { tone: 'warning', label: 'Peringatan' },
  down: { tone: 'down', label: 'Mati' },
  unknown: { tone: 'unknown', label: 'Tak diketahui' },
}

const SEV_TONE: Record<string, Tone> = { critical: 'down', warning: 'warning', ok: 'up' }
const SEV_LABEL: Record<string, string> = { critical: 'Kritis', warning: 'Peringatan', ok: 'Normal' }

const SEV_RANK = (s: string) => {
  const i = ['critical', 'warning', 'ok'].indexOf(s)
  return i < 0 ? 3 : i
}

const pctOf = (v: number | null | undefined) =>
  v === null || v === undefined ? '-' : pct(v * 100, v >= 0.9995 ? 0 : 1)

const ms = (v: number | null | undefined) =>
  v === null || v === undefined ? '-' : unit(v < 10 ? v : Math.round(v), 'ms', v < 10 ? 1 : 0)

function Monitoring({ data }: { data: Data }) {
  const live = useLiveDevices()
  const events = useLive((s) => s.events)
  const source = useLive((s) => s.source)
  const stale = useLive((s) => s.stale)
  const seen = useLive((s) => s.seen)

  const [stats, setStats] = useState<Nms | null>(null)
  const [lnms, setLnms] = useState<Lnms | null>(null)
  const [nmsErr, setNmsErr] = useState(false)
  const [lnmsErr, setLnmsErr] = useState(false)
  const [busy, setBusy] = useState(false)
  const [allEvents, setAllEvents] = useState(false)

  const [mode, setMode] = useQueryState<ChartMode>('mode', 'avail', CHART_MODES)
  const [eventFilter, setEventFilter] = useQueryState<EventFilter>('kejadian', 'semua', EVENT_FILTERS)

  const loadTelemetry = useCallback(() => {
    let active = true
    fetchNms().then(
      (s) => { if (active) { setStats(s); setNmsErr(false) } },
      () => { if (active) setNmsErr(true) },
    )
    fetchLnms().then(
      (x) => { if (active) { setLnms(x); setLnmsErr(false) } },
      () => { if (active) setLnmsErr(true) },
    )
    return () => { active = false }
  }, [])

  useEffect(() => {
    let cleanup = loadTelemetry()
    const timer = setInterval(() => {
      if (document.hidden) return
      cleanup()
      cleanup = loadTelemetry()
    }, 30_000)
    return () => {
      cleanup()
      clearInterval(timer)
    }
  }, [loadTelemetry])

  const { devices: devFc, links } = data
  const devs = useMemo(() => devFc.features.map((f) => f.properties), [devFc])
  const stOf = useCallback((d: DeviceProps) => effStatus(d, live), [live])
  const bName = (id: string) => data.buildings.find((b) => b.id === id)?.name ?? id
  const placeOf = (d: DeviceProps) => {
    const b = data.buildings.find((x) => x.id === d.building)
    return [b?.name ?? '?', floorName(b, d.level), d.room].filter(Boolean) as string[]
  }
  const openMap = (d: DeviceProps) => navigate(`/digital-twin?node=${encodeURIComponent(d.id)}`)

  const graph = useMemo(() => buildGraph(devFc, links), [devFc, links])
  const { counts, impactEach, downDevices } = useMemo(() => {
    const c = countStatus(devs, live)
    const downList = devs.filter((d) => effStatus(d, live) === 'down')
    const each = new Map(downList.map((d) => [d.id, impactOf(graph, devFc, [d.id]).affected.length]))
    const sorted = [...downList].sort(
      (a, b) => (each.get(b.id) ?? 0) - (each.get(a.id) ?? 0) || (live[a.id]?.since ?? 0) - (live[b.id]?.since ?? 0),
    )
    return { counts: c, impactEach: each, downDevices: sorted }
  }, [devs, live, graph, devFc])

  const hours = useMemo(() => stats?.hours ?? [], [stats?.hours])
  const tot = hours.reduce((s, h) => ({ n: s.n + h.n, up: s.up + h.up }), { n: 0, up: 0 })
  const rtts = hours.filter((h) => h.avg !== null && h.n > 0)
  const rttN = rtts.reduce((s, h) => s + h.n, 0)
  const avgRtt = rttN ? rtts.reduce((s, h) => s + h.avg! * h.n, 0) / rttN : null

  const availSeries = useMemo(
    () => hours.map((h) => (h.n ? Math.round((h.up / h.n) * 1000) / 10 : null)),
    [hours],
  )
  const rttSeries = useMemo(() => hours.map((h) => h.avg), [hours])
  const hourLabels = useMemo(() => hours.map((h) => hhmm(h.t)), [hours])
  const flat = useMemo(() => (mode === 'avail' ? flatNote(hours) : null), [hours, mode])

  const worst = hours.reduce<HourPoint | null>((a, h) => (h.n && (!a || h.up / h.n < a.up / a.n) ? h : a), null)
  const peakRtt = hours.reduce<HourPoint | null>((a, h) => (h.avg !== null && (!a || h.avg > a.avg!) ? h : a), null)

  const perBuilding = useMemo(
    () =>
      data.buildings
        .map((b) => {
          const c = countStatus(devs.filter((d) => d.building === b.id), live)
          return { b, c, health: buildingHealth(c) }
        })
        .filter((r) => r.c.total)
        .sort((a, b) => b.c.down - a.c.down || a.b.name.localeCompare(b.b.name)),
    [data.buildings, devs, live],
  )

  const cls = useMemo(
    () => classifyTopology(devs.map((d) => ({ id: d.id, name: d.name, tier: TIER[d.type] })), links.map((l) => ({ id: l.id, a: l.a, b: l.b }))),
    [devs, links],
  )
  const nameOf = (id: string) => devs.find((d) => d.id === id)?.name ?? id
  const patterns = useMemo(
    () =>
      cls.patterns
        .map((p) => ({ p, h: patternHealth(p, links, (id) => { const d = devs.find((x) => x.id === id); return d ? stOf(d) : 'none' }) }))
        .sort((a, b) => ['down', 'split', 'degraded', 'unknown', 'ok'].indexOf(a.h.health) - ['down', 'split', 'degraded', 'unknown', 'ok'].indexOf(b.h.health)),
    [cls.patterns, links, devs, stOf],
  )
  const describe = (p: Pattern) =>
    p.kind === 'star'
      ? `hub ${nameOf(p.hub!)}, ${p.members.length - 1} cabang`
      : `${p.members.length} perangkat: ${p.members.slice(0, 4).map(nameOf).join(', ')}${p.members.length > 4 ? ', …' : ''}`

  const L = lnms?.enabled ? lnms : null
  const lAlerts = useMemo(
    () => (L ? [...L.alerts].sort((a, b) => SEV_RANK(a.severity) - SEV_RANK(b.severity) || b.timestamp.localeCompare(a.timestamp)) : []),
    [L],
  )
  const lMatched = L ? Object.keys(L.devices).length : 0

  const filteredEvents = useMemo(() => {
    const rev = [...events].reverse()
    if (eventFilter === 'semua') return rev.slice(0, 30)
    return rev.filter((e) => e.status === eventFilter).slice(0, 30)
  }, [events, eventFilter])

  const phone = usePhone()
  const exportBtn = (
    <Button
      label={busy ? 'Menyiapkan…' : 'Ekspor Excel'}
      isIconOnly={phone} // bilah ponsel sempit: tombol berteks menutupi judul
      variant="secondary"
      size="md"
      isLoading={busy}
      icon={<Download aria-hidden="true" size={16} {...stylex.props(styles.shrink0)} />}
      onClick={() => {
        setBusy(true)
        exportXlsx(data, live)
          .then(() => toast.success('Laporan Excel berhasil diunduh.'))
          .catch(() => toast.error('Gagal mengekspor laporan Excel.'))
          .finally(() => setBusy(false))
      }}
    />
  )

  const staleMsg = L?.error
    ? `Gagal mengambil data LibreNMS: ${L.error}`
    : stale
      ? `${source === 'librenms' ? 'LibreNMS tidak bisa diakses' : 'Probe kampus tidak melapor'}${seen ? ` sejak ${fmtAgo(seen)} lalu` : ''}. Status live tidak diketahui; yang tampil adalah status manual.`
      : lnmsErr
        ? 'Gagal memuat data LibreNMS dari server; yang tampil bisa sudah lama.'
        : L?.stale
          ? 'Data LibreNMS sudah lama (server gagal menyegarkan).'
          : null

  const stats4 = [
    {
      id: 'online',
      label: 'Perangkat terpantau',
      value: `${counts.up}/${counts.monitored}`,
      note: `${counts.down ? `${counts.down} perangkat offline` : 'semua terpantau online'}${counts.none ? `, ${counts.none} tanpa data` : ''}`,
    },
    {
      id: 'avail',
      label: 'Ketersediaan 24 jam',
      value: stats ? pctOf(tot.n ? tot.up / tot.n : null) : '-',
      note: 'semua hasil ping per jam',
    },
    {
      id: 'rtt',
      label: 'Rata-rata latensi',
      value: stats ? ms(avgRtt) : '-',
      note: peakRtt ? `puncak ${ms(peakRtt.avg)} pukul ${hhmm(peakRtt.t)}` : 'belum ada sampel RTT',
    },
    L
      ? {
          id: 'lnms',
          label: 'Alert LibreNMS',
          value: String(lAlerts.length),
          note: `${lAlerts.filter((a) => a.severity === 'critical').length} kritis`,
        }
      : {
          id: 'topo',
          label: 'Pola topologi',
          value: String(cls.patterns.length),
          note: cls.overall,
        },
  ]

  return (
    <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Pemantauan' }]} mobileActions={exportBtn}>
      <div {...stylex.props(styles.page, t.body)}>
        {/* Satu aksi sekunder per area: tautan ke alarm dan perangkat ada di kartu masing-masing, bukan di header */}
        <PageHeader
          title="Pemantauan telemetri"
          subtitle="Telemetri ping/RTT per jam, pola kesehatan topologi, dan sinkronisasi NMS."
          actions={!phone && exportBtn} // desktop: sejajar judul, bukan baris sendiri di atasnya
        />

        {staleMsg && (
          <div role="alert" {...stylex.props(styles.alert, t.caption)}>
            {staleMsg}
          </div>
        )}

        {/* Tile polos tanpa sparkline (keputusan Showcase Opsi 0) */}
        <StatStrip items={stats4} label="Ringkasan telemetri" />

        {/* Baris 1: Grafik telemetri 7 col + Perangkat down berdampak 5 col, berdampingan baru di xl (D8) */}
        <div {...stylex.props(styles.grid)}>
          <Panel
            xstyle={styles.span7}
            title={mode === 'avail' ? 'Ketersediaan jaringan' : 'Latensi jaringan'}
            subtitle={mode === 'avail' ? 'Persen hasil ping normal per jam, 24 jam terakhir' : 'Rata-rata RTT (ms) per jam, 24 jam terakhir'}
            meta={
              <SegmentedControl size="sm" value={mode} onChange={(v) => setMode(v as ChartMode)} label="Mode grafik telemetri">
                <SegmentedControlItem value="avail" label="Ketersediaan" />
                <SegmentedControlItem value="rtt" label="Latensi" />
              </SegmentedControl>
            }
            footer={
              <Meta
                xstyle={styles.tabular}
                items={[
                  mode === 'avail'
                    ? (worst ? `Terendah ${pctOf(worst.up / worst.n)} pukul ${hhmm(worst.t)}` : 'Belum ada data')
                    : (peakRtt ? `Puncak ${ms(peakRtt.avg)} pukul ${hhmm(peakRtt.t)}` : 'Belum ada data'),
                  'Sumbu Y mulai dari 0',
                ]}
              />
            }
          >
            {!stats && !nmsErr ? (
              <Skeleton width="100%" height={220} radius={2} />
            ) : nmsErr && !stats ? (
              <ErrorState
                title="Gagal memuat statistik per jam"
                description="Endpoint /api/nms tidak dapat dijangkau."
                onRetry={() => { loadTelemetry() }}
              />
            ) : (
              <div {...stylex.props(styles.chart, u.fadeIn)}>
                {flat && <Text type="supporting" color="secondary" hasTabularNumbers>{flat}</Text>}
                <AreaChart
                  title={mode === 'avail' ? 'Ketersediaan jaringan per jam' : 'Rata-rata latensi per jam'}
                  labels={hourLabels}
                  height={220}
                  domain={mode === 'avail' ? [0, 100] : undefined}
                  unit={mode === 'avail' ? '%' : `${THIN_SP}ms`}
                  fmt={(v) => num(v, mode === 'avail' ? 0 : 1)}
                  emptyText="Belum ada data pemantauan 24 jam terakhir."
                  series={[
                    mode === 'avail'
                      ? { name: 'Ketersediaan', values: availSeries, tone: 'chart-1' }
                      : { name: 'Latensi', values: rttSeries, tone: 'chart-2' },
                  ]}
                />
              </div>
            )}
          </Panel>

          <Panel
            xstyle={styles.span5}
            title="Perangkat tidak merespons"
            subtitle="Diurutkan menurut jumlah perangkat terdampak"
            meta={<Text type="supporting" color="secondary" hasTabularNumbers><Ticker value={downDevices.length} /> mati</Text>}
            footer={
              <Button
                label="Triase di Alarm"
                variant="ghost"
                size="sm"
                href="/alarm"
                as={RouterLink}
                endContent={<ArrowRight aria-hidden="true" size={16} {...stylex.props(styles.shrink0)} />}
              />
            }
          >
            {!downDevices.length ? (
              <EmptyState
                isCompact
                icon={<EmptyFigure name="Hub" label="Hub: semua perangkat normal" />}
                title="Semua perangkat terpantau normal"
                description="Tidak ada perangkat down yang memicu dampak topologi."
              />
            ) : (
              <ul {...withClass('nm-divide-rule', stylex.props(styles.col))}>
                {downDevices.slice(0, 5).map((d) => {
                  const aff = impactEach.get(d.id) ?? 0
                  const place = placeOf(d)
                  return (
                    <li key={d.id} {...stylex.props(styles.downItem)}>
                      <ListRow
                        xstyle={styles.grow}
                        lead={<StatusDot variant="error" label="Mati" />}
                        emphasis
                        title={
                          <a href={`/perangkat/${encodeURIComponent(d.id)}`} onClick={(e) => onLinkClick(e)} {...stylex.props(styles.fg, styles.underlineHover)}>
                            {d.name}
                          </a>
                        }
                        titleText={d.name}
                        meta={
                          <Meta
                            items={[
                              live[d.id] ? `Mati ${fmtAgo(live[d.id].since)} lalu` : 'Status manual',
                              // Lokasi satu teks utuh di item terakhir: hanya item terakhir Meta yang boleh terpotong, dan ruang bisa panjang
                              place.join(' · '),
                            ]}
                          />
                        }
                        trail={aff > 0 ? <Ticker value={aff}>+{aff}</Ticker> : undefined}
                        trailSub={aff > 0 ? 'terdampak' : undefined}
                      />
                      <IconButton
                        label={`Buka ${d.name} di peta`}
                        variant="secondary"
                        size="sm"
                        icon={<MapPin aria-hidden="true" size={16} {...stylex.props(styles.shrink0)} />}
                        onClick={() => openMap(d)}
                      />
                    </li>
                  )
                })}
              </ul>
            )}
          </Panel>
        </div>

        {/* Baris 2: Pola topologi 6 col + Kejadian terbaru 6 col (selalu seimbang tanpa sel yatim) */}
        <div {...stylex.props(styles.grid)}>
          <Panel xstyle={styles.span6} title="Pola topologi" subtitle={cls.overall} meta={<Text type="supporting" color="secondary" hasTabularNumbers><Ticker value={patterns.length} /> pola</Text>}>
            {!patterns.length ? (
              <EmptyState icon={<EmptyFigure name="Rebuild" label="Rebuild: belum ada pola topologi" />}
                isCompact
                title="Belum ada pola topologi"
                description="Tambahkan kabel antar perangkat di mode edit Digital Twin."
              />
            ) : (
              <>
                {/* Tabel hanya bila panel >= 48rem (D5); di bawahnya baris daftar supaya kolom tidak membungkus tak rata */}
                <div {...stylex.props(styles.wide)}>
                  <Table
                    data={patterns}
                    idKey={({ p }) => p.id}
                    density="compact"
                    columns={[
                      { key: 'pola', header: 'Pola', renderCell: ({ p }) => <Text type="body" weight="semibold">{KIND_NAME[p.kind]}</Text> },
                      { key: 'anggota', header: 'Anggota', renderCell: ({ p }) => <span {...stylex.props(styles.cell, t.caption, styles.muted)} title={describe(p)}>{describe(p)}</span> },
                      {
                        key: 'kesehatan',
                        header: 'Kesehatan',
                        renderCell: ({ h }) => {
                          const hb = HEALTH_TONE[h.health]
                          return <StatusText tone={hb.tone} label={h.detail ? `${hb.label}: ${h.detail}` : hb.label} />
                        },
                      },
                    ]}
                  />
                </div>
                <ul aria-label="Daftar pola topologi" {...withClass('nm-divide-rule', stylex.props(styles.narrow))}>
                  {patterns.map(({ p, h }) => {
                    const hb = HEALTH_TONE[h.health]
                    return (
                      <ListRow
                        as="li"
                        key={p.id}
                        xstyle={styles.listRow}
                        title={KIND_NAME[p.kind]}
                        emphasis
                        meta={<Meta items={[describe(p)]} />}
                        trail={<StatusText tone={hb.tone} label={hb.label} />}
                        trailSub={h.detail || undefined}
                      />
                    )
                  })}
                </ul>
              </>
            )}
          </Panel>

          <Panel
            xstyle={styles.span6}
            title="Kejadian status terbaru"
            subtitle="Sesi server ini, maksimal 30 kejadian"
            meta={
              <div {...stylex.props(styles.evMeta)}>
                <SegmentedControl
                  label="Filter kejadian"
                  size="sm"
                  value={eventFilter}
                  onChange={(v) => setEventFilter(v as EventFilter)}
                >
                  <SegmentedControlItem value="semua" label="Semua" />
                  <SegmentedControlItem value="down" label="Mati" />
                  <SegmentedControlItem value="up" label="Pulih" />
                </SegmentedControl>
                {events.length > 0 && (
                  <Button label="CSV" size="sm" variant="secondary" onClick={() => exportEventsCsv(events)} />
                )}
              </div>
            }
            footer={
              filteredEvents.length > EVENTS_SHOWN ? (
                <Button
                  label={allEvents ? 'Tampilkan lebih sedikit' : `Tampilkan semua (${filteredEvents.length})`}
                  variant="ghost"
                  size="sm"
                  aria-expanded={allEvents}
                  onClick={() => setAllEvents((v) => !v)}
                />
              ) : undefined
            }
          >
            {!filteredEvents.length ? (
              <EmptyState icon={<EmptyFigure name="Phosphor" label="Phosphor: belum ada perubahan status" />}
                isCompact
                title="Belum ada perubahan status"
                description={events.length > 0 ? 'Tidak ada kejadian yang cocok dengan filter ini.' : 'Transisi perangkat mati atau pulih akan tercatat di sini.'}
              />
            ) : (
              <ul aria-label="Daftar kejadian terbaru" {...withClass('nm-divide-rule', stylex.props(styles.col))}>
                {(allEvents ? filteredEvents : filteredEvents.slice(0, EVENTS_SHOWN)).map((e, i) => {
                  const d = devs.find((x) => x.id === e.id)
                  const extra = i >= EVENTS_SHOWN
                  return (
                    <ListRow
                      as="li"
                      key={`${e.t}-${e.id}-${i}`}
                      xstyle={[styles.listRow, extra && u.enter]}
                      style={extra ? enterDelay(i - EVENTS_SHOWN) : undefined}
                      leadWidth="2.75rem"
                      lead={
                        <time dateTime={new Date(e.t).toISOString()} {...stylex.props(t.caption, styles.time)}>
                          {hhmm(e.t)}
                        </time>
                      }
                      title={`${e.name} ${e.status === 'up' ? 'kembali normal' : 'tidak merespons'}`}
                      meta={d ? <Meta items={[bName(d.building)]} /> : undefined}
                      trail={<StatusText tone={e.status === 'up' ? 'up' : 'down'} label={e.status === 'up' ? 'Pulih' : 'Mati'} />}
                    />
                  )
                })}
              </ul>
            )}
          </Panel>
        </div>

        {/* Baris 3 (kondisional LibreNMS): Alert 7 col + Pencocokan 5 col */}
        {L && (
          <div {...stylex.props(styles.grid)}>
            <Panel
              xstyle={styles.span7}
              title="Alert LibreNMS"
              subtitle={`${lAlerts.length} alert aktif dari server LibreNMS`}
              meta={
                <Button
                  label="Buka LibreNMS"
                  variant="secondary"
                  size="sm"
                  href={`${L.url}/alerts`}
                  target="_blank"
                  rel="noreferrer"
                  icon={<ExternalLink aria-hidden="true" size={16} {...stylex.props(styles.shrink0)} />}
                />
              }
            >
              {!lAlerts.length ? (
                <EmptyState icon={<EmptyFigure name="Dish" label="Dish: tidak ada alert LibreNMS" />} isCompact title="Tidak ada alert LibreNMS" description="Semua rule alert pada server LibreNMS berada dalam keadaan normal." />
              ) : (
                <div tabIndex={0} role="region" aria-label="Daftar alert LibreNMS" {...stylex.props(styles.scroll)}>
                  <ul {...withClass('nm-divide-rule', stylex.props(styles.col))}>
                    {lAlerts.map((a) => {
                      const d = a.netmap ? devs.find((x) => x.id === a.netmap) : undefined
                      return (
                        <li key={a.id} {...stylex.props(styles.alertItem)}>
                          <div {...stylex.props(styles.alertMain)}>
                            <StatusText tone={SEV_TONE[a.severity] ?? 'neutral'} label={SEV_LABEL[a.severity] ?? a.severity} />
                            <div {...stylex.props(styles.grow)}>
                              <div {...stylex.props(styles.alertName, fw.title)}>{a.name}</div>
                              <div {...stylex.props(styles.trunc)}>
                                <Text type="supporting" color="secondary">
                                  {d?.name ?? a.hostname}{d ? '' : ' (belum di peta)'}, {a.timestamp}
                                </Text>
                              </div>
                            </div>
                          </div>
                          {d && <Button label="Peta" variant="secondary" size="sm" onClick={() => openMap(d)} />}
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}
            </Panel>

            <Panel
              xstyle={styles.span5}
              title="Pencocokan LibreNMS"
              subtitle="Dicocokkan lewat kolom LibreNMS, IP, atau sysName/hostname"
              meta={<Text type="supporting" color="secondary" hasTabularNumbers>{lMatched} dari {devs.length} cocok</Text>}
            >
              {!L.unmatchedLnms.length && !L.unmatchedNet.length ? (
                <EmptyState icon={<EmptyFigure name="Patch" label="Patch: semua perangkat cocok" />} isCompact title="Semua perangkat cocok" description="Seluruh perangkat peta dan LibreNMS telah terhubung." />
              ) : (
                <div {...stylex.props(styles.stack3)}>
                  {L.unmatchedLnms.length > 0 && (
                    <div>
                      <h3 {...stylex.props(styles.h3)}>
                        <Text type="supporting" weight="semibold" color="primary">Di LibreNMS, belum di peta ({L.unmatchedLnms.length})</Text>
                      </h3>
                      <ul {...withClass('nm-divide-rule', stylex.props(styles.unmatched))}>
                        {L.unmatchedLnms.map((d) => (
                          <li key={d.device_id} {...stylex.props(styles.unmatchedItem)}>
                            <span {...stylex.props(styles.trunc)}><Text type="supporting">{d.sysName || d.hostname}</Text></span>
                            <span {...stylex.props(styles.mono, t.caption)}>{d.ip ?? '-'}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {L.unmatchedNet.length > 0 && (
                    <div>
                      <h3 {...stylex.props(styles.h3)}>
                        <Text type="supporting" weight="semibold" color="primary">Di peta, belum ada di LibreNMS ({L.unmatchedNet.length})</Text>
                      </h3>
                      <ul {...withClass('nm-divide-rule', stylex.props(styles.unmatched))}>
                        {L.unmatchedNet.map((id) => {
                          const d = devs.find((x) => x.id === id)
                          return d ? (
                            <li key={id} {...stylex.props(styles.unmatchedItem)}>
                              <span {...stylex.props(styles.trunc)}><Text type="supporting">{d.name}</Text></span>
                              <span {...stylex.props(styles.mono, t.caption)}>{d.ip || 'tanpa IP'}</span>
                            </li>
                          ) : null
                        })}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </Panel>
          </div>
        )}

        {/* Trafik router core dan tekanan infrastruktur (dipindah dari Ringkasan) */}
        <TrafficSection />

        {/* Baris bawah penuh: Ringkasan per gedung (tanpa sel bento yatim) */}
        <Panel
          title="Status per gedung"
          subtitle="Klik gedung untuk membuka fokus area pada peta Digital Twin"
          meta={<Button label="Tabel perangkat" variant="secondary" size="sm" href="/perangkat" as={RouterLink} />}
        >
          {!perBuilding.length ? (
            <EmptyState icon={<EmptyFigure name="Router" label="Router: belum ada perangkat" />} isCompact title="Belum ada perangkat" description="Tambahkan gedung dan perangkat pada peta Digital Twin." />
          ) : (
            <ul {...stylex.props(styles.bldGrid)}>
              {perBuilding.map((r) => {
                const bBadge = BLD_TONE[r.health]
                return (
                  <li key={r.b.id}>
                    {/* native: ubin gedung (judul + status), bukan tombol aksi biasa */}
                    <button
                      type="button"
                      onClick={() => navigate(`/digital-twin?b=${encodeURIComponent(r.b.id)}`)}
                      {...stylex.props(styles.bld)}
                    >
                      <div {...stylex.props(styles.grow)}>
                        <div {...stylex.props(styles.bldName, fw.title)}>{r.b.name}</div>
                        <div {...stylex.props(styles.tabular, t.caption, styles.muted)}>
                          {r.c.monitored ? `${r.c.up}/${r.c.monitored} normal${r.c.none ? `, ${r.c.none} tanpa data` : ''}` : 'tanpa data'}
                        </div>
                      </div>
                      <StatusText tone={bBadge.tone} label={bBadge.label} />
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </Panel>

        <p {...stylex.props(u.ruleT, styles.foot, t.caption)}>
          <span>
            Sumber status: {SOURCE_NAME[source]}
            {seen && source !== 'server' ? `, data terakhir ${fmtAgo(seen)} lalu` : ''}. Status diperbarui tiap 10 dtk, telemetri tiap 30 dtk.
          </span>
          {L && (
            <a
              href={L.url}
              target="_blank"
              rel="noreferrer"
              {...stylex.props(styles.footLink, fw.title)}
            >
              Buka dashboard LibreNMS
              <ExternalLink aria-hidden="true" size={16} {...stylex.props(styles.shrink0)} />
            </a>
          )}
        </p>
      </div>
    </Shell>
  )
}

export default function MonitoringPage() {
  const data = useDataStore((s) => s.data)
  const error = useDataStore((s) => s.error)

  if (data) return <Monitoring data={data} />
  // H18: judul halaman tetap tampil selama memuat; blok data memakai DataState (batas 10 dtk, Coba lagi)
  return (
    <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Pemantauan' }]}>
      <div {...stylex.props(styles.page, t.body)}>
        <PageHeader
          title="Pemantauan telemetri"
          subtitle="Telemetri ping/RTT per jam, pola kesehatan topologi, dan sinkronisasi NMS."
        />
        <DataState
          label="data perangkat"
          loading
          error={error}
          onRetry={retryData}
          xstyle={styles.loading}
          skeleton={<MonitoringSkeleton />}
        />
      </div>
    </Shell>
  )
}
