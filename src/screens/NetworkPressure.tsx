// Trafik dan kapasitas jaringan untuk halaman Pemantauan: throughput router core (dengan rentang waktu di URL) dan
// tekanan infrastruktur (Link | Port | SPOF). Dulu ada di Ringkasan; dipindah agar halaman utama berfokus ke digital twin.
import { useEffect, useMemo } from 'react'
import { ArrowRight } from '../icons'
import { buildGraph, spofRisks } from '../analysis'
import { DataState } from '../components/DataState'
import { TabPanel } from '../components/TabPanel'
import { retryData, useDataStore } from '../dataStore'
import { AreaChart } from '../formwork/AreaChart'
import { refreshMetrics, useMetrics } from '../metrics/client'
import { pointLabel } from '../formwork/chartTime'
import { RANGES, type Range } from '../../shared/ranges'
import { capacity } from '../ports'
import { devicePath, onLinkClick, useQueryState } from '../router'
import { useKept } from '../menuMemory'
import { Ticker } from '../components/Row'
import { RouterLink, StatusText } from '../components/Panel'
import { CHART_H, ChartSkeleton, ChartSlot, DashCard, useSettled } from './dashUi'
import type { ControlSize } from '../ui'
import { num, pct, THIN_SP } from '../format'
import { EmptyFigure } from '../components/EmptyFigure'
import { cn } from '../ui/cn'
import { Button, EmptyState, ProgressBar, SegmentedControl, SegmentedControlItem, Skeleton, Text } from '../ui'

// Ambang utilisasi link backbone yang dianggap padat (persen)
const LINK_WARN_PCT = 85

const RANGE_OPTS: { value: Range; label: string }[] = [
  { value: '1h', label: '1 jam' },
  { value: '24h', label: '24 jam' },
  { value: '7d', label: '7 hari' },
  { value: '30d', label: '1 bulan' },
]
const RANGE_SUB: Record<Range, string> = {
  '1h': 'Gbps per 5 menit, 1 jam terakhir',
  '24h': 'Gbps per jam, 24 jam terakhir',
  '7d': 'Gbps per jam, 7 hari terakhir',
  '30d': 'Gbps per 4 jam, 30 hari terakhir',
}

// Rentang waktu di bilah filter atas halaman (mockup); block = selebar wadah (ponsel)
export function RangeControl({ block = false, size = 'sm' }: { block?: boolean; size?: ControlSize }) {
  const [urlRange, setUrlRange] = useQueryState<Range>('rentang', '24h', RANGES)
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
    <SegmentedControl value={urlRange} onChange={(v) => onChange(v as Range)} label="Rentang waktu" size={size} layout={block ? 'fill' : 'hug'}>
      {RANGE_OPTS.map((o) => <SegmentedControlItem key={o.value} value={o.value} label={o.label} />)}
    </SegmentedControl>
  )
}

const arrow = <ArrowRight aria-hidden="true" size={16} className="shrink-0" />

// Mbps bila di bawah 1 Gbps (sama dengan KPI trafik di pita atas)
const rate = (gbps: number) => (gbps < 1 ? `${num(Math.round(gbps * 1000))}${THIN_SP}Mbps` : `${num(gbps, gbps < 10 ? 2 : 1)}${THIN_SP}Gbps`)

