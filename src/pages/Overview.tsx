// Ringkasan kampus (/): digital twin di tengah. Peta kampus besar (gedung berwarna status terburuk, klik = buka gedung di
// digital twin), lalu kolom kanan ramping: isi twin (gedung, lantai, ruangan, perangkat) dan antrean "Perlu perhatian".
// Grafik trafik dan tekanan infrastruktur (gaya NOC) ada di Pemantauan (pages/NetworkPressure.tsx).
import { Suspense, lazy, useMemo, useState } from 'react'
import * as stylex from '@stylexjs/stylex'
import { ArrowRight, Building2, DoorOpen, Layers, Server } from '../icons'
import { useAlarms } from '../alarms'
import { DataState } from '../components/DataState'
import { Button } from '@astryxdesign/core/Button'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { CardListSkeleton } from '../components/Skeletons'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Text } from '@astryxdesign/core/Text'
import { retryData, useDataStore } from '../dataStore'
import { enterDelay } from '../formwork/styles'
import { bp, c as clr } from '../styles/app.stylex'
import { t, u, withClass } from '../styles/ui'
import { statusSentence, type Level } from '../overview'
import { useOverview } from '../overviewHooks'
import { ListRow, Meta, Ticker } from '../components/Row'
import Shell from '../shell/Shell'
import { PageHeader } from '../components/PageHeader'
import { Panel, RouterLink } from '../components/Panel'
import { num } from '../format'
import { EmptyFigure } from '../components/EmptyFigure'

const s = stylex.create({
  muted: { color: clr.muted },
  mapBox: { height: { default: '360px', [bp.sm]: '460px', [bp.lg]: '560px' } },
  icon: { width: '1rem', height: '1rem', flexShrink: 0 },
  skelGrid: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '0.75rem' },
  dl: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', columnGap: '1rem', rowGap: '0.75rem' },
  cell: { display: 'flex', minWidth: 0, flexDirection: 'column', gap: '0.25rem' },
  dt: { display: 'flex', minWidth: 0, alignItems: 'center', gap: '0.375rem', color: clr.muted },
  col3: { display: 'flex', flexDirection: 'column', gap: '0.75rem' },
  status: { display: 'flex', alignItems: 'center', gap: '0.5rem' },
  queue: { display: 'flex', flexDirection: 'column' },
  rowPad: { paddingBlock: '0.625rem' },
  tab: { fontVariantNumeric: 'tabular-nums' },
  more: { marginInlineStart: '-0.75rem', display: 'flex' },
  page: { marginInline: 'auto', display: 'flex', maxWidth: 1440, flexDirection: 'column', gap: '1.5rem' },
  split: { display: 'grid', gridTemplateColumns: { default: 'repeat(1, minmax(0, 1fr))', [bp.lg]: 'minmax(0,1fr) minmax(0,22rem)' }, alignItems: 'flex-start', gap: '1rem' },
  side: { display: 'flex', minWidth: 0, flexDirection: 'column', gap: '1rem', position: { default: null, [bp.lg]: 'sticky' }, top: { default: null, [bp.lg]: '1rem' } },
  i2: { '--i': '2' },
})

// MapPanel (maplibre) dimuat terpisah dari chunk ringkasan; kerangka ini memakai tinggi yang sama supaya kartu tidak melompat
const MapPanel = lazy(() => import('./MapPanel'))
function MapPanelFallback({ className, xstyle }: { className?: string; xstyle?: stylex.StyleXStyles }) {
  return (
    <Panel
      title="Peta kampus"
      subtitle="Warna gedung mengikuti perangkat terburuknya"
      className={className}
      xstyle={xstyle}
      footer={<span {...stylex.props(t.caption, s.muted)}>Klik gedung untuk membuka digital twin dengan gedung itu terpilih</span>}
    >
      <div role="status" aria-label="Memuat peta kampus" {...stylex.props(s.mapBox)}>
        <Skeleton width="100%" height="100%" radius={2} />
        <span {...stylex.props(u.srOnly)}>Memuat peta kampus…</span>
      </div>
      <CardListSkeleton />
    </Panel>
  )
}

const LEVEL_DOT: Record<Level, { variant: 'error' | 'warning'; label: string }> = {
  down: { variant: 'error', label: 'Mati' },
  anomaly: { variant: 'warning', label: 'Anomali' },
  latency: { variant: 'warning', label: 'Latensi' },
}
const MAX_ATTENTION = 4
const arrow = <ArrowRight aria-hidden="true" {...stylex.props(s.icon)} />

