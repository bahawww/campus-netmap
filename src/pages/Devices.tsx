// Inventaris perangkat (/perangkat, /perangkat/:id): panel terbelah. Kiri daftar dengan faset tersinkron URL (status, jenis
// termasuk Server, gedung, port, pencarian, urutan), kanan detail perangkat terpilih (DeviceDetail). Status live dari
// useDataStore + useLiveDevices; metrik dari /api/metrics.
import { Fragment, Suspense, lazy, useId, useMemo, useRef, useState, type AnchorHTMLAttributes } from 'react'
import { ArrowDown, ArrowUp, ChevronRight, RotateCcw, Search } from '../icons'
import { useAlarms } from '../alarms'
import { Badge } from '@astryxdesign/core/Badge'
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
import { PageHeader } from '../components/PageHeader'
import { ListRow, Meta } from '../components/Row'
import { ListSkeleton, SplitEmpty, SplitOption, SplitPane } from '../components/SplitPane'
import { PanelSkeleton } from '../components/Skeletons'
import { DataState } from '../components/DataState'
import { cx } from '../ui'
import { retryData, useDataStore } from '../dataStore'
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
  score: 'Skor anomali',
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
  buildingName: string
  floorName: string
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
    const m = new Map<string, { b: string; f: string }>()
    for (const b of data?.buildings ?? []) for (const f of b.floors) m.set(`${b.id}:${f.level}`, { b: b.name.trim(), f: f.name.trim() })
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
        const at = where.get(`${p.building}:${p.level}`)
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
          location: at ? `${at.b} ${at.f}` : '-',
          buildingName: at?.b ?? '-',
          floorName: at?.f ?? '',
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

  const crumbs = [{ label: 'Jaringan kampus', href: '/' }, { label: 'Perangkat', href: id ? `/perangkat${search}` : undefined }, ...(id ? [{ label: all.find((d) => d.id === id)?.name ?? metricsById.get(id)?.name ?? id }] : [])] // H15: nama, bukan ID

  const listHeader = (
    <>
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-body font-title text-(--color-fg)">Daftar perangkat</span>
        {data && (
          <span className="tabular-nums text-caption text-(--color-muted)">
            {rows.length} dari {all.length}
          </span>
        )}
      </div>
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
      {/* Ditarik sebesar padding tab supaya teks tab pertama segaris dengan label daftar */}
      <div className="-ms-(--spacing-3) scroll-fade-x">
        <TabList role="tablist" aria-label="Saring status" value={statusFilter} onChange={(v) => setStatusFilter(v as StatusFilter)} size="sm">
          <Tab value="all" label="Semua" />
          <Tab value="up" label="Online" />
          <Tab value="down" label="Mati" />
          <Tab value="none" label="Tanpa data" />
        </TabList>
      </div>
      {/* Baris disclosure selebar header: hover sampai tepi, garis rambut header tepat di bawahnya */}
      <div className="-mx-(--split-x) -mb-3 flex flex-col">
        <div className="flex items-center">
          <button
            type="button"
            aria-expanded={advancedOpen}
            aria-controls={advancedId}
            onClick={() => setAdvancedOpen((v) => !v)}
            className="flex min-h-10 min-w-0 flex-1 items-center gap-2 px-(--split-x) py-2 text-left text-body text-(--color-fg) transition-[background-color] duration-(--motion-dur-fast) ease-(--motion-ease-out) hover:bg-(--color-surface) focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--color-accent)"
          >
            <ChevronRight
              aria-hidden="true"
              className={cx('size-4 shrink-0 text-(--color-muted) transition-[rotate] duration-(--motion-dur-fast) ease-(--motion-ease-out) motion-reduce:transition-none', advancedOpen && 'rotate-90')}
            />
            <span className="truncate">Jenis, gedung, urutan</span>
            {advancedActive > 0 && (
              <span className="shrink-0">
                <Badge label={String(advancedActive)} />
                <span className="sr-only"> filter aktif</span>
              </span>
            )}
          </button>
          {hasFilters && (
            <span className="shrink-0 pr-[calc(var(--split-x)_-_0.75rem)]">
              <Button size="sm" variant="ghost" label="Reset" icon={<RotateCcw aria-hidden="true" className="size-4 shrink-0" />} onClick={resetFilters} />
            </span>
          )}
        </div>
        <div id={advancedId} hidden={!advancedOpen} className="enter grid grid-cols-2 gap-2 rule-t px-(--split-x) py-3">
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
        {/* Label satu baris: di 1024 (rail + daftar sempit) kolomnya ±150px dan label sempat terbelah dua */}
        <div className="flex min-w-0 items-center whitespace-nowrap">
          <CheckboxInput
            label="Port hampir penuh"
            value={portFilter === 'full'}
            onChange={(checked) => setPortFilter(checked ? 'full' : 'all')}
          />
        </div>
        </div>
      </div>
    </>
  )

  const list = !data ? (
    <DataState
      label="daftar perangkat"
      loading
      error={dataErr}
      onRetry={retryData}
      className="mx-(--split-x) my-3"
      skeleton={<ListSkeleton label="Memuat daftar perangkat" />}
    />
  ) : !all.length ? (
    <div className="px-(--split-x) py-3">
      <EmptyState
        isCompact
        title="Belum ada perangkat"
        description="Tambahkan perangkat melalui mode edit pada peta Digital Twin untuk mulai memantau."
        actions={<Button size="sm" variant="secondary" label="Buka digital twin" href="/digital-twin" as={SpaLink} />}
      />
    </div>
  ) : !rows.length ? (
    <div className="px-(--split-x) py-3">
      <EmptyState
        isCompact
        title="Tidak ada perangkat yang cocok"
        description="Ubah kombinasi filter status, jenis, gedung, port, atau kata kunci pencarian."
        actions={<Button size="sm" variant="secondary" label="Reset semua filter" onClick={resetFilters} />}
      />
    </div>
  ) : (
    <div ref={listRef} role="listbox" aria-label="Daftar perangkat" onKeyDown={nav.onKeyDown} className="fade-in">
      {rows.map((d) => (
        <SplitOption key={d.id} id={d.id} href={hrefOf(d.id)} selected={d.id === id} tabbable={d.id === nav.tabbableId}>
          <ListRow
            lead={<DeviceIcon type={d.type} />}
            title={d.name}
            emphasis={d.st === 'down'}
            meta={
              <Meta
                items={[
                  <Fragment key="ip"><span className="font-mono">{d.ip || 'tanpa IP'}</span></Fragment>,
                  // gedung + lantai satu item terakhir: nama gedung panjang ikut terpotong, bukan meluber
                  <Fragment key="at">{d.buildingName}{d.floorName && <><span aria-hidden="true" className="mx-1.5 text-(--color-subtle)">·</span>{d.floorName}</>}</Fragment>,
                ]}
                lastTitle={d.location}
              />
            }
            trail={<DeviceStatus tone={d.statusTone} />}
            trailSub={
              d.st === 'down' ? <span className="text-(--color-error)">timeout</span>
                : d.latencyMs !== undefined && d.latencyMs !== null ? unit(d.latencyMs, 'ms', 1)
                  : undefined
            }
          />
        </SplitOption>
      ))}
    </div>
  )

  return (
    <Shell crumbs={crumbs} bleed="split">
      <SplitPane
        band={
          <PageHeader
            // L8/H15: saat detail terbuka, h1 dipegang nama perangkat di panel detail
            as={id ? 'h2' : 'h1'}
            density="compact"
            title="Perangkat"
            subtitle={data ? [`${counts.up} online`, `${counts.down} mati`, warn ? `${warn} peringatan anomali` : ''].filter(Boolean).join(' · ') : undefined}
          />
        }
        listLabel="Daftar perangkat"
        detailLabel="Detail perangkat"
        listHeader={
          <>
            {dataErr && data && (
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
                description={`Latensi dan skor anomali gagal dimuat (${metricsErr}). Status ping live tetap tampil.`}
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
            <SplitEmpty
              figure="Cabinet"
              label="Lemari perangkat"
              title="Pilih perangkat"
              description="Pilih perangkat di daftar untuk melihat telemetri, port, dan lokasinya."
            />
          )
        }
      />
    </Shell>
  )
}
