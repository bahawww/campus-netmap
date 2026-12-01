// Ringkasan jaringan kampus (/): baris hero (1 KPI besar + 3 kecil), banner insiden/pemeliharaan, panggung peta 8/4 + panel triase,
// baris 7/5 throughput core + tekanan infrastruktur (Link | Port | SPOF), dan tabel perangkat bermasalah 12-kolom.
import { useEffect, useMemo, useState } from 'react'
import { ChevronRight, Download } from '../icons'
import { isOpen, useAlarms } from '../alarms'
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Segmented,
  Skeleton,
  StatusBadge,
  TabPanel,
  Tabs,
  buttonCls,
  iconButtonCls,
  type DeviceStatusTone,
} from '../components/ui'
import { useDataStore } from '../dataStore'
import { AreaChart } from '../formwork/AreaChart'
import { TONE_TEXT, enterCls, enterDelay, type Tone } from '../formwork/styles'
import { Card, Dot, KpiTile } from '../formwork/ui'
import { Sparkline } from '../formwork/Sparkline'
import { buildingHealth, countStatus, useLive, useLiveDevices } from '../live'
import { refreshMetrics, useMetrics } from '../metrics/client'
import type { Health, Range } from '../metrics/types'
import { devicePath, onLinkClick, useQueryState } from '../router'
import Shell from '../shell/Shell'
import { cx } from '../ui'
import MapPanel from './MapPanel'
import { AttentionDevices } from './overview/AttentionDevices'
import { InfraPressureCard } from './overview/InfraPressureCard'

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

const sign = (v: number, unit = '') => `${v > 0 ? '+' : ''}${v}${unit}`
const clock = (t: number) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false }).format(t)
const fmtAgoAt = (t: number, now: number) => {
  if (!now) return clock(t)
  const m = Math.max(0, Math.round((now - t) / 60_000))
  return m < 1 ? 'baru saja' : m < 60 ? `${m} mnt lalu` : `${Math.round(m / 60)} jam lalu`
}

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
          <div key={i} className={cx('flex min-w-0 flex-col gap-2 rounded-frame bg-(--color-surface)', i === 0 ? 'p-5 sm:col-span-3 xl:col-span-1' : 'p-4')}>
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
        value={s ? <>{s.peakGbps.toFixed(2)}<Unit>Gbps</Unit></> : '-'}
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
        className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-(--color-error)/40 bg-(--color-surface-error) px-4 py-2.5"
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
          <StatusBadge status="down" label={`${openAlarms.length} alarm terbuka`} />
          <p className="min-w-0 text-body text-(--color-fg)">
            Prioritas: <a href={devicePath(top.alarm.device)} onClick={(e) => onLinkClick(e)} className="font-title hover:underline">{top.alarm.name}</a>
            {totalAffected > 0 ? ` (${totalAffected} perangkat terdampak)` : ''}
          </p>
        </div>
        <a href="/alarm" onClick={(e) => onLinkClick(e)} className={buttonCls({ variant: 'secondary', size: 'sm' })}>
          Buka alarm
          <ChevronRight aria-hidden="true" className="size-3.5" />
        </a>
      </div>
    )
  }

  if (activeMaint.length > 0) {
    return (
      <div
        role="region"
        aria-label="Pemeliharaan aktif"
        className="flex flex-wrap items-center justify-between gap-3 rounded-card bg-(--color-surface) px-4 py-2.5"
      >
        <div className="flex min-w-0 flex-wrap items-center gap-2.5">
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
          <div role="status" aria-label="Memuat antrean triase" className="flex flex-col gap-2.5 py-2">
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
              <li key={`alarm-${alarm.id}`} className="py-2.5 first:pt-1">
                <a
                  href={devicePath(alarm.device)}
                  onClick={(e) => onLinkClick(e)}
                  className="flex items-start justify-between gap-2.5 rounded-chip px-1 py-0.5 hover:bg-(--color-surface-2) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2"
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
                <li key={`anom-${a.id}`} className="py-2.5 first:pt-1">
                  <a
                    href={devicePath(a.device)}
                    onClick={(e) => onLinkClick(e)}
                    className="flex items-start justify-between gap-2.5 rounded-chip px-1 py-0.5 hover:bg-(--color-surface-2) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2"
                  >
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate text-body text-(--color-fg)">{a.title}</span>
                      <span className="truncate text-caption text-(--color-muted)">{a.deviceName}, {fmtAgoAt(a.t, now)}</span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-0.5">
                      <span className={cx('text-body font-title tabular-nums', TONE_TEXT[tone])}>{a.score.toFixed(2)}</span>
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
              <li key={x.id} className="flex items-center justify-between gap-2.5 py-2.5 first:pt-1">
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
          <div role="status" aria-label="Memuat kejadian terbaru" className="flex flex-col gap-2.5 py-2">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-11 w-full" />)}
            <span className="sr-only">Memuat kejadian terbaru…</span>
          </div>
        ) : !events.length ? (
          <EmptyState compact title="Belum ada kejadian" description="Perubahan status terbaru akan muncul di sini." />
        ) : (
          <ol className="flex flex-col gap-3 py-1">
            {events.slice(0, 7).map((e) => (
              <li key={e.id} className="flex items-start gap-2.5">
                <time dateTime={new Date(e.t).toISOString()} className="w-10 shrink-0 pt-0.5 font-mono text-caption tabular-nums text-(--color-muted)">
                  {clock(e.t)}
                </time>
                <span className="pt-1.5"><Dot tone={EV_TONE[e.tone]} /></span>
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
      className={cx('gap-2', hide[k] && 'opacity-55')}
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
          <Skeleton className="h-[220px] w-full rounded-chip" />
          <span className="sr-only">Memuat grafik throughput…</span>
        </div>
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
      <Download aria-hidden="true" className="size-4" />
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
      <Download aria-hidden="true" className="size-4" />
    </a>
  )

  return (
    <Shell
      crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Ringkasan' }]}
      actions={<><RangeControl />{exportLink}</>}
      mobileActions={mobileExportLink}
    >
      <div className="mx-auto flex max-w-[1280px] flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-title font-title text-(--color-fg)">Ringkasan jaringan</h1>
          <span className="hidden text-caption text-(--color-muted) sm:inline">
            Status live dari pemantau ping dan alarm, kapasitas dari denah peta
          </span>
        </div>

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
          <MapPanel className="lg:col-span-8" />
          <TriagePanel className={cx(enterCls, '[--i:5] lg:col-span-4')} />

          <ThroughputCard className={cx(enterCls, '[--i:6] lg:col-span-7')} />
          <InfraPressureCard className={cx(enterCls, '[--i:7] lg:col-span-5')} />

          <AttentionDevices className={cx(enterCls, '[--i:8] lg:col-span-12')} />
        </div>
      </div>
    </Shell>
  )
}
