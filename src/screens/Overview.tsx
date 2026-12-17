// Ringkasan kampus (/): empat ubin KPI (normal, mati, peringatan, isi twin), lalu peta kampus besar (gedung berwarna status
// terburuk, klik = buka gedung di digital twin) dengan rel kanan "Perlu perhatian" berupa daftar berkelompok.
// Grafik trafik dan tekanan infrastruktur (gaya NOC) ada di Pemantauan (screens/NetworkPressure.tsx).
import { Suspense, lazy, useMemo, useState } from 'react'
import { ArrowRight } from '../icons'
import { useAlarms } from '../alarms'
import { DataState } from '../components/DataState'
import { CardListSkeleton } from '../components/Skeletons'
import { retryData, useDataStore } from '../dataStore'
import { enterDelay } from '../formwork/styles'
import { onlinePct, statusSentence, type Level } from '../overview'
import { useOverview } from '../overviewHooks'
import Shell from '../shell/Shell'
import { PageHeader } from '../components/PageHeader'
import { Panel, RouterLink } from '../components/Panel'
import { num, pct, NONE } from '../format'
import { EmptyFigure } from '../components/EmptyFigure'
import { GroupList, GroupRow, KpiTiles, DASH_CARD, type Kpi } from './dashUi'
import { cn } from '../ui/cn'
import { Button, EmptyState, Skeleton, StatusDot } from '../ui'

// MapPanel (maplibre) dimuat terpisah dari chunk ringkasan; kerangka ini memakai tinggi yang sama supaya kartu tidak melompat
const MapPanel = lazy(() => import('./MapPanel'))
// Dari lg: peta fleksibel + rel kanan selebar 24rem (dulu grid minmax(0,1fr) minmax(0,24rem)); rel kanan kalah lebih dulu bila sempit
const MAP_COL = 'lg:min-w-0 lg:flex-1'
// Kaki kartu memotong ::after area sentuh: di ponsel tombol kompak diberi tinggi 44 sungguhan
const FOOT_BTN = 'max-lg:min-h-11'
function MapPanelFallback() {
  return (
    <Panel title="Peta kampus" subtitle="Warna gedung mengikuti perangkat terburuknya. Klik gedung untuk membukanya di digital twin." className={cn(DASH_CARD, MAP_COL)}>
      <div role="status" aria-label="Memuat peta kampus" className="h-90 sm:h-115 lg:h-140">
        <Skeleton width="100%" height="100%" radius={3} />
        <span className="sr-only">Memuat peta kampus…</span>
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
const arrow = <ArrowRight aria-hidden="true" className="w-4 h-4 shrink-0" />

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
export function AttentionPanel({ className }: { className?: string }) {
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
          className={FOOT_BTN}
          aria-expanded={expanded}
          aria-controls="perlu-perhatian-list"
          onClick={() => setExpanded((x) => !x)}
        />
      )}
      {/* Langsung anak footer Panel supaya tombol ghost pertama ditarik ke tepi isi (nm-panel-foot); yang kedua rata kanan */}
      {alarmsOk !== false && <Button label="Semua alarm" variant="ghost" size="sm" href="/alarm" as={RouterLink} endContent={arrow} className={cn(FOOT_BTN, more > 0 && 'sm:ms-auto')} />}
    </>
  ) : undefined

  return (
    <Panel className={cn(DASH_CARD, className)} title="Perlu perhatian" subtitle={sentence} footer={footer}>
      {!c ? (
        <DataState
          label="status jaringan"
          loading
          error={dataErr}
          onRetry={retryData}
          skeleton={
            <div role="status" aria-label="Memuat status jaringan" className="flex flex-col gap-3">
              {[0, 1, 2, 3].map((i) => <Skeleton key={i} width="100%" height={44} radius={2} />)}
              <span className="sr-only">Memuat status jaringan…</span>
            </div>
          }
        />
      ) : !attention.length ? (
        <EmptyState icon={<EmptyFigure name="Hub" label="Hub: semua perangkat normal" />} isCompact title="Semua perangkat normal" description="Tidak ada perangkat mati, beranomali, atau berlatensi di atas target." />
      ) : (
        <div className="fade-in">
          <GroupList id="perlu-perhatian-list" label="Perlu perhatian">
            {shown.map((a, i) => (
              <GroupRow
                key={a.id}
                first={i === 0}
                className={i >= MAX_ATTENTION ? 'enter' : undefined}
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
      <div className="mx-auto flex max-w-360 flex-col gap-4 sm:gap-6">
        <PageHeader title="Ringkasan kampus" subtitle="Status gedung, lantai, ruangan, dan perangkat jaringan kampus saat ini." />

        {/* L2: tidak ada banner error halaman; setiap kartu menampilkan error dan Coba lagi-nya sendiri lewat DataState */}
        <OverviewKpis />

        <div className="grid grid-cols-1 items-start gap-3 sm:gap-6 lg:flex">
          {/* Peta kampus = pusat halaman: lebih dulu di DOM dan di layar, di ponsel juga. Tanpa enter: MapPanel memuat
              viewTransitionName netmap-map; animasi masuk akan menyembunyikan target morf peta. */}
          <Suspense fallback={<MapPanelFallback />}>
            <MapPanel className={MAP_COL} />
          </Suspense>
          {/* Dari lg rel kanan menempel saat peta + daftar gedung (lebih tinggi) digulir */}
          <div className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-4 lg:w-96">
            <AttentionPanel />
          </div>
        </div>
      </div>
    </Shell>
  )
}
