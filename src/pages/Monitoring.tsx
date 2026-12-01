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
import { Card, StatStrip } from '../formwork/ui'
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  MonitoringSkeleton,
  Segmented,
  Skeleton,
  StatusBadge,
  Table,
  TableBody,
  TableHead,
  TableRow,
  TableTd,
  TableTh,
  buttonCls,
  toast,
  type DeviceStatusTone,
} from '../components/ui'

type ChartMode = 'avail' | 'rtt'
type EventFilter = 'semua' | 'down' | 'up'

const CHART_MODES: readonly ChartMode[] = ['avail', 'rtt']
const EVENT_FILTERS: readonly EventFilter[] = ['semua', 'down', 'up']

const TIER: Record<DeviceType, number> = { router: 0, switch: 1, server: 1, ap: 2 }

const HEALTH_BADGE: Record<Health, { status: DeviceStatusTone; label: string }> = {
  ok: { status: 'up', label: 'Normal' },
  degraded: { status: 'warning', label: 'Sebagian down' },
  split: { status: 'down', label: 'Terputus' },
  down: { status: 'down', label: 'Mati' },
  unknown: { status: 'unknown', label: 'Tak diketahui' },
}

const BLD_BADGE: Record<'online' | 'warning' | 'down' | 'unknown', { status: DeviceStatusTone; label: string }> = {
  online: { status: 'up', label: 'Normal' },
  warning: { status: 'warning', label: 'Peringatan' },
  down: { status: 'down', label: 'Mati' },
  unknown: { status: 'unknown', label: 'Tak diketahui' },
}

const SEV_RANK = (s: string) => {
  const i = ['critical', 'warning', 'ok'].indexOf(s)
  return i < 0 ? 3 : i
}

const pct = (v: number | null | undefined) =>
  v === null || v === undefined ? '-' : `${(v * 100).toFixed(v >= 0.9995 ? 0 : 1).replace('.', ',')}%`

const ms = (v: number | null | undefined) =>
  v === null || v === undefined ? '-' : `${(v < 10 ? v.toFixed(1) : String(Math.round(v))).replace('.', ',')} ms`

