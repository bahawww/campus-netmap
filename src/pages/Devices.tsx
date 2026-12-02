// Inventaris perangkat (/perangkat, /perangkat/:id): panel terbelah. Kiri daftar dengan faset tersinkron URL (status, jenis
// termasuk Server, gedung, port, pencarian, urutan), kanan detail perangkat terpilih (DeviceDetail). Status live dari
// useDataStore + useLiveDevices; metrik dari /api/metrics.
import { Suspense, lazy, useId, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowUp, RotateCcw, Server } from '../icons'
import { useAlarms } from '../alarms'
import DeviceIcon from '../components/DeviceIcon'
import {
  Button,
  Checkbox,
  EmptyState,
  ErrorState,
  IconButton,
  ListSkeleton,
  PanelSkeleton,
  SearchInput,
  Segmented,
  Select,
  SplitOption,
  SplitPane,
  StatusBadge,
  buttonCls,
  type DeviceStatusTone,
} from '../components/ui'
import { cx } from '../components/ui/cx'
import { useDataStore } from '../dataStore'
import { countStatus, effStatus, useLiveDevices, type St } from '../live'
import { refreshMetrics, useMetrics } from '../metrics/client'
import { nearlyFull, portUsage, type PortUse } from '../ports'
import { devicePath, navigate, onLinkClick, useQueryState, useRoute } from '../router'
import Shell from '../shell/Shell'
import { useSplitNav } from '../splitNav'

// Detail membawa peta (maplibre): dimuat saat perangkat pertama dipilih, bukan bersama daftar
const DeviceDetailPane = lazy(() => import('./DeviceDetail'))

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

const SORT_LABEL: Record<SortKey, string> = {
  name: 'Nama',
  status: 'Status',
  latency: 'Latensi',
  loss: 'Packet loss',
  score: 'Skor AI',
  port: 'Port',
}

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

