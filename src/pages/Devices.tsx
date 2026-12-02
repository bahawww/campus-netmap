// Inventaris perangkat (/perangkat): tabel kanonis 12-kolom dengan faset tersinkron URL (status, jenis termasuk Server,
// gedung, port, pencarian, dan urutan kolom). Status live dari useDataStore + useLiveDevices; metrik dari /api/metrics.
import { useMemo } from 'react'
import { AlertTriangle, RotateCcw } from '../icons'
import { useAlarms } from '../alarms'
import DeviceIcon from '../components/DeviceIcon'
import {
  Button,
  DataTable,
  EmptyState,
  ErrorState,
  SearchInput,
  Segmented,
  Select,
  Skeleton,
  StatusBadge,
  TableSkeleton,
  buttonCls,
  type DataColumn,
  type DeviceStatusTone,
  type SortDir,
} from '../components/ui'
import { PageHeader } from '../components/ui/PageHeader'
import { useDataStore } from '../dataStore'
import { Card, Meter } from '../formwork/ui'
import { StatStrip } from '../formwork/StatStrip'
import { countStatus, effStatus, useLiveDevices, type St } from '../live'
import { refreshMetrics, useMetrics } from '../metrics/client'
import { nearlyFull, portUsage, type PortUse } from '../ports'
import { devicePath, onLinkClick, useQueryState } from '../router'
import Shell from '../shell/Shell'
import { cx } from '../ui'
import { num, pct } from '../format'

const TYPE_LABEL: Record<string, string> = {
  router: 'Router',
  switch: 'Switch',
  ap: 'Access point',
  server: 'Server',
}

type StatusFilter = 'all' | St
type TypeFilter = 'all' | 'router' | 'switch' | 'ap' | 'server'
type PortFilter = 'all' | 'full'
type SortKey = 'name' | 'status' | 'latency' | 'loss' | 'score' | 'port'
type SortOrder = 'asc' | 'desc'

const STATUS_VALS = ['all', 'up', 'down', 'none'] as const
const TYPE_VALS = ['all', 'router', 'switch', 'ap', 'server'] as const
const PORT_VALS = ['all', 'full'] as const
const SORT_VALS = ['name', 'status', 'latency', 'loss', 'score', 'port'] as const
const DIR_VALS = ['asc', 'desc'] as const

const STATUS_RANK: Record<DeviceStatusTone, number> = {
  down: 0,
  warning: 1,
  maintenance: 2,
  unknown: 3,
  up: 4,
}

interface DeviceRow {
  id: string
  name: string
  ip: string
  type: string
  building: string
  level: number
  location: string
  st: St
  statusTone: DeviceStatusTone
  latencyMs: number | null | undefined
  lossPct: number | null
  score: number | null
  portUse?: PortUse
}

// Port terpakai/total dari data peta (kabel), tanpa emoji sebagai ikon status
function PortCell({ u, name }: { u?: PortUse; name: string }) {
  if (!u?.total) return <span className="text-(--color-subtle)">-</span>
  return (
    <span className="flex w-20 flex-col gap-1" title={u.over ? 'Kabel lebih banyak dari jumlah port' : undefined}>
      <span className={cx('inline-flex items-center gap-1 tabular-nums text-caption', u.over ? 'text-(--color-error)' : 'text-(--color-fg)')}>
        <span>{u.used}/{u.total}</span>
        {u.over && (
          <>
            <AlertTriangle aria-hidden="true" className="size-4 shrink-0" />
            <span className="sr-only">Kabel melebihi jumlah port</span>
          </>
        )}
      </span>
      <Meter value={u.pct ?? 0} tone={u.over ? 'error' : nearlyFull(u) ? 'warning' : 'neutral'} label={`Port terpakai ${name}`} />
    </span>
  )
}

