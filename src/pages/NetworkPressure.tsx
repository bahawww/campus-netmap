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
import * as stylex from '@stylexjs/stylex'
import { bp, c, motion, r } from '../styles/app.stylex'
import { fw, t, u, withClass } from '../styles/ui'
import { Panel, RouterLink, StatusText } from '../components/Panel'
import { num, pct, THIN_SP } from '../format'
import { EmptyFigure } from '../components/EmptyFigure'

const styles = stylex.create({
  shrink0: { flexShrink: 0 },
  fg: { color: c.fg },
  muted: { color: c.muted },
  tabular: { fontVariantNumeric: 'tabular-nums' },
  minW0: { minWidth: 0 },
  nowrap: { whiteSpace: 'nowrap' },
  col: { display: 'flex', flexDirection: 'column' },
  tabCol: { display: 'flex', flex: 1, flexDirection: 'column' },
  tabCol3: { display: 'flex', flex: 1, flexDirection: 'column', gap: '0.75rem' },
  skel: { display: 'flex', flexDirection: 'column', gap: '0.75rem', paddingBlock: '0.5rem' },
  linkList: { display: 'flex', flexDirection: 'column', gap: '1rem', paddingBlock: '0.25rem' },
  linkItem: { display: 'flex', flexDirection: 'column', gap: '0.5rem' },
  between: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' },
  relative: { position: 'relative' },
  marker: { pointerEvents: 'none', position: 'absolute', top: '-0.125rem', bottom: '-0.125rem', left: '85%', width: 1, backgroundColor: c.fg },
  portItem: { paddingTop: { default: '0.5rem', ':first-child': 0 }, paddingBottom: '0.5rem' },
  rowLink: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '0.75rem',
    borderRadius: r.ctl,
    paddingBlock: '0.125rem',
    transitionProperty: 'background-color',
    transitionDuration: motion.fast,
    transitionTimingFunction: motion.ease,
    backgroundColor: { default: null, ':hover': { default: null, [bp.hover]: c.surface2 } },
    outlineStyle: { default: null, ':focus-visible': 'solid' },
    outlineWidth: { default: null, ':focus-visible': 2 },
    outlineColor: { default: null, ':focus-visible': c.accent },
    outlineOffset: { default: null, ':focus-visible': 2 },
  },
  grow: { minWidth: 0, flex: 1 },
  bldBlock: { display: 'flex', flexDirection: 'column', gap: '0.25rem', paddingTop: '0.75rem' },
  topPad: { paddingTop: '0.75rem' },
  dlRow: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', paddingBlock: '0.25rem' },
  baseline: { display: 'flex', alignItems: 'baseline', gap: '0.75rem' },
  spofRow: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem', paddingBlock: '0.5rem' },
  underlineHover: { textDecorationLine: { default: null, ':hover': { default: null, [bp.hover]: 'underline' } } },
  section: { display: 'flex', flexDirection: 'column', gap: '1rem' },
  sectionHead: { display: 'flex', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: '0.75rem' },
  sectionTitles: { display: 'flex', minWidth: 0, flex: '1 1 16rem', flexDirection: 'column', gap: '0.125rem' },
  range: { display: 'flex', width: { default: '100%', [bp.sm]: 'auto' } },
  grid: { display: 'grid', gridTemplateColumns: { default: 'repeat(1, minmax(0, 1fr))', [bp.xl]: 'repeat(12, minmax(0, 1fr))' }, gap: '1rem' },
  span7: { gridColumn: { default: null, [bp.xl]: 'span 7 / span 7' } },
  span5: { gridColumn: { default: null, [bp.xl]: 'span 5 / span 5' } },
})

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

const arrow = <ArrowRight aria-hidden="true" size={16} {...stylex.props(styles.shrink0)} />

