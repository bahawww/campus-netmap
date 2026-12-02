// Ringkasan jaringan kampus (/): baris hero (1 KPI besar + 3 kecil), banner insiden/pemeliharaan, panggung peta 8/4 + panel triase,
// baris 7/5 throughput core + tekanan infrastruktur (Link | Port | SPOF), dan tabel perangkat bermasalah 12-kolom.
import { Suspense, lazy, useEffect, useMemo, useState } from 'react'
import { ChevronRight, Download } from '../icons'
import { buildGraph, spofRisks } from '../analysis'
import { isOpen, useAlarms } from '../alarms'
import DeviceIcon from '../components/DeviceIcon'
import {
  Badge,
  Button,
  DataTable,
  EmptyState,
  ErrorState,
  Segmented,
  Skeleton,
  StatusBadge,
  TabPanel,
  TableSkeleton,
  Tabs,
  buttonCls,
  iconButtonCls,
  type DataColumn,
  type DeviceStatusTone,
} from '../components/ui'
import { useDataStore } from '../dataStore'
import { AreaChart } from '../formwork/AreaChart'
import { TONE_TEXT, enterCls, enterDelay, type Tone } from '../formwork/styles'
import { Card, Dot, KpiTile, Meter } from '../formwork/ui'
import { Sparkline } from '../formwork/Sparkline'
import { buildingHealth, countStatus, effStatus, useLive, useLiveDevices, type St } from '../live'
import { refreshMetrics, useMetrics } from '../metrics/client'
import type { Health, Range } from '../metrics/types'
import { capacity, portUsage } from '../ports'
import { devicePath, onLinkClick, useQueryState } from '../router'
import Shell from '../shell/Shell'
import { cx } from '../ui'
import { PageHeader } from '../components/ui/PageHeader'
import { num, relTime, time } from '../format'

const RANGE_VALUES = ['1h', '24h', '7d'] as const
const RANGE_OPTS: { value: Range; label: string }[] = [
  { value: '1h', label: '1 jam' },
  { value: '24h', label: '24 jam' },
  { value: '7d', label: '7 hari' },
]
const RANGE_SUB: Record<Range, string> = {
  '1h': 'Gbps per 5 menit, 1 jam terakhir',
  '24h': 'Gbps per 2 jam, 24 jam terakhir',
  '7d': 'Gbps puncak harian, 7 hari terakhir',
}
const HEALTH_RANK: Record<Health, number> = { down: 0, warning: 1, unknown: 2, online: 3 }
const HEALTH_TONE: Record<Health, DeviceStatusTone> = { online: 'up', warning: 'warning', down: 'down', unknown: 'unknown' }
const EV_TONE: Record<'error' | 'warning' | 'neutral' | 'success', Tone> = {
  error: 'error',
  warning: 'warning',
  neutral: 'neutral',
  success: 'success',
}

// MapPanel (maplibre) dimuat terpisah dari chunk ringkasan; kerangka ini menjaga ukuran kartu agar tidak melompat
const MapPanel = lazy(() => import('./MapPanel'))
function MapPanelFallback({ className }: { className?: string }) {
  return (
    <Card variant="plain" className={className} title="Digital twin jaringan kampus" subtitle="Denah fisik MapLibre, warna gedung mengikuti status live">
      <div role="status" aria-label="Memuat peta jaringan" className="relative min-h-[480px] flex-1 overflow-hidden rounded-ctl border border-(--color-border) bg-(--color-surface) max-sm:min-h-[340px]" style={{ viewTransitionName: 'netmap-map' }}>
        <Skeleton className="h-full w-full rounded-ctl" />
        <span className="sr-only">Memuat peta jaringan…</span>
      </div>
    </Card>
  )
}

const sign = (v: number, unit = '') => `${v > 0 ? '+' : ''}${v}${unit}`
const clock = (t: number) => time(t)
const fmtAgoAt = (t: number, now: number) => {
  if (!now) return clock(t)
  return relTime(t, now)
}
const ms = (v: number | null | undefined) => (v === null ? 'timeout' : v === undefined ? '-' : `${v} ms`)

export function RangeControl({ block = false }: { block?: boolean }) {
  const [urlRange, setUrlRange] = useQueryState<Range>('rentang', '24h', RANGE_VALUES)
  const storeRange = useMetrics((s) => s.range)
  const setStoreRange = useMetrics((s) => s.setRange)

  useEffect(() => {
    if (urlRange !== storeRange) setStoreRange(urlRange)
  }, [urlRange, storeRange, setStoreRange])

  const onChange = (next: Range) => {
    setUrlRange(next)
    setStoreRange(next)
  }

  return <Segmented label="Rentang waktu" value={urlRange} onChange={onChange} options={RANGE_OPTS} block={block} />
}

// Hitungan perangkat dari status live (sama dengan Pemantauan, Kiosk, peta), bukan dari /api/metrics
function useCounts() {
  const data = useDataStore((st) => st.data)
  const live = useLiveDevices()
  return useMemo(() => {
    if (!data) return null
    const devs = data.devices.features.map((f) => f.properties)
    return {
      all: countStatus(devs, live),
      buildings: data.buildings.map((b) => ({
        id: b.id,
        name: b.name.trim(),
        c: countStatus(devs.filter((d) => d.building === b.id), live),
      })),
    }
  }, [data, live])
}

