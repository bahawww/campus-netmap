// Anomali AI: tren 7 hari, antrean anomali aktif, dan riwayat deteksi dengan filter keparahan/status tersinkron ke URL.
import { useMemo, useState } from 'react'
import { refreshMetrics, useMetrics, useMetricsGet } from '../metrics/client'
import type { AnomalyHistory, AnomalyRecord } from '../metrics/types'
import { devicePath, onLinkClick, useQueryState } from '../router'
import Shell from '../shell/Shell'
import { StackedBars } from '../formwork/BarChart'
import { Card } from '../formwork/ui'
import { StatStrip } from '../formwork/StatStrip'
import { cx } from '../components/ui/cx'
import { PageHeader } from '../components/ui/PageHeader'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { TableSkeleton } from '../components/Skeletons'
import { num, pct, dateTime } from '../format'
import { anomalyStateLabel, sevDot, sevLabel } from '../alarmView'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Table, useTableSortable } from '@astryxdesign/core/Table'
import { TextInput } from '@astryxdesign/core/TextInput'

type SevFilter = 'semua' | 'critical' | 'warning'
type StateFilter = 'semua' | 'aktif' | 'ditangani' | 'ditutup'
type SortDir = 'asc' | 'desc' | null
// Baris Table butuh tipe dengan index signature; salinan objek memenuhinya
type Row = AnomalyRecord & Record<string, unknown>

const SEV_FILTERS: readonly SevFilter[] = ['semua', 'critical', 'warning']
const STATE_FILTERS: readonly StateFilter[] = ['semua', 'aktif', 'ditangani', 'ditutup']

const when = (t: number) =>
  dateTime(t, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false })

const dur = (m: number) => (m < 60 ? `${m} mnt` : `${Math.floor(m / 60)} j ${m % 60} mnt`)

// Titik merah hanya untuk anomali kritis yang masih aktif; yang sudah ditangani atau ditutup tenang (S5)
const stateDot = (x: AnomalyRecord) => (x.state === 'aktif' ? sevDot(x.severity) : 'neutral')

