// Inventaris perangkat (/perangkat, /perangkat/:id): panel terbelah. Kiri daftar dengan faset tersinkron URL (status, jenis
// termasuk Server, gedung, port, pencarian, urutan), kanan detail perangkat terpilih (DeviceDetail). Status live dari
// useDataStore + useLiveDevices; metrik dari /api/metrics.
import { Suspense, lazy, useEffect, useMemo, useRef, useState, type AnchorHTMLAttributes } from 'react'
import { ArrowDown, ArrowUp, ChevronDown, Search, SlidersHorizontal, X } from '../icons'
import { useAlarms } from '../alarms'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { IconButton } from '@astryxdesign/core/IconButton'
import { DropdownMenu } from '@astryxdesign/core/DropdownMenu'
import { Popover } from '@astryxdesign/core/Popover'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { TextInput } from '@astryxdesign/core/TextInput'
import { spacingVars } from '@astryxdesign/core/theme/tokens.stylex'
import * as stylex from '@stylexjs/stylex'
import { c } from '../styles/app.stylex'
import { STATUS_LABEL as STATUS } from '../labels'
import { t, fw, u } from '../styles/ui'
import DeviceIcon from '../components/DeviceIcon'
import { DeviceStatus, type DeviceStatusTone } from '../components/DeviceStatus'
import { PageHeader } from '../components/PageHeader'
import { ListRow } from '../components/Row'
import { ListSkeleton, SplitEmpty, SplitOption, SplitPane } from '../components/SplitPane'
import { PanelSkeleton } from '../components/Skeletons'
import { DataState } from '../components/DataState'
import { ChipRow } from '../components/ChipRow'
import { FacetList, type FacetOption } from '../components/FacetList'
import { usePhone } from '../shell/phone'
import { retryData, useDataStore } from '../dataStore'
import { countStatus, effStatus, useLiveDevices, type St } from '../live'
import { isAnomalyWarn } from '../telemetry'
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
// Sama dengan kata di subjudul pita dan label status baris (Peringatan), supaya satu keadaan satu nama
const FILTER_LABEL: Record<StatusFilter, string> = { all: 'Semua', up: STATUS.up, warn: STATUS.warning, down: STATUS.down, none: STATUS.unknown }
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
  chip: { display: 'inline-flex', alignItems: 'center', gap: spacingVars['--spacing-1'], maxWidth: '100%' },
  // Nama gedung terpilih membungkus, tidak dipotong
  chipLabel: { display: 'inline-block', whiteSpace: 'normal', textAlign: 'start', overflowWrap: 'anywhere' },
  sort: { marginInlineStart: 'auto', flexShrink: 0 },
  // Ponsel: Filter dan chip status satu baris; tombol Filter terpaku di awal, chip menggeser di sisanya
  phoneRow: { display: 'flex', alignItems: 'center', gap: spacingVars['--spacing-2'] },
  filterBtn: { flexShrink: 0 },
  // Chip menembus ke tepi layar (padding mengembalikan margin negatif ChipRow); pudar kanan supaya chip terpotong tidak terpotong keras
  chipScroll: {
    flexGrow: 1,
    minWidth: 0,
    marginInlineEnd: 'calc(var(--split-x) * -1)',
    paddingInlineEnd: 'var(--split-x)',
    overflow: 'hidden',
    WebkitMaskImage: 'linear-gradient(to right, black calc(100% - 24px), transparent)',
    maskImage: 'linear-gradient(to right, black calc(100% - 24px), transparent)',
  },
  // Segmen status selebar isinya (tidak pernah memotong "Peringatan 3"); bila lebih lebar dari daftar, digeser horizontal
  seg: { width: '100%', fontVariantNumeric: 'tabular-nums' },
  popover: { padding: spacingVars['--spacing-2'] },
  // Panel filter ponsel: menyatu di kepala daftar (bukan lembar modal), dipisah garis rambut
  sheet: {
    display: 'flex', flexDirection: 'column', gap: spacingVars['--spacing-4'], paddingBlock: spacingVars['--spacing-3'],
    borderTopWidth: 'var(--rule-w)', borderTopStyle: 'solid', borderTopColor: 'var(--rule-color)',
  },
  sheetHead: { display: 'flex', alignItems: 'center', justifyContent: 'space-between' },
  label: { color: c.muted, marginBlockEnd: spacingVars['--spacing-2'] },
  titleRow: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '0.5rem' },
  titleText: { color: c.fg },
  count: { fontVariantNumeric: 'tabular-nums', color: c.muted },
  actions: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '0.5rem' },
  state: { marginInline: 'var(--split-x)', marginBlock: '0.75rem' },
  pad: { paddingInline: 'var(--split-x)', paddingBlock: '0.75rem' },
  mono: { fontFamily: 'var(--font-mono)', whiteSpace: 'nowrap' },
  // Meta baris: IP lalu gedung · lantai; lokasi panjang turun ke baris kedua utuh, tidak dipotong
  meta: { color: c.muted, overflowWrap: 'anywhere' },
  dot: { marginInline: '0.375rem', color: c.subtle },
  err: { color: c.error },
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
            : isAnomalyWarn(score)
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
        .sort((a, b) => b.down - a.down || a.name.localeCompare(b.name, 'id', { numeric: true })),
    [data, mapDevs, live],
  )

  const activeTypes = csv(typeFilter).filter((t) => (TYPE_VALS as readonly string[]).includes(t))
  const activeBuildings = csv(buildingFilter).filter((v) => buildings.some((b) => b.id === v))

  // Tiap faset menghitung dari saringan LAIN, supaya angkanya menjawab "kalau ini saya pilih, ada berapa"
  const kw = q.trim().toLowerCase()
  const passes = (d: DeviceRow, skip?: 'status' | 'jenis' | 'gedung') => {
    if (skip !== 'status' && statusFilter !== 'all' && (statusFilter === 'warn' ? d.statusTone !== 'warning' : d.st !== statusFilter || (statusFilter === 'up' && d.statusTone === 'warning'))) return false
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
    up: statusBase.filter((d) => d.st === 'up' && d.statusTone !== 'warning').length, // Peringatan tidak dihitung dua kali
    warn: statusBase.filter((d) => d.statusTone === 'warning').length,
    down: statusBase.filter((d) => d.st === 'down').length,
    none: statusBase.filter((d) => d.st === 'none').length,
  }

  const filtered = all.filter((d) => passes(d))
  const mult = sortDir === 'asc' ? 1 : -1
  const rows = filtered.sort((a, b) => {
    let cmp = 0
    if (sortBy === 'name') {
      cmp = a.name.localeCompare(b.name, 'id', { numeric: true })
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
    return cmp !== 0 ? cmp * mult : a.name.localeCompare(b.name, 'id', { numeric: true })
  })

  const warn = all.filter((d) => d.statusTone === 'warning').length

  const activeCount = (activeTypes.length ? 1 : 0) + (activeBuildings.length ? 1 : 0) + (portFilter !== 'all' ? 1 : 0)
  const phone = usePhone()
  const [sheetOpen, setSheetOpen] = useState(false)
  const filterBtn = useRef<HTMLButtonElement>(null)
  // Panel filter ponsel ditutup: fokus kembali ke tombol yang membukanya, bukan ke <body>
  const closeSheet = () => { setSheetOpen(false); requestAnimationFrame(() => filterBtn.current?.focus()) }
  // Escape menutup panel dari mana pun fokusnya (termasuk tombol Filter sendiri)
  useEffect(() => {
    if (!sheetOpen) return
    // Escape di menu urut cukup menutup menunya, panel tetap terbuka
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented && !(e.target as Element | null)?.closest?.('[role=menu]')) { e.preventDefault(); closeSheet() } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [sheetOpen])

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
    <IconButton size="sm" variant="ghost" label={`Hapus saringan ${label}`} icon={<X aria-hidden="true" size={16} />} onClick={onClick} />
  )
  const sortArrow = sortDir === 'asc' ? <ArrowUp aria-hidden="true" size={16} /> : <ArrowDown aria-hidden="true" size={16} />
  // Satu kontrol urut untuk desktop dan panel filter ponsel (di ponsel tampil sebagai pil netral seperti chip filter)
  const sortMenu = (
    <DropdownMenu
      button={{ size: 'md', variant: phone ? 'secondary' : 'ghost', label: `Urut: ${SORT_LABEL[sortBy]}, ${sortDir === 'asc' ? 'naik' : 'turun'}`, icon: sortArrow, children: SORT_LABEL[sortBy] }}
      alignment={phone ? 'start' : 'end'}
      items={[
        ...SORT_VALS.map((k) => ({ id: k, label: SORT_LABEL[k], endContent: k === sortBy ? <span aria-label="dipakai">✓</span> : undefined, onClick: () => setSort(k) })),
        { type: 'divider' as const },
        { id: 'asc', label: 'Naik', endContent: sortDir === 'asc' ? <span aria-label="dipakai">✓</span> : undefined, onClick: () => setSortDir('asc') },
        { id: 'desc', label: 'Turun', endContent: sortDir === 'desc' ? <span aria-label="dipakai">✓</span> : undefined, onClick: () => setSortDir('desc') },
      ]}
    />
  )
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
        startIcon={<Search aria-hidden="true" size={phone ? 20 : 16} />}
        hasClear
        enterKeyHint="search"
        placeholder="Cari hostname, IP, atau lokasi"
        value={q}
        onChange={setQ}
        onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); nav.focusList() } }}
      />
      {phone ? (
        // Ponsel: 4-5 status > 3 segmen, jadi baris chip yang digeser; hitungan jadi teks di dalam chip
        <div {...stylex.props(styles.phoneRow)}>
          <span {...stylex.props(styles.filterBtn)}>
            <Button ref={filterBtn} size="md" variant="secondary" label={activeCount ? `Filter ${activeCount}` : 'Filter'} aria-expanded={sheetOpen} aria-controls="perangkat-filter" icon={<SlidersHorizontal aria-hidden="true" size={16} />} onClick={() => setSheetOpen(!sheetOpen)} />
          </span>
          <div {...stylex.props(styles.chipScroll)}>
            <ChipRow
              label="Saring status"
              value={statusFilter}
              onChange={setStatusFilter}
              chips={segments.map((v) => ({ value: v, label: v === 'all' ? FILTER_LABEL[v] : `${FILTER_LABEL[v]} ${statusCount[v]}` }))}
            />
          </div>
        </div>
      ) : (
        <SegmentedControl label="Saring status" value={statusFilter} onChange={(v) => setStatusFilter(v as StatusFilter)} size="sm" layout="fill" xstyle={styles.seg}>
          {segments.map((v) => (
            <SegmentedControlItem key={v} value={v} label={v === 'all' ? FILTER_LABEL[v] : `${FILTER_LABEL[v]} ${statusCount[v]}`} />
          ))}
        </SegmentedControl>
      )}
      {/* Ponsel tanpa saringan aktif: tanpa wadah kosong supaya tidak menambah celah header */}
      {(!phone || activeCount > 0) && <div {...stylex.props(styles.chips)}>
        {!phone && (
          facets.map((f) => (
            <span key={f.key} {...stylex.props(styles.chip)}>
              <Popover
                label={`Saring ${f.key.toLowerCase()}`}
                placement="below"
                alignment="start"
                width={320}
                content={<div {...stylex.props(styles.popover)}><FacetList label={f.key} options={f.options} selected={f.selected} onChange={f.set} /></div>}
              >
                <Button size="md" variant="secondary" label={chipText(f)} endContent={<ChevronDown aria-hidden="true" size={16} />}>
                  <span {...stylex.props(styles.chipLabel)}>{chipText(f)}</span>
                </Button>
              </Popover>
              {f.selected.length > 0 && removeButton(f.key, () => f.set([]))}
            </span>
          ))
        )}
        {/* Hanya bila 2+ saringan aktif: satu saringan sudah punya tombol hapusnya sendiri (×, Semua, hapus pencarian) */}
        {!phone && activeCount + (statusFilter !== 'all' ? 1 : 0) + (kw ? 1 : 0) >= 2 && <Button size="md" variant="ghost" label="Reset filter" onClick={resetFilters} />}
        {phone && facets.filter((f) => f.selected.length).map((f) => (
          <span key={f.key} {...stylex.props(styles.chip)}>
            <span {...stylex.props(styles.chipLabel)}>{chipText(f)}</span>
            <IconButton size="md" variant="ghost" label={`Hapus saringan ${f.key}`} icon={<X aria-hidden="true" size={16} />} onClick={() => f.set([])} />
          </span>
        ))}
      </div>}
      {!phone && (
        <div {...stylex.props(styles.actions)}>
          {portCheckbox}
          <span {...stylex.props(styles.sort)}>
            {sortMenu}
          </span>
        </div>
      )}
      {phone && sheetOpen && (
        <div id="perangkat-filter" role="region" aria-label="Filter perangkat" {...stylex.props(styles.sheet)}>
            <div {...stylex.props(styles.sheetHead)}>
              <span {...stylex.props(t.body, fw.title, styles.titleText)}>Filter</span>
              <Button size="md" variant="ghost" label="Reset filter" onClick={resetFilters} />
            </div>
            <div>
              <p {...stylex.props(t.caption, styles.label)}>Jenis</p>
              <FacetList inline label="Jenis" options={typeOptions} selected={activeTypes} onChange={(v) => setTypeFilter(v.join(','))} />
            </div>
            <div>
              <p {...stylex.props(t.caption, styles.label)}>Gedung</p>
              <FacetList inline label="Gedung" options={buildingOptions} selected={activeBuildings} onChange={(v) => setBuildingFilter(v.join(','))} />
            </div>
            <div>
              <p {...stylex.props(t.caption, styles.label)}>Urutkan</p>
              {sortMenu}
            </div>
            {portCheckbox}
            {/* Saringan langsung berlaku (FacetList): tombol ini hanya menutup panel */}
            <Button size="md" variant="primary" label="Selesai" onClick={closeSheet} />
        </div>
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
        actions={<Button size="sm" variant="secondary" label="Reset filter" onClick={resetFilters} />}
      />
    </div>
  ) : (
    <div ref={listRef} role="listbox" aria-label="Daftar perangkat" onKeyDown={nav.onKeyDown} {...stylex.props(u.fadeIn)}>
      {rows.map((d) => (
        <SplitOption key={d.id} id={d.id} href={hrefOf(d.id)} selected={d.id === id} tabbable={d.id === nav.tabbableId} twoLine>
          <ListRow
            lead={<DeviceIcon type={d.type} />}
            title={d.name}
            emphasis={d.st === 'down'}
            meta={
              <span {...stylex.props(t.caption, styles.meta)}>
                <span {...stylex.props(styles.mono)}>{d.ip || 'tanpa IP'}</span>
                <span aria-hidden="true" {...stylex.props(styles.dot)}>·</span>
                {d.buildingName}
                {d.floorName && <><span aria-hidden="true" {...stylex.props(styles.dot)}>·</span>{d.floorName}</>}
              </span>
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
        listKey={[statusFilter, kw, typeFilter, buildingFilter, portFilter, sortBy, sortDir].join('|')}
        band={
          <PageHeader
            // L8/H15: saat detail terbuka, h1 dipegang nama perangkat di panel detail
            as={id ? 'h2' : 'h1'}
            density="compact"
            title="Perangkat"
            subtitle={data ? [`${all.filter((d) => d.st === 'up' && d.statusTone !== 'warning').length} normal`, warn ? `${warn} peringatan` : '', `${counts.down} mati`].filter(Boolean).join(' · ') : undefined} // urutan sama dengan segmen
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
