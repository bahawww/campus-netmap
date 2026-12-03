// Inventaris perangkat (/perangkat, /perangkat/:id): panel terbelah. Kiri daftar dengan faset tersinkron URL (status, jenis
// termasuk Server, gedung, port, pencarian, urutan), kanan detail perangkat terpilih (DeviceDetail). Status live dari
// useDataStore + useLiveDevices; metrik dari /api/metrics.
import { Suspense, lazy, useId, useMemo, useRef, useState, type AnchorHTMLAttributes } from 'react'
import { ArrowDown, ArrowUp, RotateCcw, Search, Server } from '../icons'
import { useAlarms } from '../alarms'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { IconButton } from '@astryxdesign/core/IconButton'
import { Selector } from '@astryxdesign/core/Selector'
import { Tab, TabList } from '@astryxdesign/core/TabList'
import { TextInput } from '@astryxdesign/core/TextInput'
import DeviceIcon from '../components/DeviceIcon'
import { DeviceStatus, type DeviceStatusTone } from '../components/DeviceStatus'
import { ListSkeleton, SplitOption, SplitPane } from '../components/ui'
import { PanelSkeleton } from '../components/Skeletons'
import { cx } from '../components/ui/cx'
import { useDataStore } from '../dataStore'
import { countStatus, effStatus, useLiveDevices, type St } from '../live'
import { refreshMetrics, useMetrics } from '../metrics/client'
import { nearlyFull, portUsage, type PortUse } from '../ports'
import { unit } from '../format'
import { devicePath, navigate, onLinkClick, useQueryState, useRoute } from '../router'
import Shell from '../shell/Shell'
import { useSplitNav } from '../splitNav'

// Detail membawa peta (maplibre): dimuat saat perangkat pertama dipilih, bukan bersama daftar
const DeviceDetailPane = lazy(() => import('./DeviceDetail'))