// Isi digital twin: empat angka inventaris dari denah (bukan telemetri), tiap angka dengan ikon jenisnya
export function TwinContentsPanel({ className, xstyle }: { className?: string; xstyle?: stylex.StyleXStyles }) {
  const data = useDataStore((s) => s.data)
  const dataErr = useDataStore((s) => s.error)
  const items = useMemo(() => data ? [
    { label: 'Gedung', value: data.buildings.length, Icon: Building2 },
    { label: 'Lantai', value: data.buildings.reduce((n, b) => n + b.floors.length, 0), Icon: Layers },
    { label: 'Ruangan', value: data.rooms.features.length, Icon: DoorOpen },
    { label: 'Perangkat', value: data.devices.features.length, Icon: Server },
  ] : null, [data])

  return (
    <Panel
      className={className}
      xstyle={xstyle}
      title="Isi digital twin"
      subtitle="Dari denah gedung, lantai, dan ruangan"
      footer={<Button label="Semua perangkat" variant="ghost" size="sm" href="/perangkat" as={RouterLink} endContent={arrow} />}
    >
      {!items ? (
        <DataState
          label="isi digital twin"
          loading
          error={dataErr}
          onRetry={retryData}
          skeleton={
            <div role="status" aria-label="Memuat isi digital twin" {...stylex.props(s.skelGrid)}>
              {[0, 1, 2, 3].map((i) => <Skeleton key={i} width="100%" height={52} radius={2} />)}
              <span {...stylex.props(u.srOnly)}>Memuat isi digital twin…</span>
            </div>
          }
        />
      ) : (
        <dl {...stylex.props(u.fadeIn, s.dl)}>
          {items.map(({ label, value, Icon }) => (
            // dt/dd harus anak langsung div di dalam dl (axe dlitem): ikon ikut di dalam dt
            <div key={label} {...stylex.props(s.cell)}>
              <dt {...stylex.props(t.caption, s.dt)}>
                <Icon aria-hidden="true" {...stylex.props(s.icon)} />
                <span {...stylex.props(u.truncate)}>{label}</span>
              </dt>
              <dd><Text type="large" weight="semibold" hasTabularNumbers><Ticker value={num(value, 0)} /></Text></dd>
            </div>
          ))}
        </dl>
      )}
    </Panel>
  )
}

// Perlu perhatian: satu kalimat status, lalu antrean perangkat berurutan (mati > anomali > latensi tinggi). Tanpa angka KPI.
export function AttentionPanel({ className, xstyle }: { className?: string; xstyle?: stylex.StyleXStyles }) {
  const ov = useOverview()
  const alarmsOk = useAlarms((s) => s.ok)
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
      xstyle={xstyle}
      title="Perlu perhatian"
      footer={alarmsOk !== false ? <Button label="Semua alarm" variant="ghost" size="sm" href="/alarm" as={RouterLink} endContent={arrow} /> : undefined}
    >
      {!c ? (
        <DataState
          label="status jaringan"
          loading
          error={dataErr}
          onRetry={retryData}
          skeleton={
            <div role="status" aria-label="Memuat status jaringan" {...stylex.props(s.col3)}>
              <Skeleton width={200} height={20} radius={2} />
              <Skeleton width="100%" height={120} radius={2} />
              <span {...stylex.props(u.srOnly)}>Memuat status jaringan…</span>
            </div>
          }
        />
      ) : (
        <div {...stylex.props(u.fadeIn, s.col3)}>
          <div aria-live="polite" {...stylex.props(s.status)}>
            <StatusDot variant={c.down > 0 ? 'error' : attention.length ? 'warning' : 'success'} label={sentence} />
            <Text type="body" weight="semibold" hasTabularNumbers>{sentence}</Text>
          </div>
          {!attention.length ? (
            <EmptyState icon={<EmptyFigure name="Hub" label="Hub: semua perangkat normal" />} isCompact title="Semua perangkat normal" description="Tidak ada perangkat mati, beranomali, atau berlatensi di atas target." />
          ) : (
            <>
              <ol id="perlu-perhatian-list" aria-label="Perlu perhatian" {...withClass('nm-divide-rule', stylex.props(s.queue, u.ruleT))}>
                {shown.map((a, i) => (
                  <ListRow
                    key={a.id}
                    as="li"
                    xstyle={[s.rowPad, i >= MAX_ATTENTION && u.enter]}
                    style={i >= MAX_ATTENTION ? enterDelay(i - MAX_ATTENTION) : undefined}
                    lead={<StatusDot variant={LEVEL_DOT[a.level].variant} label={LEVEL_DOT[a.level].label} />}
                    title={a.name}
                    emphasis
                    meta={
                      // detail sudah memuat tingkatnya ("Mati", "Anomali 0,92", "Latensi 120 ms"), jadi label tingkat tidak diulang
                      <Meta xstyle={s.tab} items={[a.detail, a.building]} />
                    }
                    trail={
                      // label = nama aksesibel memuat nama perangkat; teks tampil cukup aksinya
                      <Button label={`${a.action} ${a.name}`} variant="ghost" size="sm" href={a.href} as={RouterLink}>{a.action}</Button>
                    }
                  />
                ))}
              </ol>
              {more > 0 && (
                // -ms-3 = padding tombol ghost sm: teks segaris dengan judul baris di atasnya
                <span {...stylex.props(s.more)}>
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
        </div>
      )}
    </Panel>
  )
}

export default function Overview() {
  return (
    <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Ringkasan' }]}>
      <div {...stylex.props(s.page)}>
        <PageHeader
          title="Ringkasan kampus"
          subtitle="Digital twin gedung, lantai, ruangan, dan perangkat jaringan. Pilih gedung di peta untuk membukanya."
        />

        {/* L2: tidak ada banner error halaman; setiap kartu menampilkan error dan Coba lagi-nya sendiri lewat DataState */}

        <div {...stylex.props(s.split)}>
          {/* Peta kampus = pusat halaman: lebih dulu di DOM dan di layar, di ponsel juga. Tanpa enter: MapPanel memuat
              viewTransitionName netmap-map; animasi masuk akan menyembunyikan target morf peta. */}
          <Suspense fallback={<MapPanelFallback />}>
            <MapPanel />
          </Suspense>
          {/* Dari lg kolom kanan menempel saat peta + daftar gedung (lebih tinggi) digulir */}
          <div {...stylex.props(s.side)}>
            <AttentionPanel />
            <TwinContentsPanel xstyle={[u.enter, s.i2] as unknown as stylex.StyleXStyles} />
          </div>
        </div>
      </div>
    </Shell>
  )
}
