// Trafik dan kapasitas jaringan untuk halaman Pemantauan: throughput router core (dengan rentang waktu di URL) dan
// tekanan infrastruktur (Link | Port | SPOF). Dulu ada di Ringkasan; dipindah agar halaman utama berfokus ke digital twin.
import { useEffect, useMemo, useState } from 'react'
import { ArrowRight } from '../icons'
import { buildGraph, spofRisks } from '../analysis'
import { DataState } from '../components/DataState'
import { TabPanel } from '../components/TabPanel'
import { Button } from '@astryxdesign/core/Button'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { Tab, TabList } from '@astryxdesign/core/TabList'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { Text } from '@astryxdesign/core/Text'
import { retryData, useDataStore } from '../dataStore'
import { AreaChart } from '../formwork/AreaChart'
import { ProgressBar } from '@astryxdesign/core/ProgressBar'
import { refreshMetrics, useMetrics } from '../metrics/client'
import type { Range } from '../metrics/types'
import { capacity } from '../ports'
import { devicePath, onLinkClick, useQueryState } from '../router'
import { Meta, Ticker } from '../components/Row'
import { cx } from '../ui'
import { Panel, RouterLink, StatusText } from '../components/Panel'
import { num, pct, THIN_SP } from '../format'

// Ambang utilisasi link backbone yang dianggap padat (persen)
const LINK_WARN_PCT = 85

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

const arrow = <ArrowRight aria-hidden="true" className="size-4 shrink-0" />

export function ThroughputCard({ className }: { className?: string }) {
  const range = useMetrics((s) => s.range)
  const t = useMetrics((s) => s.throughput[range])
  const metricsErr = useMetrics((s) => s.error)
  // H2: satu pilihan Keduanya, Unduh, Unggah dengan keadaan aktif yang jelas; legenda nilai sudah ada di grafik.
  // "Masuk/Keluar" diganti agar tidak tertukar dengan Masuk (login) dan Keluar (logout).
  const [dir, setDir] = useState<'both' | 'in' | 'out'>('both')

  const series = t
    ? [
        ...(dir === 'out' ? [] : [{ name: 'Unduh', values: t.inbound, tone: 'accent' as const }]),
        ...(dir === 'in' ? [] : [{ name: 'Unggah', values: t.outbound, tone: 'chart-2' as const }]),
      ]
    : []

  return (
    <Panel
      className={className}
      title="Throughput router core"
      subtitle={RANGE_SUB[range]}
      meta={
        <SegmentedControl label="Arah trafik" size="sm" value={dir} onChange={(v) => setDir(v as 'both' | 'in' | 'out')}>
          <SegmentedControlItem value="both" label="Keduanya" />
          <SegmentedControlItem value="in" label="Unduh" />
          <SegmentedControlItem value="out" label="Unggah" />
        </SegmentedControl>
      }
      footer={
        // Selagi memuat, strip footer sudah ada setinggi satu baris caption: kartu tidak memanjang saat data tiba (CLS)
        t ? <Meta className="tabular-nums" items={[`Puncak ${num(t.peak.value, 1)}${THIN_SP}Gbps ${range === '7d' ? `hari ${t.peak.at}` : `pukul ${t.peak.at}`}`, 'Sumbu Y mulai dari 0']} />
          : <Skeleton width={224} height={16} radius={2} />
      }
    >
      {t ? (
        <div className="fade-in">
          <AreaChart
            title="Throughput router core"
            labels={t.labels}
            series={series}
            unit={`${THIN_SP}Gbps`}
            height={220}
            fmt={(v) => num(v, 1)}
          />
        </div>
      ) : (
        <DataState
          label="grafik throughput"
          loading
          error={metricsErr}
          onRetry={() => void refreshMetrics()}
          skeleton={
            <div role="status" aria-label="Memuat grafik throughput">
              <Skeleton width="100%" height={220} radius={2} />
              <span className="sr-only">Memuat grafik throughput…</span>
            </div>
          }
        />
      )}
    </Panel>
  )
}