export function ThroughputCard({ className, xstyle }: { className?: string; xstyle?: stylex.StyleXStyles }) {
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
      xstyle={xstyle}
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
        t ? <Meta xstyle={styles.tabular} items={[`Puncak ${num(t.peak.value, 1)}${THIN_SP}Gbps ${range === '7d' ? `hari ${t.peak.at}` : `pukul ${t.peak.at}`}`, 'Sumbu Y mulai dari 0']} />
          : <Skeleton width={224} height={16} radius={2} />
      }
    >
      {t ? (
        <div {...stylex.props(u.fadeIn)}>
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
              <span {...stylex.props(u.srOnly)}>Memuat grafik throughput…</span>
            </div>
          }
        />
      )}
    </Panel>
  )
}

type InfraTab = 'link' | 'port' | 'spof'

// Menyatukan Link backbone, Kapasitas port, dan Risiko SPOF ke 1 wadah 5-kolom agar baris 7/5 seimbang tanpa sel yatim.
export function InfraPressureCard({ className, xstyle }: { className?: string; xstyle?: stylex.StyleXStyles }) {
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
      xstyle={xstyle}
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

      <TabPanel id="link" value={tab} idPrefix="overview-infra" xstyle={styles.tabCol}>
        {!links ? (
          <DataState
            label="utilisasi link"
            loading
            error={metricsErr}
            onRetry={() => void refreshMetrics()}
            skeleton={
              <div role="status" aria-label="Memuat utilisasi link" {...stylex.props(styles.skel)}>
                {[0, 1, 2].map((i) => <Skeleton key={i} width="100%" height={44} radius={2} />)}
                <span {...stylex.props(u.srOnly)}>Memuat utilisasi link…</span>
              </div>
            }
          />
        ) : !topLinks.length ? (
          <EmptyState icon={<EmptyFigure name="Plug" label="Plug: belum ada link backbone" />} isCompact title="Belum ada link backbone" description="Tambahkan koneksi ke router core pada peta." />
        ) : (
          <ul {...stylex.props(u.fadeIn, styles.linkList)}>
            {/* H3: ambang ditulis sekali di sini dan digambar sebagai garis tipis di setiap bar, bukan diulang di tiap baris */}
            <li {...stylex.props(t.caption, styles.muted)}>Garis tegak pada bar = ambang peringatan {pct(LINK_WARN_PCT, 0)}</li>
            {topLinks.map((l) => (
              <li key={l.id} {...stylex.props(styles.linkItem)}>
                <div {...stylex.props(styles.between)}>
                  <span {...stylex.props(styles.minW0, u.truncate, t.body, styles.fg)} title={l.name}>{l.name}</span>
                  <span {...stylex.props(styles.shrink0, styles.nowrap, t.body, styles.tabular, styles.fg, l.utilPct > LINK_WARN_PCT && fw.title)}><Ticker value={pct(l.utilPct, 0)} /></span>
                </div>
                <div {...stylex.props(styles.relative)}>
                  <ProgressBar value={l.utilPct} variant={l.utilPct > LINK_WARN_PCT ? 'warning' : 'neutral'} label={`Utilisasi ${l.name}${l.utilPct > LINK_WARN_PCT ? ', di atas ambang' : ''}`} isLabelHidden />
                  <span aria-hidden="true" {...stylex.props(styles.marker)} />
                </div>
                <Text type="supporting" color="secondary">{l.note}</Text>
              </li>
            ))}
          </ul>
        )}
      </TabPanel>

      <TabPanel id="port" value={tab} idPrefix="overview-infra" xstyle={styles.tabCol3}>
        {!cap ? (
          <DataState
            label="kapasitas port"
            loading
            error={dataErr}
            onRetry={retryData}
            skeleton={
              <div role="status" aria-label="Memuat kapasitas port" {...stylex.props(styles.skel)}>
                {[0, 1, 2].map((i) => <Skeleton key={i} width="100%" height={40} radius={2} />)}
                <span {...stylex.props(u.srOnly)}>Memuat kapasitas port…</span>
              </div>
            }
          />
        ) : (
          <>
            {cap.tight.length > 0 ? (
              <ul {...withClass('nm-divide-rule', stylex.props(u.fadeIn, styles.col))}>
                {cap.tight.slice(0, 4).map(({ dev, use }) => (
                  <li key={dev.id} {...stylex.props(styles.portItem)}>
                    <a
                      href={devicePath(dev.id)}
                      onClick={(e) => onLinkClick(e)}
                      {...stylex.props(styles.rowLink)}
                    >
                      <span {...stylex.props(styles.grow, u.truncate, t.body, styles.fg)} title={dev.name}>{dev.name}</span>
                      <span {...stylex.props(styles.shrink0, styles.nowrap, t.caption, styles.tabular, styles.muted)}>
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
              <div {...stylex.props(styles.col, u.ruleT, styles.bldBlock)}>
                <Text type="supporting" color="secondary">Port bebas per gedung</Text>
                <dl {...stylex.props(styles.col)}>
                  {cap.buildings.slice(0, 4).map((b) => (
                    <div key={b.id} {...stylex.props(styles.dlRow)}>
                      <dt {...stylex.props(styles.minW0, u.truncate, t.body, styles.fg)} title={b.name}>{b.name}</dt>
                      <dd {...stylex.props(styles.shrink0, styles.nowrap, t.body, styles.tabular, styles.muted)}>{b.free}/{b.total}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}

            {cap.missing.length > 0 && (
              <div {...stylex.props(u.ruleT, styles.topPad)}>
                <Text type="supporting" color="secondary">
                  Belum diisi kapasitas port: {cap.missing.slice(0, 3).map((p) => p.name).join(', ')}
                  {cap.missing.length > 3 ? ` (+${cap.missing.length - 3} lainnya)` : ''}
                </Text>
              </div>
            )}
          </>
        )}
      </TabPanel>

      <TabPanel id="spof" value={tab} idPrefix="overview-infra" xstyle={styles.tabCol3}>
        {!risks ? (
          <DataState
            label="analisis SPOF"
            loading
            error={dataErr}
            onRetry={retryData}
            skeleton={
              <div role="status" aria-label="Memuat analisis SPOF" {...stylex.props(styles.skel)}>
                <Skeleton width={144} height={36} radius={2} />
                <Skeleton width="100%" height={40} radius={2} />
                <span {...stylex.props(u.srOnly)}>Memuat analisis SPOF…</span>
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
            <div {...stylex.props(u.fadeIn, styles.baseline)}>
              <Text type="large" weight="semibold" hasTabularNumbers><Ticker value={risks.length} /></Text>
              <Text type="body" color="secondary">
                {spofDevs} perangkat, {risks.length - spofDevs} kabel tanpa jalur cadangan
              </Text>
            </div>
            <ul {...withClass('nm-divide-rule', stylex.props(styles.col))}>
              {risks.slice(0, 4).map((r) => (
                <li key={`${r.kind}-${r.id}`} {...stylex.props(styles.spofRow)}>
                  {r.kind === 'device' ? (
                    <a href={devicePath(r.id)} onClick={(e) => onLinkClick(e)} title={r.label} {...stylex.props(styles.minW0, u.truncate, t.body, styles.fg, styles.underlineHover)}>
                      {r.label}
                    </a>
                  ) : (
                    <span {...stylex.props(styles.minW0, u.truncate, t.body, styles.fg)} title={r.label}>{r.label}</span>
                  )}
                  <span {...stylex.props(styles.shrink0, styles.nowrap, t.caption, styles.tabular, styles.muted)}>{r.isolated} terisolasi</span>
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
    <section aria-labelledby="trafik-kapasitas" {...stylex.props(styles.section)}>
      <div {...stylex.props(styles.sectionHead)}>
        <div {...stylex.props(styles.sectionTitles)}>
          <h2 id="trafik-kapasitas" {...stylex.props(t.title, fw.title, styles.fg)}>Trafik dan kapasitas</h2>
          <Text type="supporting" color="secondary">Throughput router core, utilisasi backbone, kapasitas port, dan titik tunggal.</Text>
        </div>
        <span {...stylex.props(styles.range)}><RangeControl block /></span>
      </div>
      <div {...stylex.props(styles.grid)}>
        <ThroughputCard xstyle={styles.span7} />
        <InfraPressureCard xstyle={styles.span5} />
      </div>
    </section>
  )
}