// Baris hero: 1 angka besar + 3 KPI kecil. Ubin kecil 3 kolom mulai sm, hero sejajar baru di xl agar "12.34 Gbps" tidak meluap.
const HERO_GRID = 'grid grid-cols-1 gap-4 sm:grid-cols-3 xl:grid-cols-[minmax(0,1.5fr)_repeat(3,minmax(0,1fr))]'
const Unit = ({ children }: { children: string }) => <span className="ml-1 text-body text-(--color-muted)">{children}</span>

function TelemetryRibbon() {
  const s = useMetrics((st) => st.summary)
  const c = useCounts()?.all
  const liveOk = useLive((st) => st.ok)
  const alarms = useAlarms((st) => st.active)
  const alarmsOk = useAlarms((st) => st.ok)
  const windows = useAlarms((st) => st.windows)
  const alarmsAt = useAlarms((st) => st.at)

  if (!c) {
    return (
      <section aria-label="Memuat ringkasan jaringan" role="status" className={HERO_GRID}>
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={cx('flex min-w-0 flex-col gap-2 rounded-card bg-(--color-surface)', i === 0 ? 'p-6 sm:col-span-3 xl:col-span-1' : 'p-5')}>
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className={i === 0 ? 'h-11 w-32' : 'h-8 w-20'} />
            <Skeleton className="h-3.5 w-32" />
          </div>
        ))}
        <span className="sr-only">Memuat ringkasan jaringan…</span>
      </section>
    )
  }

  const openAlarms = alarms.filter(isOpen)
  const openRootIds = new Set(openAlarms.map((a) => a.id))
  const affectedCount = alarms.filter((a) => a.parent !== null && openRootIds.has(a.parent)).length
  const activeMaint = alarmsAt ? windows.filter((w) => w.start <= alarmsAt && w.end >= alarmsAt) : []

  const onlineValue = c.monitored > 0 ? `${c.up}/${c.monitored}` : liveOk ? `0/${c.total}` : '-'
  const onlineNote = c.down > 0
    ? `${c.down} mati${c.none ? `, ${c.none} tanpa data` : ''}`
    : c.monitored > 0
      ? (c.none ? `Semua terpantau normal, ${c.none} tanpa data` : 'Semua terpantau normal')
      : c.total > 0
        ? `${c.total} perangkat belum dipantau`
        : 'Belum ada perangkat'

  const alarmNote = !alarmsOk
    ? 'Menyinkronkan alarm'
    : openAlarms.length > 0
      ? (affectedCount > 0 ? `${affectedCount} perangkat ikut terdampak` : 'Perlu triase di halaman Alarm')
      : activeMaint.length > 0
        ? `${activeMaint.length} jendela pemeliharaan aktif`
        : 'Tidak ada insiden terbuka'

  return (
    <section aria-label="Ringkasan jaringan" className={HERO_GRID}>
      <KpiTile
        variant="hero"
        label="Perangkat online"
        value={onlineValue}
        sub={<span className={c.down > 0 ? 'text-(--color-error)' : undefined}>{onlineNote}</span>}
        className={cx(enterCls, 'sm:col-span-3 xl:col-span-1')}
        style={enterDelay(0)}
      />
      <KpiTile
        label="Alarm terbuka"
        value={alarmsOk ? String(openAlarms.length) : '-'}
        sub={alarmNote}
        className={enterCls}
        style={enterDelay(1)}
      />
      <KpiTile
        label="Rata-rata latensi"
        value={s ? <>{s.latencyMs}<Unit>ms</Unit></> : '-'}
        delta={s ? sign(s.latencyDelta, ' ms') : undefined}
        deltaTone={s && s.latencyDelta <= 0 ? 'positive' : 'negative'}
        sub={s ? `target di bawah ${s.latencyTarget} ms` : 'Memuat telemetri'}
        spark={s && <Sparkline values={s.latencySpark} label="Tren rata-rata latensi" tone="chart-1" width={96} height={24} />}
        className={enterCls}
        style={enterDelay(2)}
      />
      <KpiTile
        label="Throughput puncak"
        value={s ? <>{num(s.peakGbps, 2)}<Unit>Gbps</Unit></> : '-'}
        delta={s ? sign(s.peakDeltaPct, '%') : undefined}
        deltaTone="neutral"
        sub={s ? `pukul ${s.peakAt}, ${s.anomalies} anomali AI` : 'Memuat telemetri'}
        spark={s && <Sparkline values={s.throughputSpark} label="Tren throughput puncak" tone="chart-1" width={96} height={24} />}
        className={enterCls}
        style={enterDelay(3)}
      />
    </section>
  )
}