// Tautan untuk Button Astryx: tetap navigasi SPA, tanpa muat ulang halaman
const SpaLink = (props: AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...props} onClick={(e) => onLinkClick(e)} />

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
      <TextInput
        type="search"
        label="Cari hostname, IP, atau lokasi"
        isLabelHidden
        startIcon={<Search aria-hidden="true" className="size-4" />}
        hasClear
        enterKeyHint="search"
        placeholder="Cari hostname, IP, atau lokasi"
        value={q}
        onChange={setQ}
        onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); nav.focusList() } }}
      />
      <div className="max-w-full scroll-fade-x">
        <TabList value={statusFilter} onChange={(v) => setStatusFilter(v as StatusFilter)} size="sm">
          <Tab value="all" label="Semua" />
          <Tab value="up" label="Online" />
          <Tab value="down" label="Mati" />
          <Tab value="none" label="Tanpa data" />
        </TabList>
      </div>
      <div className="flex items-center justify-between gap-2">
        <Button
          size="sm"
          variant="ghost"
          label={`Jenis, gedung, urutan${advancedActive ? ` (${advancedActive})` : ''}`}
          aria-expanded={advancedOpen}
          aria-controls={advancedId}
          onClick={() => setAdvancedOpen((v) => !v)}
        />
        {hasFilters && (
          <Button size="sm" variant="ghost" label="Reset" icon={<RotateCcw aria-hidden="true" className="size-4 shrink-0" />} onClick={resetFilters} />
        )}
      </div>
      <div id={advancedId} hidden={!advancedOpen} className="grid grid-cols-2 gap-2">
        <Selector
          label="Filter jenis"
          isLabelHidden
          value={typeFilter}
          onChange={(v) => setTypeFilter((v ?? 'all') as TypeFilter)}
          options={[{ value: 'all', label: 'Semua jenis' }, ...TYPE_VALS.filter((t) => t !== 'all').map((t) => ({ value: t, label: TYPE_LABEL[t] }))]}
        />
        <Selector
          label="Filter gedung"
          isLabelHidden
          isDisabled={!data}
          value={activeBuilding || 'all'}
          onChange={(v) => setBuildingFilter(!v || v === 'all' ? '' : v)}
          options={[
            { value: 'all', label: 'Semua gedung' },
            ...buildings.map((b) => ({ value: b.id, label: `${b.name} (${b.total}${b.down ? `, ${b.down} mati` : ''})` })),
          ]}
        />
        <div className="flex items-center gap-1">
          <Selector
            label="Urutkan menurut"
            isLabelHidden
            value={sortBy}
            onChange={(v) => {
              const k = (v ?? 'name') as SortKey
              setSortBy(k)
              setSortDir(k === 'name' || k === 'status' ? 'asc' : 'desc')
            }}
            options={SORT_VALS.map((k) => ({ value: k, label: SORT_LABEL[k] }))}
          />
          <IconButton
            label={sortDir === 'asc' ? 'Urutan naik, ganti ke turun' : 'Urutan turun, ganti ke naik'}
            icon={sortDir === 'asc' ? <ArrowUp aria-hidden="true" className="size-4" /> : <ArrowDown aria-hidden="true" className="size-4" />}
            onClick={() => setSortDir(sortDir === 'asc' ? 'desc' : 'asc')}
            className="shrink-0"
          />
        </div>
        <CheckboxInput
          label="Port hampir penuh"
          value={portFilter === 'full'}
          onChange={(checked) => setPortFilter(checked ? 'full' : 'all')}
        />
      </div>
    </>
  )

  const list = !data ? (
    <ListSkeleton label="Memuat daftar perangkat" />
  ) : !all.length ? (
    <div className="p-3">
      <EmptyState
        isCompact
        title="Belum ada perangkat"
        description="Tambahkan perangkat melalui mode edit pada peta Digital Twin untuk mulai memantau."
        actions={<Button size="sm" variant="secondary" label="Buka digital twin" href="/digital-twin" as={SpaLink} />}
      />
    </div>
  ) : !rows.length ? (
    <div className="p-3">
      <EmptyState
        isCompact
        title="Tidak ada perangkat yang cocok"
        description="Ubah kombinasi filter status, jenis, gedung, port, atau kata kunci pencarian."
        actions={<Button size="sm" variant="secondary" label="Reset semua filter" onClick={resetFilters} />}
      />
    </div>
  ) : (
    <div ref={listRef} role="listbox" aria-label="Daftar perangkat" onKeyDown={nav.onKeyDown}>
      {rows.map((d) => (
        <SplitOption key={d.id} id={d.id} href={hrefOf(d.id)} selected={d.id === id} tabbable={d.id === nav.tabbableId}>
          <span className="flex items-center gap-2">
            <DeviceIcon type={d.type} />
            <span className="min-w-0 flex-1 truncate text-body font-title text-(--color-fg)">{d.name}</span>
            <DeviceStatus tone={d.statusTone} />
          </span>
          <span className="mt-0.5 flex items-center justify-between gap-2 pl-6 text-caption text-(--color-muted)">
            <span className="min-w-0 truncate">
              <span className="font-mono">{d.ip || 'tanpa IP'}</span> · {d.location}
            </span>
            <span className={cx('shrink-0 tabular-nums', d.st === 'down' && 'text-(--color-error)')}>
              {d.st === 'down' ? 'timeout' : d.latencyMs !== undefined && d.latencyMs !== null ? unit(d.latencyMs, 'ms', 1) : ''}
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
              <Banner
                status="error"
                collapsible={false}
                title="Gagal memuat data perangkat"
                description={dataErr}
                endContent={<Button size="sm" variant="secondary" label="Muat ulang" onClick={() => void useDataStore.getState().load()} />}
              />
            )}
            {metricsErr && !devs && (
              <Banner
                status="warning"
                collapsible={false}
                title="Metrik perangkat belum tersedia"
                description={`Latensi dan skor AI gagal dimuat (${metricsErr}). Status ping live tetap tampil.`}
                endContent={<Button size="sm" variant="secondary" label="Coba lagi" onClick={() => void refreshMetrics()} />}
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
              <div className="w-full max-w-md">
                <EmptyState
                  icon={<Server aria-hidden="true" className="size-6" />}
                  title="Pilih perangkat"
                  description="Pilih perangkat di daftar untuk melihat telemetri, port, dan lokasinya. Tekan J dan K atau tombol panah untuk berpindah."
                />
              </div>
            </div>
          )
        }
      />
    </Shell>
  )
}