type InfraTab = 'link' | 'port' | 'spof'

// Menyatukan Link backbone, Kapasitas port, dan Risiko SPOF ke 1 wadah 5-kolom agar baris 7/5 seimbang tanpa sel yatim.
export function InfraPressureCard({ className }: { className?: string }) {
  const [tab, setTab] = useState<InfraTab>('link')
  const links = useMetrics((s) => s.links)
  const metricsErr = useMetrics((s) => s.error)
  const data = useDataStore((s) => s.data)
  const dataErr = useDataStore((s) => s.error)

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
          <Button label="Buka peta" variant="ghost" size="sm" href="/digital-twin" as={RouterLink} endContent={arrow} />
          <Text type="supporting" color="secondary">
            {tab === 'link' ? 'Kapasitas 1 Gbps, mulai dari 0' : tab === 'port' ? 'Dihitung dari kabel di peta' : 'Dari graf kabel digital twin'}
          </Text>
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
          <DataState
            label="utilisasi link"
            loading
            error={metricsErr}
            onRetry={() => void refreshMetrics()}
            skeleton={
              <div role="status" aria-label="Memuat utilisasi link" className="flex flex-col gap-3 py-2">
                {[0, 1, 2].map((i) => <Skeleton key={i} width="100%" height={44} radius={2} />)}
                <span className="sr-only">Memuat utilisasi link…</span>
              </div>
            }
          />
        ) : !topLinks.length ? (
          <EmptyState isCompact title="Belum ada link backbone" description="Tambahkan koneksi ke router core pada peta." />
        ) : (
          <ul className="fade-in flex flex-col gap-4 py-1">
            {/* H3: ambang ditulis sekali di sini dan digambar sebagai garis tipis di setiap bar, bukan diulang di tiap baris */}
            <li className="text-caption text-(--color-muted)">Garis tegak pada bar = ambang peringatan {pct(LINK_WARN_PCT, 0)}</li>
            {topLinks.map((l) => (
              <li key={l.id} className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-3">
                  <span className="min-w-0 truncate text-body text-(--color-fg)" title={l.name}>{l.name}</span>
                  <span className={cx('shrink-0 whitespace-nowrap text-body tabular-nums text-(--color-fg)', l.utilPct > LINK_WARN_PCT && 'font-title')}><Ticker value={pct(l.utilPct, 0)} /></span>
                </div>
                <div className="relative">
                  <ProgressBar value={l.utilPct} variant={l.utilPct > LINK_WARN_PCT ? 'warning' : 'neutral'} label={`Utilisasi ${l.name}${l.utilPct > LINK_WARN_PCT ? ', di atas ambang' : ''}`} isLabelHidden />
                  <span aria-hidden="true" className="pointer-events-none absolute -inset-y-0.5 left-[85%] w-px bg-(--color-fg)" />
                </div>
                <Text type="supporting" color="secondary">{l.note}</Text>
              </li>
            ))}
          </ul>
        )}
      </TabPanel>

      <TabPanel id="port" value={tab} idPrefix="overview-infra" className="flex flex-1 flex-col gap-3">
        {!cap ? (
          <DataState
            label="kapasitas port"
            loading
            error={dataErr}
            onRetry={retryData}
            skeleton={
              <div role="status" aria-label="Memuat kapasitas port" className="flex flex-col gap-3 py-2">
                {[0, 1, 2].map((i) => <Skeleton key={i} width="100%" height={40} radius={2} />)}
                <span className="sr-only">Memuat kapasitas port…</span>
              </div>
            }
          />
        ) : (
          <>
            {cap.tight.length > 0 ? (
              <ul className="fade-in flex flex-col divide-rule">
                {cap.tight.slice(0, 4).map(({ dev, use }) => (
                  <li key={dev.id} className="py-2 first:pt-0">
                    <a
                      href={devicePath(dev.id)}
                      onClick={(e) => onLinkClick(e)}
                      className="flex items-center justify-between gap-3 rounded-ctl py-0.5 transition-[background-color] duration-(--motion-dur-fast) ease-(--motion-ease-out) hover:bg-(--color-surface-2) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2"
                    >
                      <span className="min-w-0 flex-1 truncate text-body text-(--color-fg)" title={dev.name}>{dev.name}</span>
                      <span className="shrink-0 whitespace-nowrap text-caption tabular-nums text-(--color-muted)">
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
              <div className="flex flex-col gap-1 rule-t pt-3">
                <Text type="supporting" color="secondary">Port bebas per gedung</Text>
                <dl className="flex flex-col">
                  {cap.buildings.slice(0, 4).map((b) => (
                    <div key={b.id} className="flex items-center justify-between gap-3 py-1">
                      <dt className="min-w-0 truncate text-body text-(--color-fg)" title={b.name}>{b.name}</dt>
                      <dd className="shrink-0 whitespace-nowrap text-body tabular-nums text-(--color-muted)">{b.free}/{b.total}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}

            {cap.missing.length > 0 && (
              <div className="rule-t pt-3">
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
          <DataState
            label="analisis SPOF"
            loading
            error={dataErr}
            onRetry={retryData}
            skeleton={
              <div role="status" aria-label="Memuat analisis SPOF" className="flex flex-col gap-3 py-2">
                <Skeleton width={144} height={36} radius={2} />
                <Skeleton width="100%" height={40} radius={2} />
                <span className="sr-only">Memuat analisis SPOF…</span>
              </div>
            }
          />
        ) : !risks.length ? (
          <EmptyState
            isCompact
            title="Tidak ada titik tunggal"
            description="Semua perangkat dan jalur memiliki redundansi pada graf kabel saat ini."
          />
        ) : (
          <>
            <div className="fade-in flex items-baseline gap-3">
              <Text type="large" weight="semibold" hasTabularNumbers><Ticker value={risks.length} /></Text>
              <Text type="body" color="secondary">
                {spofDevs} perangkat, {risks.length - spofDevs} kabel tanpa jalur cadangan
              </Text>
            </div>
            <ul className="flex flex-col divide-rule">
              {risks.slice(0, 4).map((r) => (
                <li key={`${r.kind}-${r.id}`} className="flex items-center justify-between gap-3 py-2">
                  {r.kind === 'device' ? (
                    <a href={devicePath(r.id)} onClick={(e) => onLinkClick(e)} title={r.label} className="min-w-0 truncate text-body text-(--color-fg) hover:underline">
                      {r.label}
                    </a>
                  ) : (
                    <span className="min-w-0 truncate text-body text-(--color-fg)" title={r.label}>{r.label}</span>
                  )}
                  <span className="shrink-0 whitespace-nowrap text-caption tabular-nums text-(--color-muted)">{r.isolated} terisolasi</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </TabPanel>
    </Panel>
  )
}

// Bagian di Pemantauan: judul bagian dan rentang waktu, lalu dua kartu yang berdampingan mulai xl (7/5)
export function TrafficSection() {
  return (
    <section aria-labelledby="trafik-kapasitas" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex min-w-0 flex-[1_1_16rem] flex-col gap-0.5">
          <h2 id="trafik-kapasitas" className="text-title font-title text-(--color-fg)">Trafik dan kapasitas</h2>
          <Text type="supporting" color="secondary">Throughput router core, utilisasi backbone, kapasitas port, dan titik tunggal.</Text>
        </div>
        <span className="flex w-full sm:w-auto"><RangeControl block /></span>
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <ThroughputCard className="xl:col-span-7" />
        <InfraPressureCard className="xl:col-span-5" />
      </div>
    </section>
  )
}