function IncidentBanner() {
  const alarms = useAlarms((s) => s.active)
  const windows = useAlarms((s) => s.windows)
  const alarmsAt = useAlarms((s) => s.at)

  const openAlarms = useMemo(() => {
    const childCount = new Map<number, number>()
    for (const a of alarms) if (a.parent !== null) childCount.set(a.parent, (childCount.get(a.parent) ?? 0) + 1)
    return alarms
      .filter(isOpen)
      .map((a) => ({ alarm: a, kids: childCount.get(a.id) ?? 0 }))
      .sort((a, b) => b.alarm.escalations - a.alarm.escalations || b.kids - a.kids || a.alarm.opened - b.alarm.opened)
  }, [alarms])

  const activeMaint = useMemo(
    () => (alarmsAt ? windows.filter((w) => w.start <= alarmsAt && w.end >= alarmsAt) : []),
    [windows, alarmsAt],
  )

  if (openAlarms.length > 0) {
    const top = openAlarms[0]
    const totalAffected = openAlarms.reduce((sum, x) => sum + x.kids, 0)
    return (
      <div
        role="region"
        aria-label="Ringkasan insiden aktif"
        className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-(--color-error)/40 bg-(--color-surface-error) px-4 py-3"
      >
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <StatusBadge status="down" label={`${openAlarms.length} alarm terbuka`} />
          <p className="min-w-0 text-body text-(--color-fg)">
            Prioritas: <a href={devicePath(top.alarm.device)} onClick={(e) => onLinkClick(e)} className="font-title hover:underline">{top.alarm.name}</a>
            {totalAffected > 0 ? ` (${totalAffected} perangkat terdampak)` : ''}
          </p>
        </div>
        <a href="/alarm" onClick={(e) => onLinkClick(e)} className={buttonCls({ variant: 'secondary', size: 'sm' })}>
          Buka alarm
          <ChevronRight aria-hidden="true" className="size-4 shrink-0" />
        </a>
      </div>
    )
  }

  if (activeMaint.length > 0) {
    return (
      <div
        role="region"
        aria-label="Pemeliharaan aktif"
        className="flex flex-wrap items-center justify-between gap-3 rounded-card bg-(--color-surface) px-4 py-3"
      >
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <StatusBadge status="maintenance" label="Pemeliharaan aktif" />
          <p className="min-w-0 truncate text-body text-(--color-fg)">
            {activeMaint[0].title}
            {activeMaint.length > 1 ? ` (+${activeMaint.length - 1} lainnya)` : ''}
          </p>
        </div>
        <a href="/alarm?tab=maintenance" onClick={(e) => onLinkClick(e)} className={buttonCls({ variant: 'secondary', size: 'sm' })}>
          Lihat jadwal
        </a>
      </div>
    )
  }

  return null
}

type TriageTab = 'antrean' | 'gedung' | 'kejadian'

