// Ringkasan jaringan kampus (/): peta mini gedung berwarna status terburuk + panel kanan (satu kalimat status, 3 angka, "Perlu perhatian"),
// lalu throughput core dan tekanan infrastruktur (Link | Port | SPOF) sebagai detail di bawahnya.
import { Suspense, lazy, useEffect, useMemo, useState } from 'react'
import { Download } from '../icons'
import { buildGraph, spofRisks } from '../analysis'
import { isOpen, useAlarms } from '../alarms'
import { ErrorState } from '../components/ErrorState'
import { ToggleButton } from '@astryxdesign/core/ToggleButton'
import { TabPanel } from '../components/TabPanel'
import { Button } from '@astryxdesign/core/Button'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { Tab, TabList } from '@astryxdesign/core/TabList'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Text } from '@astryxdesign/core/Text'
import { useDataStore } from '../dataStore'
import { AreaChart } from '../formwork/AreaChart'
import { ProgressBar } from '@astryxdesign/core/ProgressBar'
import { enterCls } from '../formwork/styles'
import { refreshMetrics, useMetrics } from '../metrics/client'
import type { Range } from '../metrics/types'
import { statusSentence, type Level } from '../overview'
import { useOverview } from '../overviewHooks'
import { capacity } from '../ports'
import { devicePath, onLinkClick, useQueryState } from '../router'
import Shell from '../shell/Shell'
import { cx } from '../ui'
import { PageHeader } from '../components/PageHeader'
import { Panel, RouterLink, StatusText, type Tone } from '../components/Panel'
import { num, pct, unit, THIN_SP } from '../format'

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

// MapPanel (maplibre) dimuat terpisah dari chunk ringkasan; kerangka ini memakai tinggi yang sama supaya kartu tidak melompat
const MapPanel = lazy(() => import('./MapPanel'))
function MapPanelFallback({ className }: { className?: string }) {
  return (
    <Panel title="Peta kampus" subtitle="Warna gedung mengikuti perangkat terburuknya" className={className}>
      <div role="status" aria-label="Memuat peta kampus" className="h-[340px] sm:h-[420px] lg:h-[480px]">
        <Skeleton width="100%" height="100%" radius={2} />
        <span className="sr-only">Memuat peta kampus…</span>
      </div>
    </Panel>
  )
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

  return (
    <SegmentedControl value={urlRange} onChange={(v) => onChange(v as Range)} label="Rentang waktu" layout={block ? 'fill' : 'hug'}>
      {RANGE_OPTS.map((o) => <SegmentedControlItem key={o.value} value={o.value} label={o.label} />)}
    </SegmentedControl>
  )
}

const LEVEL_TONE: Record<Level, { tone: Tone; label: string }> = {
  down: { tone: 'down', label: 'Mati' },
  anomaly: { tone: 'warning', label: 'Anomali' },
  latency: { tone: 'warning', label: 'Latensi' },
}
const MAX_ATTENTION = 6