// Kartu trafik (mockup "Trafik uplink"): kepala [judul + subjudul | angka terakhir 20/28 + puncak], arah trafik, grafik, kaki label | nilai.
// Rentang waktu ada di bilah filter atas halaman (RangeControl), bukan di kartu.
export function ThroughputCard({ className, buildingLabel }: { className?: string; buildingLabel?: string }) {
  const range = useMetrics((s) => s.range)
  const t = useMetrics((s) => s.throughput[range])
  const metricsErr = useMetrics((s) => s.error)
  const settled = useSettled()
  // H2: satu pilihan Keduanya, Unduh, Unggah dengan keadaan aktif yang jelas; legenda nilai sudah ada di grafik.
  // "Masuk/Keluar" diganti agar tidak tertukar dengan Masuk (login) dan Keluar (logout).
  const [dir, setDir] = useKept<'both' | 'in' | 'out'>('trafik.arah', 'both')

  const series = t
    ? [
        ...(dir === 'out' ? [] : [{ name: 'Unduh', values: t.inbound, tone: 'accent' as const }]),
        ...(dir === 'in' ? [] : [{ name: 'Unggah', values: t.outbound, tone: 'chart-2' as const }]),
      ]
    : []
  const lastIn = t?.inbound.length ? t.inbound[t.inbound.length - 1] : undefined
  const peakAt = t ? pointLabel(t.peak.t, t.times) : ''

  return (
    <DashCard
      flat
      className={className}
      title="Trafik router core"
      subtitle={buildingLabel ? `${RANGE_SUB[range]}, router core kampus` : RANGE_SUB[range]}
      action={
        lastIn !== undefined && t ? (
          <div className="flex flex-col items-end text-right">
            <span className="text-heading font-emphasis text-fg tabular-nums slashed-zero">{rate(lastIn)}</span>
            <span className="text-caption text-fg-muted tabular-nums slashed-zero">puncak {num(t.peak.value, 1)}{THIN_SP}Gbps, {peakAt}</span>
          </div>
        ) : !t && !metricsErr ? (
          <div aria-hidden="true" className="flex h-12 flex-col items-end justify-center gap-1">
            <Skeleton width={96} height={24} radius={1} />
            <Skeleton index={1} width={128} height={16} radius={1} />
          </div>
        ) : undefined
      }
      bodyClassName="gap-3 px-6 pb-5 max-sm:px-0"
      footer={
        // Selagi memuat, strip footer sudah ada setinggi satu baris caption: kartu tidak memanjang saat data tiba (CLS)
        <div className="flex w-full items-center justify-between gap-x-4">
          {t ? (
            <>
              <span className="text-caption text-fg-muted">Unduh terakhir</span>
              <span className="text-caption text-fg font-emphasis tabular-nums slashed-zero">{lastIn === undefined ? '' : rate(lastIn)}</span>
            </>
          ) : (
            <>
              <Skeleton width={96} height={16} radius={1} />
              <Skeleton index={1} width={64} height={16} radius={1} />
            </>
          )}
        </div>
      }
    >
      <span className="flex shrink-0">
        <SegmentedControl size="sm" label="Arah trafik" value={dir} onChange={(v) => setDir(v as 'both' | 'in' | 'out')}>
          <SegmentedControlItem value="both" label="Keduanya" />
          <SegmentedControlItem value="in" label="Unduh" />
          <SegmentedControlItem value="out" label="Unggah" />
        </SegmentedControl>
      </span>
      <div className="flex grow flex-col">
        {t ? (
          <ChartSlot ready={settled} height={CHART_H} zoomable fill>
            <AreaChart
              key={range}
              fill
              zoomable
              title="Trafik router core"
              times={t.times}
              series={series}
              unit={`${THIN_SP}Gbps`}
              height={CHART_H}
              fmt={(v) => num(v, 1)}
            />
          </ChartSlot>
        ) : (
          <DataState
            label="grafik throughput"
            loading
            error={metricsErr}
            onRetry={() => void refreshMetrics()}
            skeleton={<ChartSkeleton fill label="Memuat grafik throughput" />}
          />
        )}
      </div>
    </DashCard>
  )
}

type InfraTab = 'link' | 'port' | 'spof'