function TriagePanel({ className }: { className?: string }) {
  const [tab, setTab] = useState<TriageTab>('antrean')
  const alarms = useAlarms((s) => s.active)
  const alarmsOk = useAlarms((s) => s.ok)
  const alarmsAt = useAlarms((s) => s.at)
  const anomalies = useMetrics((s) => s.anomalies)
  const events = useMetrics((s) => s.events)
  const metricsAt = useMetrics((s) => s.at)
  const counts = useCounts()

  const now = metricsAt ?? alarmsAt

  const openAlarms = useMemo(() => {
    const childCount = new Map<number, number>()
    for (const a of alarms) if (a.parent !== null) childCount.set(a.parent, (childCount.get(a.parent) ?? 0) + 1)
    return alarms
      .filter(isOpen)
      .map((a) => ({ alarm: a, kids: childCount.get(a.id) ?? 0 }))
      .sort((a, b) => b.alarm.escalations - a.alarm.escalations || b.kids - a.kids || a.alarm.opened - b.alarm.opened)
  }, [alarms])

  const sortedAnomalies = useMemo(
    () => [...(anomalies ?? [])].sort((a, b) => (a.severity === b.severity ? b.score - a.score : a.severity === 'critical' ? -1 : 1)),
    [anomalies],
  )

  const buildings = useMemo(
    () =>
      (counts?.buildings ?? [])
        .map((x) => ({ ...x, health: buildingHealth(x.c) }))
        .sort((a, b) => HEALTH_RANK[a.health] - HEALTH_RANK[b.health] || a.name.localeCompare(b.name)),
    [counts],
  )

  const queueCount = openAlarms.length + sortedAnomalies.length
  const abnormalBuildings = buildings.filter((b) => b.health === 'down' || b.health === 'warning').length

  return (
    <Card
      variant="plain"
      className={className}
      title="Panel triase"
      subtitle="Alarm terbuka, anomali AI, dan status gedung"
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <a href="/alarm" onClick={(e) => onLinkClick(e)} className={buttonCls({ variant: 'ghost', size: 'sm' })}>
            Semua alarm
          </a>
          <a href="/anomali" onClick={(e) => onLinkClick(e)} className={buttonCls({ variant: 'ghost', size: 'sm' })}>
            Semua anomali
          </a>
        </div>
      }
    >
      <Tabs<TriageTab>
        value={tab}
        onChange={setTab}
        label="Kategori panel triase"
        idPrefix="overview-triage"
        items={[
          {
            id: 'antrean',
            label: 'Antrean',
            badge: queueCount > 0 ? <Badge tone={openAlarms.length > 0 ? 'error' : 'warning'} size="sm">{queueCount}</Badge> : undefined,
          },
          {
            id: 'gedung',
            label: 'Gedung',
            badge: abnormalBuildings > 0 ? <Badge tone="warning" size="sm">{abnormalBuildings}</Badge> : undefined,
          },
          { id: 'kejadian', label: 'Kejadian' },
        ]}
      />

      <TabPanel id="antrean" value={tab} idPrefix="overview-triage" className="flex flex-1 flex-col gap-2">
        {!alarmsOk && !anomalies ? (
          <div role="status" aria-label="Memuat antrean triase" className="flex flex-col gap-3 py-2">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-12 w-full" />)}
            <span className="sr-only">Memuat antrean triase…</span>
          </div>
        ) : queueCount === 0 ? (
          <EmptyState
            compact
            title="Tidak ada antrean triase"
            description="Semua alarm tertutup dan tidak ada anomali AI di atas ambang 0.80."
          />
        ) : (
          <ul className="flex flex-col divide-y divide-(--color-border)">
            {openAlarms.slice(0, 4).map(({ alarm, kids }) => (
              <li key={`alarm-${alarm.id}`} className="py-3 first:pt-1">
                <a
                  href={devicePath(alarm.device)}
                  onClick={(e) => onLinkClick(e)}
                  className="flex items-start justify-between gap-3 rounded-ctl px-1 py-0.5 transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) hover:bg-(--color-surface-2) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2"
                >
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="truncate text-body font-title text-(--color-fg)">{alarm.name}</span>
                    <span className="truncate text-caption text-(--color-muted)">
                      {kids > 0 ? `${kids} perangkat terdampak, ` : ''}{fmtAgoAt(alarm.opened, alarmsAt)}
                    </span>
                  </span>
                  <StatusBadge status="down" label="Alarm" compact />
                </a>
              </li>
            ))}
            {sortedAnomalies.slice(0, Math.max(2, 6 - Math.min(4, openAlarms.length))).map((a) => {
              const tone: Tone = a.severity === 'critical' ? 'error' : 'warning'
              return (
                <li key={`anom-${a.id}`} className="py-3 first:pt-1">
                  <a
                    href={devicePath(a.device)}
                    onClick={(e) => onLinkClick(e)}
                    className="flex items-start justify-between gap-3 rounded-ctl px-1 py-0.5 transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) hover:bg-(--color-surface-2) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2"
                  >
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate text-body text-(--color-fg)">{a.title}</span>
                      <span className="truncate text-caption text-(--color-muted)">{a.deviceName}, {fmtAgoAt(a.t, now)}</span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-0.5">
                      <span className={cx('text-body font-title tabular-nums', TONE_TEXT[tone])}>{num(a.score, 2)}</span>
                      <span className="text-micro text-(--color-muted)">{a.severity === 'critical' ? 'Kritis' : 'Peringatan'}</span>
                    </span>
                  </a>
                </li>
              )
            })}
          </ul>
        )}
      </TabPanel>

      <TabPanel id="gedung" value={tab} idPrefix="overview-triage" className="flex flex-1 flex-col">
        {!counts ? (
          <div role="status" aria-label="Memuat status gedung" className="flex flex-col gap-2 py-2">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-9 w-full" />)}
            <span className="sr-only">Memuat status gedung…</span>
          </div>
        ) : !buildings.length ? (
          <EmptyState compact title="Belum ada gedung" description="Tambahkan gedung di editor peta Digital Twin." />
        ) : (
          <ul className="flex flex-col divide-y divide-(--color-border)">
            {buildings.map((x) => (
              <li key={x.id} className="flex items-center justify-between gap-3 py-3 first:pt-1">
                <a
                  href={`/perangkat?gedung=${encodeURIComponent(x.id)}`}
                  onClick={(e) => onLinkClick(e)}
                  className="min-w-0 flex-1 truncate text-body text-(--color-fg) hover:text-(--color-accent) hover:underline focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2"
                >
                  {x.name}
                </a>
                <span className="shrink-0 text-caption tabular-nums text-(--color-muted)">
                  {!x.c.total ? 'kosong' : x.c.monitored ? `${x.c.up}/${x.c.monitored}` : 'tanpa data'}
                </span>
                <StatusBadge status={HEALTH_TONE[x.health]} compact />
              </li>
            ))}
          </ul>
        )}
      </TabPanel>

      <TabPanel id="kejadian" value={tab} idPrefix="overview-triage" className="flex flex-1 flex-col">
        {!events ? (
          <div role="status" aria-label="Memuat kejadian terbaru" className="flex flex-col gap-3 py-2">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-11 w-full" />)}
            <span className="sr-only">Memuat kejadian terbaru…</span>
          </div>
        ) : !events.length ? (
          <EmptyState compact title="Belum ada kejadian" description="Perubahan status terbaru akan muncul di sini." />
        ) : (
          <ol className="flex flex-col gap-3 py-1">
            {events.slice(0, 7).map((e) => (
              <li key={e.id} className="flex items-start gap-3">
                <time dateTime={new Date(e.t).toISOString()} className="w-10 shrink-0 pt-0.5 text-caption tabular-nums text-(--color-muted)">
                  {clock(e.t)}
                </time>
                <span className="pt-2"><Dot tone={EV_TONE[e.tone]} /></span>
                <span className="flex min-w-0 flex-col">
                  {e.device ? (
                    <a href={devicePath(e.device)} onClick={(x) => onLinkClick(x)} className="text-body text-(--color-fg) hover:underline">
                      {e.title}
                    </a>
                  ) : (
                    <span className="text-body text-(--color-fg)">{e.title}</span>
                  )}
                  <span className="text-caption text-(--color-muted)">{e.detail}</span>
                </span>
              </li>
            ))}
          </ol>
        )}
      </TabPanel>
    </Card>
  )
}

