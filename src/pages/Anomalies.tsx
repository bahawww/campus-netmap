// Anomali AI: tren 7 hari, antrean anomali aktif, dan riwayat deteksi dengan filter keparahan/status tersinkron ke URL.
import { useMemo, useState } from 'react'
import { refreshMetrics, useMetrics, useMetricsGet } from '../metrics/client'
import type { AnomalyHistory, AnomalyRecord } from '../metrics/types'
import { devicePath, onLinkClick, useQueryState } from '../router'
import Shell from '../shell/Shell'
import { StackedBars } from '../formwork/BarChart'
import { Card, StatStrip } from '../formwork/ui'
import { cx } from '../components/ui/cx'
import {
  Badge,
  DataTable,
  EmptyState,
  ErrorState,
  SearchInput,
  Segmented,
  Skeleton,
  StatusBadge,
  TableSkeleton,
  type DataColumn,
  type DeviceStatusTone,
  type SortDir,
} from '../components/ui'

type SevFilter = 'semua' | 'critical' | 'warning'
type StateFilter = 'semua' | 'aktif' | 'ditangani' | 'ditutup'

const SEV_FILTERS: readonly SevFilter[] = ['semua', 'critical', 'warning']
const STATE_FILTERS: readonly StateFilter[] = ['semua', 'aktif', 'ditangani', 'ditutup']

const when = (t: number) =>
  new Intl.DateTimeFormat('id-ID', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).format(t)

const dur = (m: number) => (m < 60 ? `${m} mnt` : `${Math.floor(m / 60)} j ${m % 60} mnt`)