// Menyatukan Link backbone, Kapasitas port, dan Risiko SPOF ke 1 wadah 5-kolom agar baris 7/5 seimbang tanpa sel yatim.
export function InfraPressureCard({ className, building, buildingLabel }: { className?: string; building?: string; buildingLabel?: string }) {
  const [tab, setTab] = useKept<InfraTab>('tekanan.tab', 'link')
  const links = useMetrics((s) => s.links)
  const metricsErr = useMetrics((s) => s.error)
  const data = useDataStore((s) => s.data)
  const dataErr = useDataStore((s) => s.error)

  const buildingDevIds = useMemo(() => {
    if (!building || !data) return null
    return new Set(data.devices.features.filter((f) => f.properties.building === building).map((f) => f.properties.id))
  }, [building, data])

  const topLinks = useMemo(
    () => (links ?? []).filter((l) => l.backbone && (!buildingDevIds || buildingDevIds.has(l.a) || buildingDevIds.has(l.b))).slice(0, 4),
    [links, buildingDevIds],
  )
  const backboneCount = useMemo(() => {
    if (!data) return 4
    const types = new Map(data.devices.features.map((f) => [f.properties.id, f.properties.type]))
    const n = data.links.filter((l) => {
      if (buildingDevIds && !buildingDevIds.has(l.a) && !buildingDevIds.has(l.b)) return false
      return l.kind === 'fiber' || types.get(l.a) === 'router' || types.get(l.b) === 'router'
    }).length
    return Math.min(4, Math.max(1, n))
  }, [data, buildingDevIds])
  const cap = useMemo(() => {
    if (!data) return null
    const base = capacity(data)
    if (!building) return base
    return {
      tight: base.tight.filter((x) => x.dev.building === building),
      buildings: base.buildings.filter((b) => b.id === building),
      missing: base.missing.filter((p) => p.building === building),
    }
  }, [data, building])
  const risks = useMemo(() => {
    if (!data) return null
    const devName = new Map(data.devices.features.map((f) => [f.properties.id, f.properties.name]))
    const linkById = new Map(data.links.map((l) => [l.id, l]))
    return spofRisks(buildGraph(data.devices, data.links), data.devices)
      .filter((r) => {
        if (!buildingDevIds) return true
        if (r.kind === 'device') return buildingDevIds.has(r.id)
        const lk = linkById.get(r.id)
        return lk ? buildingDevIds.has(lk.a) || buildingDevIds.has(lk.b) : false
      })
      .map((r) => {
        let label = r.id
        let nodeId = r.id
        if (r.kind === 'device') {
          label = devName.get(r.id) ?? r.id
        } else {
          const lk = linkById.get(r.id)
          if (lk) {
            label = lk.label || `${devName.get(lk.a) ?? lk.a} ke ${devName.get(lk.b) ?? lk.b}`
            nodeId = buildingDevIds?.has(lk.a) ? lk.a : buildingDevIds?.has(lk.b) ? lk.b : lk.a
          }
        }
        return { ...r, label, nodeId, isolated: r.impact.affected.length }
      })
  }, [data, buildingDevIds])
  const spofDevs = risks?.filter((x) => x.kind === 'device').length ?? 0

  return (
    <DashCard
      flat
      className={className}
      title="Tekanan infrastruktur"
      subtitle={buildingLabel ? `Cakupan ${buildingLabel}: backbone, port, dan titik tunggal` : 'Utilisasi backbone, kapasitas port, dan titik tunggal'}
      bodyClassName="gap-3 px-6 pb-5 max-sm:px-0"
      footer={
        <>
          <Button label="Buka peta" className="-ms-3" variant="ghost" size="sm" href="/digital-twin" as={RouterLink} endContent={arrow} />
          <Text type="supporting" color="secondary">
            {tab === 'link' ? 'Kapasitas 1 Gbps, mulai dari 0' : tab === 'port' ? 'Dihitung dari kabel di peta' : 'Dari graf kabel digital twin'}
          </Text>
        </>
      }
    >
      {/* Penyaring dalam kartu = kontrol bersegmen (sama dengan filter kartu lain); jumlah ikut ukuran label */}
      <span className="flex shrink-0"><SegmentedControl size="sm" label="Kategori tekanan infrastruktur" value={tab} onChange={(v) => setTab(v as InfraTab)} layout="hug">
        <SegmentedControlItem value="link" label="Link" />
        <SegmentedControlItem value="port" label={cap && cap.tight.length > 0 ? `Port ${num(cap.tight.length)}` : 'Port'} />
        <SegmentedControlItem value="spof" label={risks && risks.length > 0 ? `SPOF ${num(risks.length)}` : 'SPOF'} />
      </SegmentedControl></span>

      <TabPanel id="link" value={tab} idPrefix="overview-infra" className="flex flex-1 flex-col">
        {!links ? (
          <DataState
            label="utilisasi link"
            loading
            error={metricsErr}
            onRetry={() => void refreshMetrics()}
            skeleton={
              <div role="status" aria-label="Memuat utilisasi link" className="flex flex-col gap-4 py-1">
                <Skeleton width={224} height={16} radius={1} className="max-w-full" />
                {Array.from({ length: backboneCount }, (_, i) => (
                  <div key={i} className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-3">
                      <Skeleton index={i} width={160} height={20} radius={1} className="max-w-full" />
                      <Skeleton index={i} width={40} height={20} radius={1} />
                    </div>
                    <Skeleton index={i} width="100%" height={4} radius={1} />
                    <Skeleton index={i} width={96} height={16} radius={1} />
                  </div>
                ))}
                <span className="sr-only">Memuat utilisasi link…</span>
              </div>
            }
          />
        ) : !topLinks.length ? (
          <EmptyState icon={<EmptyFigure name="Plug" label="Plug: belum ada link backbone" />} isCompact title="Belum ada link backbone" description="Tambahkan koneksi ke router core pada peta." />
        ) : (
          <ul className="flex flex-col gap-4 py-1">
            {/* H3: ambang ditulis sekali di sini dan digambar sebagai garis tipis di setiap bar, bukan diulang di tiap baris */}
            <li className="text-caption text-fg-muted">Garis tegak pada bar = ambang peringatan {pct(LINK_WARN_PCT, 0)}</li>
            {topLinks.map((l) => (
              <li key={l.id} className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-3">
                  <span className="min-w-0 wrap-anywhere text-body text-fg">{l.name}</span>
                  <span className={cn('shrink-0 whitespace-nowrap text-body tabular-nums text-fg', l.utilPct > LINK_WARN_PCT && 'font-emphasis')}><Ticker value={pct(l.utilPct, 0)} /></span>
                </div>
                <div className="relative">
                  <ProgressBar value={l.utilPct} variant={l.utilPct > LINK_WARN_PCT ? 'warning' : 'neutral'} label={`Utilisasi ${l.name}${l.utilPct > LINK_WARN_PCT ? ', di atas ambang' : ''}`} isLabelHidden />
                  <span aria-hidden="true" className="pointer-events-none absolute -top-1 -bottom-1 w-px bg-fg" style={{ left: `${LINK_WARN_PCT}%` }} />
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
              <div role="status" aria-label="Memuat kapasitas port" className="flex flex-col gap-3">
                <Skeleton width="85%" height={20} radius={1} />
                <div className="rule-t flex flex-col gap-1 pt-3">
                  <Skeleton width={128} height={16} radius={1} />
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="flex items-center justify-between gap-3 py-1">
                      <Skeleton index={i} width={112} height={20} radius={1} />
                      <Skeleton index={i} width={48} height={20} radius={1} />
                    </div>
                  ))}
                </div>
                <span className="sr-only">Memuat kapasitas port…</span>
              </div>
            }
          />
        ) : (
          <>
            {cap.tight.length > 0 ? (
              <ul className={cn('nm-divide-rule', 'flex flex-col')}>
                {cap.tight.slice(0, 4).map(({ dev, use }) => (
                  <li key={dev.id} className="pt-2 pb-2 first:pt-0">
                    <a
                      href={devicePath(dev.id)}
                      onClick={(e) => onLinkClick(e)}
                      className="flex items-center justify-between gap-3 rounded-control transition-colors duration-fast ease-out hover:bg-surface-subtle focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive" style={{ paddingBlock: '0.125rem' }}
                    >
                      <span className="min-w-0 flex-1 truncate text-body text-fg" title={dev.name}>{dev.name}</span>
                      <span className="shrink-0 whitespace-nowrap text-caption tabular-nums text-fg-muted">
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
              <div className="rule-t flex flex-col gap-1 pt-3">
                <Text type="supporting" color="secondary">Port bebas per gedung</Text>
                <dl className="flex flex-col">
                  {cap.buildings.slice(0, 4).map((b) => (
                    <div key={b.id} className="flex items-center justify-between gap-3 py-1">
                      <dt className="min-w-0 truncate text-body text-fg" title={b.name}>{b.name}</dt>
                      <dd className="shrink-0 whitespace-nowrap text-body tabular-nums text-fg-muted">{b.free}/{b.total}</dd>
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
              <div role="status" aria-label="Memuat analisis SPOF" className="flex flex-col gap-3">
                <Skeleton width={208} height={20} radius={1} className="max-w-full" />
                <div className="nm-divide-rule flex flex-col">
                  {[0, 1, 2, 3].map((i) => (
                    <div key={i} className="flex items-center justify-between gap-3 py-2">
                      <Skeleton index={i} width={144} height={20} radius={1} />
                      <Skeleton index={i} width={72} height={16} radius={1} />
                    </div>
                  ))}
                </div>
                <span className="sr-only">Memuat analisis SPOF…</span>
              </div>
            }
          />
        ) : !risks.length ? (
          <EmptyState icon={<EmptyFigure name="Settle" label="Settle: tidak ada titik tunggal" />}
            isCompact
            title="Tidak ada titik tunggal"
            description="Semua perangkat dan jalur memiliki redundansi pada graf kabel saat ini."
          />
        ) : (
          <>
            <div className="flex items-baseline gap-3">
              <Text type="large" weight="emphasis" hasTabularNumbers><Ticker value={risks.length} /></Text>
              <Text type="body" color="secondary">
                {spofDevs} perangkat, {risks.length - spofDevs} kabel tanpa jalur cadangan
              </Text>
            </div>
            <ul className={cn('nm-divide-rule', 'flex flex-col')}>
              {risks.slice(0, 4).map((r) => (
                <li key={`${r.kind}-${r.id}`} className="flex items-center justify-between gap-3 py-2">
                  <a
                    href={`/digital-twin?view=topologi&node=${encodeURIComponent(r.nodeId)}&spof=1`}
                    onClick={(e) => onLinkClick(e)}
                    title={r.label}
                    className="min-w-0 truncate text-body text-fg hover:underline underline-offset-4"
                  >
                    {r.label}
                  </a>
                  <span className="shrink-0 whitespace-nowrap text-caption tabular-nums text-fg-muted">{r.isolated} terisolasi</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </TabPanel>
    </DashCard>
  )
}

// Bagian di Pemantauan: dua kartu sama lebar mulai xl, celah 16 (mockup: Trafik + kartu kanan). Rentang waktu & gedung di bilah filter atas (URL).
export function TrafficSection({ building, buildingLabel }: { building?: string; buildingLabel?: string }) {
  const [urlBld] = useQueryState<string>('gedung', 'semua')
  const buildings = useDataStore((s) => s.data?.buildings)
  const effBld = building ?? (urlBld && urlBld !== 'semua' ? urlBld : undefined)
  const effLabel = buildingLabel ?? (effBld ? buildings?.find((b) => b.id === effBld)?.name.trim() || effBld : undefined)
  return (
    <section aria-label="Trafik dan kapasitas" className="grid items-stretch grid-cols-1 gap-6 sm:gap-4 xl:grid-cols-2">
      <ThroughputCard buildingLabel={effLabel} />
      <InfraPressureCard building={effBld} buildingLabel={effLabel} />
    </section>
  )
}