function SummarySkeleton() {
  return (
    <section aria-label="Memuat ringkasan perangkat" role="status" className="grid grid-cols-2 border-y border-(--color-border) bg-(--color-bg) lg:grid-cols-4">
      {[0, 1, 2, 3].map((i) => (
        <div
          key={i}
          className={cx(
            'flex min-w-0 flex-col gap-2 border-(--color-border) p-4',
            i % 2 === 0 && 'border-r',
            i < 2 && 'max-lg:border-b',
            i === 1 && 'lg:border-r',
            i === 3 && 'lg:border-r-0',
          )}
        >
          <Skeleton className="h-3.5 w-24" />
          <Skeleton className="h-7 w-16" />
          <Skeleton className="h-3.5 w-32" />
        </div>
      ))}
      <span className="sr-only">Memuat ringkasan perangkat…</span>
    </section>
  )
}

export default function Devices() {
  const devs = useMetrics((s) => s.devices)
  const metricsErr = useMetrics((s) => s.error)
  const data = useDataStore((s) => s.data)
  const dataErr = useDataStore((s) => s.error)
  const live = useLiveDevices()
  const maint = useAlarms((s) => s.maint)

  // Semua filter & urutan tersinkron ke URL agar bertahan saat Back/Forward
  const [statusFilter, setStatusFilter] = useQueryState<StatusFilter>('status', 'all', STATUS_VALS)
  const [typeFilter, setTypeFilter] = useQueryState<TypeFilter>('jenis', 'all', TYPE_VALS)
  const [buildingFilter, setBuildingFilter] = useQueryState<string>('gedung', '')
  const [portFilter, setPortFilter] = useQueryState<PortFilter>('port', 'all', PORT_VALS)
  const [q, setQ] = useQueryState<string>('q', '')
  const [sortBy, setSortBy] = useQueryState<SortKey>('urut', 'name', SORT_VALS)
  const [sortDir, setSortDir] = useQueryState<SortOrder>('arah', 'asc', DIR_VALS)

  const where = useMemo(() => {
    const m = new Map<string, string>()
    for (const b of data?.buildings ?? []) for (const f of b.floors) m.set(`${b.id}:${f.level}`, `${b.name.trim()} ${f.name.trim()}`)
    return m
  }, [data])

  const ports = useMemo(
    () => new Map((data?.devices.features ?? []).map((f) => [f.properties.id, portUsage(f.properties, data!.links)])),
    [data],
  )
  const metricsById = useMemo(() => new Map((devs ?? []).map((m) => [m.id, m])), [devs])
  const maintSet = useMemo(() => new Set(maint), [maint])
  const mapDevs = useMemo(() => (data?.devices.features ?? []).map((f) => f.properties), [data])
  const counts = useMemo(() => countStatus(mapDevs, live), [mapDevs, live])

  const all: DeviceRow[] = useMemo(
    () =>
      mapDevs.map((p) => {
        const st = effStatus(p, live)
        const m = metricsById.get(p.id)
        const score = m?.score ?? null
        const inMaint = maintSet.has(p.id)
        const statusTone: DeviceStatusTone = inMaint
          ? 'maintenance'
          : st === 'down'
            ? 'down'
            : score !== null && score >= 0.8
              ? 'warning'
              : st === 'up'
                ? 'up'
                : 'unknown'
        return {
          id: p.id,
          name: p.name,
          ip: p.ip,
          type: p.type,
          building: p.building,
          level: p.level,
          location: where.get(`${p.building}:${p.level}`) ?? '-',
          st,
          statusTone,
          latencyMs: st === 'down' ? null : (m?.latencyMs ?? undefined),
          lossPct: m?.lossPct ?? null,
          score,
          portUse: ports.get(p.id),
        }
      }),
    [mapDevs, live, metricsById, maintSet, where, ports],
  )

  const buildings = useMemo(
    () =>
      (data?.buildings ?? [])
        .map((b) => {
          const c = countStatus(mapDevs.filter((d) => d.building === b.id), live)
          return { id: b.id, name: b.name.trim(), total: c.total, down: c.down }
        })
        .filter((b) => b.total > 0)
        .sort((a, b) => b.down - a.down || a.name.localeCompare(b.name)),
    [data, mapDevs, live],
  )

  const activeBuilding = buildings.some((b) => b.id === buildingFilter) ? buildingFilter : ''

  const rows = useMemo(() => {
    const kw = q.trim().toLowerCase()
    const filtered = all.filter((d) => {
      if (statusFilter !== 'all' && d.st !== statusFilter) return false
      if (typeFilter !== 'all' && d.type !== typeFilter) return false
      if (activeBuilding && d.building !== activeBuilding) return false
      if (portFilter === 'full' && (!d.portUse || !nearlyFull(d.portUse))) return false
      if (kw && !`${d.name} ${d.ip} ${d.id} ${d.location}`.toLowerCase().includes(kw)) return false
      return true
    })

    const mult = sortDir === 'asc' ? 1 : -1
    return [...filtered].sort((a, b) => {
      let cmp = 0
      if (sortBy === 'name') {
        cmp = a.name.localeCompare(b.name)
      } else if (sortBy === 'status') {
        cmp = STATUS_RANK[a.statusTone] - STATUS_RANK[b.statusTone]
      } else if (sortBy === 'latency') {
        const av = a.st === 'down' ? Number.POSITIVE_INFINITY : (a.latencyMs ?? -1)
        const bv = b.st === 'down' ? Number.POSITIVE_INFINITY : (b.latencyMs ?? -1)
        cmp = av - bv
      } else if (sortBy === 'loss') {
        cmp = (a.lossPct ?? -1) - (b.lossPct ?? -1)
      } else if (sortBy === 'score') {
        cmp = (a.score ?? -1) - (b.score ?? -1)
      } else if (sortBy === 'port') {
        cmp = (a.portUse?.pct ?? -1) - (b.portUse?.pct ?? -1)
      }
      return cmp !== 0 ? cmp * mult : a.name.localeCompare(b.name)
    })
  }, [all, statusFilter, typeFilter, activeBuilding, portFilter, q, sortBy, sortDir])

  const warn = all.filter((d) => d.score !== null && d.score >= 0.8).length
  const byType = Object.keys(TYPE_LABEL)
    .map((t) => ({ t, total: all.filter((d) => d.type === t).length }))
    .filter((x) => x.total > 0)

  const hasFilters = statusFilter !== 'all' || typeFilter !== 'all' || !!activeBuilding || portFilter !== 'all' || !!q.trim()

  const resetFilters = () => {
    setStatusFilter('all')
    setTypeFilter('all')
    setBuildingFilter('')
    setPortFilter('all')
    setQ('')
  }

  const onSort = (key: string) => {
    const k = key as SortKey
    if (sortBy === k) {
      setSortDir(sortDir === 'asc' ? 'desc' : 'asc')
    } else {
      setSortBy(k)
      setSortDir(k === 'name' || k === 'status' ? 'asc' : 'desc')
    }
  }

  const columns: DataColumn<DeviceRow>[] = [
    {
      key: 'name',
      header: 'Hostname',
      sortable: true,
      cell: (d) => (
        <span className="flex min-w-0 items-center gap-2">
          <DeviceIcon type={d.type} />
          <a
            href={devicePath(d.id)}
            onClick={(e) => onLinkClick(e)}
            className="truncate font-title text-(--color-fg) hover:text-(--color-accent) hover:underline focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2"
          >
            {d.name}
          </a>
        </span>
      ),
    },
    { key: 'location', header: 'Lokasi', muted: true, cell: (d) => d.location },
    { key: 'ip', header: 'IP', mono: true, muted: true, cell: (d) => d.ip || 'tanpa IP' },
    {
      key: 'status',
      header: 'Status',
      sortable: true,
      cell: (d) => <StatusBadge status={d.statusTone} compact />,
    },
    {
      key: 'latency',
      header: 'Latensi',
      numeric: true,
      sortable: true,
      cell: (d) => (
        <span className={d.st === 'down' ? 'text-(--color-error)' : undefined}>
          {d.st === 'down' ? 'timeout' : d.latencyMs !== undefined && d.latencyMs !== null ? `${d.latencyMs} ms` : '-'}
        </span>
      ),
    },
    {
      key: 'loss',
      header: 'Packet loss',
      numeric: true,
      sortable: true,
      cell: (d) => (d.lossPct === null ? <span className="text-(--color-subtle)">-</span> : `${pct(d.lossPct, 2)}`),
    },
    {
      key: 'score',
      header: 'Skor AI',
      numeric: true,
      sortable: true,
      cell: (d) =>
        d.score !== null ? (
          <span className={d.score >= 0.9 ? 'text-(--color-error)' : d.score >= 0.8 ? 'text-(--color-warning)' : 'text-(--color-muted)'}>
            {num(d.score, 2)}
          </span>
        ) : (
          <span className="text-(--color-subtle)">-</span>
        ),
    },
    {
      key: 'port',
      header: 'Port',
      sortable: true,
      cell: (d) => <PortCell u={d.portUse} name={d.name} />,
    },
    {
      key: 'action',
      header: <span className="sr-only">Aksi</span>,
      align: 'right',
      cell: (d) => (
        <a
          href={devicePath(d.id)}
          onClick={(e) => onLinkClick(e)}
          className={buttonCls({ variant: 'secondary', size: 'sm' })}
          aria-label={`Detail ${d.name}`}
        >
          Detail
        </a>
      ),
    },
  ]

  return (
    <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Perangkat' }]}>
      <div className="mx-auto flex max-w-[1440px] flex-col gap-6">
        <PageHeader
          title="Inventaris perangkat"
          subtitle="Semua perangkat pada peta digital twin: status live, latensi, dan pemakaian port."
          actions={data && (
            <span className="tabular-nums text-caption text-(--color-muted)">
              {rows.length} dari {all.length} perangkat ditampilkan
            </span>
          )}
        />

        {dataErr && (
          <ErrorState
            title="Gagal memuat data perangkat"
            description={dataErr}
            retryLabel="Muat ulang"
            onRetry={() => void useDataStore.getState().load()}
          />
        )}

        {metricsErr && !devs && (
          <ErrorState
            title="Metrik perangkat belum tersedia"
            description={`Latensi dan skor AI gagal dimuat (${metricsErr}). Status ping live tetap tampil.`}
            retryLabel="Coba lagi"
            onRetry={() => void refreshMetrics()}
          />
        )}

        {!data ? (
          <SummarySkeleton />
        ) : (
          <StatStrip
            label="Ringkasan perangkat"
            items={[
              {
                id: 'total',
                label: 'Total perangkat',
                value: String(counts.total),
                note: byType.length ? byType.map((x) => `${x.total} ${TYPE_LABEL[x.t].toLowerCase()}`).join(', ') : 'belum ada perangkat',
              },
              {
                id: 'on',
                label: 'Online',
                value: String(counts.up),
                tone: counts.up > 0 ? 'positive' : 'neutral',
                note: counts.monitored ? `${Math.round((counts.up / counts.monitored) * 100)}% dari yang dipantau` : 'belum ada yang dipantau',
              },
              {
                id: 'warn',
                label: 'Peringatan AI',
                value: String(warn),
                tone: warn > 0 ? 'negative' : 'neutral',
                note: 'skor anomali di atas 0.80',
              },
              {
                id: 'down',
                label: 'Mati',
                value: String(counts.down),
                tone: counts.down > 0 ? 'negative' : 'positive',
                note: counts.down
                  ? (counts.none ? `tidak merespons ping, ${counts.none} tanpa data` : 'tidak merespons ping')
                  : (counts.none ? `${counts.none} tanpa data` : 'semua terpantau merespons'),
              },
            ]}
          />
        )}

        <Card variant="plain"
          title="Daftar perangkat"
          subtitle="Semua perangkat yang tercatat pada peta digital twin"
          meta={
            hasFilters ? (
              <Button
                size="sm"
                variant="ghost"
                icon={<RotateCcw aria-hidden="true" className="size-4 shrink-0" />}
                onClick={resetFilters}
              >
                Reset filter
              </Button>
            ) : undefined
          }
        >
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="max-w-full scroll-fade-x">
                <Segmented<StatusFilter>
                  label="Filter status"
                  value={statusFilter}
                  onChange={setStatusFilter}
                  options={[
                    { value: 'all', label: 'Semua' },
                    { value: 'up', label: 'Online' },
                    { value: 'down', label: 'Down', tone: 'error' },
                    { value: 'none', label: 'Tanpa data' },
                  ]}
                />
              </div>
              <div className="max-w-full scroll-fade-x">
                <Segmented<TypeFilter>
                  label="Filter jenis"
                  value={typeFilter}
                  onChange={setTypeFilter}
                  options={[
                    { value: 'all', label: 'Semua jenis' },
                    { value: 'router', label: 'Router' },
                    { value: 'switch', label: 'Switch' },
                    { value: 'ap', label: 'AP' },
                    { value: 'server', label: 'Server' },
                  ]}
                />
              </div>
              <div className="max-w-full scroll-fade-x">
                <Segmented<PortFilter>
                  label="Filter port"
                  value={portFilter}
                  onChange={setPortFilter}
                  options={[
                    { value: 'all', label: 'Semua port' },
                    { value: 'full', label: 'Hampir penuh' },
                  ]}
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Select
                size="md"
                aria-label="Filter gedung"
                value={activeBuilding}
                onChange={(e) => setBuildingFilter(e.target.value)}
                disabled={!data}
                className="w-full sm:w-56"
              >
                <option value="">Semua gedung</option>
                {buildings.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name} ({b.total}{b.down ? `, ${b.down} mati` : ''})
                  </option>
                ))}
              </Select>

              <SearchInput
                size="md"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                onClear={() => setQ('')}
                placeholder="Cari hostname, IP, atau lokasi"
                aria-label="Cari hostname, IP, atau lokasi"
                className="w-full sm:ml-auto sm:w-64"
              />
            </div>
          </div>

          {!data ? (
            <TableSkeleton rows={6} cols={6} label="Memuat tabel inventaris perangkat" />
          ) : !all.length ? (
            <EmptyState
              title="Belum ada perangkat"
              description="Tambahkan perangkat melalui mode edit pada peta Digital Twin untuk mulai memantau."
              action={
                <a href="/digital-twin" onClick={(e) => onLinkClick(e)} className={buttonCls({ variant: 'secondary', size: 'sm' })}>
                  Buka digital twin
                </a>
              }
            />
          ) : (
            <DataTable
              caption="Tabel inventaris perangkat"
              density="compact"
              minWidth="min-w-[820px]"
              stickyHeader
              columns={columns}
              rows={rows}
              rowKey={(d) => d.id}
              sortBy={sortBy}
              sortDir={sortDir as SortDir}
              onSort={onSort}
              empty={
                <EmptyState
                  compact
                  title="Tidak ada perangkat yang cocok"
                  description="Ubah kombinasi filter status, jenis, gedung, port, atau kata kunci pencarian."
                  actionLabel="Reset semua filter"
                  onAction={resetFilters}
                />
              }
              mobileCard={(d) => (
                <div className="flex flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <DeviceIcon type={d.type} />
                      <a
                        href={devicePath(d.id)}
                        onClick={(e) => onLinkClick(e)}
                        className="truncate text-body font-title text-(--color-fg) hover:underline"
                      >
                        {d.name}
                      </a>
                    </div>
                    <StatusBadge status={d.statusTone} compact />
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-caption text-(--color-muted)">
                    <span className="truncate">{d.location}</span>
                    <span className="font-mono">{d.ip || 'tanpa IP'}</span>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-(--color-border) pt-2 text-caption tabular-nums">
                    <div className="flex items-center gap-3">
                      <span className={d.st === 'down' ? 'text-(--color-error)' : 'text-(--color-fg)'}>
                        {d.st === 'down' ? 'timeout' : d.latencyMs !== undefined && d.latencyMs !== null ? `${d.latencyMs} ms` : '-'}
                      </span>
                      {d.portUse?.total ? (
                        <span className={d.portUse.over ? 'text-(--color-error)' : 'text-(--color-muted)'}>
                          {d.portUse.used}/{d.portUse.total} port
                        </span>
                      ) : null}
                      {d.score !== null ? (
                        <span className={d.score >= 0.9 ? 'text-(--color-error)' : d.score >= 0.8 ? 'text-(--color-warning)' : 'text-(--color-muted)'}>
                          AI {num(d.score, 2)}
                        </span>
                      ) : null}
                    </div>
                    <a
                      href={devicePath(d.id)}
                      onClick={(e) => onLinkClick(e)}
                      className={buttonCls({ variant: 'secondary', size: 'sm' })}
                      aria-label={`Detail ${d.name}`}
                    >
                      Detail
                    </a>
                  </div>
                </div>
              )}
            />
          )}
        </Card>
      </div>
    </Shell>
  )
}