// Panel kanan: satu kalimat status, tiga angka kunci, lalu antrean "Perlu perhatian" berurutan (mati > anomali > latensi tinggi)
export function AttentionPanel({ className }: { className?: string }) {
  const ov = useOverview()
  const summary = useMetrics((s) => s.summary)
  const alarms = useAlarms((s) => s.active)
  const alarmsOk = useAlarms((s) => s.ok)
  const openAlarms = useMemo(() => alarms.filter(isOpen).length, [alarms])

  const c = ov?.counts
  const attention = ov?.attention ?? []
  const shown = attention.slice(0, MAX_ATTENTION)
  const sentence = c ? statusSentence(c, attention.length) : ''
  const stats: { label: string; value: string }[] = c
    ? [
        { label: 'Online', value: c.monitored ? `${c.up}/${c.monitored}` : '-' },
        { label: 'Alarm terbuka', value: alarmsOk ? String(openAlarms) : '-' },
        { label: 'Latensi rata-rata', value: summary ? unit(summary.latencyMs, 'ms', 1) : '-' },
      ]
    : []

  return (
    <Panel
      className={className}
      title="Status jaringan"
      footer={
        <>
          <Button label="Semua alarm" variant="ghost" size="sm" href="/alarm" as={RouterLink} />
          <Button label="Semua perangkat" variant="ghost" size="sm" href="/perangkat" as={RouterLink} />
        </>
      }
    >
      {!c ? (
        <div role="status" aria-label="Memuat status jaringan" className="flex flex-col gap-4">
          <Skeleton width={224} height={28} radius={2} />
          <Skeleton width="100%" height={56} radius={2} />
          <Skeleton width="100%" height={160} radius={2} />
          <span className="sr-only">Memuat status jaringan…</span>
        </div>
      ) : (
        <>
          <div aria-live="polite" className="flex items-center gap-2">
            <StatusDot variant={c.down > 0 ? 'error' : 'success'} label={sentence} />
            <Text type="large" weight="semibold" hasTabularNumbers>{sentence}</Text>
          </div>
          <dl className="grid grid-cols-3 gap-3">
            {stats.map((s) => (
              <div key={s.label} className="flex min-w-0 flex-col gap-0.5">
                <dt><Text type="supporting" color="secondary">{s.label}</Text></dt>
                <dd className="truncate"><Text type="large" weight="semibold" hasTabularNumbers>{s.value}</Text></dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-col gap-2 border-t border-(--color-border) pt-4">
            <div className="flex items-baseline justify-between gap-2">
              <Text type="label" weight="semibold">Perlu perhatian</Text>
              {attention.length > 0 && <Text type="supporting" color="secondary" hasTabularNumbers>{attention.length}</Text>}
            </div>
            {!attention.length ? (
              <EmptyState isCompact title="Tidak ada yang perlu perhatian" description="Tidak ada perangkat mati, beranomali AI, atau berlatensi di atas target." />
            ) : (
              <>
                <ol className="flex flex-col divide-y divide-(--color-border)">
                  {shown.map((a) => (
                    <li key={a.id} className="flex items-center justify-between gap-3 py-2 first:pt-0">
                      <span className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="truncate"><Text type="label" weight="semibold">{a.name}</Text></span>
                        <span className="flex min-w-0 items-center gap-2">
                          <StatusText tone={LEVEL_TONE[a.level].tone} label={LEVEL_TONE[a.level].label} />
                          <span className="truncate"><Text type="supporting" color="secondary">{a.building}{a.level === 'down' ? '' : `, ${a.detail}`}</Text></span>
                        </span>
                      </span>
                      {/* label = nama aksesibel (aria-label) memuat nama perangkat; teks terlihat tetap aksinya */}
                      <Button label={`${a.action} ${a.name}`} variant="secondary" size="sm" href={a.href} as={RouterLink}>{a.action}</Button>
                    </li>
                  ))}
                </ol>
                {attention.length > shown.length && (
                  <Text type="supporting" color="secondary">+{attention.length - shown.length} lainnya di <a href="/perangkat" onClick={(e) => onLinkClick(e)} className="text-(--color-accent) hover:underline">Perangkat</a></Text>
                )}
              </>
            )}
          </div>
        </>
      )}
    </Panel>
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
    <span className={cx('inline-flex', hide[k] && 'opacity-55')}>
      <ToggleButton
        label={label}
        size="sm"
        isPressed={!hide[k]}
        onPressedChange={() => toggleSeries(k)}
        icon={(
          <span
            aria-hidden="true"
            className={cx(
              'inline-block w-3.5 border-t-2',
              dashed ? 'border-dashed border-(--color-chart-2)' : 'border-(--color-chart-1)',
            )}
          />
        )}
      />
    </span>
  )

  const series = t
    ? [
        ...(hide.In ? [] : [{ name: 'Masuk', values: t.inbound, tone: 'accent' as const }]),
        ...(hide.Out ? [] : [{ name: 'Keluar', values: t.outbound, tone: 'chart-2' as const }]),
      ]
    : []

  return (
    <Panel
      className={className}
      title="Throughput router core"
      subtitle={RANGE_SUB[range]}
      meta={<>{legendBtn('In', 'Masuk', false)}{legendBtn('Out', 'Keluar', true)}</>}
      footer={
        t && (
          <>
            <Text type="supporting" color="secondary" hasTabularNumbers>Puncak {t.peak.value} Gbps {range === '7d' ? `hari ${t.peak.at}` : `pukul ${t.peak.at}`}</Text>
            <Text type="supporting" color="secondary">Sumbu Y mulai dari 0</Text>
          </>
        )
      }
    >
      {t ? (
        <AreaChart
          title="Throughput router core"
          labels={t.labels}
          series={series}
          unit={`${THIN_SP}Gbps`}
          height={220}
          fmt={(v) => num(v, 1)}
        />
      ) : (
        <div role="status" aria-label="Memuat grafik throughput">
          <Skeleton width="100%" height={220} radius={2} />
          <span className="sr-only">Memuat grafik throughput…</span>
        </div>
      )}
    </Panel>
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
    <Panel
      className={className}
      title="Tekanan infrastruktur"
      subtitle="Utilisasi backbone, kapasitas port, dan titik tunggal"
      footer={
        <>
          <Text type="supporting" color="secondary">
            {tab === 'link' ? 'Kapasitas 1 Gbps, mulai dari 0' : tab === 'port' ? 'Dihitung dari kabel di peta' : 'Dari graf kabel digital twin'}
          </Text>
          <Button label="Buka peta" variant="ghost" size="sm" href="/digital-twin" as={RouterLink} />
        </>
      }
    >
      <TabList
        role="tablist"
        aria-label="Kategori tekanan infrastruktur"
        value={tab}
        onChange={(v) => setTab(v as InfraTab)}
        size="sm"
        layout="fill"
      >
        <Tab value="link" label="Link" panelId="overview-infra-panel-link" />
        <Tab
          value="port"
          label="Port"
          panelId="overview-infra-panel-port"
          endContent={cap && cap.tight.length > 0 ? <Text as="span" type="supporting" color="secondary" hasTabularNumbers>{cap.tight.length}</Text> : undefined}
        />
        <Tab
          value="spof"
          label="SPOF"
          panelId="overview-infra-panel-spof"
          endContent={risks && risks.length > 0 ? <Text as="span" type="supporting" color="secondary" hasTabularNumbers>{risks.length}</Text> : undefined}
        />
      </TabList>

      <TabPanel id="link" value={tab} idPrefix="overview-infra" className="flex flex-1 flex-col">
        {!links ? (
          <div role="status" aria-label="Memuat utilisasi link" className="flex flex-col gap-3 py-2">
            {[0, 1, 2].map((i) => <Skeleton key={i} width="100%" height={44} radius={2} />)}
            <span className="sr-only">Memuat utilisasi link…</span>
          </div>
        ) : !topLinks.length ? (
          <EmptyState isCompact title="Belum ada link backbone" description="Tambahkan koneksi ke router core pada peta." />
        ) : (
          <ul className="flex flex-col gap-4 py-1">
            {topLinks.map((l) => (
              <li key={l.id} className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-3">
                  <span className="min-w-0 truncate"><Text type="body">{l.name}</Text></span>
                  <Text type="body" weight={l.utilPct > 85 ? 'semibold' : 'normal'} hasTabularNumbers>{pct(l.utilPct, 0)}</Text>
                </div>
                <ProgressBar value={l.utilPct} variant={l.utilPct > 85 ? 'warning' : 'neutral'} label={`Utilisasi ${l.name}`} isLabelHidden />
                <Text type="supporting" color="secondary">{l.note}</Text>
              </li>
            ))}
          </ul>
        )}
      </TabPanel>

      <TabPanel id="port" value={tab} idPrefix="overview-infra" className="flex flex-1 flex-col gap-3">
        {!cap ? (
          <div role="status" aria-label="Memuat kapasitas port" className="flex flex-col gap-3 py-2">
            {[0, 1, 2].map((i) => <Skeleton key={i} width="100%" height={40} radius={2} />)}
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
                      <span className="shrink-0 text-caption tabular-nums text-(--color-muted)">
                        {use.over ? `${use.used}/${use.total} lebih` : `sisa ${use.free}/${use.total}`}
                      </span>
                      <StatusText tone={use.over ? 'down' : 'warning'} label={use.over ? 'Penuh' : 'Sempit'} />
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <Text type="body" color="secondary">Semua switch masih memiliki lebih dari 2 port bebas.</Text>
            )}

            {cap.buildings.length > 0 && (
              <div className="flex flex-col gap-1 border-t border-(--color-border) pt-3">
                <Text type="supporting" color="secondary">Port bebas per gedung</Text>
                <dl className="flex flex-col">
                  {cap.buildings.slice(0, 4).map((b) => (
                    <div key={b.id} className="flex items-center justify-between gap-3 py-1">
                      <dt className="min-w-0 truncate"><Text type="body">{b.name}</Text></dt>
                      <dd><Text type="body" color="secondary" hasTabularNumbers>{b.free}/{b.total}</Text></dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}

            {cap.missing.length > 0 && (
              <div className="border-t border-(--color-border) pt-3">
                <Text type="supporting" color="secondary">
                  Belum diisi kapasitas port: {cap.missing.slice(0, 3).map((p) => p.name).join(', ')}
                  {cap.missing.length > 3 ? ` (+${cap.missing.length - 3} lainnya)` : ''}
                </Text>
              </div>
            )}
          </>
        )}
      </TabPanel>

      <TabPanel id="spof" value={tab} idPrefix="overview-infra" className="flex flex-1 flex-col gap-3">
        {!risks ? (
          <div role="status" aria-label="Memuat analisis SPOF" className="flex flex-col gap-3 py-2">
            <Skeleton width={144} height={36} radius={2} />
            <Skeleton width="100%" height={40} radius={2} />
            <span className="sr-only">Memuat analisis SPOF…</span>
          </div>
        ) : !risks.length ? (
          <EmptyState
            isCompact
            title="Tidak ada titik tunggal"
            description="Semua perangkat dan jalur memiliki redundansi pada graf kabel saat ini."
          />
        ) : (
          <>
            <div className="flex items-baseline gap-3">
              <Text type="large" weight="semibold" hasTabularNumbers>{risks.length}</Text>
              <Text type="body" color="secondary">
                {spofDevs} perangkat, {risks.length - spofDevs} kabel tanpa jalur cadangan
              </Text>
            </div>
            <ul className="flex flex-col divide-y divide-(--color-border)">
              {risks.slice(0, 4).map((r) => (
                <li key={`${r.kind}-${r.id}`} className="flex items-center justify-between gap-3 py-2">
                  {r.kind === 'device' ? (
                    <a href={devicePath(r.id)} onClick={(e) => onLinkClick(e)} className="min-w-0 truncate text-body text-(--color-fg) hover:underline">
                      {r.label}
                    </a>
                  ) : (
                    <span className="min-w-0 truncate text-body text-(--color-fg)">{r.label}</span>
                  )}
                  <Text type="supporting" color="secondary" hasTabularNumbers>{r.isolated} terisolasi</Text>
                </li>
              ))}
            </ul>
          </>
        )}
      </TabPanel>
    </Panel>
  )
}

export default function Overview() {
  const err = useMetrics((s) => s.error)
  const has = useMetrics((s) => !!s.summary)
  const dataErr = useDataStore((s) => s.error)

  // Satu aksi sekunder per area: ekspor laporan adalah satu-satunya tombol di header
  const exportLink = (
    <Button label="Ekspor laporan" variant="primary" href="/laporan#ekspor" as={RouterLink} icon={<Download aria-hidden="true" className="size-4 shrink-0" />} />
  )

  const mobileExportLink = (
    <Button
      isIconOnly
      label="Ekspor laporan"
      variant="secondary"
      href="/laporan#ekspor"
      as={RouterLink}
      icon={<Download aria-hidden="true" className="size-4 shrink-0" />}
    />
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
          subtitle="Status live dari pemantau ping dan alarm, kapasitas dari denah peta."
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

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
          {/* Panel lebih dulu di DOM: di bawah 1024px ia di atas peta, urutan baca = urutan visual. Dari lg ia pindah ke kolom kanan. */}
          <AttentionPanel className="lg:col-start-2 lg:row-start-1" />
          {/* Tanpa enter: MapPanel memuat viewTransitionName netmap-map; animasi masuk akan menyembunyikan target morf peta. */}
          <Suspense fallback={<MapPanelFallback className="lg:col-start-1 lg:row-start-1" />}>
            <MapPanel className="lg:col-start-1 lg:row-start-1" />
          </Suspense>
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <ThroughputCard className={cx(enterCls, '[--i:6] lg:col-span-7')} />
          <InfraPressureCard className={cx(enterCls, '[--i:7] lg:col-span-5')} />
        </div>
      </div>
    </Shell>
  )
}
