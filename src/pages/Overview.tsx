// Ringkasan jaringan kampus (/): peta mini gedung berwarna status terburuk + panel kanan (satu kalimat status, 3 angka, "Perlu perhatian"),
// lalu throughput core dan tekanan infrastruktur (Link | Port | SPOF) sebagai detail di bawahnya.
import { Suspense, lazy, useEffect, useMemo, useState } from 'react'
import { Download } from '../icons'
import { buildGraph, spofRisks } from '../analysis'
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
} from '../components/ui'
import { useDataStore } from '../dataStore'
import { AreaChart } from '../formwork/AreaChart'
import { Card, Meter } from '../formwork/ui'
import { enterCls } from '../formwork/styles'
import { refreshMetrics, useMetrics } from '../metrics/client'
import type { Range } from '../metrics/types'
import { statusSentence, type Level } from '../overview'
import { useOverview } from '../overviewHooks'
import { capacity } from '../ports'
import { devicePath, onLinkClick, useQueryState } from '../router'
import Shell from '../shell/Shell'
import { cx } from '../ui'
import { PageHeader } from '../components/ui/PageHeader'
import { num } from '../format'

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
    <Card variant="plain" className={className} title="Peta kampus" subtitle="Warna gedung mengikuti perangkat terburuknya">
      <div role="status" aria-label="Memuat peta kampus" className="h-[340px] sm:h-[420px] lg:h-[480px]">
        <Skeleton className="h-full w-full rounded-ctl" />
        <span className="sr-only">Memuat peta kampus…</span>
      </div>
    </Card>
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

  return <Segmented label="Rentang waktu" value={urlRange} onChange={onChange} options={RANGE_OPTS} block={block} />
}

const LEVEL_BADGE: Record<Level, { status: 'down' | 'warning'; label: string }> = {
  down: { status: 'down', label: 'Mati' },
  anomaly: { status: 'warning', label: 'Anomali' },
  latency: { status: 'warning', label: 'Latensi' },
}
const MAX_ATTENTION = 6

// Panel kanan: satu kalimat status, tiga angka kunci, lalu antrean "Perlu perhatian" berurutan (mati > anomali > latensi tinggi)
function AttentionPanel({ className }: { className?: string }) {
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
        { label: 'Latensi rata-rata', value: summary ? `${num(summary.latencyMs, 1)} ms` : '-' },
      ]
    : []

  return (
    <Card
      variant="plain"
      className={className}
      title="Status jaringan"
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <a href="/alarm" onClick={(e) => onLinkClick(e)} className={cx(buttonCls({ variant: 'ghost', size: 'sm' }), 'max-sm:min-h-11')}>Semua alarm</a>
          <a href="/perangkat" onClick={(e) => onLinkClick(e)} className={cx(buttonCls({ variant: 'ghost', size: 'sm' }), 'max-sm:min-h-11')}>Semua perangkat</a>
        </div>
      }
    >
      {!c ? (
        <div role="status" aria-label="Memuat status jaringan" className="flex flex-col gap-4">
          <Skeleton className="h-7 w-56" />
          <Skeleton className="h-14 w-full" />
          <Skeleton className="h-40 w-full" />
          <span className="sr-only">Memuat status jaringan…</span>
        </div>
      ) : (
        <>
          <p aria-live="polite" className={cx('text-title font-title tabular-nums', c.down > 0 ? 'text-(--color-error)' : 'text-(--color-fg)')}>{sentence}</p>
          <dl className="grid grid-cols-3 gap-3">
            {stats.map((s) => (
              <div key={s.label} className="flex min-w-0 flex-col gap-0.5">
                <dt className="text-caption text-(--color-muted)">{s.label}</dt>
                <dd className="truncate text-value font-figure tabular-nums text-(--color-fg)">{s.value}</dd>
              </div>
            ))}
          </dl>
          <div className="flex flex-col gap-2 border-t border-(--color-border) pt-4">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-body font-title text-(--color-fg)">Perlu perhatian</h3>
              {attention.length > 0 && <Badge tone={attention[0].level === 'down' ? 'error' : 'warning'} size="sm">{attention.length}</Badge>}
            </div>
            {!attention.length ? (
              <EmptyState compact title="Tidak ada yang perlu perhatian" description="Tidak ada perangkat mati, beranomali AI, atau berlatensi di atas target." />
            ) : (
              <>
                <ol className="flex flex-col divide-y divide-(--color-border)">
                  {shown.map((a) => (
                    <li key={a.id} className="flex items-center justify-between gap-3 py-2 first:pt-0">
                      <span className="flex min-w-0 flex-1 flex-col gap-1">
                        <span className="truncate text-body font-title text-(--color-fg)">{a.name}</span>
                        <span className="flex min-w-0 items-center gap-2 text-caption text-(--color-muted)">
                          <StatusBadge status={LEVEL_BADGE[a.level].status} label={LEVEL_BADGE[a.level].label} compact />
                          <span className="truncate">{a.building}{a.level === 'down' ? '' : `, ${a.detail}`}</span>
                        </span>
                      </span>
                      <a href={a.href} onClick={(e) => onLinkClick(e)} aria-label={`${a.action}: ${a.name}`} className={cx(buttonCls({ variant: 'secondary', size: 'sm' }), 'max-sm:min-h-11')}>
                        {a.action}
                      </a>
                    </li>
                  ))}
                </ol>
                {attention.length > shown.length && (
                  <p className="text-caption text-(--color-muted)">+{attention.length - shown.length} lainnya di <a href="/perangkat" onClick={(e) => onLinkClick(e)} className="text-(--color-accent) hover:underline">Perangkat</a></p>
                )}
              </>
            )}
          </div>
        </>
      )}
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

export default function Overview() {
  const err = useMetrics((s) => s.error)
  const has = useMetrics((s) => !!s.summary)
  const dataErr = useDataStore((s) => s.error)

  const exportLink = (
    <a href="/laporan#ekspor" onClick={(e) => onLinkClick(e)} className={buttonCls({ variant: 'primary', size: 'md' })}>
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
