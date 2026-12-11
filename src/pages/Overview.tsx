// Ringkasan jaringan kampus (/), redesign 2026-12: banner insiden Kritis, judul + satu kalimat temuan, KpiStrip 5 angka,
// peta mini gedung berwarna status terburuk + panel "Perlu perhatian", lalu throughput core dan tekanan infrastruktur (Link | Port | SPOF).
import { Suspense, lazy, useEffect, useMemo, useState } from 'react'
import { Activity, ArrowRight, Download, Gauge, Server, ShieldCheck, TriangleAlert } from '../icons'
import { buildGraph, spofRisks } from '../analysis'
import { isOpen, useAlarms } from '../alarms'
import { DataState } from '../components/DataState'
import { TabPanel } from '../components/TabPanel'
import { Button } from '@astryxdesign/core/Button'
import { Tooltip } from '@astryxdesign/core/Tooltip'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { Tab, TabList } from '@astryxdesign/core/TabList'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { CardListSkeleton } from '../components/Skeletons'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Text } from '@astryxdesign/core/Text'
import { retryData, useDataStore } from '../dataStore'
import { AreaChart } from '../formwork/AreaChart'
import { ProgressBar } from '@astryxdesign/core/ProgressBar'
import { enterCls, enterDelay } from '../formwork/styles'
import { refreshMetrics, useMetrics, useMetricsGet } from '../metrics/client'
import type { AnomalyHistory, Range } from '../metrics/types'
import { findingSentence, statusSentence, type Level } from '../overview'
import { countCritical, topCritical } from '../incidents'
import { authed } from '../live'
import { KpiStrip, type Kpi } from '../formwork/KpiStrip'
import { IncidentBanner } from '../components/IncidentBanner'
import { useOverview } from '../overviewHooks'
import { capacity } from '../ports'
import { devicePath, onLinkClick, useQueryState } from '../router'
import { ListRow, Meta, Ticker } from '../components/Row'
import Shell from '../shell/Shell'
import { cx } from '../ui'
import { PageHeader } from '../components/PageHeader'
import { Panel, RouterLink, StatusText } from '../components/Panel'
import { formatDuration, num, pct, THIN_SP } from '../format'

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