function anomalyStatusBadge(x: AnomalyRecord): { status: DeviceStatusTone; label: string } {
  if (x.state === 'aktif') return { status: x.severity === 'critical' ? 'down' : 'warning', label: 'Aktif' }
  if (x.state === 'ditangani') return { status: 'maintenance', label: 'Ditangani' }
  return { status: 'up', label: 'Ditutup' }
}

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

  const toggleSort = (key: string) => {
    if (sortBy === key) {
      setSortDir((d) => (d === 'desc' ? 'asc' : d === 'asc' ? null : 'desc'))
    } else {
      setSortBy(key)
      setSortDir('desc')
    }
  }

  const resetFilters = () => {
    setSev('semua')
    setStateFilter('semua')
    setQ('')
  }

  const columns: DataColumn<AnomalyRecord>[] = [
    {
      key: 'waktu',
      header: 'Waktu',
      sortable: true,
      muted: true,
      cell: (x) => <time dateTime={new Date(x.t).toISOString()} className="text-caption whitespace-nowrap font-mono tabular-nums">{when(x.t)}</time>,
    },
    {
      key: 'perangkat',
      header: 'Perangkat',
      cell: (x) => (
        <a href={devicePath(x.device)} onClick={(e) => onLinkClick(e)} className="font-title text-(--color-fg) hover:underline">
          {x.deviceName}
        </a>
      ),
    },
    {
      key: 'jenis',
      header: 'Jenis anomali',
      cell: (x) => x.title,
    },
    {
      key: 'keparahan',
      header: 'Keparahan',
      cell: (x) => (
        <Badge tone={x.severity === 'critical' ? 'error' : 'warning'} size="sm">
          {x.severity === 'critical' ? 'Kritis' : 'Peringatan'}
        </Badge>
      ),
    },
    {
      key: 'skor',
      header: 'Skor',
      numeric: true,
      sortable: true,
      cell: (x) => (
        <span className={cx('font-title', x.severity === 'critical' ? 'text-(--color-error)' : 'text-(--color-warning)')}>
          {x.score.toFixed(2)}
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      cell: (x) => {
        const st = anomalyStatusBadge(x)
        return <StatusBadge status={st.status} label={st.label} compact />
      },
    },
    {
      key: 'handler',
      header: 'Penanganan',
      muted: true,
      cell: (x) => x.handler ?? 'Menunggu',
    },
    {
      key: 'durasi',
      header: 'Durasi',
      numeric: true,
      sortable: true,
      cell: (x) => dur(x.durationMin),
    },
  ]

  return (
    <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Anomali AI' }]}>
      <div className="mx-auto flex max-w-[1440px] flex-col gap-4">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-page font-title text-(--color-fg)">Anomali AI</h1>
            <p className="text-body text-(--color-muted)">
              Deteksi perilaku menyimpang per perangkat berbasis model isolation forest (ambang skor 0.80).
            </p>
          </div>
          {h && (
            <span className="text-caption tabular-nums text-(--color-muted)">
              {active.length} aktif, {items.length} kejadian dalam 7 hari
            </span>
          )}
        </div>

        {metricsError && !h ? (
          <ErrorState
            title="Gagal memuat riwayat anomali"
            description={metricsError}
            retryLabel="Coba lagi"
            onRetry={() => void refreshMetrics()}
          />
        ) : (
        <>
        {!h ? (
          <div className="grid grid-cols-2 gap-3 border-y border-(--color-border) py-4 lg:grid-cols-4" aria-busy="true" aria-label="Memuat ringkasan anomali">
            <Skeleton className="h-16" />
            <Skeleton className="h-16" />
            <Skeleton className="h-16" />
            <Skeleton className="h-16" />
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
                value: `${h.falsePositivePct}%`,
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
                <span className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className="inline-block size-2 rounded-[2px] bg-(--color-error)" />
                  Kritis (0.90+)
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className="inline-block size-2 rounded-[2px] bg-(--color-warning)" />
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
              <Skeleton className="h-[220px] w-full" />
            )}
          </Card>

          <Card variant="plain"
            className="lg:col-span-4"
            title="Sedang aktif"
            meta={h ? <span className="tabular-nums">{active.length} aktif</span> : undefined}
          >
            {!h ? (
              <div className="flex flex-col gap-2">
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
                <Skeleton className="h-12 w-full" />
              </div>
            ) : active.length > 0 ? (
              <ul className="flex flex-col">
                {active.map((a) => (
                  <li key={a.id} className="border-b border-(--color-border) last:border-b-0">
                    <a
                      href={devicePath(a.device)}
                      onClick={(e) => onLinkClick(e)}
                      className="flex items-start gap-3 rounded-chip py-2.5 transition-colors duration-(--motion-dur-fast) hover:bg-(--color-surface-2)/60"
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
                            'text-body font-figure font-mono tabular-nums',
                            a.severity === 'critical' ? 'text-(--color-error)' : 'text-(--color-warning)',
                          )}
                        >
                          {a.score.toFixed(2)}
                        </span>
                        <Badge tone={a.severity === 'critical' ? 'error' : 'warning'} size="sm">
                          {a.severity === 'critical' ? 'Kritis' : 'Peringatan'}
                        </Badge>
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            ) : (
              <EmptyState
                compact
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
            <div className="flex flex-wrap items-center gap-2.5">
              <Segmented
                label="Filter keparahan"
                value={sev}
                onChange={setSev}
                className="max-w-full scroll-fade-x"
                options={[
                  { value: 'semua', label: 'Semua keparahan' },
                  { value: 'critical', label: 'Kritis', tone: 'error' },
                  { value: 'warning', label: 'Peringatan' },
                ]}
              />
              <Segmented
                label="Filter status anomali"
                value={stateFilter}
                onChange={setStateFilter}
                className="max-w-full scroll-fade-x"
                options={[
                  { value: 'semua', label: 'Semua status' },
                  { value: 'aktif', label: 'Aktif', tone: 'error' },
                  { value: 'ditangani', label: 'Ditangani', tone: 'accent' },
                  { value: 'ditutup', label: 'Ditutup', tone: 'success' },
                ]}
              />
              <SearchInput
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onClear={() => setQ('')}
                placeholder="Cari perangkat atau anomali"
                aria-label="Cari riwayat anomali"
                className="ml-auto w-64 max-sm:ml-0 max-sm:w-full"
              />
            </div>

            {!h ? (
              <TableSkeleton rows={5} cols={7} label="Memuat riwayat anomali…" />
            ) : (
              <DataTable
                caption="Tabel riwayat anomali"
                columns={columns}
                rows={filtered}
                rowKey={(x) => x.id}
                density="compact"
                sortBy={sortBy}
                sortDir={sortDir}
                onSort={toggleSort}
                rowTone={(x) => (x.state === 'aktif' && x.severity === 'critical' ? 'error' : undefined)}
                empty={
                  items.length > 0 ? (
                    <EmptyState
                      compact
                      title="Tidak ada anomali yang cocok"
                      description="Coba ubah filter keparahan, status, atau kata kunci pencarian."
                      actionLabel="Reset filter"
                      onAction={resetFilters}
                    />
                  ) : (
                    <EmptyState
                      compact
                      title="Belum ada riwayat anomali"
                      description="Deteksi anomali dalam 7 hari terakhir akan muncul di sini."
                    />
                  )
                }
                mobileCard={(x) => {
                  const st = anomalyStatusBadge(x)
                  return (
                    <div className="flex flex-col gap-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 flex-1">
                          <a href={devicePath(x.device)} onClick={(e) => onLinkClick(e)} className="block truncate text-body font-title text-(--color-fg) hover:underline">
                            {x.deviceName}
                          </a>
                          <div className="truncate text-caption text-(--color-muted)">{x.title}</div>
                        </div>
                        <span
                          className={cx(
                            'shrink-0 text-body font-figure font-mono tabular-nums',
                            x.severity === 'critical' ? 'text-(--color-error)' : 'text-(--color-warning)',
                          )}
                        >
                          {x.score.toFixed(2)}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusBadge status={st.status} label={st.label} compact />
                          <Badge tone={x.severity === 'critical' ? 'error' : 'warning'} size="sm">
                            {x.severity === 'critical' ? 'Kritis' : 'Peringatan'}
                          </Badge>
                        </div>
                        <span className="text-caption font-mono tabular-nums text-(--color-muted)">
                          {when(x.t)} ({dur(x.durationMin)})
                        </span>
                      </div>
                    </div>
                  )
                }}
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
