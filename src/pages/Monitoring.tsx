// Halaman /pemantauan: telemetri ping/RTT, dampak perangkat down, pola topologi, kejadian, dan integrasi LibreNMS.
// Dibangun di atas primitif bersama dan token peran --color-* (PLAN.md §6, §10 Q3).
import { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowRight, Download, ExternalLink, MapPin } from '../icons'
import { useDataStore, type Data } from '../dataStore'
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
import { PageHeader } from '../components/PageHeader'
import { MonitoringSkeleton } from '../components/Skeletons'
import { ErrorState } from '../components/ErrorState'
import { toast } from '../toast'
import { Panel, RouterLink, StatusText, type Tone } from '../components/Panel'
import { Button } from '@astryxdesign/core/Button'
import { IconButton } from '@astryxdesign/core/IconButton'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { Section } from '@astryxdesign/core/Section'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { Table } from '@astryxdesign/core/Table'
import { Text } from '@astryxdesign/core/Text'
import { num, pct, unit, THIN_SP } from '../format'
import { flatNote, hhmm } from '../availNote'
import { ListRow, Meta, Ticker } from '../components/Row'
import { EmptyFigure } from '../components/EmptyFigure'
import { enterDelay } from '../formwork/styles'
import { cx } from '../ui'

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

  const exportBtn = (
    <Button
      label={busy ? 'Menyiapkan…' : 'Ekspor Excel'}
      variant="secondary"
      size="md"
      isLoading={busy}
      icon={<Download aria-hidden="true" className="size-4 shrink-0" />}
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
    <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Pemantauan' }]} actions={exportBtn} mobileActions={exportBtn}>
      <div className="mx-auto flex max-w-[1440px] flex-col gap-6 text-body text-(--color-fg)">
        {/* Satu aksi sekunder per area: tautan ke alarm dan perangkat ada di kartu masing-masing, bukan di header */}
        <PageHeader
          title="Pemantauan telemetri"
          subtitle="Telemetri ping/RTT per jam, pola kesehatan topologi, dan sinkronisasi NMS."
        />

        {staleMsg && (
          <div
            role="alert"
            className="rounded-card border border-(--color-warning)/40 bg-(--color-surface-warning) px-4 py-3 text-caption text-(--color-warning)"
          >
            {staleMsg}
          </div>
        )}

        {/* Anatomi sama dengan StatStrip (garis rambut, 4 kolom per wadah, catatan clamp-2); tes Showcase menahan StatStrip di halaman ini */}
        <Section variant="transparent" padding={0}>
          <div className="@container">
            <div role="group" aria-label="Ringkasan telemetri" className="grid grid-cols-2 rule-t rule-b bg-(--color-bg) @2xl:grid-cols-4">
              {stats4.map((s, i) => (
                <div
                  key={s.id}
                  className={cx('flex min-w-0 flex-col gap-1 p-5', i % 2 === 0 && 'rule-r', i < 2 && 'rule-b @2xl:border-b-0', i === 1 && '@2xl:rule-r', i === 3 && '@2xl:border-r-0')}
                >
                  <div className="truncate text-caption text-(--color-muted)" title={s.label}>{s.label}</div>
                  <div className="text-value font-figure text-(--color-fg) tabular-nums"><Ticker value={s.value} /></div>
                  <div className="line-clamp-2 break-words text-caption text-(--color-muted)" title={s.note}>{s.note}</div>
                </div>
              ))}
            </div>
          </div>
        </Section>

        {/* Baris 1: Grafik telemetri 7 col + Perangkat down berdampak 5 col, berdampingan baru di xl (D8) */}
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
          <Panel
            className="xl:col-span-7"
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
              <Skeleton width="100%" height={220} radius={2} />
            ) : nmsErr && !stats ? (
              <ErrorState
                title="Gagal memuat statistik per jam"
                description="Endpoint /api/nms tidak dapat dijangkau."
                onRetry={() => { loadTelemetry() }}
              />
            ) : (
              <div className="flex flex-col gap-2 fade-in">
                {flat && <Text type="supporting" color="secondary" hasTabularNumbers>{flat}</Text>}
                <AreaChart
                  title={mode === 'avail' ? 'Ketersediaan jaringan per jam' : 'Rata-rata latensi per jam'}
                  labels={hourLabels}
                  height={220}
                  domain={mode === 'avail' ? [0, 100] : undefined}
                  unit={mode === 'avail' ? `${THIN_SP}%` : `${THIN_SP}ms`}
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
            className="xl:col-span-5"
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
                endContent={<ArrowRight aria-hidden="true" className="size-4 shrink-0" />}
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
              <ul className="flex flex-col divide-rule">
                {downDevices.slice(0, 5).map((d) => {
                  const aff = impactEach.get(d.id) ?? 0
                  const place = placeOf(d)
                  return (
                    <li key={d.id} className="flex items-center gap-3 py-3 first:pt-0 last:pb-0">
                      <ListRow
                        className="min-w-0 flex-1"
                        lead={<StatusDot variant="error" label="Mati" />}
                        emphasis
                        title={
                          <a href={`/perangkat/${encodeURIComponent(d.id)}`} onClick={(e) => onLinkClick(e)} className="text-(--color-fg) hover:underline">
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
                        icon={<MapPin aria-hidden="true" className="size-4 shrink-0" />}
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
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
          <Panel className="xl:col-span-6" title="Pola topologi" subtitle={cls.overall} meta={<Text type="supporting" color="secondary" hasTabularNumbers><Ticker value={patterns.length} /> pola</Text>}>
            {!patterns.length ? (
              <EmptyState
                isCompact
                title="Belum ada pola topologi"
                description="Tambahkan kabel antar perangkat di mode edit Digital Twin."
              />
            ) : (
              <>
                {/* Tabel hanya bila panel >= 48rem (D5); di bawahnya baris daftar supaya kolom tidak membungkus tak rata */}
                <div className="hidden @3xl:block">
                  <Table
                    data={patterns}
                    idKey={({ p }) => p.id}
                    density="compact"
                    columns={[
                      { key: 'pola', header: 'Pola', renderCell: ({ p }) => <Text type="body" weight="semibold">{KIND_NAME[p.kind]}</Text> },
                      { key: 'anggota', header: 'Anggota', renderCell: ({ p }) => <span className="block truncate text-caption text-(--color-muted)" title={describe(p)}>{describe(p)}</span> },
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
                <ul aria-label="Daftar pola topologi" className="flex flex-col divide-rule @3xl:hidden">
                  {patterns.map(({ p, h }) => {
                    const hb = HEALTH_TONE[h.health]
                    return (
                      <ListRow
                        as="li"
                        key={p.id}
                        className="py-2.5 first:pt-0 last:pb-0"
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
            className="xl:col-span-6"
            title="Kejadian status terbaru"
            subtitle="Sesi server ini, maksimal 30 kejadian"
            meta={
              <div className="flex flex-wrap items-center gap-2">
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
              <EmptyState
                isCompact
                title="Belum ada perubahan status"
                description={events.length > 0 ? 'Tidak ada kejadian yang cocok dengan filter ini.' : 'Transisi perangkat mati atau pulih akan tercatat di sini.'}
              />
            ) : (
              <ul aria-label="Daftar kejadian terbaru" className="flex flex-col divide-rule">
                {(allEvents ? filteredEvents : filteredEvents.slice(0, EVENTS_SHOWN)).map((e, i) => {
                  const d = devs.find((x) => x.id === e.id)
                  const extra = i >= EVENTS_SHOWN
                  return (
                    <ListRow
                      as="li"
                      key={`${e.t}-${e.id}-${i}`}
                      className={cx('py-2.5 first:pt-0 last:pb-0', extra && 'enter')}
                      style={extra ? enterDelay(i - EVENTS_SHOWN) : undefined}
                      leadWidth="2.75rem"
                      lead={
                        <time dateTime={new Date(e.t).toISOString()} className="text-caption tabular-nums text-(--color-subtle)">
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
          <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-12">
            <Panel
              className="xl:col-span-7"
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
                  icon={<ExternalLink aria-hidden="true" className="size-4 shrink-0" />}
                />
              }
            >
              {!lAlerts.length ? (
                <EmptyState isCompact title="Tidak ada alert LibreNMS" description="Semua rule alert pada server LibreNMS berada dalam keadaan normal." />
              ) : (
                <div tabIndex={0} role="region" aria-label="Daftar alert LibreNMS" className="max-h-80 overflow-y-auto">
                  <ul className="flex flex-col divide-rule">
                    {lAlerts.map((a) => {
                      const d = a.netmap ? devs.find((x) => x.id === a.netmap) : undefined
                      return (
                        <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0 last:pb-0">
                          <div className="flex min-w-0 flex-1 items-start gap-3">
                            <StatusText tone={SEV_TONE[a.severity] ?? 'neutral'} label={SEV_LABEL[a.severity] ?? a.severity} />
                            <div className="min-w-0 flex-1">
                              <div className="truncate font-title text-(--color-fg)">{a.name}</div>
                              <div className="truncate">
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
              className="xl:col-span-5"
              title="Pencocokan LibreNMS"
              subtitle="Dicocokkan lewat kolom LibreNMS, IP, atau sysName/hostname"
              meta={<Text type="supporting" color="secondary" hasTabularNumbers>{lMatched} dari {devs.length} cocok</Text>}
            >
              {!L.unmatchedLnms.length && !L.unmatchedNet.length ? (
                <EmptyState isCompact title="Semua perangkat cocok" description="Seluruh perangkat peta dan LibreNMS telah terhubung." />
              ) : (
                <div className="flex flex-col gap-3">
                  {L.unmatchedLnms.length > 0 && (
                    <div>
                      <h3 className="mb-2">
                        <Text type="supporting" weight="semibold" color="primary">Di LibreNMS, belum di peta ({L.unmatchedLnms.length})</Text>
                      </h3>
                      <ul className="max-h-36 divide-rule overflow-y-auto">
                        {L.unmatchedLnms.map((d) => (
                          <li key={d.device_id} className="flex items-center justify-between gap-2 py-2">
                            <span className="truncate"><Text type="supporting">{d.sysName || d.hostname}</Text></span>
                            <span className="shrink-0 font-mono text-caption text-(--color-muted)">{d.ip ?? '-'}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {L.unmatchedNet.length > 0 && (
                    <div>
                      <h3 className="mb-2">
                        <Text type="supporting" weight="semibold" color="primary">Di peta, belum ada di LibreNMS ({L.unmatchedNet.length})</Text>
                      </h3>
                      <ul className="max-h-36 divide-rule overflow-y-auto">
                        {L.unmatchedNet.map((id) => {
                          const d = devs.find((x) => x.id === id)
                          return d ? (
                            <li key={id} className="flex items-center justify-between gap-2 py-2">
                              <span className="truncate"><Text type="supporting">{d.name}</Text></span>
                              <span className="shrink-0 font-mono text-caption text-(--color-muted)">{d.ip || 'tanpa IP'}</span>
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

        {/* Baris bawah penuh: Ringkasan per gedung (tanpa sel bento yatim) */}
        <Panel
          title="Status per gedung"
          subtitle="Klik gedung untuk membuka fokus area pada peta Digital Twin"
          meta={<Button label="Tabel perangkat" variant="secondary" size="sm" href="/perangkat" as={RouterLink} />}
        >
          {!perBuilding.length ? (
            <EmptyState isCompact title="Belum ada perangkat" description="Tambahkan gedung dan perangkat pada peta Digital Twin." />
          ) : (
            <ul className="grid grid-cols-1 gap-2 @lg:grid-cols-2 @4xl:grid-cols-3">
              {perBuilding.map((r) => {
                const bBadge = BLD_TONE[r.health]
                return (
                  <li key={r.b.id}>
                    <button
                      type="button"
                      onClick={() => navigate(`/digital-twin?b=${encodeURIComponent(r.b.id)}`)}
                      className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-ctl bg-(--color-bg) px-3 py-2 text-left transition-[background-color] duration-(--motion-dur-fast) ease-(--motion-ease-out) hover:bg-(--color-surface-2) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-title text-(--color-fg)">{r.b.name}</div>
                        <div className="tabular-nums text-caption text-(--color-muted)">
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

        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 rule-t pt-3 text-caption text-(--color-subtle)">
          <span>
            Sumber status: {SOURCE_NAME[source]}
            {seen && source !== 'server' ? `, data terakhir ${fmtAgo(seen)} lalu` : ''}. Status diperbarui tiap 10 dtk, telemetri tiap 30 dtk.
          </span>
          {L && (
            <a
              href={L.url}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 font-title text-(--color-accent) hover:underline"
            >
              Buka dashboard LibreNMS
              <ExternalLink aria-hidden="true" className="size-4 shrink-0" />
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
  const load = useDataStore((s) => s.load)

  if (data) return <Monitoring data={data} />
  return (
    <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Pemantauan' }]}>
      {error ? (
        <ErrorState
          className="mx-auto max-w-md"
          title="Gagal memuat data perangkat"
          description={error}
          retryLabel="Coba lagi"
          onRetry={() => void load()}
        />
      ) : (
        <MonitoringSkeleton />
      )}
    </Shell>
  )
}
