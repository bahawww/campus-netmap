// Ringkasan kampus (/): digital twin di tengah. Peta kampus besar (gedung berwarna status terburuk, klik = buka gedung di
// digital twin), lalu kolom kanan ramping: isi twin (gedung, lantai, ruangan, perangkat) dan antrean "Perlu perhatian".
// Grafik trafik dan tekanan infrastruktur (gaya NOC) ada di Pemantauan (pages/NetworkPressure.tsx).
import { Suspense, lazy, useMemo, useState } from 'react'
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
import { enterCls, enterDelay } from '../formwork/styles'
import { statusSentence, type Level } from '../overview'
import { useOverview } from '../overviewHooks'
import { ListRow, Meta, Ticker } from '../components/Row'
import Shell from '../shell/Shell'
import { cx } from '../ui'
import { PageHeader } from '../components/PageHeader'
import { Panel, RouterLink } from '../components/Panel'
import { num } from '../format'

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
      <div role="status" aria-label="Memuat peta kampus" className="h-[360px] sm:h-[460px] lg:h-[560px]">
        <Skeleton width="100%" height="100%" radius={2} />
        <span className="sr-only">Memuat peta kampus…</span>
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
const arrow = <ArrowRight aria-hidden="true" className="size-4 shrink-0" />

// Isi digital twin: empat angka inventaris dari denah (bukan telemetri), tiap angka dengan ikon jenisnya
export function TwinContentsPanel({ className }: { className?: string }) {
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
            <div role="status" aria-label="Memuat isi digital twin" className="grid grid-cols-2 gap-3">
              {[0, 1, 2, 3].map((i) => <Skeleton key={i} width="100%" height={52} radius={2} />)}
              <span className="sr-only">Memuat isi digital twin…</span>
            </div>
          }
        />
      ) : (
        <dl className="fade-in grid grid-cols-2 gap-x-4 gap-y-3">
          {items.map(({ label, value, Icon }) => (
            // dt/dd harus anak langsung div di dalam dl (axe dlitem): ikon ikut di dalam dt
            <div key={label} className="flex min-w-0 flex-col gap-1">
              <dt className="flex min-w-0 items-center gap-1.5 text-caption text-(--color-muted)">
                <Icon aria-hidden="true" className="size-4 shrink-0" />
                <span className="truncate">{label}</span>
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
export function AttentionPanel({ className }: { className?: string }) {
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
            <div role="status" aria-label="Memuat status jaringan" className="flex flex-col gap-3">
              <Skeleton width={200} height={20} radius={2} />
              <Skeleton width="100%" height={120} radius={2} />
              <span className="sr-only">Memuat status jaringan…</span>
            </div>
          }
        />
      ) : (
        <div className="fade-in flex flex-col gap-3">
          <div aria-live="polite" className="flex items-center gap-2">
            <StatusDot variant={c.down > 0 ? 'error' : attention.length ? 'warning' : 'success'} label={sentence} />
            <Text type="body" weight="semibold" hasTabularNumbers>{sentence}</Text>
          </div>
          {!attention.length ? (
            <EmptyState isCompact title="Semua perangkat normal" description="Tidak ada perangkat mati, beranomali, atau berlatensi di atas target." />
          ) : (
            <>
              <ol id="perlu-perhatian-list" aria-label="Perlu perhatian" className="flex flex-col divide-rule rule-t">
                {shown.map((a, i) => (
                  <ListRow
                    key={a.id}
                    as="li"
                    className={cx('py-2.5', i >= MAX_ATTENTION && enterCls)}
                    style={i >= MAX_ATTENTION ? enterDelay(i - MAX_ATTENTION) : undefined}
                    lead={<StatusDot variant={LEVEL_DOT[a.level].variant} label={LEVEL_DOT[a.level].label} />}
                    title={a.name}
                    emphasis
                    meta={
                      // detail sudah memuat tingkatnya ("Mati", "Anomali 0,92", "Latensi 120 ms"), jadi label tingkat tidak diulang
                      <Meta className="tabular-nums" items={[a.detail, a.building]} />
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
        </div>
      )}
    </Panel>
  )
}

export default function Overview() {
  return (
    <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Ringkasan' }]}>
      <div className="mx-auto flex max-w-[1440px] flex-col gap-6">
        <PageHeader
          title="Ringkasan kampus"
          subtitle="Digital twin gedung, lantai, ruangan, dan perangkat jaringan. Pilih gedung di peta untuk membukanya."
        />

        {/* L2: tidak ada banner error halaman; setiap kartu menampilkan error dan Coba lagi-nya sendiri lewat DataState */}

        <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
          {/* Peta kampus = pusat halaman: lebih dulu di DOM dan di layar, di ponsel juga. Tanpa enter: MapPanel memuat
              viewTransitionName netmap-map; animasi masuk akan menyembunyikan target morf peta. */}
          <Suspense fallback={<MapPanelFallback />}>
            <MapPanel />
          </Suspense>
          {/* Dari lg kolom kanan menempel saat peta + daftar gedung (lebih tinggi) digulir */}
          <div className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-4">
            <AttentionPanel />
            <TwinContentsPanel className={cx(enterCls, '[--i:2]')} />
          </div>
        </div>
      </div>
    </Shell>
  )
}