function ThroughputCard({ className }: { className?: string }) {
  const range = useMetrics((s) => s.range)
  const t = useMetrics((s) => s.throughput[range])
  const [hide, setHide] = useState<Record<'In' | 'Out', boolean>>({ In: false, Out: false })

  const toggleSeries = (k: 'In' | 'Out') => {
    setHide((h) => {
      const next = { ...h, [k]: !h[k] }
      // Pastikan minimal 1 seri tetap tampil agar grafik tidak pernah kosong
      if (next.In && next.Out) return h
      return next
    })
  }

  const legendBtn = (k: 'In' | 'Out', label: string, dashed: boolean) => (
    <Button
      size="sm"
      variant="secondary"
      pressed={!hide[k]}
      onClick={() => toggleSeries(k)}
      className={cx('gap-2 max-sm:min-h-11', hide[k] && 'opacity-55')}
    >
      <span
        aria-hidden="true"
        className={cx(
          'inline-block w-3.5 border-t-2',
          dashed ? 'border-dashed border-(--color-chart-2)' : 'border-(--color-chart-1)',
        )}
      />
      {label}
    </Button>
  )

  const series = t
    ? [
        { name: 'In', values: t.inbound, tone: 'accent' as const },
        { name: 'Out', values: t.outbound, tone: 'chart-2' as const },
      ].filter((s) => !hide[s.name as 'In' | 'Out'])
    : []

  return (
    <Card
      variant="plain"
      className={className}
      title="Throughput router core"
      subtitle={RANGE_SUB[range]}
      meta={<>{legendBtn('In', 'Inbound', false)}{legendBtn('Out', 'Outbound', true)}</>}
      footer={
        t && (
          <>
            <span className="tabular-nums">Puncak {t.peak.value} Gbps {range === '7d' ? `hari ${t.peak.at}` : `pukul ${t.peak.at}`}</span>
            <span>Sumbu Y mulai dari 0</span>
          </>
        )
      }
    >
      {t ? (
        <AreaChart
          title="Throughput router core"
          labels={t.labels}
          series={series}
          unit=" Gbps"
          height={220}
          fmt={(v) => (Math.round(v * 10) / 10).toString()}
        />
      ) : (
        <div role="status" aria-label="Memuat grafik throughput">
          <Skeleton className="h-[220px] w-full rounded-ctl" />
          <span className="sr-only">Memuat grafik throughput…</span>
        </div>
      )}
    </Card>
  )
}

type InfraTab = 'link' | 'port' | 'spof'

