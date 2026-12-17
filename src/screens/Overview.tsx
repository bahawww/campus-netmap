// Ringkasan kampus (/): empat ubin KPI (normal, mati, peringatan, isi twin), lalu peta kampus besar (gedung berwarna status
// terburuk, klik = buka gedung di digital twin) dengan rel kanan "Perlu perhatian" berupa daftar berkelompok.
// Grafik trafik dan tekanan infrastruktur (gaya NOC) ada di Pemantauan (screens/NetworkPressure.tsx).
import { Suspense, lazy, useMemo, useState } from 'react'
import * as stylex from '@stylexjs/stylex'
import { ArrowRight } from '../icons'
import { useAlarms } from '../alarms'
import { DataState } from '../components/DataState'
import { Button } from '@astryxdesign/core/Button'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { CardListSkeleton } from '../components/Skeletons'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { retryData, useDataStore } from '../dataStore'
import { enterDelay } from '../formwork/styles'
import { bp, c as clr } from '../styles/app.stylex'
import { u } from '../styles/ui'
import { onlinePct, statusSentence, type Level } from '../overview'
import { useOverview } from '../overviewHooks'
import Shell from '../shell/Shell'
import { PageHeader } from '../components/PageHeader'
import { Panel, RouterLink } from '../components/Panel'
import { num, pct, NONE } from '../format'
import { EmptyFigure } from '../components/EmptyFigure'
import { GroupList, GroupRow, KpiTiles, dash, type Kpi } from './dashUi'

const s = stylex.create({
  muted: { color: clr.muted },
  mapBox: { height: { default: '360px', [bp.sm]: '460px', [bp.lg]: '560px' } },
  icon: { width: '1rem', height: '1rem', flexShrink: 0 },
  col3: { display: 'flex', flexDirection: 'column', gap: '0.75rem' },
  // Jarak header-isi dan antarbagian satu ritme: 16 ponsel, 24 desktop
  page: { marginInline: 'auto', display: 'flex', maxWidth: 1440, flexDirection: 'column', gap: { default: '1rem', [bp.sm]: '1.5rem' } },
  split: { display: 'grid', gridTemplateColumns: { default: 'repeat(1, minmax(0, 1fr))', [bp.lg]: 'minmax(0,1fr) minmax(0,24rem)' }, alignItems: 'flex-start', gap: { default: '0.75rem', [bp.sm]: '1.5rem' } },
  side: { display: 'flex', minWidth: 0, flexDirection: 'column', gap: '1rem', position: { default: null, [bp.lg]: 'sticky' }, top: { default: null, [bp.lg]: '1rem' } },
  // Kaki kartu memotong ::after area sentuh: di ponsel tombol kompak diberi tinggi 44 sungguhan
  footBtn: { minHeight: { default: null, [bp.maxLg]: '2.75rem' } },
  footEnd: { marginInlineStart: { default: null, '@media (min-width: 40rem)': 'auto' } }, // ponsel: kaki kartu space-between (tokens.css)
})

// MapPanel (maplibre) dimuat terpisah dari chunk ringkasan; kerangka ini memakai tinggi yang sama supaya kartu tidak melompat
const MapPanel = lazy(() => import('./MapPanel'))
function MapPanelFallback() {
  return (
    <Panel title="Peta kampus" subtitle="Warna gedung mengikuti perangkat terburuknya. Klik gedung untuk membukanya di digital twin." xstyle={dash.card}>
      <div role="status" aria-label="Memuat peta kampus" {...stylex.props(s.mapBox)}>
        <Skeleton width="100%" height="100%" radius={3} />
        <span {...stylex.props(u.srOnly)}>Memuat peta kampus…</span>
      </div>
      <CardListSkeleton />
    </Panel>
  )
}

const LEVEL_DOT: Record<Level, { variant: 'error' | 'warning'; label: string }> = {
  down: { variant: 'error', label: 'Mati' },
  anomaly: { variant: 'warning', label: 'Peringatan' },
  latency: { variant: 'warning', label: 'Peringatan' },
}
const MAX_ATTENTION = 6
const arrow = <ArrowRight aria-hidden="true" {...stylex.props(s.icon)} />

// Normal = merespons tanpa peringatan, sama dengan segmen Perangkat: normal + peringatan + mati = terpantau
const warnOf = (ov: ReturnType<typeof useOverview>) => (ov ? ov.attention.filter((a) => a.level !== 'down').length : 0)
const normalCounts = (ov: ReturnType<typeof useOverview>) => (ov ? { ...ov.counts, up: Math.max(0, ov.counts.up - warnOf(ov)) } : undefined)

// Empat angka kepala: status live (normal, mati, peringatan) lalu isi digital twin dari denah (bukan telemetri)
function OverviewKpis() {
  const ov = useOverview()
  const data = useDataStore((st) => st.data)
  const items = useMemo<Kpi[]>(() => {
    const cn = normalCounts(ov)
    const p = cn ? onlinePct(cn.up, cn.monitored) : null
    const check = warnOf(ov)
    const floors = data ? data.buildings.reduce((n, b) => n + b.floors.length, 0) : 0
    return [
      {
        id: 'online',
        label: 'Perangkat normal',
        value: p === null ? NONE : pct(p, Number.isInteger(p) ? 0 : 1),
        // Titik hijau: triad Normal/Peringatan/Mati sejajar di ubin
        tone: cn?.up ? 'up' : undefined,
        note: cn ? (cn.monitored ? `${num(cn.up)} dari ${num(cn.monitored)} terpantau` : 'Belum ada perangkat dipantau') : 'Memuat…',
      },
      {
        id: 'down',
        label: 'Mati',
        value: cn ? num(cn.down) : NONE,
        tone: cn?.down ? 'down' : undefined,
        note: cn ? (cn.down ? 'Perangkat tidak merespons ping' : 'Semua perangkat terpantau merespons') : 'Memuat…',
      },
      {
        id: 'check',
        label: 'Peringatan',
        value: ov ? num(check) : NONE,
        tone: check ? 'warn' : undefined,
        note: 'Anomali atau latensi di atas target',
      },
      {
        id: 'twin',
        label: 'Gedung',
        value: data ? num(data.buildings.length) : NONE,
        note: data ? `${num(floors)} lantai, ${num(data.rooms.features.length)} ruangan, ${num(data.devices.features.length)} perangkat` : 'Memuat…',
      },
    ]
  }, [ov, data])
  return <KpiTiles items={items} label="Ringkasan jaringan kampus" />
}

