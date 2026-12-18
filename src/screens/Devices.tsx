// Inventaris perangkat (/perangkat, /perangkat/:id). Desktop: tabel (bilah alat 64, kepala 40, baris 52) dikelompokkan
// "Perlu perhatian", "Terputus", lalu Normal; perangkat terpilih membuka panel detail 400 di kanan (kolom Model dan Alarm
// disembunyikan). Ponsel (< lg): daftar dua baris; detail jadi halaman sendiri dengan tombol kembali.
// Saringan (status, jenis termasuk Server, gedung, port, pencarian), urutan, halaman, dan form (?form=baru|ubah)
// tersinkron ke URL. Status live dari useDataStore + useLiveDevices, metrik dari /api/metrics, garis latensi dari /api/nms.
import { Suspense, lazy, useEffect, useMemo, useRef, useState, type AnchorHTMLAttributes, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import { ArrowDown, ArrowLeft, ArrowUp, Check, ChevronDown, ChevronLeft, ChevronRight, Download, Plus, Search, SlidersHorizontal, X } from '../icons'
import { useAlarms } from '../alarms'
import { Notice } from '../components/Notice'
import { Badge, Button, CheckboxInput, DropdownMenu, EmptyState, IconButton, Popover, TextInput, type BadgeVariant } from '../ui'
import { DeviceStatus } from '../components/DeviceStatus'
import { PageHeader } from '../components/PageHeader'
import { ListSkeleton } from '../components/SplitPane'
import { PanelSkeleton } from '../components/Skeletons'
import { DataState } from '../components/DataState'
import { FacetList, type FacetOption } from '../components/FacetList'
import { usePhone } from '../shell/phone'
import { retryData, useDataStore } from '../dataStore'
import { effStatus, fmtAgo, nms, useLiveDevices, type Nms } from '../live'
import { isAnomalyWarn } from '../telemetry'
import { refreshMetrics, useMetrics } from '../metrics/client'
import { nearlyFull, portUsage } from '../ports'
import { unit } from '../format'
import { devicePath, navigate, onLinkClick, useQueryState, useRoute } from '../router'
import { canEdit, useMe } from '../collab'
import { Sparkline } from '../formwork/Sparkline'
import Shell from '../shell/Shell'
import { useSplitNav } from '../splitNav'
import { EmptyFigure } from '../components/EmptyFigure'
import { cn } from '../ui/cn'
import {
  DIR_VALS, FILTER_LABEL, PORT_VALS, SORT_LABEL, SORT_VALS, STATUS_VALS, TYPE_LABEL, TYPE_VALS,
  buildRows, countByStatus, devicesCsv, matchStatus, paginate, place, reason, sortRows, typeSummary,
  type DeviceRow, type SortKey, type SortOrder, type StatusFilter,
} from './devicesModel'
import { StatusGlyph, StatusWord, TypeTile } from './deviceGlyphs'
import { DeviceForm } from './DeviceForm'

// Detail membawa peta (maplibre): dimuat saat perangkat pertama dipilih, bukan bersama daftar
const DeviceDetailPane = lazy(() => import('./DeviceDetail'))

// Tautan untuk Button: tetap navigasi SPA, tanpa muat ulang halaman
const SpaLink = (props: AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...props} onClick={(e) => onLinkClick(e)} />

type PortFilter = 'all' | 'full'
const FORM_VALS = ['', 'baru', 'ubah'] as const
type FormMode = (typeof FORM_VALS)[number]
const PAGE_SIZE = 25
// Nilai multi-pilih di URL dipisah koma: ?gedung=a,d
const csv = (v: string) => v.split(',').filter(Boolean)
const ms = (v: number) => unit(v, 'ms', v < 10 ? 1 : 0)
const NUM = 'tabular-nums slashed-zero'
const FOCUS = 'outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent'

// Kolom tabel desktop (Nama, Status, Lokasi, IP, Model, Latensi 24 jam, Alarm). Panel detail terbuka: tanpa Model dan Alarm.
const COLS_FULL: CSSProperties = { gridTemplateColumns: 'minmax(12rem, 2fr) minmax(9rem, 1.2fr) minmax(8rem, 1.1fr) minmax(7rem, 0.9fr) minmax(7rem, 1fr) minmax(10rem, 1.3fr) 5rem' }
const COLS_NARROW: CSSProperties = { gridTemplateColumns: 'minmax(11rem, 2fr) minmax(6rem, 0.9fr) minmax(6rem, 1fr) minmax(7rem, 1fr) minmax(8rem, 1.2fr)' }

const ALARM_BADGE: Partial<Record<DeviceRow['tone'], BadgeVariant>> = { down: 'error', warning: 'warning' }
const LAT_TEXT: Partial<Record<DeviceRow['tone'], string>> = { down: 'text-error', warning: 'text-warning', cut: 'text-muted' }

function downloadCsv(text: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  const d = new Date()
  a.download = `netmap-perangkat-${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}.csv`
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 0)
}