// Menyatukan Link backbone, Kapasitas port, dan Risiko SPOF ke 1 wadah 5-kolom agar baris 7/5 seimbang tanpa sel yatim.
function InfraPressureCard({ className }: { className?: string }) {
  const [tab, setTab] = useState<InfraTab>('link')
  const links = useMetrics((s) => s.links)
  const data = useDataStore((s) => s.data)

  const topLinks = useMemo(() => (links ?? []).filter((l) => l.backbone).slice(0, 4), [links])
  const cap = useMemo(() => (data ? capacity(data) : null), [data])
  const risks = useMemo(() => {
    if (!data) return null
    const devName = new Map(data.devices.features.map((f) => [f.properties.id, f.properties.name]))
    const linkById = new Map(data.links.map((l) => [l.id, l]))
    return spofRisks(buildGraph(data.devices, data.links), data.devices).map((r) => {
      let label = r.id
      if (r.kind === 'device') {
        label = devName.get(r.id) ?? r.id
      } else {
        const lk = linkById.get(r.id)
        if (lk) label = lk.label || `${devName.get(lk.a) ?? lk.a} ke ${devName.get(lk.b) ?? lk.b}`
      }
      return { ...r, label, isolated: r.impact.affected.length }
    })
  }, [data])
  const spofDevs = risks?.filter((x) => x.kind === 'device').length ?? 0

  return (
    <Card
      variant="plain"
      className={className}
      title="Tekanan infrastruktur"
      subtitle="Utilisasi backbone, kapasitas port, dan titik tunggal"
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <span className="text-caption text-(--color-muted)">
            {tab === 'link' ? 'Kapasitas 1 Gbps, mulai dari 0' : tab === 'port' ? 'Dihitung dari kabel di peta' : 'Dari graf kabel digital twin'}
          </span>
          <a href="/digital-twin" onClick={(e) => onLinkClick(e)} className={buttonCls({ variant: 'ghost', size: 'sm' })}>
            Buka peta
          </a>
        </div>
      }
    >
      <Tabs<InfraTab>
        value={tab}
        onChange={setTab}
        label="Kategori tekanan infrastruktur"
        idPrefix="overview-infra"
        items={[
          { id: 'link', label: 'Link' },
          {
            id: 'port',
            label: 'Port',
            badge: cap && cap.tight.length > 0 ? <Badge tone="warning" size="sm">{cap.tight.length}</Badge> : undefined,
          },
          {
            id: 'spof',
            label: 'SPOF',
            badge: risks && risks.length > 0 ? <Badge tone="warning" size="sm">{risks.length}</Badge> : undefined,
          },
        ]}
      />

      <TabPanel id="link" value={tab} idPrefix="overview-infra" className="flex flex-1 flex-col">
        {!links ? (
          <div role="status" aria-label="Memuat utilisasi link" className="flex flex-col gap-3 py-2">
            {[0, 1, 2].map((i) => <Skeleton key={i} className="h-11 w-full" />)}
            <span className="sr-only">Memuat utilisasi link…</span>
          </div>
        ) : !topLinks.length ? (
          <EmptyState compact title="Belum ada link backbone" description="Tambahkan koneksi ke router core pada peta." />
        ) : (
          <ul className="flex flex-col gap-4 py-1">
            {topLinks.map((l) => (
              <li key={l.id} className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-3 text-body">
                  <span className="min-w-0 truncate text-(--color-fg)">{l.name}</span>
                  <span className={cx('tabular-nums font-title', l.utilPct > 85 ? 'text-(--color-warning)' : 'text-(--color-fg)')}>
                    {l.utilPct}%
                  </span>
                </div>
                <Meter value={l.utilPct} tone={l.utilPct > 85 ? 'warning' : 'neutral'} label={`Utilisasi ${l.name}`} />
                <span className="text-caption text-(--color-muted)">{l.note}</span>
              </li>
            ))}
          </ul>
        )}
      </TabPanel>

      <TabPanel id="port" value={tab} idPrefix="overview-infra" className="flex flex-1 flex-col gap-3">
        {!cap ? (
          <div role="status" aria-label="Memuat kapasitas port" className="flex flex-col gap-3 py-2">
            {[0, 1, 2].map((i) => <Skeleton key={i} className="h-10 w-full" />)}
            <span className="sr-only">Memuat kapasitas port…</span>
          </div>
        ) : (
          <>
            {cap.tight.length > 0 ? (
              <ul className="flex flex-col divide-y divide-(--color-border)">
                {cap.tight.slice(0, 4).map(({ dev, use }) => (
                  <li key={dev.id} className="py-2 first:pt-0">
                    <a
                      href={devicePath(dev.id)}
                      onClick={(e) => onLinkClick(e)}
                      className="flex items-center justify-between gap-3 rounded-ctl py-0.5 transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) hover:bg-(--color-surface-2) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2"
                    >
                      <span className="min-w-0 flex-1 truncate text-body text-(--color-fg)">{dev.name}</span>
                      <span className={cx('shrink-0 text-caption tabular-nums', use.over ? 'text-(--color-error)' : 'text-(--color-muted)')}>
                        {use.over ? `${use.used}/${use.total} lebih` : `sisa ${use.free}/${use.total}`}
                      </span>
                      <StatusBadge status={use.over ? 'down' : 'warning'} label={use.over ? 'Penuh' : 'Sempit'} compact />
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-body text-(--color-muted)">Semua switch masih memiliki lebih dari 2 port bebas.</p>
            )}

            {cap.buildings.length > 0 && (
              <div className="flex flex-col gap-1 border-t border-(--color-border) pt-3">
                <span className="text-caption text-(--color-muted)">Port bebas per gedung</span>
                <dl className="flex flex-col">
                  {cap.buildings.slice(0, 4).map((b) => (
                    <div key={b.id} className="flex items-center justify-between gap-3 py-1 text-body">
                      <dt className="min-w-0 truncate text-(--color-fg)">{b.name}</dt>
                      <dd className="tabular-nums text-(--color-muted)">{b.free}/{b.total}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}

            {cap.missing.length > 0 && (
              <p className="border-t border-(--color-border) pt-3 text-caption text-(--color-muted)">
                Belum diisi kapasitas port: {cap.missing.slice(0, 3).map((p) => p.name).join(', ')}
                {cap.missing.length > 3 ? ` (+${cap.missing.length - 3} lainnya)` : ''}
              </p>
            )}
          </>
        )}
      </TabPanel>

      <TabPanel id="spof" value={tab} idPrefix="overview-infra" className="flex flex-1 flex-col gap-3">
        {!risks ? (
          <div role="status" aria-label="Memuat analisis SPOF" className="flex flex-col gap-3 py-2">
            <Skeleton className="h-9 w-36" />
            <Skeleton className="h-10 w-full" />
            <span className="sr-only">Memuat analisis SPOF…</span>
          </div>
        ) : !risks.length ? (
          <EmptyState
            compact
            title="Tidak ada titik tunggal"
            description="Semua perangkat dan jalur memiliki redundansi pada graf kabel saat ini."
          />
        ) : (
          <>
            <div className="flex items-baseline gap-3">
              <span className="text-value font-figure tabular-nums text-(--color-warning)">{risks.length}</span>
              <span className="text-body text-(--color-muted)">
                {spofDevs} perangkat, {risks.length - spofDevs} kabel tanpa jalur cadangan
              </span>
            </div>
            <ul className="flex flex-col divide-y divide-(--color-border)">
              {risks.slice(0, 4).map((r) => (
                <li key={`${r.kind}-${r.id}`} className="flex items-center justify-between gap-3 py-2 text-body">
                  {r.kind === 'device' ? (
                    <a href={devicePath(r.id)} onClick={(e) => onLinkClick(e)} className="min-w-0 truncate text-(--color-fg) hover:underline">
                      {r.label}
                    </a>
                  ) : (
                    <span className="min-w-0 truncate text-(--color-fg)">{r.label}</span>
                  )}
                  <Badge tone="warning" size="sm">{r.isolated} terisolasi</Badge>
                </li>
              ))}
            </ul>
          </>
        )}
      </TabPanel>
    </Card>
  )
}

interface AttentionRow {
  id: string
  name: string
  ip: string
  type: string
  location: string
  st: St
  statusTone: DeviceStatusTone
  latencyMs: number | null | undefined
  score: number | null
  reason: string
}

function AttentionDevices({ className }: { className?: string }) {
  const data = useDataStore((s) => s.data)
  const live = useLiveDevices()
  const metrics = useMetrics((s) => s.devices)
  const maint = useAlarms((s) => s.maint)

  const where = useMemo(() => {
    const m = new Map<string, string>()
    for (const b of data?.buildings ?? []) for (const f of b.floors) m.set(`${b.id}:${f.level}`, `${b.name.trim()} ${f.name.trim()}`)
    return m
  }, [data])

  const { rows, totalDevices, monitoredDevices } = useMemo(() => {
    if (!data) return { rows: [] as AttentionRow[], totalDevices: 0, monitoredDevices: 0 }
    const byId = new Map((metrics ?? []).map((m) => [m.id, m]))
    const maintSet = new Set(maint)
    const devs = data.devices.features.map((f) => f.properties)
    const c = countStatus(devs, live)
    const list: AttentionRow[] = []

    for (const p of devs) {
      const st = effStatus(p, live)
      const m = byId.get(p.id)
      const u = portUsage(p, data.links)
      const inMaint = maintSet.has(p.id)
      const score = m?.score ?? null
      const highScore = score !== null && score >= 0.8
      const isProblem = st === 'down' || highScore || u.over

      if (!isProblem) continue

      const statusTone: DeviceStatusTone = inMaint
        ? 'maintenance'
        : st === 'down'
          ? 'down'
          : 'warning'

      const reasons: string[] = []
      if (st === 'down') reasons.push('Tidak merespons ping')
      if (highScore) reasons.push(`Anomali AI ${num(score, 2)}`)
      if (u.over) reasons.push(`Port ${u.used}/${u.total}`)

      list.push({
        id: p.id,
        name: p.name,
        ip: p.ip,
        type: p.type,
        location: where.get(`${p.building}:${p.level}`) ?? '-',
        st,
        statusTone,
        latencyMs: st === 'down' ? null : (m?.latencyMs ?? undefined),
        score,
        reason: reasons.join(', '),
      })
    }

    list.sort((a, b) => {
      const aDown = a.st === 'down' ? 0 : 1
      const bDown = b.st === 'down' ? 0 : 1
      if (aDown !== bDown) return aDown - bDown
      const aScore = a.score ?? -1
      const bScore = b.score ?? -1
      if (aScore !== bScore) return bScore - aScore
      return a.name.localeCompare(b.name)
    })

    return { rows: list, totalDevices: c.total, monitoredDevices: c.monitored }
  }, [data, live, metrics, maint, where])

  const shown = rows.slice(0, 8)
  const columns: DataColumn<AttentionRow>[] = [
    {
      key: 'name',
      header: 'Hostname',
      cell: (d) => (
        <span className="flex min-w-0 items-center gap-2">
          <DeviceIcon type={d.type} />
          <a
            href={devicePath(d.id)}
            onClick={(e) => onLinkClick(e)}
            className="truncate font-title text-(--color-fg) hover:text-(--color-accent) hover:underline focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2"
          >
            {d.name}
          </a>
        </span>
      ),
    },
    { key: 'location', header: 'Lokasi', muted: true, cell: (d) => d.location },
    { key: 'ip', header: 'IP', mono: true, muted: true, cell: (d) => d.ip || 'tanpa IP' },
    { key: 'status', header: 'Status', cell: (d) => <StatusBadge status={d.statusTone} compact /> },
    { key: 'reason', header: 'Indikasi', muted: true, cell: (d) => d.reason },
    {
      key: 'latency',
      header: 'Latensi',
      numeric: true,
      cell: (d) => <span className={d.st === 'down' ? 'text-(--color-error)' : undefined}>{ms(d.latencyMs)}</span>,
    },
    {
      key: 'action',
      header: <span className="sr-only">Aksi</span>,
      align: 'right',
      cell: (d) => (
        <a
          href={devicePath(d.id)}
          onClick={(e) => onLinkClick(e)}
          className={buttonCls({ variant: 'secondary', size: 'sm' })}
          aria-label={`Detail ${d.name}`}
        >
          Detail
        </a>
      ),
    },
  ]

  return (
    <Card
      variant="plain"
      className={className}
      title="Perangkat bermasalah"
      subtitle="Hanya menampilkan perangkat mati, beranomali AI, atau kelebihan port"
      meta={
        <div className="flex items-center gap-2">
          {data && <span className="tabular-nums text-caption text-(--color-muted)">{rows.length} dari {totalDevices}</span>}
          <a href="/perangkat" onClick={(e) => onLinkClick(e)} className={buttonCls({ variant: 'secondary', size: 'sm' })}>
            Semua perangkat
            <ChevronRight aria-hidden="true" className="size-4 shrink-0" />
          </a>
        </div>
      }
      footer={
        rows.length > shown.length ? (
          <>
            <span className="tabular-nums">Menampilkan {shown.length} teratas dari {rows.length} perangkat bermasalah</span>
            <a href="/perangkat?status=down" onClick={(e) => onLinkClick(e)} className={buttonCls({ variant: 'ghost', size: 'sm' })}>
              Buka semua di Perangkat
            </a>
          </>
        ) : undefined
      }
    >
      {!data ? (
        <TableSkeleton rows={3} cols={5} label="Memuat daftar perangkat bermasalah" />
      ) : !rows.length ? (
        <EmptyState
          compact
          title="Semua perangkat beroperasi normal"
          description={
            monitoredDevices > 0
              ? `Seluruh ${monitoredDevices} perangkat terpantau merespons normal dan tidak ada anomali AI di atas ambang.`
              : `Tercatat ${totalDevices} perangkat di peta tanpa indikasi gangguan aktif.`
          }
          action={
            <a href="/perangkat" onClick={(e) => onLinkClick(e)} className={buttonCls({ variant: 'secondary', size: 'sm' })}>
              Buka inventaris lengkap ({totalDevices})
            </a>
          }
        />
      ) : (
        <DataTable
          caption="Daftar perangkat bermasalah"
          density="default"
          minWidth="min-w-[700px]"
          columns={columns}
          rows={shown}
          rowKey={(d) => d.id}
          mobileCard={(d) => (
            <div className="flex flex-col gap-2">
              <div className="flex items-start justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <DeviceIcon type={d.type} />
                  <a
                    href={devicePath(d.id)}
                    onClick={(e) => onLinkClick(e)}
                    className="truncate text-body font-title text-(--color-fg) hover:underline"
                  >
                    {d.name}
                  </a>
                </div>
                <StatusBadge status={d.statusTone} compact />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-caption text-(--color-muted)">
                <span className="truncate">{d.location}</span>
                <span className="font-mono">{d.ip || 'tanpa IP'}</span>
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-(--color-border) pt-2">
                <span className="min-w-0 truncate text-caption text-(--color-fg)">{d.reason}</span>
                <a
                  href={devicePath(d.id)}
                  onClick={(e) => onLinkClick(e)}
                  className={buttonCls({ variant: 'secondary', size: 'sm' })}
                  aria-label={`Detail ${d.name}`}
                >
                  Detail
                </a>
              </div>
            </div>
          )}
        />
      )}
    </Card>
  )
}

export default function Overview() {
  const err = useMetrics((s) => s.error)
  const has = useMetrics((s) => !!s.summary)
  const dataErr = useDataStore((s) => s.error)

  const exportLink = (
    <a
      href="/laporan#ekspor"
      onClick={(e) => onLinkClick(e)}
      className={buttonCls({ variant: 'primary', size: 'md' })}
    >
      <Download aria-hidden="true" className="size-4 shrink-0" />
      Ekspor laporan
    </a>
  )

  const mobileExportLink = (
    <a
      href="/laporan#ekspor"
      onClick={(e) => onLinkClick(e)}
      className={iconButtonCls({ variant: 'secondary', size: 'md' })}
      aria-label="Ekspor laporan"
      title="Ekspor laporan"
    >
      <Download aria-hidden="true" className="size-4 shrink-0" />
    </a>
  )

  return (
    <Shell
      crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Ringkasan' }]}
      actions={<><RangeControl />{exportLink}</>}
      mobileActions={mobileExportLink}
    >
      <div className="mx-auto flex max-w-[1280px] flex-col gap-6">
        <PageHeader
          title="Ringkasan jaringan"
          actions={
            <span className="hidden text-caption text-(--color-muted) sm:inline">
              Status live dari pemantau ping dan alarm, kapasitas dari denah peta
            </span>
          }
        />

        <div className="lg:hidden">
          <RangeControl block />
        </div>

        {dataErr && (
          <ErrorState
            title="Gagal memuat data peta"
            description={dataErr}
            retryLabel="Muat ulang"
            onRetry={() => void useDataStore.getState().load()}
          />
        )}

        {err && !has && (
          <ErrorState
            title="Gagal memuat metrik jaringan"
            description={`Server tidak menjawab (${err}). Sinkronisasi dicoba lagi tiap 30 detik.`}
            retryLabel="Coba lagi"
            onRetry={() => void refreshMetrics()}
          />
        )}

        <TelemetryRibbon />
        <IncidentBanner />

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          {/* Tanpa enter: MapPanel memuat viewTransitionName netmap-map; animasi masuk akan menyembunyikan target morf peta. */}
          <Suspense fallback={<MapPanelFallback className="lg:col-span-8" />}>
            <MapPanel className="lg:col-span-8" />
          </Suspense>
          <TriagePanel className={cx(enterCls, '[--i:5] lg:col-span-4')} />

          <ThroughputCard className={cx(enterCls, '[--i:6] lg:col-span-7')} />
          <InfraPressureCard className={cx(enterCls, '[--i:7] lg:col-span-5')} />

          <AttentionDevices className={cx(enterCls, '[--i:8] lg:col-span-12')} />
        </div>
      </div>
    </Shell>
  )
}