const hhmm = (t: number) => {
  const d = new Date(t)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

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
  const where = (d: DeviceProps) => {
    const b = data.buildings.find((x) => x.id === d.building)
    return `${b?.name ?? '?'}, ${floorName(b, d.level)}${d.room ? `, ${d.room}` : ''}`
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
  const availSpark = useMemo(() => availSeries.filter((v): v is number => v !== null), [availSeries])
  const rttSpark = useMemo(() => rttSeries.filter((v): v is number => v !== null), [rttSeries])
  const hourLabels = useMemo(() => hours.map((h) => hhmm(h.t)), [hours])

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
      variant="secondary"
      size="md"
      loading={busy}
      icon={<Download aria-hidden="true" className="size-4 shrink-0" />}
      onClick={() => {
        setBusy(true)
        exportXlsx(data, live)
          .then(() => toast.success('Laporan Excel berhasil diunduh.'))
          .catch(() => toast.error('Gagal mengekspor laporan Excel.'))
          .finally(() => setBusy(false))
      }}
    >
      <span className="max-sm:sr-only">{busy ? 'Menyiapkan…' : 'Ekspor Excel'}</span>
    </Button>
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

  return (
    <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Pemantauan' }]} actions={exportBtn} mobileActions={exportBtn}>
      <div className="mx-auto flex max-w-[1440px] flex-col gap-4 text-body text-(--color-fg)">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-page font-title text-(--color-fg)">Pemantauan telemetri</h1>
            <p className="text-body text-(--color-muted)">
              Telemetri ping/RTT per jam, pola kesehatan topologi, dan sinkronisasi NMS.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <a href="/alarm" onClick={(e) => onLinkClick(e)} className={buttonCls({ variant: 'secondary', size: 'sm' })}>
              Buka alarm
              <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
            </a>
            <a href="/perangkat" onClick={(e) => onLinkClick(e)} className={buttonCls({ variant: 'secondary', size: 'sm' })}>
              Semua perangkat
              <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
            </a>
          </div>
        </div>

        {staleMsg && (
          <div
            role="alert"
            className="rounded-card border border-(--color-warning)/40 bg-(--color-surface-warning) px-3.5 py-2.5 text-caption text-(--color-warning)"
          >
            {staleMsg}
          </div>
        )}

        <StatStrip
          label="Ringkasan telemetri"
          items={[
            {
              id: 'online',
              label: 'Perangkat terpantau',
              value: `${counts.up}/${counts.monitored}`,
              note: `${counts.down ? `${counts.down} perangkat offline` : 'semua terpantau online'}${counts.none ? `, ${counts.none} tanpa data` : ''}`,
              tone: counts.down ? 'negative' : 'positive',
              spark: availSpark,
            },
            {
              id: 'avail',
              label: 'Availability 24 jam',
              value: stats ? pct(tot.n ? tot.up / tot.n : null) : '-',
              note: 'semua hasil ping per jam',
              tone: tot.n && tot.up / tot.n < 0.9 ? 'negative' : 'neutral',
              spark: availSpark,
            },
            {
              id: 'rtt',
              label: 'Rata-rata latensi',
              value: stats ? ms(avgRtt) : '-',
              note: peakRtt ? `puncak ${ms(peakRtt.avg)} pukul ${hhmm(peakRtt.t)}` : 'belum ada sampel RTT',
              spark: rttSpark,
            },
            L
              ? {
                  id: 'lnms',
                  label: 'Alert LibreNMS',
                  value: String(lAlerts.length),
                  note: `${lAlerts.filter((a) => a.severity === 'critical').length} kritis`,
                  tone: lAlerts.some((a) => a.severity === 'critical') ? 'negative' : 'neutral',
                }
              : {
                  id: 'topo',
                  label: 'Pola topologi',
                  value: String(cls.patterns.length),
                  note: cls.overall,
                },
          ]}
        />

        {/* Baris 1: Grafik telemetri 8 col + Perangkat down berdampak 4 col */}
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
          <Card variant="plain"
            className="lg:col-span-8"
            title={mode === 'avail' ? 'Availability jaringan' : 'Latensi jaringan'}
            subtitle={mode === 'avail' ? 'Persen hasil ping normal per jam, 24 jam terakhir' : 'Rata-rata RTT (ms) per jam, 24 jam terakhir'}
            meta={
              <Segmented
                label="Mode grafik telemetri"
                value={mode}
                onChange={setMode}
                options={[
                  { value: 'avail', label: 'Availability' },
                  { value: 'rtt', label: 'Latensi' },
                ]}
              />
            }
            footer={
              <>
                <span>
                  {mode === 'avail'
                    ? (worst ? `Terendah ${pct(worst.up / worst.n)} pukul ${hhmm(worst.t)}` : 'Belum ada data')
                    : (peakRtt ? `Puncak ${ms(peakRtt.avg)} pukul ${hhmm(peakRtt.t)}` : 'Belum ada data')}
                </span>
                <span>Sumbu Y mulai dari 0</span>
              </>
            }
          >
            {!stats && !nmsErr ? (
              <Skeleton className="h-[220px] w-full" />
            ) : nmsErr && !stats ? (
              <ErrorState
                title="Gagal memuat statistik per jam"
                description="Endpoint /api/nms tidak dapat dijangkau."
                onRetry={() => { loadTelemetry() }}
              />
            ) : (
              <AreaChart
                title={mode === 'avail' ? 'Availability jaringan per jam' : 'Rata-rata latensi per jam'}
                labels={hourLabels}
                height={220}
                domain={mode === 'avail' ? [0, 100] : undefined}
                unit={mode === 'avail' ? '%' : ' ms'}
                fmt={(v) => (mode === 'avail' ? String(Math.round(v)) : String(Math.round(v * 10) / 10))}
                emptyText="Belum ada data pemantauan 24 jam terakhir."
                series={[
                  mode === 'avail'
                    ? { name: 'Availability', values: availSeries, tone: 'chart-1' }
                    : { name: 'Latensi', values: rttSeries, tone: 'chart-2' },
                ]}
              />
            )}
          </Card>

          <Card variant="plain"
            className="lg:col-span-4"
            title="Perangkat tidak merespons"
            subtitle="Diurutkan menurut jumlah perangkat terdampak"
            meta={<span className="tabular-nums">{downDevices.length} mati</span>}
            footer={
              <>
                <a href="/alarm" onClick={(e) => onLinkClick(e)} className="text-caption font-title text-(--color-accent) hover:underline">
                  Triase di Alarm
                </a>
                <a href="/perangkat" onClick={(e) => onLinkClick(e)} className="text-caption font-title text-(--color-accent) hover:underline">
                  Inventaris perangkat
                </a>
              </>
            }
          >
            {!downDevices.length ? (
              <EmptyState
                compact
                title="Semua perangkat terpantau normal"
                description="Tidak ada perangkat down yang memicu dampak topologi."
              />
            ) : (
              <ul className="flex flex-col divide-y divide-(--color-border)">
                {downDevices.slice(0, 5).map((d) => {
                  const aff = impactEach.get(d.id) ?? 0
                  return (
                    <li key={d.id} className="flex items-center justify-between gap-2.5 py-2.5 first:pt-0 last:pb-0">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <StatusBadge status="down" compact />
                          <a href={`/perangkat/${encodeURIComponent(d.id)}`} onClick={(e) => onLinkClick(e)} className="truncate font-title text-(--color-fg) hover:underline">
                            {d.name}
                          </a>
                        </div>
                        <div className="mt-0.5 truncate text-caption text-(--color-muted)">
                          {where(d)}, {live[d.id] ? `${fmtAgo(live[d.id].since)} lalu` : 'status manual'}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {aff > 0 && (
                          <Badge tone="error" size="sm">+{aff}</Badge>
                        )}
                        <Button
                          size="sm"
                          variant="secondary"
                          icon={<MapPin aria-hidden="true" className="size-4 shrink-0" />}
                          onClick={() => openMap(d)}
                        >
                          Peta
                        </Button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </Card>
        </div>

        {/* Baris 2: Pola topologi 6 col + Kejadian terbaru 6 col (selalu seimbang tanpa sel yatim) */}
        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
          <Card variant="plain" className="lg:col-span-6" title="Pola topologi" subtitle={cls.overall} meta={<span className="tabular-nums">{patterns.length} pola</span>}>
            {!patterns.length ? (
              <EmptyState
                compact
                title="Belum ada pola topologi"
                description="Tambahkan kabel antar perangkat di mode edit Digital Twin."
              />
            ) : (
              <Table caption="Daftar pola topologi jaringan" density="compact">
                <TableHead>
                  <TableTh>Pola</TableTh>
                  <TableTh>Anggota</TableTh>
                  <TableTh align="right">Kesehatan</TableTh>
                </TableHead>
                <TableBody>
                  {patterns.map(({ p, h }) => {
                    const hb = HEALTH_BADGE[h.health]
                    return (
                      <TableRow key={p.id}>
                        <TableTd className="font-title whitespace-nowrap">{KIND_NAME[p.kind]}</TableTd>
                        <TableTd muted className="max-w-72 truncate text-caption">{describe(p)}</TableTd>
                        <TableTd align="right">
                          <StatusBadge status={hb.status} label={h.detail ? `${hb.label}: ${h.detail}` : hb.label} compact />
                        </TableTd>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            )}
          </Card>

          <Card variant="plain"
            className="lg:col-span-6"
            title="Kejadian status terbaru"
            subtitle="Sesi server ini, maksimal 30 kejadian"
            meta={
              <div className="flex flex-wrap items-center gap-2">
                <Segmented
                  label="Filter kejadian"
                  size="sm"
                  value={eventFilter}
                  onChange={setEventFilter}
                  options={[
                    { value: 'semua', label: 'Semua' },
                    { value: 'down', label: 'Mati', tone: 'error' },
                    { value: 'up', label: 'Pulih', tone: 'success' },
                  ]}
                />
                {events.length > 0 && (
                  <Button size="sm" variant="secondary" onClick={() => exportEventsCsv(events)}>
                    CSV
                  </Button>
                )}
              </div>
            }
          >
            {!filteredEvents.length ? (
              <EmptyState
                compact
                title="Belum ada perubahan status"
                description={events.length > 0 ? 'Tidak ada kejadian yang cocok dengan filter ini.' : 'Transisi perangkat mati atau pulih akan tercatat di sini.'}
              />
            ) : (
              <div tabIndex={0} role="region" aria-label="Daftar kejadian terbaru" className="max-h-80 overflow-y-auto">
                <ul className="flex flex-col divide-y divide-(--color-border)">
                  {filteredEvents.map((e, i) => {
                    const d = devs.find((x) => x.id === e.id)
                    return (
                      <li key={`${e.t}-${e.id}-${i}`} className="flex items-start justify-between gap-3 py-2 first:pt-0 last:pb-0">
                        <div className="flex min-w-0 items-start gap-2.5">
                          <time dateTime={new Date(e.t).toISOString()} className="w-11 shrink-0 pt-0.5 font-mono text-caption tabular-nums text-(--color-subtle)">
                            {hhmm(e.t)}
                          </time>
                          <div className="min-w-0">
                            <div className="text-body text-(--color-fg)">
                              {e.name} {e.status === 'up' ? 'kembali normal' : 'tidak merespons'}
                            </div>
                            {d && <div className="text-caption text-(--color-muted)">{bName(d.building)}</div>}
                          </div>
                        </div>
                        <StatusBadge status={e.status === 'up' ? 'up' : 'down'} compact />
                      </li>
                    )
                  })}
                </ul>
              </div>
            )}
          </Card>
        </div>

        {/* Baris 3 (kondisional LibreNMS): Alert 7 col + Pencocokan 5 col */}
        {L && (
          <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12">
            <Card variant="plain"
              className="lg:col-span-7"
              title="Alert LibreNMS"
              subtitle={`${lAlerts.length} alert aktif dari server LibreNMS`}
              meta={
                <a
                  href={`${L.url}/alerts`}
                  target="_blank"
                  rel="noreferrer"
                  className={buttonCls({ variant: 'secondary', size: 'sm' })}
                >
                  Buka LibreNMS
                  <ExternalLink aria-hidden="true" className="size-4 shrink-0" />
                </a>
              }
            >
              {!lAlerts.length ? (
                <EmptyState compact title="Tidak ada alert LibreNMS" description="Semua rule alert pada server LibreNMS berada dalam keadaan normal." />
              ) : (
                <div tabIndex={0} role="region" aria-label="Daftar alert LibreNMS" className="max-h-80 overflow-y-auto">
                  <ul className="flex flex-col divide-y divide-(--color-border)">
                    {lAlerts.map((a) => {
                      const d = a.netmap ? devs.find((x) => x.id === a.netmap) : undefined
                      const sevTone = a.severity === 'critical' ? 'error' : a.severity === 'warning' ? 'warning' : a.severity === 'ok' ? 'success' : 'neutral'
                      return (
                        <li key={a.id} className="flex flex-wrap items-center justify-between gap-2.5 py-2.5 first:pt-0 last:pb-0">
                          <div className="flex min-w-0 flex-1 items-start gap-2.5">
                            <Badge tone={sevTone} size="sm">{a.severity}</Badge>
                            <div className="min-w-0 flex-1">
                              <div className="truncate font-title text-(--color-fg)">{a.name}</div>
                              <div className="truncate text-caption text-(--color-muted)">
                                {d?.name ?? a.hostname}{d ? '' : ' (belum di peta)'}, {a.timestamp}
                              </div>
                            </div>
                          </div>
                          {d && (
                            <Button size="sm" variant="secondary" onClick={() => openMap(d)}>
                              Peta
                            </Button>
                          )}
                        </li>
                      )
                    })}
                  </ul>
                </div>
              )}
            </Card>

            <Card variant="plain"
              className="lg:col-span-5"
              title="Pencocokan LibreNMS"
              subtitle="Dicocokkan lewat kolom LibreNMS, IP, atau sysName/hostname"
              meta={<span className="tabular-nums">{lMatched} dari {devs.length} cocok</span>}
            >
              {!L.unmatchedLnms.length && !L.unmatchedNet.length ? (
                <EmptyState compact title="Semua perangkat cocok" description="Seluruh perangkat peta dan LibreNMS telah terhubung." />
              ) : (
                <div className="flex flex-col gap-3">
                  {L.unmatchedLnms.length > 0 && (
                    <div>
                      <h3 className="mb-1.5 text-caption font-title text-(--color-fg)">
                        Di LibreNMS, belum di peta ({L.unmatchedLnms.length})
                      </h3>
                      <ul className="max-h-36 divide-y divide-(--color-border) overflow-y-auto text-caption">
                        {L.unmatchedLnms.map((d) => (
                          <li key={d.device_id} className="flex items-center justify-between gap-2 py-1.5">
                            <span className="truncate text-(--color-fg)">{d.sysName || d.hostname}</span>
                            <span className="shrink-0 font-mono text-(--color-muted)">{d.ip ?? '-'}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {L.unmatchedNet.length > 0 && (
                    <div>
                      <h3 className="mb-1.5 text-caption font-title text-(--color-fg)">
                        Di peta, belum ada di LibreNMS ({L.unmatchedNet.length})
                      </h3>
                      <ul className="max-h-36 divide-y divide-(--color-border) overflow-y-auto text-caption">
                        {L.unmatchedNet.map((id) => {
                          const d = devs.find((x) => x.id === id)
                          return d ? (
                            <li key={id} className="flex items-center justify-between gap-2 py-1.5">
                              <span className="truncate text-(--color-fg)">{d.name}</span>
                              <span className="shrink-0 font-mono text-(--color-muted)">{d.ip || 'tanpa IP'}</span>
                            </li>
                          ) : null
                        })}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </Card>
          </div>
        )}

        {/* Baris bawah penuh: Ringkasan per gedung (tanpa sel bento yatim) */}
        <Card variant="plain"
          title="Status per gedung"
          subtitle="Klik gedung untuk membuka fokus area pada peta Digital Twin"
          meta={
            <a href="/perangkat" onClick={(e) => onLinkClick(e)} className={buttonCls({ variant: 'secondary', size: 'sm' })}>
              Tabel perangkat
              <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
            </a>
          }
        >
          {!perBuilding.length ? (
            <EmptyState compact title="Belum ada perangkat" description="Tambahkan gedung dan perangkat pada peta Digital Twin." />
          ) : (
            <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {perBuilding.map((r) => {
                const bBadge = BLD_BADGE[r.health]
                return (
                  <li key={r.b.id}>
                    <button
                      type="button"
                      onClick={() => navigate(`/digital-twin?b=${encodeURIComponent(r.b.id)}`)}
                      className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-3 rounded-ctl border border-(--color-border) bg-(--color-bg) px-3 py-2 text-left transition-colors duration-(--motion-dur-fast) hover:bg-(--color-surface-2) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-title text-(--color-fg)">{r.b.name}</div>
                        <div className="text-caption tabular-nums text-(--color-muted)">
                          {r.c.monitored ? `${r.c.up}/${r.c.monitored} normal${r.c.none ? `, ${r.c.none} tanpa data` : ''}` : 'tanpa data'}
                        </div>
                      </div>
                      <StatusBadge status={bBadge.status} label={bBadge.label} compact />
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </Card>

        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-(--color-border) pt-3 text-caption text-(--color-subtle)">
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