// Perlu perhatian: kalimat status sebagai subjudul, lalu antrean perangkat (mati > anomali > latensi tinggi) sebagai
// daftar berkelompok. Seluruh baris = tautan ke alarm terbuka atau detail perangkat; nama aksesibel memuat aksi + nama.
export function AttentionPanel({ className, xstyle }: { className?: string; xstyle?: stylex.StyleXStyles }) {
  const ov = useOverview()
  const alarmsOk = useAlarms((st) => st.ok)
  const dataErr = useDataStore((st) => st.error)

  const c = normalCounts(ov)
  const attention = ov?.attention ?? []
  const [expanded, setExpanded] = useState(false)
  const shown = expanded ? attention : attention.slice(0, MAX_ATTENTION)
  const more = attention.length - MAX_ATTENTION
  const sentence = c ? statusSentence(c, attention.length) : undefined

  const footer = (more > 0 || alarmsOk !== false) && c && attention.length > 0 ? (
    <>
      {more > 0 && (
        <Button
          label={expanded ? 'Tampilkan lebih sedikit' : `Tampilkan semua (${attention.length})`}
          variant="ghost"
          size="sm"
          xstyle={s.footBtn}
          aria-expanded={expanded}
          aria-controls="perlu-perhatian-list"
          onClick={() => setExpanded((x) => !x)}
        />
      )}
      {/* Langsung anak footer Panel supaya tombol ghost pertama ditarik ke tepi isi (nm-panel-foot); yang kedua rata kanan */}
      {alarmsOk !== false && <Button label="Semua alarm" variant="ghost" size="sm" href="/alarm" as={RouterLink} endContent={arrow} xstyle={more > 0 ? [s.footBtn, s.footEnd] : s.footBtn} />}
    </>
  ) : undefined

  return (
    <Panel className={className} xstyle={[dash.card, xstyle] as unknown as stylex.StyleXStyles} title="Perlu perhatian" subtitle={sentence} footer={footer}>
      {!c ? (
        <DataState
          label="status jaringan"
          loading
          error={dataErr}
          onRetry={retryData}
          skeleton={
            <div role="status" aria-label="Memuat status jaringan" {...stylex.props(s.col3)}>
              {[0, 1, 2, 3].map((i) => <Skeleton key={i} width="100%" height={44} radius={2} />)}
              <span {...stylex.props(u.srOnly)}>Memuat status jaringan…</span>
            </div>
          }
        />
      ) : !attention.length ? (
        <EmptyState icon={<EmptyFigure name="Hub" label="Hub: semua perangkat normal" />} isCompact title="Semua perangkat normal" description="Tidak ada perangkat mati, beranomali, atau berlatensi di atas target." />
      ) : (
        <div {...stylex.props(u.fadeIn)}>
          <GroupList id="perlu-perhatian-list" label="Perlu perhatian">
            {shown.map((a, i) => (
              <GroupRow
                key={a.id}
                first={i === 0}
                xstyle={i >= MAX_ATTENTION && u.enter}
                style={i >= MAX_ATTENTION ? enterDelay(i - MAX_ATTENTION) : undefined}
                lead={<StatusDot variant={LEVEL_DOT[a.level].variant} label={LEVEL_DOT[a.level].label} />}
                title={a.name}
                // detail sudah memuat tingkatnya ("Mati", "Anomali 0,92", "Latensi 120 ms"), jadi label tingkat tidak diulang
                meta={[a.detail, a.building].filter(Boolean).join(' · ')}
                trail={a.action === 'Buka alarm' ? 'Alarm' : undefined}
                href={a.href}
                label={`${a.action} ${a.name}`}
              />
            ))}
          </GroupList>
        </div>
      )}
    </Panel>
  )
}

export default function Overview() {
  return (
    <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Ringkasan' }]}>
      <div {...stylex.props(s.page)}>
        <PageHeader title="Ringkasan kampus" subtitle="Status gedung, lantai, ruangan, dan perangkat jaringan kampus saat ini." />

        {/* L2: tidak ada banner error halaman; setiap kartu menampilkan error dan Coba lagi-nya sendiri lewat DataState */}
        <OverviewKpis />

        <div {...stylex.props(s.split)}>
          {/* Peta kampus = pusat halaman: lebih dulu di DOM dan di layar, di ponsel juga. Tanpa enter: MapPanel memuat
              viewTransitionName netmap-map; animasi masuk akan menyembunyikan target morf peta. */}
          <Suspense fallback={<MapPanelFallback />}>
            <MapPanel />
          </Suspense>
          {/* Dari lg rel kanan menempel saat peta + daftar gedung (lebih tinggi) digulir */}
          <div {...stylex.props(s.side)}>
            <AttentionPanel />
          </div>
        </div>
      </div>
    </Shell>
  )
}
