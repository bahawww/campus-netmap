// Halaman /pemantauan: telemetri ping/RTT, dampak perangkat down, pola topologi, kejadian, dan integrasi LibreNMS.
// Dibangun di atas primitif bersama dan token peran --color-* (PLAN.md §6, §10 Q3).
import { useMedia } from '../shell/phone'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowRight, Download, ExternalLink, MapPin } from '../icons'
import { retryData, useDataStore, type Data } from '../dataStore'
import { buildGraph, impactOf } from '../analysis'
import {
  SOURCE_NAME,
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
import { devicePath, navigate, useQueryState } from '../router'
import { KIND_NAME, classifyTopology, patternHealth, type Health, type Pattern } from '../topology/classify'
import type { DeviceProps, DeviceType } from '../types'
import { floorName } from '../dataUtil'
import { AreaChart } from '../formwork/AreaChart'
import { PageHeader } from '../components/PageHeader'
import { SubSwitch } from '../shell/BottomNav'
import { TrafficSection } from './NetworkPressure'
import { MonitoringSkeleton } from '../components/Skeletons'
import { ErrorState } from '../components/ErrorState'
import { DataState } from '../components/DataState'
import { toast } from '../toast'
import { Panel, RouterLink, StatusText, type Tone } from '../components/Panel'
import { Notice } from '../components/Notice'
import { num, pct, relTime, unit, THIN_SP, NONE } from '../format'
import { flatNote, hhmm } from '../availNote'
import { Meta, Ticker } from '../components/Row'
import { GroupList, GroupRow, KpiTiles } from './dashUi'
import { STATE_LABEL, type BState } from '../overview'
import { STATUS_LABEL } from '../labels'
import { useOverview } from '../overviewHooks'
import { EmptyFigure } from '../components/EmptyFigure'
import { enterDelay } from '../formwork/styles'
import { u } from '../styles/ui'
import { cn } from '../ui/cn'
import { Button, EmptyState, IconButton, SegmentedControl, SegmentedControlItem, Skeleton, StatusDot, Table, Text } from '../ui'

type ChartMode = 'avail' | 'rtt'
type EventFilter = 'semua' | 'down' | 'up'

const CHART_MODES: readonly ChartMode[] = ['avail', 'rtt']
const EVENT_FILTERS: readonly EventFilter[] = ['semua', 'down', 'up']
const EVENTS_SHOWN = 8 // sisanya lewat "Tampilkan semua" (M11), tanpa scroll dalam panel
const PATTERNS_SHOWN = 8 // pola bermasalah lebih dulu; pola normal sisanya di balik "Tampilkan semua"

const TIER: Record<DeviceType, number> = { router: 0, switch: 1, server: 1, ap: 2 }

const TONE_DOT: Record<Tone, 'success' | 'warning' | 'error' | 'neutral'> = { up: 'success', warning: 'warning', down: 'error', unknown: 'neutral', neutral: 'neutral' }
const HEALTH_TONE: Record<Health, { tone: Tone; label: string }> = {
  // Kata status kanonis; nuansa (cabang terputus, sebagian mati) ada di h.detail / baris meta
  ok: { tone: 'up', label: STATUS_LABEL.up },
  degraded: { tone: 'warning', label: STATUS_LABEL.warning },
  split: { tone: 'down', label: STATUS_LABEL.down },
  down: { tone: 'down', label: STATUS_LABEL.down },
  unknown: { tone: 'unknown', label: STATUS_LABEL.unknown },
}

// Status gedung = model yang sama dengan Ringkasan (overview.buildingStatuses): satu kata per gedung di kedua halaman
const RANKB: Record<BState, number> = { down: 0, warn: 1, up: 2, unknown: 3, empty: 4 }
const BLD_DOT: Record<BState, 'error' | 'warning' | 'success' | 'neutral'> = { down: 'error', warn: 'warning', up: 'success', unknown: 'neutral', empty: 'neutral' }

const SEV_TONE: Record<string, Tone> = { critical: 'down', warning: 'warning', ok: 'up' }
const SEV_LABEL: Record<string, string> = { critical: 'Kritis', warning: 'Peringatan', ok: 'Normal' }

const SEV_RANK = (s: string) => {
  const i = ['critical', 'warning', 'ok'].indexOf(s)
  return i < 0 ? 3 : i
}

const pctOf = (v: number | null | undefined) =>
  v === null || v === undefined ? NONE : pct(v * 100, v >= 0.9995 ? 0 : 1)

const ms = (v: number | null | undefined) =>
  v === null || v === undefined ? NONE : unit(v < 10 ? v : Math.round(v), 'ms', v < 10 ? 1 : 0)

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
  const [allPatterns, setAllPatterns] = useState(false)
  const ov = useOverview()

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
  const lastAvail = [...availSeries].reverse().find((v): v is number => v !== null)
  const flat = useMemo(() => (mode === 'avail' ? flatNote(hours) : null), [hours, mode])

  const worst = hours.reduce<HourPoint | null>((a, h) => (h.n && (!a || h.up / h.n < a.up / a.n) ? h : a), null)
  const peakRtt = hours.reduce<HourPoint | null>((a, h) => (h.avg !== null && (!a || h.avg > a.avg!) ? h : a), null)

  const perBuilding = useMemo(
    () => (ov?.buildings ?? []).filter((b) => b.total).sort((a, b) => RANKB[a.state] - RANKB[b.state] || b.issues - a.issues || a.name.localeCompare(b.name, 'id', { numeric: true })),
    [ov],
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
  const shownPatterns = allPatterns ? patterns : patterns.slice(0, PATTERNS_SHOWN)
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

  const narrow = useMedia('(width < 40rem)')
  const runExport = () => {
    setBusy(true)
    exportXlsx(data, live)
      .then(() => toast.success('Laporan Excel berhasil diunduh.'))
      .catch(() => toast.error('Gagal mengekspor laporan Excel.'))
      .finally(() => setBusy(false))
  }
  const exportBtn = (
    <Button
      label={busy ? 'Menyiapkan…' : 'Ekspor Excel'}
      variant="secondary"
      size="md"
      isLoading={busy}
      icon={<Download aria-hidden="true" size={16} className="shrink-0" />}
      onClick={runExport}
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
      value: `${num(counts.up)}/${num(counts.monitored)}`,
      note: `${counts.down ? `${num(counts.down)} perangkat mati` : 'semua perangkat normal'}${counts.none ? `, ${num(counts.none)} tanpa data` : ''}`,
    },
    {
      id: 'avail',
      label: 'Ketersediaan 24 jam',
      value: stats ? pctOf(tot.n ? tot.up / tot.n : null) : NONE,
      note: 'rata-rata semua hasil ping 24 jam',
    },
    {
      id: 'rtt',
      label: 'Rata-rata latensi',
      value: stats ? ms(avgRtt) : NONE,
      note: peakRtt ? `puncak ${ms(peakRtt.avg)} pukul ${hhmm(peakRtt.t)}` : 'belum ada sampel RTT',
    },
    L
      ? {
          id: 'lnms',
          label: 'Alert LibreNMS',
          value: num(lAlerts.length),
          note: `${num(lAlerts.filter((a) => a.severity === 'critical').length)} kritis`,
        }
      : {
          id: 'topo',
          label: 'Pola topologi',
          value: num(cls.patterns.length),
          note: cls.overall,
        },
  ]

  return (
    <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Pemantauan' }]} >
      <div className="flex flex-col gap-4 max-w-360 mx-auto text-fg sm:gap-6 text-body">
        {/* Satu aksi sekunder per area: tautan ke alarm dan perangkat ada di kartu masing-masing, bukan di header */}
        <PageHeader
          title="Pemantauan telemetri"
          subtitle="Telemetri ping/RTT per jam, pola kesehatan topologi, dan sinkronisasi NMS."
          stack
          actions={exportBtn} // sejajar judul; di ponsel melipat ke baris di bawah judul bila sempit
        />
        <div className="-my-1 block sm:my-0 lg:hidden"><SubSwitch /></div>

        {staleMsg && (
          <div role="alert">
            <Notice status="warning" title={staleMsg} />
          </div>
        )}

        {/* Tile polos tanpa sparkline (keputusan Showcase Opsi 0) */}
        <KpiTiles items={stats4} label="Ringkasan telemetri" />

        {/* Baris 1: Grafik telemetri 7 col + Perangkat down berdampak 5 col, berdampingan baru di xl (D8) */}
        <div className="grid items-stretch gap-3 grid-cols-1 sm:gap-6 xl:grid-cols-12">
          <Panel
            className="rounded-card shadow-1 xl:col-span-7"
            title={mode === 'avail' ? 'Ketersediaan jaringan' : 'Latensi jaringan'}
            subtitle={mode === 'avail' ? 'Persen hasil ping normal per jam, 24 jam terakhir' : 'Rata-rata RTT (ms) per jam, 24 jam terakhir'}
            meta={
              <SegmentedControl value={mode} onChange={(v) => setMode(v as ChartMode)} label="Mode grafik telemetri" size="sm">
                <SegmentedControlItem value="avail" label="Ketersediaan" />
                <SegmentedControlItem value="rtt" label="Latensi" />
              </SegmentedControl>
            }
            footer={
              <Meta
                className="tabular-nums"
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
              <Skeleton width="100%" height={220} radius={3} />
            ) : nmsErr && !stats ? (
              <ErrorState
                title="Gagal memuat statistik per jam"
                description="Endpoint /api/nms tidak dapat dijangkau."
                onRetry={() => { loadTelemetry() }}
              />
            ) : (
              <div className="flex flex-col grow gap-2 fade-in">
                {flat && <Text type="supporting" color="secondary" hasTabularNumbers>{flat}</Text>}
                <AreaChart
                  fill
                  title={mode === 'avail' ? 'Ketersediaan jaringan per jam' : 'Rata-rata latensi per jam'}
                  labels={hourLabels}
                  height={220}
                  domain={mode === 'avail' ? [0, 100] : undefined}
                  unit={mode === 'avail' ? '%' : `${THIN_SP}ms`}
                  // Latensi: pembulatan yang sama dengan KPI (ms(): < 10 satu desimal, selebihnya bulat), jadi legenda dan KPI sepakat
                  fmt={(v) => (mode === 'avail' ? num(v, 0) : num(v < 10 ? v : Math.round(v), v < 10 ? 1 : 0))}
                  emptyText="Belum ada data pemantauan 24 jam terakhir."
                  series={[
                    mode === 'avail'
                      ? { name: 'Ketersediaan', values: availSeries, tone: 'chart-1', label: lastAvail === undefined ? undefined : `Jam terakhir ${num(lastAvail, 0)}%` }
                      : { name: 'Latensi', values: rttSeries, tone: 'chart-2' },
                  ]}
                />
              </div>
            )}
          </Panel>

          <Panel
            className="rounded-card shadow-1 xl:col-span-5"
            title="Perangkat tidak merespons"
            subtitle="Diurutkan menurut jumlah perangkat terdampak"
            meta={<Text type="supporting" color="secondary" hasTabularNumbers><Ticker value={downDevices.length} /> mati</Text>}
            footer={
              <Button
                label="Triase di Alarm"
                className="-ms-3" // tarik ke tepi isi panel (dulu aturan CSS .nm-panel-foot lewat data-variant Astryx)
                variant="ghost"
                size="sm"
                href="/alarm"
                as={RouterLink}
                endContent={<ArrowRight aria-hidden="true" size={16} className="shrink-0" />}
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
              <GroupList label="Perangkat tidak merespons">
                {downDevices.slice(0, 5).map((d, i) => {
                  const aff = impactEach.get(d.id) ?? 0
                  return (
                    <GroupRow
                      key={d.id}
                      first={i === 0}
                      lead={<StatusDot variant="error" label="Mati" />}
                      title={d.name}
                      // Lokasi utuh, membungkus bila panjang (tidak dipotong)
                      // Ponsel: "+N terdampak" masuk meta, supaya baris tidak sesak dan titik tetap sejajar nama
                      meta={[live[d.id] ? `Mati ${fmtAgo(live[d.id].since)} lalu` : 'Status manual', narrow && aff > 0 ? `+${aff} terdampak` : '', placeOf(d).join(' · ')].filter(Boolean).join(' · ')}
                      trail={aff > 0 && !narrow ? <><Ticker value={aff}>+{aff}</Ticker> terdampak</> : undefined}
                      href={devicePath(d.id)}
                      label={`Detail ${d.name}`}
                      after={
                        <IconButton
                          label={`Buka ${d.name} di peta`}
                          variant="ghost"
                          size="sm"
                          icon={<MapPin aria-hidden="true" size={16} className="shrink-0" />}
                          onClick={() => openMap(d)}
                        />
                      }
                    />
                  )
                })}
              </GroupList>
            )}
          </Panel>
        </div>

        {/* Baris 2: Pola topologi 6 col + Kejadian terbaru 6 col (selalu seimbang tanpa sel yatim) */}
        <div className="grid items-stretch gap-3 grid-cols-1 sm:gap-6 xl:grid-cols-12">
          <Panel
            className="rounded-card shadow-1 xl:col-span-7"
            footer={
              patterns.length > PATTERNS_SHOWN ? (
                <Button
                  label={allPatterns ? 'Tampilkan lebih sedikit' : `Tampilkan semua (${num(patterns.length)})`}
                  className="-ms-3"
                  variant="ghost"
                  size="sm"
                  aria-expanded={allPatterns}
                  onClick={() => setAllPatterns((v) => !v)}
                />
              ) : undefined
            }
            title="Pola topologi" subtitle={cls.overall} meta={<Text type="supporting" color="secondary" hasTabularNumbers><Ticker value={patterns.length} /> pola</Text>}>
            {!patterns.length ? (
              <EmptyState icon={<EmptyFigure name="Rebuild" label="Rebuild: belum ada pola topologi" />}
                isCompact
                title="Belum ada pola topologi"
                description="Tambahkan kabel antar perangkat di mode edit Digital Twin."
              />
            ) : (
              <>
                {/* Tabel hanya bila panel >= 48rem (D5); di bawahnya baris daftar supaya kolom tidak membungkus tak rata */}
                <div className="hidden @3xl:block">
                  <Table
                    data={shownPatterns}
                    idKey={({ p }) => p.id}
                    density="compact"
                    columns={[
                      { key: 'pola', header: 'Pola', renderCell: ({ p }) => <Text type="body" weight="semibold">{KIND_NAME[p.kind]}</Text> },
                      { key: 'anggota', header: 'Anggota', renderCell: ({ p }) => <span className="block overflow-hidden text-ellipsis whitespace-nowrap text-caption text-muted" title={describe(p)}>{describe(p)}</span> },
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
                <div className="flex flex-col @3xl:hidden">
                  <GroupList label="Daftar pola topologi">
                    {shownPatterns.map(({ p, h }, i) => {
                      const hb = HEALTH_TONE[h.health]
                      return (
                        <GroupRow
                          key={p.id}
                          first={i === 0}
                          // Pola yang sama dengan daftar lain di halaman: titik di depan, kata status abu-abu di belakang
                          lead={<StatusDot variant={TONE_DOT[hb.tone]} label={hb.label} />}
                          title={KIND_NAME[p.kind]}
                          meta={[describe(p), h.detail].filter(Boolean).join(' · ')}
                          trail={hb.label}
                        />
                      )
                    })}
                  </GroupList>
                </div>
              </>
            )}
          </Panel>

          <Panel
            className="rounded-card shadow-1 xl:col-span-5"
            title="Kejadian status terbaru"
            subtitle="30 kejadian terakhir sesi server ini"
            meta={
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
            }
            // Unduhan tersier di kaki kartu: kepala kartu sempit tetap memuat judul utuh
            footer={
              events.length > 0 || filteredEvents.length > EVENTS_SHOWN ? (
                <>
                  {filteredEvents.length > EVENTS_SHOWN && (
                    <Button
                      label={allEvents ? 'Tampilkan lebih sedikit' : `Tampilkan semua (${num(filteredEvents.length)})`}
                      className="-ms-3"
                      variant="ghost"
                      size="sm"
                      aria-expanded={allEvents}
                      onClick={() => setAllEvents((v) => !v)}
                    />
                  )}
                  {events.length > 0 && (
                    <Button label="Ekspor CSV" size="sm" variant="ghost" className={filteredEvents.length > EVENTS_SHOWN ? 'max-sm:-ms-3' : '-ms-3'} icon={<Download aria-hidden="true" size={16} className="shrink-0" />} onClick={() => exportEventsCsv(events)} />
                  )}
                </>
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
              <GroupList label="Daftar kejadian terbaru">
                {(allEvents ? filteredEvents : filteredEvents.slice(0, EVENTS_SHOWN)).map((e, i) => {
                  const d = devs.find((x) => x.id === e.id)
                  const extra = i >= EVENTS_SHOWN
                  const up = e.status === 'up'
                  return (
                    <GroupRow
                      key={`${e.t}-${e.id}-${i}`}
                      first={i === 0}
                      xstyle={extra && u.enter} // transisi Fase 4: hapus xstyle (GroupRow di dashUi.tsx belum punya className)
                      style={extra ? enterDelay(i - EVENTS_SHOWN) : undefined}
                      lead={<StatusDot variant={up ? 'success' : 'error'} label={up ? 'Pulih' : 'Mati'} />}
                      title={`${e.name} ${up ? 'kembali normal' : 'tidak merespons'}`}
                      meta={d ? bName(d.building) : undefined}
                      trail={<time dateTime={new Date(e.t).toISOString()} title={hhmm(e.t)} className="tabular-nums text-subtle">{relTime(e.t)}</time>}
                      href={d ? devicePath(d.id) : undefined}
                    />
                  )
                })}
              </GroupList>
            )}
          </Panel>
        </div>

        {/* Baris 3 (kondisional LibreNMS): Alert 7 col + Pencocokan 5 col */}
        {L && (
          <div className="grid items-stretch gap-3 grid-cols-1 sm:gap-6 xl:grid-cols-12">
            <Panel
              className="rounded-card shadow-1 xl:col-span-7"
              title="Alert LibreNMS"
              subtitle={`${num(lAlerts.length)} alert aktif dari server LibreNMS`}
              meta={
                <Button
                  label="Buka LibreNMS"
                  variant="secondary"
                  size="sm"
                  href={`${L.url}/alerts`}
                  target="_blank"
                  rel="noreferrer"
                  icon={<ExternalLink aria-hidden="true" size={16} className="shrink-0" />}
                />
              }
            >
              {!lAlerts.length ? (
                <EmptyState icon={<EmptyFigure name="Dish" label="Dish: tidak ada alert LibreNMS" />} isCompact title="Tidak ada alert LibreNMS" description="Semua rule alert pada server LibreNMS berada dalam keadaan normal." />
              ) : (
                <div tabIndex={0} role="region" aria-label="Daftar alert LibreNMS" className="max-h-80 overflow-y-auto">
                  <ul className={cn('nm-divide-rule', 'flex flex-col')}>
                    {lAlerts.map((a) => {
                      const d = a.netmap ? devs.find((x) => x.id === a.netmap) : undefined
                      return (
                        <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 pt-3 pb-3 first:pt-0 last:pb-0">
                          <div className="flex min-w-0 flex-1 items-start gap-3">
                            <StatusText tone={SEV_TONE[a.severity] ?? 'neutral'} label={SEV_LABEL[a.severity] ?? a.severity} />
                            <div className="min-w-0 flex-1">
                              <div className="wrap-anywhere text-fg font-title">{a.name}</div>
                              <div className="min-w-0 wrap-anywhere text-caption text-muted">
                                {d?.name ?? a.hostname}{d ? '' : ' (belum di peta)'}, {a.timestamp}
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
              className="rounded-card shadow-1 xl:col-span-5"
              title="Pencocokan LibreNMS"
              subtitle="Dicocokkan lewat kolom LibreNMS, IP, atau sysName/hostname"
              meta={<Text type="supporting" color="secondary" hasTabularNumbers>{num(lMatched)} dari {num(devs.length)} cocok</Text>}
            >
              {!L.unmatchedLnms.length && !L.unmatchedNet.length ? (
                <EmptyState icon={<EmptyFigure name="Patch" label="Patch: semua perangkat cocok" />} isCompact title="Semua perangkat cocok" description="Seluruh perangkat peta dan LibreNMS telah terhubung." />
              ) : (
                <div className="flex flex-col gap-3">
                  {L.unmatchedLnms.length > 0 && (
                    <div>
                      <h3 className="mb-2 text-fg text-caption font-title">Di LibreNMS, belum di peta ({num(L.unmatchedLnms.length)})</h3>
                      <ul className={cn('nm-divide-rule', 'max-h-36 overflow-y-auto')}>
                        {L.unmatchedLnms.map((d) => (
                          <li key={d.device_id} className="flex items-center justify-between gap-2 min-h-11 py-2">
                            <span className="min-w-0 wrap-anywhere text-caption">{d.sysName || d.hostname}</span>
                            <span className="shrink-0 font-mono text-muted text-caption">{d.ip ?? NONE}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {L.unmatchedNet.length > 0 && (
                    <div>
                      <h3 className="mb-2 text-fg text-caption font-title">Di peta, belum ada di LibreNMS ({num(L.unmatchedNet.length)})</h3>
                      <ul className={cn('nm-divide-rule', 'max-h-36 overflow-y-auto')}>
                        {L.unmatchedNet.map((id) => {
                          const d = devs.find((x) => x.id === id)
                          return d ? (
                            <li key={id} className="flex items-center justify-between gap-2 min-h-11 py-2">
                              <span className="min-w-0 wrap-anywhere text-caption">{d.name}</span>
                              <span className="shrink-0 font-mono text-muted text-caption">{d.ip || 'tanpa IP'}</span>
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
          className="rounded-card shadow-1"
          title="Status per gedung"
          subtitle="Klik gedung untuk membuka fokus area pada peta Digital Twin"
          meta={<Button label="Tabel perangkat" variant="secondary" size="sm" href="/perangkat" as={RouterLink} />}
        >
          {!perBuilding.length ? (
            <EmptyState icon={<EmptyFigure name="Router" label="Router: belum ada perangkat" />} isCompact title="Belum ada perangkat" description="Tambahkan gedung dan perangkat pada peta Digital Twin." />
          ) : (
            <ul aria-label="Status per gedung" className="-mx-2 -mt-px grid grid-cols-1 gap-x-6 @lg:grid-cols-2 @4xl:grid-cols-3" style={{ clipPath: 'inset(1px 0 0 0)' }}>
              {perBuilding.map((b) => (
                <GroupRow
                  key={b.id}
                  lead={<StatusDot variant={BLD_DOT[b.state]} label={STATE_LABEL[b.state]} />}
                  title={b.name}
                  meta={b.monitored ? `${b.monitored - b.down}/${b.monitored} merespons${b.total > b.monitored ? `, ${b.total - b.monitored} tanpa data` : ''}` : 'tanpa data'}
                  trail={STATE_LABEL[b.state]}
                  href={`/digital-twin?b=${encodeURIComponent(b.id)}`}
                />
              ))}
            </ul>
          )}
        </Panel>

        <p className="rule-t flex flex-wrap items-center gap-x-3 gap-y-1 pt-3 text-subtle text-caption">
          <span>
            Sumber status: {SOURCE_NAME[source]}
            {seen && source !== 'server' ? `, data terakhir ${fmtAgo(seen)} lalu` : ''}. Status diperbarui tiap 10 dtk, telemetri tiap 30 dtk.
          </span>
          {L && (
            <a
              href={L.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-accent max-lg:min-h-11 hover:underline font-title"
            >
              Buka dashboard LibreNMS
              <ExternalLink aria-hidden="true" size={16} className="shrink-0" />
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
      <div className="flex flex-col gap-4 max-w-360 mx-auto text-fg sm:gap-6 text-body">
        <PageHeader
          title="Pemantauan telemetri"
          subtitle="Telemetri ping/RTT per jam, pola kesehatan topologi, dan sinkronisasi NMS."
          stack
          actions={<Button label="Ekspor Excel" variant="secondary" size="md" isDisabled icon={<Download aria-hidden="true" size={16} className="shrink-0" />} />}
        />
        <div className="-my-1 block sm:my-0 lg:hidden"><SubSwitch /></div>
        <DataState
          label="data perangkat"
          loading
          error={error}
          onRetry={retryData}
          className="mx-auto w-full max-w-112"
          skeleton={<MonitoringSkeleton />}
        />
      </div>
    </Shell>
  )
}
