// Inventaris perangkat (/perangkat, /perangkat/:id): panel terbelah. Kiri daftar dengan faset tersinkron URL (status, jenis
// termasuk Server, gedung, port, pencarian, urutan), kanan detail perangkat terpilih (DeviceDetail). Status live dari
// useDataStore + useLiveDevices; metrik dari /api/metrics.
import { Fragment, Suspense, lazy, useMemo, useRef, useState, type AnchorHTMLAttributes } from 'react'
import { ArrowDown, ArrowUp, ChevronDown, Search, SlidersHorizontal, X } from '../icons'
import { useAlarms } from '../alarms'
import { BottomSheet } from '@astryxdesign/core/BottomSheet'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { IconButton } from '@astryxdesign/core/IconButton'
import { DropdownMenu } from '@astryxdesign/core/DropdownMenu'
import { Popover } from '@astryxdesign/core/Popover'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { ToggleButton } from '@astryxdesign/core/ToggleButton'
import { TextInput } from '@astryxdesign/core/TextInput'
import { colorVars, spacingVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { c } from '../styles/app.stylex'
import { t, fw, u } from '../styles/ui'
import DeviceIcon from '../components/DeviceIcon'
import { DeviceStatus, type DeviceStatusTone } from '../components/DeviceStatus'
import { PageHeader } from '../components/PageHeader'
import { ListRow, Meta } from '../components/Row'
import { ListSkeleton, SplitEmpty, SplitOption, SplitPane } from '../components/SplitPane'
import { PanelSkeleton } from '../components/Skeletons'
import { DataState } from '../components/DataState'
import { FacetList, type FacetOption } from '../components/FacetList'
import { usePhone } from '../shell/phone'
import { retryData, useDataStore } from '../dataStore'
import { countStatus, effStatus, useLiveDevices, type St } from '../live'
import { refreshMetrics, useMetrics } from '../metrics/client'
import { nearlyFull, portUsage, type PortUse } from '../ports'
import { unit } from '../format'
import { devicePath, navigate, onLinkClick, useQueryState, useRoute } from '../router'
import Shell from '../shell/Shell'
import { useSplitNav } from '../splitNav'
import { EmptyFigure } from '../components/EmptyFigure'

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

type StatusFilter = 'all' | St | 'warn'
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

const STATUS_VALS = ['all', 'up', 'warn', 'down', 'none'] as const
const TYPE_VALS = ['router', 'switch', 'ap', 'server'] as const
const STATUS_LABEL: Record<StatusFilter, string> = { all: 'Semua', up: 'Hidup', warn: 'Waspada', down: 'Mati', none: 'Tanpa data' }
// Nilai multi-pilih di URL dipisah koma: ?gedung=a,d
const csv = (v: string) => v.split(',').filter(Boolean)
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

const styles = stylex.create({
  header: { display: 'flex', flexDirection: 'column', gap: spacingVars['--spacing-2'] },
  chips: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: spacingVars['--spacing-1'] },
  chip: { display: 'inline-flex', alignItems: 'center', gap: 2, maxWidth: '100%' },
  chipLabel: { display: 'inline-block', maxWidth: 190, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  sort: { marginInlineStart: 'auto' },
  popover: { padding: spacingVars['--spacing-2'] },
  toggle: { borderWidth: 1, borderStyle: 'solid', borderColor: colorVars['--color-border'] },
  toggleOn: { borderColor: colorVars['--color-accent'] },
  sheet: { display: 'flex', flexDirection: 'column', gap: spacingVars['--spacing-4'], padding: spacingVars['--spacing-4'] },
  sheetHead: { display: 'flex', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: 16, fontWeight: 600, color: colorVars['--color-text-primary'] },
  label: { fontSize: 12, color: colorVars['--color-text-secondary'], marginBlockEnd: spacingVars['--spacing-1'] },
  titleRow: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '0.5rem' },
  titleText: { color: c.fg },
  count: { fontVariantNumeric: 'tabular-nums', color: c.muted },
  actions: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' },
  state: { marginInline: 'var(--split-x)', marginBlock: '0.75rem' },
  pad: { paddingInline: 'var(--split-x)', paddingBlock: '0.75rem' },
  mono: { fontFamily: 'var(--font-mono)' },
  dot: { marginInline: '0.375rem', color: c.subtle },
  err: { color: c.error },
  foot: { position: 'sticky', bottom: 0, display: 'grid', paddingBlock: spacingVars['--spacing-2'], backgroundColor: colorVars['--color-background-surface'] },
})