// MapPanel (maplibre) dimuat terpisah dari chunk ringkasan; kerangka ini memakai tinggi yang sama supaya kartu tidak melompat
const MapPanel = lazy(() => import('./MapPanel'))
function MapPanelFallback({ className }: { className?: string }) {
  return (
    <Panel
      title="Peta kampus"
      subtitle="Warna gedung mengikuti perangkat terburuknya"
      className={className}
      footer={<span className="text-caption text-(--color-muted)">Klik gedung untuk membuka digital twin dengan gedung itu terpilih</span>}
    >
      <div role="status" aria-label="Memuat peta kampus" className="h-[340px] sm:h-[420px] lg:h-[480px]">
        <Skeleton width="100%" height="100%" radius={2} />
        <span className="sr-only">Memuat peta kampus…</span>
      </div>
      <CardListSkeleton />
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

const LEVEL_DOT: Record<Level, { variant: 'error' | 'warning'; label: string }> = {
  down: { variant: 'error', label: 'Mati' },
  anomaly: { variant: 'warning', label: 'Anomali' },
  latency: { variant: 'warning', label: 'Latensi' },
}
const MAX_ATTENTION = 6
const arrow = <ArrowRight aria-hidden="true" className="size-4 shrink-0" />

// Panel kanan: satu kalimat status, tiga angka kunci, lalu antrean "Perlu perhatian" berurutan (mati > anomali > latensi tinggi)
export function AttentionPanel({ className }: { className?: string }) {
  const ov = useOverview()
  const dataErr = useDataStore((s) => s.error)

  const c = ov?.counts
  const attention = ov?.attention ?? []
  const [expanded, setExpanded] = useState(false)
  const shown = expanded ? attention : attention.slice(0, MAX_ATTENTION)
  const more = attention.length - MAX_ATTENTION
  const sentence = c ? statusSentence(c, attention.length) : ''

  return (
    <Panel
      className={className}
      title="Status jaringan"
      footer={
        <>
          <Button label="Semua alarm" variant="ghost" size="sm" href="/alarm" as={RouterLink} endContent={arrow} />
          <Button label="Semua perangkat" variant="ghost" size="sm" href="/perangkat" as={RouterLink} endContent={arrow} />
        </>
      }
    >
      {!c ? (
        <DataState
          label="status jaringan"
          loading
          error={dataErr}
          onRetry={retryData}
          skeleton={
            <div role="status" aria-label="Memuat status jaringan" className="flex flex-col gap-4">
              <Skeleton width={224} height={28} radius={2} />
              <Skeleton width="100%" height={56} radius={2} />
              <Skeleton width="100%" height={160} radius={2} />
              <span className="sr-only">Memuat status jaringan…</span>
            </div>
          }
        />
      ) : (
        <div className="fade-in flex flex-col gap-3">
          <div aria-live="polite" className="flex items-center gap-2">
            <StatusDot variant={c.down > 0 ? 'error' : 'success'} label={sentence} />
            <Text type="large" weight="semibold" hasTabularNumbers>{sentence}</Text>
          </div>
          <section aria-labelledby="perlu-perhatian" className="flex flex-col gap-2 rule-t pt-3">
            <div className="flex items-baseline justify-between gap-3">
              <h3 id="perlu-perhatian" className="text-body font-title text-(--color-fg)">Perlu perhatian</h3>
              {attention.length > 0 && <span className="text-caption tabular-nums text-(--color-muted)"><Ticker value={attention.length} /></span>}
            </div>
            {!attention.length ? (
              <EmptyState isCompact title="Tidak ada yang perlu perhatian" description="Tidak ada perangkat mati, beranomali AI, atau berlatensi di atas target." />
            ) : (
              <>
                <ol id="perlu-perhatian-list" className="flex flex-col divide-rule">
                  {shown.map((a, i) => (
                    <ListRow
                      key={a.id}
                      as="li"
                      className={cx('py-2.5 first:pt-0', i >= MAX_ATTENTION && enterCls)}
                      style={i >= MAX_ATTENTION ? enterDelay(i - MAX_ATTENTION) : undefined}
                      lead={<StatusDot variant={LEVEL_DOT[a.level].variant} label={LEVEL_DOT[a.level].label} />}
                      title={a.name}
                      emphasis
                      meta={
                        // detail sudah memuat tingkatnya ("Mati", "Anomali 0,92", "Latensi 120 ms"), jadi label tingkat tidak diulang
                        <Meta className="tabular-nums" items={[a.detail, a.building]} />
                      }
                      trail={
                        // Lebar tetap agar "Buka detail" dan "Buka alarm" sama lebar; label = nama aksesibel memuat nama perangkat
                        <span className="flex w-28">
                          <Button label={`${a.action} ${a.name}`} variant="secondary" size="sm" width="100%" href={a.href} as={RouterLink}>{a.action}</Button>
                        </span>
                      }
                    />
                  ))}
                </ol>
                {more > 0 && (
                  // -ms-3 = padding tombol ghost sm: teks segaris dengan judul baris di atasnya
                  <span className="-ms-3 flex">
                    <Button
                      label={expanded ? 'Tampilkan lebih sedikit' : `Tampilkan ${more} lainnya`}
                      variant="ghost"
                      size="sm"
                      aria-expanded={expanded}
                      aria-controls="perlu-perhatian-list"
                      onClick={() => setExpanded((x) => !x)}
                    />
                  </span>
                )}
              </>
            )}
          </section>
        </div>
      )}
    </Panel>
  )
}

function ThroughputCard({ className }: { className?: string }) {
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
function InfraPressureCard({ className }: { className?: string }) {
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

// Uptime kampus 30 hari dari /api/sla (sumber yang sama dengan Laporan SLA): rata-rata gedung yang punya data
type Sla30 = { uptime: number | null; target: number } | 'error' | null
function useSla30(): Sla30 {
  const [v, setV] = useState<Sla30>(null)
  useEffect(() => {
    let live = true
    fetch('/api/sla?days=30&by=building')
      .then(authed)
      .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<{ target: number; rows: { uptime: number | null }[] }> })
      .then((r) => {
        if (!live) return
        const ups = r.rows.map((x) => x.uptime).filter((x): x is number => x !== null)
        setV({ uptime: ups.length ? ups.reduce((a, b) => a + b, 0) / ups.length : null, target: r.target })
      }, () => { if (live) setV('error') })
    return () => { live = false }
  }, [])
  return v
}

const DASH = '–'

// KpiStrip 5 (spesifikasi redesign): Perangkat terhubung, Insiden terbuka, Uptime 30 hari, Anomali 7 hari, Latensi rata-rata.
// Klien Wi-Fi diganti latensi karena belum ada sumber data klien. null = memuat (skeleton), "–" = sumber gagal atau kosong.
export function OverviewKpis() {
  const ov = useOverview()
  const dataErr = useDataStore((s) => s.error)
  const alarms = useAlarms((s) => s.active)
  const alarmsOk = useAlarms((s) => s.ok)
  const summary = useMetrics((s) => s.summary)
  const metricsErr = useMetrics((s) => s.error)
  const hist = useMetricsGet<AnomalyHistory>('anomalies/history')
  const sla = useSla30()
  const open = useMemo(() => alarms.filter(isOpen).length, [alarms])
  const krit = useMemo(() => countCritical(alarms), [alarms])
  const c = ov?.counts
  const items: Kpi[] = [
    {
      id: 'perangkat', label: 'Perangkat terhubung', icon: <Server />, href: '/perangkat',
      value: c ? String(c.up) : dataErr ? DASH : null, unit: c ? `/ ${c.total}` : undefined,
      ...(c ? (c.down ? { delta: `${c.down} mati`, tone: 'bad' as const } : c.none ? { delta: `${c.none} tanpa data`, tone: 'neutral' as const } : { delta: 'Semua hidup', tone: 'good' as const }) : {}),
    },
    {
      id: 'insiden', label: 'Insiden terbuka', icon: <TriangleAlert />, href: '/alarm',
      value: alarmsOk ? String(open) : null,
      ...(alarmsOk ? (krit ? { delta: `${krit} kritis`, tone: 'bad' as const } : { delta: 'Tidak ada yang kritis', tone: 'good' as const }) : {}),
    },
    {
      id: 'uptime', label: 'Uptime 30 hari', icon: <ShieldCheck />, href: '/laporan',
      value: sla === null ? null : sla === 'error' || sla.uptime === null ? DASH : pct(sla.uptime, 2),
      ...(sla && sla !== 'error' && sla.uptime !== null ? { delta: `Target ${pct(sla.target, 1)}`, tone: sla.uptime >= sla.target ? 'good' as const : 'bad' as const } : sla === 'error' ? { delta: 'Gagal memuat', tone: 'neutral' as const } : {}),
    },
    {
      id: 'anomali', label: 'Anomali 7 hari', icon: <Activity />, href: '/anomali',
      value: hist ? String(hist.items.length) : metricsErr ? DASH : null,
      ...(hist ? { delta: `${hist.items.filter((x) => x.state === 'aktif').length} masih aktif`, tone: 'neutral' as const } : {}),
    },
    {
      id: 'latensi', label: 'Latensi rata-rata', icon: <Gauge />, href: '/pemantauan',
      value: summary ? num(summary.latencyMs, 1) : metricsErr ? DASH : null, unit: summary ? 'ms' : undefined,
      ...(summary ? { delta: `Target ${num(summary.latencyTarget)} ms`, tone: summary.latencyMs > summary.latencyTarget ? 'bad' as const : 'good' as const } : {}),
    },
  ]
  return <KpiStrip label="Angka utama jaringan" items={items} />
}

// Banner hanya saat ada insiden Kritis terbuka; "sekarang" dari waktu poll alarm terakhir (render tidak memanggil Date.now)
export function CriticalBanner() {
  const alarms = useAlarms((s) => s.active)
  const at = useAlarms((s) => s.at)
  const top = useMemo(() => topCritical(alarms), [alarms])
  if (!top) return null
  return (
    <IncidentBanner
      title={`${top.alarm.name} mati`}
      since={formatDuration(Math.max(0, at - top.alarm.opened))}
      impacted={top.impacted}
      more={top.more}
      href={`/alarm/${top.alarm.id}`}
    />
  )
}

// Kalimat temuan di bawah judul: gedung bermasalah dan jumlah insiden, dari data yang sama dengan peta dan KPI
function Finding() {
  const ov = useOverview()
  const alarms = useAlarms((s) => s.active)
  const ok = useAlarms((s) => s.ok)
  const text = useMemo(() => (ov ? findingSentence(ov.buildings, alarms.filter(isOpen).length, countCritical(alarms)) : null), [ov, alarms])
  if (!text || !ok) return <span className="inline-block align-middle"><Skeleton width={280} height={16} radius={2} /></span>
  return <span aria-live="polite">{text}</span>
}

export default function Overview() {

  // Satu aksi sekunder per area: ekspor laporan adalah satu-satunya tombol di header
  const exportLink = (
    <Button label="Ekspor laporan" variant="primary" href="/laporan#ekspor" as={RouterLink} icon={<Download aria-hidden="true" className="size-4 shrink-0" />} />
  )

  // M6: ikon unduh di header ponsel diberi tooltip; nama aksesibelnya dari label tombol
  const mobileExportLink = (
    <Tooltip content="Ekspor laporan">
    <Button
      isIconOnly
      label="Ekspor laporan"
      variant="secondary"
      href="/laporan#ekspor"
      as={RouterLink}
      icon={<Download aria-hidden="true" className="size-4 shrink-0" />}
    />
    </Tooltip>
  )

  return (
    <Shell
      crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Ringkasan' }]}
      actions={<><RangeControl />{exportLink}</>}
      mobileActions={mobileExportLink}
    >
      <div className="mx-auto flex max-w-[1360px] flex-col gap-4 lg:gap-5">
        <CriticalBanner />
        <PageHeader title="Ringkasan" subtitle={<Finding />} />
        <OverviewKpis />

        <div className="lg:hidden">
          <RangeControl block />
        </div>

        {/* L2: tidak ada banner error halaman; setiap kartu menampilkan error dan Coba lagi-nya sendiri lewat DataState */}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
          {/* Panel lebih dulu di DOM: di bawah 1024px ia di atas peta, urutan baca = urutan visual. Dari lg ia pindah ke kolom kanan. */}
          {/* Dari lg panel menempel saat peta + daftar gedung (lebih tinggi) digulir, jadi kolom kanan tidak menyisakan ruang kosong */}
          <AttentionPanel className="lg:sticky lg:top-4 lg:col-start-2 lg:row-start-1 lg:self-start" />
          {/* Tanpa enter: MapPanel memuat viewTransitionName netmap-map; animasi masuk akan menyembunyikan target morf peta. */}
          <Suspense fallback={<MapPanelFallback className="lg:col-start-1 lg:row-start-1" />}>
            <MapPanel className="lg:col-start-1 lg:row-start-1" />
          </Suspense>
        </div>

        {/* Baris 7/5 terbelah hanya dari xl (D8); di bawahnya kedua panel selebar penuh */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          <ThroughputCard className={cx(enterCls, '[--i:6] xl:col-span-7')} />
          <InfraPressureCard className={cx(enterCls, '[--i:7] xl:col-span-5')} />
        </div>
      </div>
    </Shell>
  )
}