export default function Devices({ id }: { id?: string }) {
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

  const advancedActive = (typeFilter !== 'all' ? 1 : 0) + (activeBuilding ? 1 : 0) + (portFilter !== 'all' ? 1 : 0)
  const hasFilters = statusFilter !== 'all' || advancedActive > 0 || !!q.trim()
  const [advancedOpen, setAdvancedOpen] = useState(advancedActive > 0)
  const advancedId = useId()

  const resetFilters = () => {
    setStatusFilter('all')
    setTypeFilter('all')
    setBuildingFilter('')
    setPortFilter('all')
    setQ('')
  }

  // Seleksi hidup di URL (/perangkat/:id); filter di query string ikut terbawa saat berpindah perangkat
  const search = useRoute((s) => s.search)
  const hrefOf = (rid: string) => `${devicePath(rid)}${search}`
  const closeDetail = () => navigate(`/perangkat${search}`)
  const detailRef = useRef<HTMLElement | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const ids = useMemo(() => rows.map((d) => d.id), [rows])
  const nav = useSplitNav({
    ids,
    selectedId: id ?? null,
    onSelect: (rid) => navigate(hrefOf(rid), { replace: true }),
    onOpen: (rid) => navigate(hrefOf(rid)),
    onClear: closeDetail,
    listRef,
    detailRef,
  })

  const crumbs = [{ label: 'Jaringan kampus', href: '/' }, { label: 'Perangkat', href: id ? `/perangkat${search}` : undefined }, ...(id ? [{ label: all.find((d) => d.id === id)?.name ?? id }] : [])]

  const listHeader = (
    <>
      <div className="flex items-baseline justify-between gap-2">
        <h1 className="text-title font-title text-(--color-fg)">Perangkat</h1>
        {data && (
          <span className="tabular-nums text-caption text-(--color-muted)">
            {rows.length} dari {all.length}
          </span>
        )}
      </div>
      {data && (
        <p className="text-caption text-(--color-muted)">
          {counts.up} online, {counts.down} mati{warn ? `, ${warn} peringatan AI` : ''}
        </p>
      )}
      <SearchInput
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onClear={() => setQ('')}
        onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); nav.focusList() } }}
        placeholder="Cari hostname, IP, atau lokasi"
        aria-label="Cari hostname, IP, atau lokasi"
      />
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
      <div className="flex items-center justify-between gap-2">
        <Button
          size="sm"
          variant="ghost"
          aria-expanded={advancedOpen}
          aria-controls={advancedId}
          onClick={() => setAdvancedOpen((v) => !v)}
        >
          Jenis, gedung, urutan{advancedActive ? ` (${advancedActive})` : ''}
        </Button>
        {hasFilters && (
          <Button size="sm" variant="ghost" icon={<RotateCcw aria-hidden="true" className="size-4 shrink-0" />} onClick={resetFilters}>
            Reset
          </Button>
        )}
      </div>
      <div id={advancedId} hidden={!advancedOpen} className="grid grid-cols-2 gap-2">
        <Select aria-label="Filter jenis" value={typeFilter} onChange={(e) => setTypeFilter(e.target.value as TypeFilter)}>
          <option value="all">Semua jenis</option>
          {TYPE_VALS.filter((t) => t !== 'all').map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}
        </Select>
        <Select aria-label="Filter gedung" value={activeBuilding} onChange={(e) => setBuildingFilter(e.target.value)} disabled={!data}>
          <option value="">Semua gedung</option>
          {buildings.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name} ({b.total}{b.down ? `, ${b.down} mati` : ''})
            </option>
          ))}
        </Select>
        <div className="flex items-center gap-1">
          <Select aria-label="Urutkan menurut" value={sortBy} onChange={(e) => { setSortBy(e.target.value as SortKey); setSortDir(e.target.value === 'name' || e.target.value === 'status' ? 'asc' : 'desc') }}>
            {SORT_VALS.map((k) => <option key={k} value={k}>{SORT_LABEL[k]}</option>)}
          </Select>
          <IconButton
            label={sortDir === 'asc' ? 'Urutan naik, ganti ke turun' : 'Urutan turun, ganti ke naik'}
            icon={sortDir === 'asc' ? <ArrowUp aria-hidden="true" className="size-4" /> : <ArrowDown aria-hidden="true" className="size-4" />}
            onClick={() => setSortDir(sortDir === 'asc' ? 'desc' : 'asc')}
            className="shrink-0"
          />
        </div>
        <Checkbox
          label="Port hampir penuh"
          checked={portFilter === 'full'}
          onChange={(e) => setPortFilter(e.target.checked ? 'full' : 'all')}
          className="min-h-8 pointer-coarse:min-h-11"
        />
      </div>
    </>
  )

  const list = !data ? (
    <ListSkeleton label="Memuat daftar perangkat" />
  ) : !all.length ? (
    <div className="p-3">
      <EmptyState
        compact
        title="Belum ada perangkat"
        description="Tambahkan perangkat melalui mode edit pada peta Digital Twin untuk mulai memantau."
        action={
          <a href="/digital-twin" onClick={(e) => onLinkClick(e)} className={buttonCls({ variant: 'secondary', size: 'sm' })}>
            Buka digital twin
          </a>
        }
      />
    </div>
  ) : !rows.length ? (
    <div className="p-3">
      <EmptyState
        compact
        title="Tidak ada perangkat yang cocok"
        description="Ubah kombinasi filter status, jenis, gedung, port, atau kata kunci pencarian."
        actionLabel="Reset semua filter"
        onAction={resetFilters}
      />
    </div>
  ) : (
    <div ref={listRef} role="listbox" aria-label="Daftar perangkat" onKeyDown={nav.onKeyDown}>
      {rows.map((d) => (
        <SplitOption key={d.id} id={d.id} href={hrefOf(d.id)} selected={d.id === id} tabbable={d.id === nav.tabbableId}>
          <span className="flex items-center gap-2">
            <DeviceIcon type={d.type} />
            <span className="min-w-0 flex-1 truncate text-body font-title text-(--color-fg)">{d.name}</span>
            <StatusBadge status={d.statusTone} compact />
          </span>
          <span className="mt-0.5 flex items-center justify-between gap-2 pl-6 text-caption text-(--color-muted)">
            <span className="min-w-0 truncate">
              <span className="font-mono">{d.ip || 'tanpa IP'}</span> · {d.location}
            </span>
            <span className={cx('shrink-0 tabular-nums', d.st === 'down' && 'text-(--color-error)')}>
              {d.st === 'down' ? 'timeout' : d.latencyMs !== undefined && d.latencyMs !== null ? `${d.latencyMs} ms` : ''}
            </span>
          </span>
        </SplitOption>
      ))}
    </div>
  )

  return (
    <Shell crumbs={crumbs} bleed="split">
      <SplitPane
        listLabel="Daftar perangkat"
        detailLabel="Detail perangkat"
        listHeader={
          <>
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
            {listHeader}
          </>
        }
        list={list}
        detailRef={detailRef}
        detailKey={id ?? ''}
        showDetail={!!id}
        onBack={closeDetail}
        backLabel="Daftar perangkat"
        detail={
          id ? (
            <Suspense fallback={<PanelSkeleton label="Memuat detail perangkat" />}>
              <DeviceDetailPane key={id} id={id} onClose={closeDetail} />
            </Suspense>
          ) : (
            <div className="flex h-full items-center justify-center p-6">
              <EmptyState
                align="center"
                icon={<Server aria-hidden="true" className="size-6" />}
                title="Pilih perangkat"
                description="Pilih perangkat di daftar untuk melihat telemetri, port, dan lokasinya. Tekan J dan K atau tombol panah untuk berpindah."
                className="max-w-md"
              />
            </div>
          )
        }
      />
    </Shell>
  )
}