export default function Devices({ id }: { id?: string }) {
  const devs = useMetrics((s) => s.devices)
  const metricsErr = useMetrics((s) => s.error)
  const data = useDataStore((s) => s.data)
  const dataErr = useDataStore((s) => s.error)
  const live = useLiveDevices()
  const maint = useAlarms((s) => s.maint)

  // Semua filter & urutan tersinkron ke URL agar bertahan saat Back/Forward
  const [statusFilter, setStatusFilter] = useQueryState<StatusFilter>('status', 'all', STATUS_VALS)
  const [typeFilter, setTypeFilter] = useQueryState<string>('jenis', '')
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

  const activeTypes = csv(typeFilter).filter((t) => (TYPE_VALS as readonly string[]).includes(t))
  const activeBuildings = csv(buildingFilter).filter((v) => buildings.some((b) => b.id === v))

  // Tiap faset menghitung dari saringan LAIN, supaya angkanya menjawab "kalau ini saya pilih, ada berapa"
  const kw = q.trim().toLowerCase()
  const passes = (d: DeviceRow, skip?: 'status' | 'jenis' | 'gedung') => {
    if (skip !== 'status' && statusFilter !== 'all' && (statusFilter === 'warn' ? d.statusTone !== 'warning' : d.st !== statusFilter)) return false
    if (skip !== 'jenis' && activeTypes.length && !activeTypes.includes(d.type)) return false
    if (skip !== 'gedung' && activeBuildings.length && !activeBuildings.includes(d.building)) return false
    if (portFilter === 'full' && (!d.portUse || !nearlyFull(d.portUse))) return false
    return !kw || `${d.name} ${d.ip} ${d.id} ${d.location}`.toLowerCase().includes(kw)
  }
  const facet = (key: 'jenis' | 'gedung', value: string, label: string): FacetOption => {
    const hit = all.filter((d) => (key === 'jenis' ? d.type : d.building) === value && passes(d, key))
    return { value, label, total: hit.length, down: hit.filter((d) => d.st === 'down').length }
  }
  const typeOptions = TYPE_VALS.map((t) => facet('jenis', t, TYPE_LABEL[t]!))
  const buildingOptions = buildings.map((b) => facet('gedung', b.id, b.name))
  const statusBase = all.filter((d) => passes(d, 'status'))
  const statusCount: Record<StatusFilter, number> = {
    all: statusBase.length,
    up: statusBase.filter((d) => d.st === 'up').length,
    warn: statusBase.filter((d) => d.statusTone === 'warning').length,
    down: statusBase.filter((d) => d.st === 'down').length,
    none: statusBase.filter((d) => d.st === 'none').length,
  }

  const filtered = all.filter((d) => passes(d))
  const mult = sortDir === 'asc' ? 1 : -1
  const rows = filtered.sort((a, b) => {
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

  const warn = all.filter((d) => d.score !== null && d.score >= 0.8).length

  const activeCount = (activeTypes.length ? 1 : 0) + (activeBuildings.length ? 1 : 0) + (portFilter !== 'all' ? 1 : 0)
  const phone = usePhone()
  const [sheetOpen, setSheetOpen] = useState(false)

  const resetFilters = () => {
    setStatusFilter('all')
    setTypeFilter('')
    setBuildingFilter('')
    setPortFilter('all')
    setQ('')
  }
  const setSort = (k: SortKey) => {
    setSortBy(k)
    setSortDir(k === 'name' || k === 'status' ? 'asc' : 'desc')
  }

  // Seleksi hidup di URL (/perangkat/:id); filter di query string ikut terbawa saat berpindah perangkat
  const search = useRoute((s) => s.search)
  const hrefOf = (rid: string) => `${devicePath(rid)}${search}`
  const closeDetail = () => navigate(`/perangkat${search}`)
  const detailRef = useRef<HTMLElement | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const ids = rows.map((d) => d.id)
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

  const facets = [
    { key: 'Jenis', options: typeOptions, selected: activeTypes, set: (v: string[]) => setTypeFilter(v.join(',')) },
    { key: 'Gedung', options: buildingOptions, selected: activeBuildings, set: (v: string[]) => setBuildingFilter(v.join(',')) },
  ]
  const chipText = (f: (typeof facets)[number]) => (f.selected.length ? `${f.key}: ${f.options.filter((o) => f.selected.includes(o.value)).map((o) => o.label).join(', ')}` : f.key)
  const removeButton = (label: string, onClick: () => void) => (
    <IconButton size="sm" variant="ghost" label={`Hapus saringan ${label}`} icon={<X aria-hidden="true" size={14} />} onClick={onClick} />
  )
  const sortArrow = sortDir === 'asc' ? <ArrowUp aria-hidden="true" size={16} /> : <ArrowDown aria-hidden="true" size={16} />
  // "Tanpa data" hanya muncul bila memang ada, supaya segmen tetap muat
  const segments = STATUS_VALS.filter((v) => v !== 'none' || statusCount.none > 0 || statusFilter === 'none')
  const portCheckbox = <CheckboxInput label="Port hampir penuh" value={portFilter === 'full'} onChange={(on) => setPortFilter(on ? 'full' : 'all')} />

  const listHeader = (
    <div {...stylex.props(styles.header)}>
      <div {...stylex.props(styles.titleRow)}>
        <span {...stylex.props(t.body, fw.title, styles.titleText)}>Daftar perangkat</span>
        {data && (
          <span {...stylex.props(styles.count, t.caption)}>
            {rows.length} dari {all.length}
          </span>
        )}
      </div>
      <TextInput
        type="search"
        label="Cari hostname, IP, atau lokasi"
        isLabelHidden
        startIcon={<Search aria-hidden="true" size={16} />}
        hasClear
        enterKeyHint="search"
        placeholder="Cari hostname, IP, atau lokasi"
        value={q}
        onChange={setQ}
        onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); nav.focusList() } }}
      />
      <div className="nm-scroll-fade-x">
        <SegmentedControl label="Saring status" value={statusFilter} onChange={(v) => setStatusFilter(v as StatusFilter)} size="sm" layout={phone ? 'hug' : 'fill'}>
          {segments.map((v) => (
            <SegmentedControlItem key={v} value={v} label={`${STATUS_LABEL[v]} ${statusCount[v]}`} />
          ))}
        </SegmentedControl>
      </div>
      <div {...stylex.props(styles.chips)}>
        {phone ? (
          <Button size="sm" variant="secondary" label={activeCount ? `Filter ${activeCount}` : 'Filter'} icon={<SlidersHorizontal aria-hidden="true" size={16} />} onClick={() => setSheetOpen(true)} />
        ) : (
          facets.map((f) => (
            <span key={f.key} {...stylex.props(styles.chip)}>
              <Popover
                label={`Saring ${f.key.toLowerCase()}`}
                placement="below"
                alignment="start"
                width={320}
                content={<div {...stylex.props(styles.popover)}><FacetList label={f.key} options={f.options} selected={f.selected} onChange={f.set} /></div>}
              >
                <Button size="sm" variant={f.selected.length ? 'secondary' : 'ghost'} label={chipText(f)} endContent={<ChevronDown aria-hidden="true" size={16} />}>
                  <span {...stylex.props(styles.chipLabel)}>{chipText(f)}</span>
                </Button>
              </Popover>
              {f.selected.length > 0 && removeButton(f.key, () => f.set([]))}
            </span>
          ))
        )}
        {phone && facets.filter((f) => f.selected.length).map((f) => (
          <span key={f.key} {...stylex.props(styles.chip)}>
            <span {...stylex.props(styles.chipLabel)}>{chipText(f)}</span>
            {removeButton(f.key, () => f.set([]))}
          </span>
        ))}
        {!phone && (
          <span {...stylex.props(styles.sort)}>
            <DropdownMenu
              button={{ size: 'sm', variant: 'ghost', label: `Urut: ${SORT_LABEL[sortBy]}, ${sortDir === 'asc' ? 'naik' : 'turun'}`, icon: sortArrow, children: SORT_LABEL[sortBy] }}
              alignment="end"
              items={[
                ...SORT_VALS.map((k) => ({ id: k, label: SORT_LABEL[k], endContent: k === sortBy ? <span aria-label="dipakai">✓</span> : undefined, onClick: () => setSort(k) })),
                { type: 'divider' as const },
                { id: 'asc', label: 'Naik', endContent: sortDir === 'asc' ? <span aria-label="dipakai">✓</span> : undefined, onClick: () => setSortDir('asc') },
                { id: 'desc', label: 'Turun', endContent: sortDir === 'desc' ? <span aria-label="dipakai">✓</span> : undefined, onClick: () => setSortDir('desc') },
              ]}
            />
          </span>
        )}
      </div>
      {!phone && (
        <div {...stylex.props(styles.actions)}>
          {portCheckbox}
          {(activeCount > 0 || statusFilter !== 'all' || !!kw) && <Button size="sm" variant="ghost" label="Hapus semua" onClick={resetFilters} />}
        </div>
      )}
      {phone && (
        <BottomSheet isOpen={sheetOpen} onOpenChange={setSheetOpen} label="Filter" height="tall">
          <div {...stylex.props(styles.sheet)}>
            <div {...stylex.props(styles.sheetHead)}>
              <h2 {...stylex.props(styles.title)}>Filter</h2>
              <Button size="sm" variant="ghost" label="Reset" onClick={resetFilters} />
            </div>
            <div>
              <p {...stylex.props(styles.label)}>Status</p>
              <div {...stylex.props(styles.chips)}>
                {segments.map((v) => (
                  <ToggleButton key={v} size="sm" xstyle={[styles.toggle, statusFilter === v && styles.toggleOn]} label={`${STATUS_LABEL[v]} ${statusCount[v]}`} isPressed={statusFilter === v} onPressedChange={() => setStatusFilter(v)} />
                ))}
              </div>
            </div>
            <div>
              <p {...stylex.props(styles.label)}>Jenis</p>
              <div {...stylex.props(styles.chips)}>
                {typeOptions.map((o) => {
                  const on = activeTypes.includes(o.value)
                  return (
                    <ToggleButton key={o.value} size="sm" xstyle={[styles.toggle, on && styles.toggleOn]} label={`${o.label} ${o.total}`} isPressed={on} isDisabled={!o.total && !on}
                      onPressedChange={() => setTypeFilter((on ? activeTypes.filter((t) => t !== o.value) : [...activeTypes, o.value]).join(','))} />
                  )
                })}
              </div>
            </div>
            <div>
              <p {...stylex.props(styles.label)}>Gedung</p>
              <FacetList label="Gedung" options={buildingOptions} selected={activeBuildings} onChange={(v) => setBuildingFilter(v.join(','))} />
            </div>
            <div>
              <p {...stylex.props(styles.label)}>Urutkan</p>
              <div {...stylex.props(styles.chips)}>
                {SORT_VALS.map((k) => (
                  <ToggleButton key={k} size="sm" xstyle={[styles.toggle, sortBy === k && styles.toggleOn]} label={SORT_LABEL[k]} isPressed={sortBy === k} onPressedChange={() => setSort(k)} />
                ))}
                <IconButton size="sm" variant="secondary" label={sortDir === 'asc' ? 'Urutan naik, ganti ke turun' : 'Urutan turun, ganti ke naik'} icon={sortArrow} onClick={() => setSortDir(sortDir === 'asc' ? 'desc' : 'asc')} />
              </div>
            </div>
            {portCheckbox}
            <div {...stylex.props(styles.foot)}>
              <Button variant="primary" label={`Tampilkan ${rows.length} perangkat`} onClick={() => setSheetOpen(false)} />
            </div>
          </div>
        </BottomSheet>
      )}
    </div>
  )

  const list = !data ? (
    <DataState
      label="daftar perangkat"
      loading
      error={dataErr}
      onRetry={retryData}
      xstyle={styles.state}
      skeleton={<ListSkeleton label="Memuat daftar perangkat" />}
    />
  ) : !all.length ? (
    <div {...stylex.props(styles.pad)}>
      <EmptyState icon={<EmptyFigure name="Router" label="Router: belum ada perangkat" />}
        isCompact
        title="Belum ada perangkat"
        description="Tambahkan perangkat melalui mode edit pada peta Digital Twin untuk mulai memantau."
        actions={<Button size="sm" variant="secondary" label="Buka digital twin" href="/digital-twin" as={SpaLink} />}
      />
    </div>
  ) : !rows.length ? (
    <div {...stylex.props(styles.pad)}>
      <EmptyState icon={<EmptyFigure name="Sieve" label="Sieve: filter tanpa hasil" />}
        isCompact
        title="Tidak ada perangkat yang cocok"
        description="Ubah kombinasi filter status, jenis, gedung, port, atau kata kunci pencarian."
        actions={<Button size="sm" variant="secondary" label="Reset semua filter" onClick={resetFilters} />}
      />
    </div>
  ) : (
    <div ref={listRef} role="listbox" aria-label="Daftar perangkat" onKeyDown={nav.onKeyDown} {...stylex.props(u.fadeIn)}>
      {rows.map((d) => (
        <SplitOption key={d.id} id={d.id} href={hrefOf(d.id)} selected={d.id === id} tabbable={d.id === nav.tabbableId}>
          <ListRow
            lead={<DeviceIcon type={d.type} />}
            title={d.name}
            emphasis={d.st === 'down'}
            meta={
              <Meta
                items={[
                  <Fragment key="ip"><span {...stylex.props(styles.mono)}>{d.ip || 'tanpa IP'}</span></Fragment>,
                  // gedung + lantai satu item terakhir: nama gedung panjang ikut terpotong, bukan meluber
                  <Fragment key="at">{d.buildingName}{d.floorName && <><span aria-hidden="true" {...stylex.props(styles.dot)}>·</span>{d.floorName}</>}</Fragment>,
                ]}
                lastTitle={d.location}
              />
            }
            trail={<DeviceStatus tone={d.statusTone} />}
            trailSub={
              d.st === 'down' ? <span {...stylex.props(styles.err)}>timeout</span>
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