export default function Devices({ id }: { id?: string }) {
  const devs = useMetrics((s) => s.devices)
  const metricsAt = useMetrics((s) => s.at)
  const metricsErr = useMetrics((s) => s.error)
  const data = useDataStore((s) => s.data)
  const dataErr = useDataStore((s) => s.error)
  const live = useLiveDevices()
  const maint = useAlarms((s) => s.maint)
  const alarms = useAlarms((s) => s.active)
  const role = useMe((s) => s.role)
  const editor = canEdit(role)
  const phone = usePhone()

  // Semua filter & urutan tersinkron ke URL agar bertahan saat Back/Forward
  const [statusFilter, setStatusRaw] = useQueryState<StatusFilter>('status', 'all', STATUS_VALS)
  const [typeFilter, setTypeRaw] = useQueryState<string>('jenis', '')
  const [buildingFilter, setBuildingRaw] = useQueryState<string>('gedung', '')
  const [portFilter, setPortRaw] = useQueryState<PortFilter>('port', 'all', PORT_VALS)
  const [q, setQRaw] = useQueryState<string>('q', '')
  const [sortBy, setSortBy] = useQueryState<SortKey>('urut', 'name', SORT_VALS)
  const [sortDir, setSortDir] = useQueryState<SortOrder>('arah', 'asc', DIR_VALS)
  const [pageParam, setPage] = useQueryState<string>('hal', '')
  const [form, setForm] = useQueryState<FormMode>('form', '', FORM_VALS)
  // Saringan baru: kembali ke halaman 1
  const first = <T,>(set: (v: T) => void) => (v: T) => { set(v); setPage('') }
  const setStatusFilter = first(setStatusRaw)
  const setTypeFilter = first(setTypeRaw)
  const setBuildingFilter = first(setBuildingRaw)
  const setPortFilter = first(setPortRaw)
  const setQ = first(setQRaw)

  // Garis latensi 24 jam per perangkat: satu permintaan untuk semua baris, diulang tiap sinkron metrik
  const [series, setSeries] = useState<Nms['devices'] | null>(null)
  useEffect(() => {
    let alive = true
    nms().then((r) => { if (alive) setSeries(r.devices) }, () => { /* tanpa garis; angka tetap dari metrik */ })
    return () => { alive = false }
  }, [metricsAt])

  const ports = useMemo(
    () => new Map((data?.devices.features ?? []).map((f) => [f.properties.id, portUsage(f.properties, data!.links)])),
    [data],
  )
  const metricsById = useMemo(() => new Map((devs ?? []).map((m) => [m.id, m])), [devs])
  const maintSet = useMemo(() => new Set(maint), [maint])
  const all: DeviceRow[] = useMemo(
    () => (data ? buildRows({ data, live, st: (p) => effStatus(p, live), metrics: metricsById, maint: maintSet, isWarn: isAnomalyWarn, ports }) : []),
    [data, live, metricsById, maintSet, ports],
  )
  // Satu alarm per perangkat: yang masih terbuka atau sedang ditangani
  const alarmOf = useMemo(() => {
    const m = new Map<string, number>()
    for (const a of alarms) if (a.state !== 'resolved' && !m.has(a.device)) m.set(a.device, a.id)
    return m
  }, [alarms])

  const buildings = useMemo(
    () =>
      (data?.buildings ?? [])
        .map((b) => {
          const mine = all.filter((d) => d.building === b.id)
          return { id: b.id, name: b.name.trim(), total: mine.length, down: mine.filter((d) => d.tone === 'down').length }
        })
        .filter((b) => b.total > 0)
        .sort((a, b) => b.down - a.down || a.name.localeCompare(b.name, 'id', { numeric: true })),
    [data, all],
  )

  const activeTypes = csv(typeFilter).filter((t) => (TYPE_VALS as readonly string[]).includes(t))
  const activeBuildings = csv(buildingFilter).filter((v) => buildings.some((b) => b.id === v))

  // Tiap faset menghitung dari saringan LAIN, supaya angkanya menjawab "kalau ini saya pilih, ada berapa"
  const kw = q.trim().toLowerCase()
  const passes = (d: DeviceRow, skip?: 'status' | 'jenis' | 'gedung') => {
    if (skip !== 'status' && !matchStatus(d, statusFilter)) return false
    if (skip !== 'jenis' && activeTypes.length && !activeTypes.includes(d.type)) return false
    if (skip !== 'gedung' && activeBuildings.length && !activeBuildings.includes(d.building)) return false
    if (portFilter === 'full' && (!d.portUse || !nearlyFull(d.portUse))) return false
    return !kw || `${d.name} ${d.ip} ${d.id} ${d.buildingName} ${d.floorName} ${d.room}`.toLowerCase().includes(kw)
  }
  const facet = (key: 'jenis' | 'gedung', value: string, label: string): FacetOption => {
    const hit = all.filter((d) => (key === 'jenis' ? d.type : d.building) === value && passes(d, key))
    return { value, label, total: hit.length, down: hit.filter((d) => d.tone === 'down').length }
  }
  const typeOptions = TYPE_VALS.map((t) => facet('jenis', t, TYPE_LABEL[t]!))
  const buildingOptions = buildings.map((b) => facet('gedung', b.id, b.name))
  const statusCount = countByStatus(all.filter((d) => passes(d, 'status')))

  const rows = sortRows(all.filter((d) => passes(d)), sortBy, sortDir)
  const pg = paginate(rows, Number(pageParam) || 1, PAGE_SIZE)
  const pageRows = pg.sections.flatMap((s) => s.rows)

  const activeCount = (activeTypes.length ? 1 : 0) + (activeBuildings.length ? 1 : 0) + (portFilter !== 'all' ? 1 : 0)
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
    setStatusRaw('all')
    setTypeRaw('')
    setBuildingRaw('')
    setPortRaw('all')
    setQRaw('')
    setPage('')
  }
  const setSort = (k: SortKey) => {
    setSortBy(k)
    setSortDir(k === 'name' || k === 'status' ? 'asc' : 'desc')
  }

  // Seleksi hidup di URL (/perangkat/:id); filter di query string ikut terbawa saat berpindah perangkat (form dan tab tidak)
  const search = useRoute((s) => s.search)
  const keep = (s: string) => {
    const p = new URLSearchParams(s)
    p.delete('form')
    p.delete('tab')
    const t = p.toString()
    return t ? `?${t}` : ''
  }
  const hrefOf = (rid: string) => `${devicePath(rid)}${keep(search)}`
  const closeDetail = () => navigate(`/perangkat${keep(search)}`)
  const detailRef = useRef<HTMLElement | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const nav = useSplitNav({
    ids: pageRows.map((d) => d.id),
    selectedId: id ?? null,
    onSelect: (rid) => navigate(hrefOf(rid), { replace: true }),
    onOpen: (rid) => navigate(hrefOf(rid)),
    onClear: closeDetail,
    listRef,
    detailRef,
  })

  const crumbs = [{ label: 'Jaringan kampus', href: '/' }, { label: 'Perangkat', href: id ? `/perangkat${keep(search)}` : undefined }, ...(id ? [{ label: all.find((d) => d.id === id)?.name ?? metricsById.get(id)?.name ?? id }] : [])] // H15: nama, bukan ID

  const facets = [
    { key: 'Jenis', options: typeOptions, selected: activeTypes, set: (v: string[]) => setTypeFilter(v.join(',')) },
    { key: 'Gedung', options: buildingOptions, selected: activeBuildings, set: (v: string[]) => setBuildingFilter(v.join(',')) },
  ]
  const chipText = (f: (typeof facets)[number]) => (f.selected.length ? f.options.filter((o) => f.selected.includes(o.value)).map((o) => o.label).join(', ') : 'Semua')
  const removeButton = (label: string, onClick: () => void) => (
    <IconButton size="sm" variant="ghost" label={`Hapus saringan ${label}`} icon={<X aria-hidden="true" size={16} />} onClick={onClick} />
  )
  const sortArrow = sortDir === 'asc' ? <ArrowUp aria-hidden="true" size={16} /> : <ArrowDown aria-hidden="true" size={16} />
  const tick = <Check aria-label="dipakai" size={16} />
  // Urutan berlaku di dalam tiap grup; grup bermasalah tetap di atas
  const sortMenu = (
    <DropdownMenu
      button={{ size: 'sm', variant: 'secondary', label: `Urut: ${SORT_LABEL[sortBy]}, ${sortDir === 'asc' ? 'naik' : 'turun'}`, icon: sortArrow, children: SORT_LABEL[sortBy] }}
      alignment="start"
      hasChevron
      items={[
        ...SORT_VALS.map((k) => ({ id: k, label: SORT_LABEL[k], endContent: k === sortBy ? tick : undefined, onClick: () => setSort(k) })),
        { type: 'divider' as const },
        { id: 'asc', label: 'Naik', endContent: sortDir === 'asc' ? tick : undefined, onClick: () => setSortDir('asc') },
        { id: 'desc', label: 'Turun', endContent: sortDir === 'desc' ? tick : undefined, onClick: () => setSortDir('desc') },
      ]}
    />
  )
  const portCheckbox = <CheckboxInput size="sm" label="Port hampir penuh" value={portFilter === 'full'} onChange={(on) => setPortFilter(on ? 'full' : 'all')} />
  // "Terputus" dan "Tanpa data" hanya muncul bila memang ada, supaya baris chip tetap muat
  const chips = STATUS_VALS.filter((v) => (v !== 'none' && v !== 'cut') || statusCount[v] > 0 || statusFilter === v)
  const anyFilter = activeCount + (statusFilter !== 'all' ? 1 : 0) + (kw ? 1 : 0)

  const statusChips = (
    <div role="radiogroup" aria-label="Saring status" className={cn('flex items-center gap-2', phone && '-mx-split overflow-x-auto overscroll-x-contain px-split scrollbar-none')}>
      {chips.map((v) => {
        const on = v === statusFilter
        return (
          <button
            key={v}
            // native: chip saring berbentuk kapsul dengan ikon status, kata, dan angka; primitif belum punya chip radio
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => setStatusFilter(v)}
            className={cn(
              'inline-flex h-8 shrink-0 cursor-pointer items-center gap-2 rounded-pill border px-3 text-secondary font-title whitespace-nowrap ctl-motion coarse:h-11',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
              on ? 'border-accent bg-surface-accent text-accent' : 'border-border-emphasized bg-surface text-fg hover:bg-background-muted',
            )}
          >
            {on ? <Check aria-hidden="true" size={16} /> : v !== 'all' && <StatusGlyph tone={v === 'warn' ? 'warning' : v === 'none' ? 'unknown' : v} />}
            <span>{FILTER_LABEL[v]}</span>
            <span className={cn(NUM, on ? 'text-accent' : 'text-muted')}>{statusCount[v]}</span>
          </button>
        )
      })}
    </div>
  )

  const searchInput = (
    <TextInput
      size="sm"
      type="search"
      label="Cari nama, IP, atau ruang"
      isLabelHidden
      startIcon={<Search aria-hidden="true" size={16} />}
      hasClear
      enterKeyHint="search"
      placeholder={phone ? 'Cari nama, IP, atau ruang' : 'Cari perangkat'}
      value={q}
      onChange={setQ}
      className={phone ? 'w-full' : 'w-56'}
      onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); nav.focusList() } }}
    />
  )

  const facetTriggers = facets.map((f) => (
    <span key={f.key} className="inline-flex max-w-full items-center gap-1">
      <Popover
        label={`Saring ${f.key.toLowerCase()}`}
        placement="below"
        alignment="start"
        width={320}
        content={<div className="p-2"><FacetList label={f.key} options={f.options} selected={f.selected} onChange={f.set} /></div>}
      >
        <Button size="sm" variant="secondary" label={`${f.key}: ${chipText(f)}`} endContent={<ChevronDown aria-hidden="true" size={16} />} />
      </Popover>
      {f.selected.length > 0 && removeButton(f.key, () => f.set([]))}
    </span>
  ))

  // Opsi yang jarang dipakai (urut, port penuh) di satu popover; saat panel detail terbuka faset juga pindah ke sini
  const moreOptions = (
    <Popover
      label="Opsi daftar"
      placement="below"
      alignment="end"
      width={288}
      content={(
        <div className="flex flex-col gap-4 p-4">
          {id && <div className="flex flex-col items-start gap-2">{facetTriggers}</div>}
          <div className="flex flex-col items-start gap-2">
            <span className="text-caption text-muted">Urutkan dalam grup</span>
            {sortMenu}
          </div>
          {portCheckbox}
          {/* Hanya bila 2+ saringan aktif: satu saringan sudah punya tombol hapusnya sendiri */}
          {anyFilter >= 2 && <Button size="sm" variant="ghost" label="Reset filter" onClick={resetFilters} />}
        </div>
      )}
    >
      <IconButton size="sm" variant="ghost" label={activeCount ? `Opsi daftar, ${activeCount} saringan aktif` : 'Opsi daftar'} icon={<SlidersHorizontal aria-hidden="true" size={16} />} />
    </Popover>
  )

  const toolbar = phone ? (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <div className="min-w-0 grow">{searchInput}</div>
        <span className="shrink-0">
          <IconButton ref={filterBtn} size="md" variant="secondary" label={activeCount ? `Filter ${activeCount}` : 'Filter'} aria-expanded={sheetOpen} aria-controls="perangkat-filter" icon={<SlidersHorizontal aria-hidden="true" size={16} />} onClick={() => setSheetOpen(!sheetOpen)} />
        </span>
      </div>
      {statusChips}
      {activeCount > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          {facets.filter((f) => f.selected.length).map((f) => (
            <span key={f.key} className="inline-flex max-w-full items-center gap-1 text-secondary text-fg">
              <span className="wrap-anywhere">{f.key}: {chipText(f)}</span>
              {removeButton(f.key, () => f.set([]))}
            </span>
          ))}
        </div>
      )}
      {sheetOpen && (
        <div id="perangkat-filter" role="region" aria-label="Filter perangkat" className="flex flex-col gap-4 py-3 rule-t">
          <div className="flex items-center justify-between">
            <span className="text-body font-title text-fg">Filter</span>
            <Button size="sm" variant="ghost" label="Reset filter" onClick={resetFilters} />
          </div>
          <div>
            <p className="mb-2 text-caption text-muted">Jenis</p>
            <FacetList inline label="Jenis" options={typeOptions} selected={activeTypes} onChange={(v) => setTypeFilter(v.join(','))} />
          </div>
          <div>
            <p className="mb-2 text-caption text-muted">Gedung</p>
            <FacetList inline label="Gedung" options={buildingOptions} selected={activeBuildings} onChange={(v) => setBuildingFilter(v.join(','))} />
          </div>
          <div>
            <p className="mb-2 text-caption text-muted">Urutkan dalam grup</p>
            {sortMenu}
          </div>
          {portCheckbox}
          {/* Saringan langsung berlaku (FacetList): tombol ini hanya menutup panel */}
          <Button size="md" variant="primary" label="Selesai" onClick={closeSheet} />
        </div>
      )}
    </div>
  ) : (
    <div className="flex min-h-16 flex-wrap items-center gap-2 py-3">
      {statusChips}
      <span className="grow" />
      {!id && facetTriggers}
      {id ? (
        <Popover label="Cari perangkat" placement="below" alignment="end" width={288} content={<div className="p-3">{searchInput}</div>}>
          <IconButton size="sm" variant="ghost" label={kw ? `Cari: ${q}` : 'Cari perangkat'} icon={<Search aria-hidden="true" size={16} />} />
        </Popover>
      ) : searchInput}
      {moreOptions}
    </div>
  )

  const cols = id ? COLS_NARROW : COLS_FULL
  const since = (d: DeviceRow) => (d.tone !== 'up' && d.tone !== 'unknown' && d.since ? fmtAgo(d.since) : undefined)
  const latencyCell = (d: DeviceRow) => {
    const vals = (series?.[d.id]?.series ?? []).map((p) => p.avg).filter((v): v is number => typeof v === 'number')
    const dead = d.tone === 'down' || d.tone === 'cut'
    return (
      <span className="flex min-w-0 items-center justify-end gap-3">
        {vals.length > 1 && !dead && <Sparkline values={vals} label={`Latensi 24 jam ${d.name}`} tone={d.tone === 'warning' ? 'warning' : 'neutral'} width={72} height={24} />}
        <span className={cn('shrink-0 text-end text-body', NUM, LAT_TEXT[d.tone] ?? 'text-fg')}>
          {dead ? 'Tidak ada' : d.latencyMs !== undefined && d.latencyMs !== null ? ms(d.latencyMs) : '-'}
        </span>
      </span>
    )
  }

  const row = (d: DeviceRow) => {
    const selected = d.id === id
    const alarm = alarmOf.get(d.id)
    const common = {
      'data-id': d.id,
      href: hrefOf(d.id),
      role: 'option',
      'aria-selected': selected,
      tabIndex: d.id === nav.tabbableId ? 0 : -1,
      onClick: (e: MouseEvent<HTMLAnchorElement>) => onLinkClick(e),
    } as const
    if (phone) {
      const after = d.tone === 'warning' ? reason(d, ms) : since(d)
      return (
        <a key={d.id} {...common} className={cn('flex min-h-18 items-center gap-3 py-3 rule-b last:border-b-0', FOCUS, selected && 'bg-surface-accent')}>
          <TypeTile type={d.type} tone={d.tone} size="md" />
          <span className="flex min-w-0 grow flex-col">
            <span className="truncate text-body text-fg">{d.name}</span>
            <span className={cn('truncate text-caption text-muted', NUM)}>{[d.buildingName, d.floorName.replace(/^Lantai\s*/i, 'Lt '), d.ip || 'tanpa IP'].filter(Boolean).join(' · ')}</span>
          </span>
          <span className="flex max-w-36 shrink-0 flex-col items-end gap-1 text-end">
            {d.tone === 'up' || d.tone === 'unknown' ? <DeviceStatus tone={d.tone} /> : <StatusWord tone={d.tone} after={after} className="text-caption" />}
            <span className="text-caption text-muted">{TYPE_LABEL[d.type] ?? 'Perangkat'}</span>
          </span>
        </a>
      )
    }
    return (
      <a
        key={d.id}
        {...common}
        style={cols}
        className={cn('relative grid min-h-13 items-center gap-4 px-4 py-2 rule-b last:border-b-0', FOCUS, selected ? 'bg-surface-accent' : 'hover:bg-background-muted')}
      >
        {selected && <span aria-hidden="true" className="absolute inset-y-0 start-0 w-1 bg-accent" />}
        <span className="flex min-w-0 items-center gap-3">
          <TypeTile type={d.type} tone={d.tone} />
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-body text-fg">{d.name}</span>
            <span className={cn('truncate text-caption text-muted', NUM)}>{reason(d, ms)}</span>
          </span>
        </span>
        <StatusWord tone={d.tone} after={id ? undefined : since(d)} className="min-w-0" />
        <span className="flex min-w-0 flex-col text-caption">
          <span className="truncate text-fg">{id ? [d.buildingName, d.floorName.replace(/^Lantai\s*/i, 'Lt ')].filter(Boolean).join(' · ') : place(d)}</span>
          {!id && d.room && <span className="truncate text-muted">{d.room}</span>}
        </span>
        <span className={cn('truncate text-body text-fg', NUM)}>{d.ip || 'tanpa IP'}</span>
        {!id && <span className={cn('truncate text-body', d.model ? 'text-fg' : 'text-muted')}>{d.model || '-'}</span>}
        {latencyCell(d)}
        {!id && (
          <span className="flex justify-end">
            {alarm ? <Badge label={`#${alarm}`} variant={ALARM_BADGE[d.tone] ?? 'neutral'} className={NUM} /> : <span className="text-muted">-</span>}
          </span>
        )}
      </a>
    )
  }

  const tableHead = !phone && data && rows.length > 0 && (
    <div style={cols} aria-hidden="true" className="grid h-10 items-center gap-4 px-4 text-caption text-muted rule-b">
      <span>Nama</span>
      <span>Status</span>
      <span>Lokasi</span>
      <span>IP</span>
      {!id && <span>Model</span>}
      <span className="text-end">Latensi 24 jam</span>
      {!id && <span className="text-end">Alarm</span>}
    </div>
  )

  const empty = (node: ReactNode) => <div className="flex min-h-70 items-center justify-center px-4 py-8">{node}</div>
  const list = !data ? (
    <DataState
      label="daftar perangkat"
      loading
      error={dataErr}
      onRetry={retryData}
      className="m-4"
      skeleton={<ListSkeleton label="Memuat daftar perangkat" />}
    />
  ) : !all.length ? empty(
    <EmptyState icon={<EmptyFigure name="Router" label="Router: belum ada perangkat" />}
      isCompact
      title="Belum ada perangkat"
      description={editor ? 'Tambah perangkat di sini atau lewat mode edit peta Digital twin untuk mulai memantau.' : 'Perangkat ditambahkan lewat mode edit peta Digital twin.'}
      actions={editor
        ? <Button size="md" variant="secondary" label="Tambah perangkat" onClick={() => setForm('baru')} />
        : <Button size="md" variant="secondary" label="Buka digital twin" href="/digital-twin" as={SpaLink} />}
    />,
  ) : !rows.length ? empty(
    <EmptyState icon={<EmptyFigure name="Sieve" label="Sieve: filter tanpa hasil" />}
      isCompact
      title="Tidak ada perangkat yang cocok"
      description="Ubah kombinasi filter status, jenis, gedung, port, atau kata kunci pencarian."
      actions={<Button size="md" variant="secondary" label="Reset filter" onClick={resetFilters} />}
    />,
  ) : (
    <div ref={listRef} role="listbox" aria-label="Daftar perangkat" onKeyDown={nav.onKeyDown} className="fade-in">
      {pg.sections.map((s) => (
        <div key={s.key} role="group" aria-label={`${s.label}, ${s.total}`}>
          <div aria-hidden="true" className={cn('flex min-w-0 items-center text-caption text-muted', phone ? 'pt-4 pb-1' : 'h-10 bg-background-muted px-4 rule-b')}>
            <span className={cn('shrink-0 font-title text-fg', NUM)}>{s.label} · {s.total}</span>
            {s.key === 'cut' && !phone && <span className="ms-2 truncate">di bawah perangkat yang mati, tidak dihitung sebagai mati</span>}
          </div>
          {s.rows.map(row)}
        </div>
      ))}
    </div>
  )

  const footer = data && rows.length > 0 && (
    <div className={cn('flex items-center justify-between gap-4 text-caption text-muted', phone ? 'py-4' : 'h-14 px-4 rule-t')}>
      <span className={NUM}>Menampilkan {pg.from}–{pg.to} dari {rows.length}</span>
      {pg.pages > 1 && (
        <span className="flex items-center gap-2">
          <span className={NUM}>Halaman {pg.page} dari {pg.pages}</span>
          <IconButton size="sm" variant="ghost" label="Halaman sebelumnya" isDisabled={pg.page <= 1} icon={<ChevronLeft aria-hidden="true" size={16} />} onClick={() => setPage(pg.page - 1 > 1 ? String(pg.page - 1) : '')} />
          <IconButton size="sm" variant="ghost" label="Halaman berikutnya" isDisabled={pg.page >= pg.pages} icon={<ChevronRight aria-hidden="true" size={16} />} onClick={() => setPage(String(pg.page + 1))} />
        </span>
      )}
    </div>
  )

  const header = (
    <PageHeader
      // L8/H15: saat detail terbuka, h1 dipegang nama perangkat di panel detail
      as={id ? 'h2' : 'h1'}
      title="Perangkat"
      subtitle={data ? [`${all.length} perangkat`, id ? '' : typeSummary(all), phone || id ? '' : 'yang bermasalah selalu di atas'].filter(Boolean).join(' · ') : undefined}
      actions={phone ? undefined : (
        <>
          <Button size="md" variant="secondary" label={id ? 'Ekspor' : 'Ekspor CSV'} icon={<Download aria-hidden="true" size={16} />} isDisabled={!rows.length} onClick={() => downloadCsv(devicesCsv(rows))} />
          {editor && <Button size="md" variant="primary" label="Tambah perangkat" icon={<Plus aria-hidden="true" size={16} />} onClick={() => setForm('baru')} />}
        </>
      )}
    />
  )

  const notices = (
    <>
      {dataErr && data && (
        <Notice
          status="error"
          title="Gagal memuat data perangkat"
          description={dataErr}
          action={<Button size="sm" variant="secondary" label="Muat ulang" onClick={() => void useDataStore.getState().load()} />}
        />
      )}
      {metricsErr && !devs && (
        <Notice
          status="warning"
          title="Metrik perangkat belum tersedia"
          description={`Latensi dan skor anomali gagal dimuat (${metricsErr}). Status ping live tetap tampil.`}
          action={<Button size="sm" variant="secondary" label="Coba lagi" onClick={() => void refreshMetrics()} />}
        />
      )}
    </>
  )

  const editDevice = id ? data?.devices.features.find((f) => f.properties.id === id)?.properties : undefined
  const formNode = editor && (form === 'baru' || (form === 'ubah' && editDevice)) && (
    <DeviceForm
      key={form === 'ubah' ? `ubah-${id}` : 'baru'}
      mode={form === 'baru' ? 'add' : 'edit'}
      device={form === 'ubah' ? editDevice : undefined}
      phone={phone}
      onClose={() => setForm('')}
      onSaved={(nid) => (form === 'baru' ? navigate(hrefOf(nid)) : setForm(''))}
    />
  )

  const detail = id && (
    <Suspense fallback={<PanelSkeleton label="Memuat detail perangkat" />}>
      <DeviceDetailPane key={id} id={id} row={all.find((d) => d.id === id)} onClose={closeDetail} onEdit={editor ? () => setForm('ubah') : undefined} phone={phone} />
    </Suspense>
  )

  const listView = (
    <div className={cn('flex w-full flex-col', phone ? 'gap-4' : 'mx-auto max-w-360 gap-4 px-8 pt-8 pb-12')}>
      {header}
      {notices}
      {toolbar}
      <section aria-label="Tabel perangkat" className={cn(!phone && 'overflow-hidden rounded-card border border-border bg-surface')}>
        {tableHead}
        {list}
        {footer}
      </section>
    </div>
  )

  return (
    <Shell
      crumbs={crumbs}
      bleed="split"
      mobileActions={editor && !id ? <IconButton size="md" variant="ghost" label="Tambah perangkat" icon={<Plus aria-hidden="true" size={20} />} onClick={() => setForm('baru')} /> : undefined}
    >
      {phone ? (
        <div className="px-split pt-4 pb-12">
          {id ? (
            <section ref={detailRef} tabIndex={-1} aria-label="Detail perangkat" className="outline-none">
              <div className="-ms-2 mb-2">
                <Button size="md" variant="ghost" label="Perangkat" icon={<ArrowLeft aria-hidden="true" size={16} />} onClick={closeDetail} />
              </div>
              {detail}
            </section>
          ) : listView}
        </div>
      ) : (
        <div className="flex h-full min-h-0">
          <div className="min-h-0 min-w-0 flex-1 overflow-y-auto overscroll-contain">{listView}</div>
          {id && (
            <aside ref={detailRef} tabIndex={-1} aria-label="Detail perangkat" className="flex min-h-0 w-100 shrink-0 flex-col overflow-y-auto overscroll-contain bg-surface outline-none rule-l">
              {detail}
            </aside>
          )}
        </div>
      )}
      {formNode}
    </Shell>
  )
}