export default function Anomalies() {
  const h = useMetricsGet<AnomalyHistory>('anomalies/history')
  const metricsError = useMetrics((s) => s.error)

  const [sev, setSev] = useQueryState<SevFilter>('sev', 'semua', SEV_FILTERS)
  const [stateFilter, setStateFilter] = useQueryState<StateFilter>('status', 'semua', STATE_FILTERS)
  const [q, setQ] = useQueryState<string>('q', '')
  const [sortBy, setSortBy] = useState<string>('waktu')
  const [sortDir, setSortDir] = useState<SortDir>('desc')

  const items = useMemo(() => h?.items ?? [], [h?.items])
  const active = useMemo(() => items.filter((x) => x.state === 'aktif'), [items])
  const activeCrit = useMemo(() => active.filter((a) => a.severity === 'critical').length, [active])
  const week = useMemo(() => (h ? h.days.reduce((s, d) => s + d.critical + d.warning, 0) : 0), [h])
  const crit = useMemo(() => (h ? h.days.reduce((s, d) => s + d.critical, 0) : 0), [h])

  const filtered = useMemo(() => {
    const ql = q.trim().toLowerCase()
    const list = items.filter((x) => {
      if (sev !== 'semua' && x.severity !== sev) return false
      if (stateFilter !== 'semua' && x.state !== stateFilter) return false
      if (ql && !`${x.deviceName} ${x.device} ${x.title} ${x.handler ?? ''}`.toLowerCase().includes(ql)) return false
      return true
    })
    if (!sortDir) return list
    const mul = sortDir === 'asc' ? 1 : -1
    return [...list].sort((a, b) => {
      if (sortBy === 'skor') return (a.score - b.score) * mul
      if (sortBy === 'durasi') return (a.durationMin - b.durationMin) * mul
      return (a.t - b.t) * mul
    })
  }, [items, sev, stateFilter, q, sortBy, sortDir])

  // Urutan tetap state lokal; plugin hanya menampilkan indikator arah dan melapor klik header
  const sortPlugin = useTableSortable<Row>({
    sort: sortDir ? [{ sortKey: sortBy, direction: sortDir === 'asc' ? 'ascending' : 'descending' }] : [],
    onSortChange: (next) => {
      const s = next[0]
      if (!s) return setSortDir(null)
      setSortBy(s.sortKey)
      setSortDir(s.direction === 'ascending' ? 'asc' : 'desc')
    },
  })

  const resetFilters = () => {
    setSev('semua')
    setStateFilter('semua')
    setQ('')
  }

  const rows = useMemo(() => filtered.map((x) => ({ ...x })), [filtered])
  const columns = [
    {
      key: 'waktu',
      header: 'Waktu',
      sortable: true,
      renderCell: (x: AnomalyRecord) => <time dateTime={new Date(x.t).toISOString()} className="text-caption whitespace-nowrap tabular-nums text-(--color-muted)">{when(x.t)}</time>,
    },
    {
      key: 'perangkat',
      header: 'Perangkat',
      renderCell: (x: AnomalyRecord) => (
        <a href={devicePath(x.device)} onClick={(e) => onLinkClick(e)} className="font-title text-(--color-fg) hover:underline">
          {x.deviceName}
        </a>
      ),
    },
    {
      key: 'jenis',
      header: 'Jenis anomali',
      renderCell: (x: AnomalyRecord) => x.title,
    },
    {
      key: 'keparahan',
      header: 'Keparahan',
      renderCell: (x: AnomalyRecord) => (
        <span className="inline-flex items-center gap-2 text-caption text-(--color-fg)">
          <StatusDot variant={sevDot(x.severity)} label={sevLabel(x.severity)} />
          {sevLabel(x.severity)}
        </span>
      ),
    },
    {
      key: 'skor',
      header: 'Skor',
      sortable: true,
      renderCell: (x: AnomalyRecord) => (
        <span className={cx('tabular-nums', x.severity === 'critical' ? 'text-(--color-error)' : 'text-(--color-warning)')}>
          {num(x.score, 2)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      renderCell: (x: AnomalyRecord) => (
        <span className="inline-flex items-center gap-2 text-caption text-(--color-fg)">
          <StatusDot variant={stateDot(x)} label={anomalyStateLabel(x.state)} />
          {anomalyStateLabel(x.state)}
        </span>
      ),
    },
    {
      key: 'handler',
      header: 'Penanganan',
      renderCell: (x: AnomalyRecord) => <span className="text-(--color-muted)">{x.handler ?? 'Menunggu'}</span>,
    },
    {
      key: 'durasi',
      header: 'Durasi',
      sortable: true,
      renderCell: (x: AnomalyRecord) => <span className="tabular-nums">{dur(x.durationMin)}</span>,
    },
  ]

  return (
    <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Anomali AI' }]}>
      <div className="mx-auto flex max-w-[1440px] flex-col gap-6">
        <PageHeader
          title="Anomali AI"
          subtitle="Deteksi perilaku menyimpang per perangkat berbasis model isolation forest (ambang skor 0.80)."
          actions={h && (
            <span className="text-caption tabular-nums text-(--color-muted)">
              {active.length} aktif, {items.length} kejadian dalam 7 hari
            </span>
          )}
        />

        {metricsError && !h ? (
          <Banner
            status="error"
            title="Gagal memuat riwayat anomali"
            description={metricsError}
            endContent={<Button label="Coba lagi" variant="secondary" onClick={() => void refreshMetrics()} />}
          />
        ) : (
        <>
        {!h ? (
          <div className="grid grid-cols-2 gap-3 border-y border-(--color-border) py-4 lg:grid-cols-4" aria-busy="true" aria-label="Memuat ringkasan anomali">
            <Skeleton height={64} />
            <Skeleton height={64} />
            <Skeleton height={64} />
            <Skeleton height={64} />
          </div>
        ) : (
          <StatStrip
            label="Ringkasan anomali"
            items={[
              {
                id: 'act',
                label: 'Anomali aktif',
                value: String(active.length),
                note: active.length ? `${activeCrit} kritis, ambang 0.80` : 'tidak ada di atas ambang 0.80',
              },
              {
                id: 'week',
                label: 'Terdeteksi 7 hari',
                value: String(week),
                note: `${crit} kritis, ${week - crit} peringatan`,
              },
              {
                id: 'mttr',
                label: 'Rata-rata penanganan',
                value: dur(h.mttrMin),
                note: 'dari terdeteksi sampai ditutup',
              },
              {
                id: 'fp',
                label: 'Positif palsu',
                value: pct(h.falsePositivePct, 0),
                note: 'ditandai admin bukan masalah',
              },
            ]}
          />
        )}

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <Card variant="plain"
            className="lg:col-span-8"
            title="Anomali per hari"
            subtitle="7 hari terakhir berdasarkan tingkat keparahan"
            meta={
              <div className="flex items-center gap-3 text-caption text-(--color-muted)">
                <span className="inline-flex items-center gap-2">
                  <span aria-hidden="true" className="inline-block size-2 rounded-none bg-(--color-chart-critical)" />
                  Kritis (0.90+)
                </span>
                <span className="inline-flex items-center gap-2">
                  <span aria-hidden="true" className="inline-block size-2 rounded-none bg-(--color-chart-warning)" />
                  Peringatan
                </span>
              </div>
            }
            footer={
              <>
                <span>Sumbu Y mulai dari 0</span>
                <span>Model: isolation forest per perangkat</span>
              </>
            }
          >
            {h ? (
              <StackedBars
                title="Anomali per hari"
                labels={h.days.map((d) => d.label)}
                a={h.days.map((d) => d.critical)}
                b={h.days.map((d) => d.warning)}
                aName="kritis"
                bName="peringatan"
                height={220}
              />
            ) : (
              <Skeleton width="100%" height={220} />
            )}
          </Card>

          <Card variant="plain"
            className="lg:col-span-4"
            title="Sedang aktif"
            meta={h ? <span className="tabular-nums">{active.length} aktif</span> : undefined}
          >
            {!h ? (
              <div className="flex flex-col gap-2">
                <Skeleton width="100%" height={48} />
                <Skeleton width="100%" height={48} />
                <Skeleton width="100%" height={48} />
              </div>
            ) : active.length > 0 ? (
              <ul className="flex flex-col">
                {active.map((a) => (
                  <li key={a.id} className="border-b border-(--color-border) last:border-b-0">
                    <a
                      href={devicePath(a.device)}
                      onClick={(e) => onLinkClick(e)}
                      className="flex items-start gap-3 rounded-ctl py-3 transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) hover:bg-(--color-surface-2)/60"
                    >
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="truncate text-body font-title text-(--color-fg)">{a.title}</span>
                        <span className="truncate text-caption text-(--color-muted)">
                          {a.deviceName}, {dur(a.durationMin)} berjalan
                        </span>
                      </span>
                      <span className="flex shrink-0 flex-col items-end gap-0.5">
                        <span
                          className={cx(
                            'text-body font-figure tabular-nums',
                            a.severity === 'critical' ? 'text-(--color-error)' : 'text-(--color-warning)',
                          )}
                        >
                          {num(a.score, 2)}
                        </span>
                        <span className="inline-flex items-center gap-2 text-caption text-(--color-muted)">
                          <StatusDot variant={sevDot(a.severity)} label={sevLabel(a.severity)} />
                          {sevLabel(a.severity)}
                        </span>
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                isCompact
                title="Tidak ada anomali aktif"
                description="Semua perangkat berada di bawah ambang skor anomali 0.80."
              />
            )}
          </Card>

          <Card variant="plain"
            className="lg:col-span-12"
            title="Riwayat anomali"
            subtitle="Semua deteksi 7 hari terakhir dan status penanganannya"
            meta={h ? <span className="tabular-nums">{filtered.length} dari {items.length} kejadian</span> : undefined}
          >
            <div className="flex flex-wrap items-center gap-3">
              <SegmentedControl label="Filter keparahan" value={sev} onChange={(v) => setSev(v as SevFilter)} size="sm" className="max-w-full scroll-fade-x">
                <SegmentedControlItem value="semua" label="Semua keparahan" />
                <SegmentedControlItem value="critical" label="Kritis" />
                <SegmentedControlItem value="warning" label="Peringatan" />
              </SegmentedControl>
              <SegmentedControl label="Filter status anomali" value={stateFilter} onChange={(v) => setStateFilter(v as StateFilter)} size="sm" className="max-w-full scroll-fade-x">
                <SegmentedControlItem value="semua" label="Semua status" />
                <SegmentedControlItem value="aktif" label="Aktif" />
                <SegmentedControlItem value="ditangani" label="Ditangani" />
                <SegmentedControlItem value="ditutup" label="Ditutup" />
              </SegmentedControl>
              <TextInput
                type="search"
                label="Cari riwayat anomali"
                isLabelHidden
                size="sm"
                startIcon="search"
                hasClear
                value={q}
                onChange={(v) => setQ(v)}
                placeholder="Cari perangkat atau anomali"
                containerClassName="ml-auto w-64 max-sm:ml-0 max-sm:w-full"
              />
            </div>

            {!h ? (
              <TableSkeleton rows={5} cols={7} label="Memuat riwayat anomali…" />
            ) : (
              <Table
                data={rows}
                columns={columns}
                idKey={(x) => x.id}
                density="compact"
                plugins={{ sort: sortPlugin }}
                emptyState={
                  items.length > 0 ? (
                    <EmptyState
                      isCompact
                      title="Tidak ada anomali yang cocok"
                      description="Coba ubah filter keparahan, status, atau kata kunci pencarian."
                      actions={<Button label="Reset filter" variant="secondary" onClick={resetFilters} />}
                    />
                  ) : (
                    <EmptyState
                      isCompact
                      title="Belum ada riwayat anomali"
                      description="Deteksi anomali dalam 7 hari terakhir akan muncul di sini."
                    />
                  )
                }
              />
            )}
          </Card>
        </div>
        </>
        )}
      </div>
    </Shell>
  )
}
