// Inventaris perangkat (/perangkat, /perangkat/:id). Desktop: tabel (bilah alat 64 satu baris: chip status, Jenis, Gedung,
// cari "/", atur kolom; kepala 40, baris 52 dengan menu ⋯) dikelompokkan "Perlu perhatian", "Terputus", lalu Normal;
// perangkat terpilih membuka panel detail 400 di kanan (kolom Model dan Alarm disembunyikan). Halaman perangkat lebar
// (?lihat=halaman atau tab Konsol) mengganti tabel. Ponsel (< lg): daftar dua baris; detail jadi halaman sendiri.
// Saringan (status, jenis termasuk Server, gedung, port, pencarian), urutan, halaman, dan form (?form=baru|ubah)
// tersinkron ke URL. Status live dari useDataStore + useLiveDevices, metrik dari /api/metrics, garis latensi dari /api/nms.
import { Suspense, ViewTransition, useEffect, useLayoutEffect, useMemo, useRef, useState, type AnchorHTMLAttributes, type CSSProperties, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, Check, ChevronDown, ChevronLeft, ChevronRight, Columns3, Copy, Download, MapPin, Plus, Search, SlidersHorizontal, Upload, X } from '../icons'
import { useAlarms } from '../alarms'
import { Notice } from '../components/Notice'
import { Button, CheckboxInput, DropdownMenu, EmptyState, IconButton, Popover, Skeleton, TextInput } from '../ui'
import { DeviceStatus } from '../components/DeviceStatus'
import { PageHeader } from '../components/PageHeader'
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
import { buttonClasses } from '../ui/control'
import { toast } from '../toast'
import {
  DIR_VALS, EXT_TYPE_VALS, FILTER_LABEL, PORT_VALS, SORT_LABEL, SORT_VALS, STATUS_VALS, TYPE_LABEL, TYPE_VALS,
  buildRows, countByStatus, cutNote, devicesCsv, matchStatus, paginate, place, reason, shortFloor, sortRows, typeSummary,
  type DeviceRow, type SortKey, type SortOrder, type StatusFilter,
} from './devicesModel'
import { ActionMenu, StatusGlyph, StatusWord, TypeTile } from './deviceGlyphs'
import { DeviceForm } from './DeviceForm'
import { CsvImportDialog } from '../components/CsvImportDialog'
import { page } from '../routes/screens'
import { DetailSkeleton, afterMotion, prefetchDetail, useShownId } from './deviceDetailData'

// Detail membawa peta (maplibre): diunduh saat senggang setelah daftar tampil, jadi panel pertama tidak menunggu chunk
const DeviceDetailPane = page(() => import('./DeviceDetail'))

// Tautan untuk Button: tetap navigasi SPA, tanpa muat ulang halaman
const SpaLink = (props: AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...props} onClick={(e) => onLinkClick(e)} />

type PortFilter = 'all' | 'full'
const FORM_VALS = ['', 'baru', 'ubah'] as const
type FormMode = (typeof FORM_VALS)[number]
const VIEW_VALS = ['', 'halaman'] as const
type ViewMode = (typeof VIEW_VALS)[number]
const PAGE_SIZE = 25
// Nilai multi-pilih di URL dipisah koma: ?gedung=a,d
const csv = (v: string) => v.split(',').filter(Boolean)
const ms = (v: number) => unit(v, 'ms', v < 10 ? 1 : 0)
const NUM = 'tabular-nums slashed-zero'
const FOCUS = 'outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-interactive'

// Kolom tabel desktop (Nama, Status, Lokasi, IP, Model, Latensi 24 jam, Alarm, menu ⋯). Model, Latensi, dan Alarm bisa
// disembunyikan lewat Atur kolom. Panel detail terbuka: tanpa Model, Alarm, dan menu. Lebar mengikuti colgroup mockup
// (196/184/124/104/sisa/160/76/60 termasuk padding sel 12) sebagai bobot fr, supaya tetap muat di layar lebih sempit.
type OptCol = 'model' | 'latency' | 'alarm'
const OPT_COLS: { key: OptCol; label: string }[] = [{ key: 'model', label: 'Model' }, { key: 'latency', label: 'Latensi 24 jam' }, { key: 'alarm', label: 'Alarm' }]
const COL_KEY = 'netmap.perangkat.kolom-sembunyi'
const lsGet = (k: string) => { try { return localStorage.getItem(k) } catch { return null } }
const lsSet = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* abaikan */ } }
const colsOf = (narrow: boolean, show: (c: OptCol) => boolean): CSSProperties => ({
  gridTemplateColumns: (narrow
    ? ['minmax(9rem, 10fr)', 'minmax(6rem, 7fr)', 'minmax(5rem, 4.5fr)', 'minmax(6rem, 6fr)', show('latency') && 'minmax(7rem, 7fr)']
    : ['minmax(9rem, 10fr)', 'minmax(8rem, 10fr)', 'minmax(6rem, 6.25fr)', 'minmax(6rem, 5fr)', show('model') && 'minmax(5rem, 8fr)', show('latency') && 'minmax(8rem, 8.5fr)', show('alarm') && '3.5rem', '2rem']
  ).filter(Boolean).join(' '),
})
// Sel tabel: padding kiri 24, kanan 16, jarak kolom 24 (16 di bawah xl), seperti td mockup (12 + 12)
const CELLS = 'gap-4 ps-6 pe-4 xl:gap-6'

// Tag alarm statis r4 h20 (mockup .tag): merah untuk Mati, oranye untuk Peringatan, abu untuk lainnya
const ALARM_TAG: Partial<Record<DeviceRow['tone'], string>> = { down: 'bg-status-danger-surface text-status-danger', warning: 'bg-status-warn-surface text-status-warn' }
const LAT_TEXT: Partial<Record<DeviceRow['tone'], string>> = { down: 'text-status-danger', warning: 'text-status-warn', cut: 'text-fg-muted' }

// Panel detail meluncur dari tepi kanan sementara tabel bersilang-pudar ke lebar barunya (gerak hanya di compositor)
const LIST_MOTION = { 'detail-open': 'vt-fade', 'detail-close': 'vt-fade', default: 'none' }
const PANEL_ENTER = { 'detail-open': 'vt-panel', default: 'none' }
// Pindah perangkat: isi baru memudar masuk di atas isi lama (DeviceDetail.css)
const PANEL_UPDATE = { 'detail-swap': 'vt-fade', default: 'none' }
const PANEL_EXIT = { 'detail-close': 'vt-panel', default: 'none' }

const SKEL_NAME_W = ['w-20', 'w-24', 'w-16', 'w-20', 'w-16', 'w-24', 'w-16', 'w-24'] as const
const SKEL_SUB_W = ['w-28', 'w-24', 'w-32', 'w-28', 'w-32', 'w-24', 'w-28', 'w-24'] as const
const SKEL_LOC_W = ['w-24', 'w-20', 'w-16', 'w-24', 'w-20', 'w-16', 'w-24', 'w-20'] as const

function DeviceListSkeleton({
  phone,
  narrow,
  cols,
  showModel,
  showLatency,
  showAlarm,
  label,
}: {
  phone: boolean
  narrow: boolean
  cols: CSSProperties
  showModel: boolean
  showLatency: boolean
  showAlarm: boolean
  label: string
}) {
  const count = phone ? 8 : 13
  if (phone) {
    return (
      <div role="status" aria-label={label} className="flex flex-col">
        <div aria-hidden="true" className="flex items-center pt-4 pb-1">
          <Skeleton height={16} radius={1} className="w-32" />
        </div>
        {Array.from({ length: count }, (_, i) => (
          <div key={i} className="flex items-center gap-3 py-3 rule-b last:border-b-0">
            <Skeleton width={32} height={32} radius={1} className="shrink-0" index={i} />
            <span className="flex min-w-0 grow flex-col gap-1">
              <span className="flex h-5 items-center justify-between gap-2">
                <Skeleton height={16} radius={1} className={SKEL_NAME_W[i % SKEL_NAME_W.length]} index={i} />
                <Skeleton height={12} radius={1} className="w-16 shrink-0" index={i} />
              </span>
              <span className="flex h-4 items-center justify-between gap-2">
                <Skeleton height={12} radius={1} className={SKEL_SUB_W[i % SKEL_SUB_W.length]} index={i} />
                <Skeleton height={12} radius={1} className="w-16 shrink-0" index={i} />
              </span>
            </span>
          </div>
        ))}
        <span className="sr-only">{label}</span>
      </div>
    )
  }
  return (
    <div role="status" aria-label={label} className="flex flex-col">
      <div style={cols} aria-hidden="true" className={cn('grid h-10 items-center text-caption font-emphasis text-fg-subtle rule-b', CELLS)}>
        <span>Nama</span>
        <span>Status</span>
        <span>Lokasi</span>
        <span>IP</span>
        {!narrow && showModel && <span>Model</span>}
        {showLatency && <span className="text-end">Latensi 24 jam</span>}
        {!narrow && showAlarm && <span>Alarm</span>}
        {!narrow && <span />}
      </div>
      <div aria-hidden="true" className="flex h-8 items-center bg-surface-subtle ps-6 pe-4 rule-b">
        <Skeleton height={12} radius={1} className="w-32" />
      </div>
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="relative rule-b last:border-b-0">
          <div style={cols} className={cn('grid min-h-13 items-center py-2', CELLS)}>
            <span className="flex min-w-0 items-center gap-3">
              <Skeleton width={32} height={32} radius={1} className="shrink-0" index={i} />
              <span className="flex min-w-0 grow flex-col gap-1">
                <Skeleton height={12} radius={1} className={SKEL_NAME_W[i % SKEL_NAME_W.length]} index={i} />
                <Skeleton height={12} radius={1} className={SKEL_SUB_W[i % SKEL_SUB_W.length]} index={i} />
              </span>
            </span>
            <Skeleton height={16} radius={1} className="w-20" index={i} />
            <span className="flex min-w-0 flex-col gap-1">
              <Skeleton height={12} radius={1} className={SKEL_LOC_W[i % SKEL_LOC_W.length]} index={i} />
              {!narrow && <Skeleton height={12} radius={1} className="w-16" index={i} />}
            </span>
            <Skeleton height={16} radius={1} className="w-20" index={i} />
            {!narrow && showModel && <Skeleton height={16} radius={1} className="w-12" index={i} />}
            {showLatency && (
              <span className="flex justify-end">
                <Skeleton height={16} radius={1} className="w-16" index={i} />
              </span>
            )}
            {!narrow && showAlarm && (
              <span className="flex">
                <span className="h-5 w-10 overflow-hidden rounded-badge">
                  <Skeleton width="100%" height="100%" radius={0} index={i} />
                </span>
              </span>
            )}
            {!narrow && <span aria-hidden="true" />}
          </div>
        </div>
      ))}
      <span className="sr-only">{label}</span>
    </div>
  )
}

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
  const [sortBy, setSortBy] = useQueryState<SortKey>('urut', 'latency', SORT_VALS)
  const [sortDir, setSortDir] = useQueryState<SortOrder>('arah', 'desc', DIR_VALS)
  const [pageParam, setPage] = useQueryState<string>('hal', '')
  const [form, setForm] = useQueryState<FormMode>('form', '', FORM_VALS)
  const [importOpen, setImportOpen] = useState(false)
  const [view] = useQueryState<ViewMode>('lihat', '', VIEW_VALS)
  const [tabParam] = useQueryState<string>('tab', '')
  // Kolom opsional yang disembunyikan pengguna (Atur kolom), disimpan di perangkat ini
  const [hidden, setHidden] = useState<OptCol[]>(() => (lsGet(COL_KEY) ?? '').split(',').filter((c): c is OptCol => OPT_COLS.some((o) => o.key === c)))
  const show = (c: OptCol) => !hidden.includes(c)
  const toggleCol = (c: OptCol, on: boolean) => {
    const next = on ? hidden.filter((x) => x !== c) : [...hidden, c]
    setHidden(next)
    lsSet(COL_KEY, next.join(','))
  }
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
  const all: DeviceRow[] = useMemo(
    () => (data ? buildRows({ data, live, st: (p) => effStatus(p, live), metrics: metricsById, isWarn: isAnomalyWarn, ports }) : []),
    [data, live, metricsById, ports],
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

  const knownTypes = useMemo(
    () => EXT_TYPE_VALS.filter((t) => (TYPE_VALS as readonly string[]).includes(t) || all.some((d) => d.type === t)),
    [all],
  )
  const activeTypes = csv(typeFilter).filter((t) => (EXT_TYPE_VALS as readonly string[]).includes(t))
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
  const typeOptions = knownTypes.map((t) => facet('jenis', t, TYPE_LABEL[t]!))
  const buildingOptions = buildings.map((b) => facet('gedung', b.id, b.name))
  const statusCount = countByStatus(all.filter((d) => passes(d, 'status')))

  const rows = sortRows(all.filter((d) => passes(d)), sortBy, sortDir)
  const pg = paginate(rows, Number(pageParam) || 1, PAGE_SIZE)
  const pageRows = pg.sections.flatMap((s) => s.rows)
  const cutText = cutNote(rows)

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
    p.delete('lihat')
    const t = p.toString()
    return t ? `?${t}` : ''
  }
  const hrefOf = (rid: string) => `${devicePath(rid)}${keep(search)}`
  const closeDetail = () => navigate(`/perangkat${keep(search)}`)
  const detailRef = useRef<HTMLElement | null>(null)

  // Halaman perangkat lebar (desktop): dari "Buka halaman perangkat" (?lihat=halaman) atau tab Konsol, yang butuh lebar
  // penuh untuk terminal + panel Diagnosis cepat (di panel 400 kartu kedua terjepit satu kata per baris)
  const wide = !phone && !!id && (view === 'halaman' || tabParam === 'konsol')
  const layout = phone ? 'phone' : wide ? 'page' : 'panel'
  // Panel menampilkan `shown`; selama berbeda dari id di URL isinya inert, jadi aksinya tidak bisa mengenai perangkat lain
  const shown = useShownId(id, layout)
  const isHeld = shown !== id
  useLayoutEffect(() => {
    if (isHeld && detailRef.current?.contains(document.activeElement)) detailRef.current.focus({ preventScroll: true })
  }, [isHeld])
  // Perangkat lain mulai dari atas (wadah gulirnya bertahan antar perangkat)
  useLayoutEffect(() => {
    if (shown) for (let el: HTMLElement | null = detailRef.current; el; el = el.parentElement) if (el.scrollTop) el.scrollTop = 0
  }, [shown])

  // Chunk detail diunduh saat senggang; data perangkat diminta begitu barisnya ditekan atau disorot sejenak
  useEffect(() => afterMotion(() => { DeviceDetailPane.preload().catch(() => undefined) }), [])
  const warm = useRef<{ id: string; stop: () => void } | null>(null)
  const coolDown = () => { warm.current?.stop(); warm.current = null }
  const warmUp = (e: PointerEvent<HTMLElement>, delay: number) => {
    const rid = (e.target as Element).closest<HTMLElement>('[data-id]')?.dataset.id
    if (delay && rid === warm.current?.id) return
    coolDown()
    if (rid) warm.current = { id: rid, stop: prefetchDetail(rid, delay) }
  }
  useEffect(() => () => warm.current?.stop(), [])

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
  // "Terputus" dan "Tanpa data" hanya muncul bila memang ada, supaya baris chip tetap muat.
  // Saat memuat, ingat keberadaan "Terputus" terakhir (bawaan tampil bila ada alarm terputus) dan tahan lebar angka 2 digit agar bilah tidak melompat.
  const [cachedCut, setCachedCut] = useState(() => lsGet('netmap-devices-cut') !== '0')
  useEffect(() => {
    if (!data) return
    const hasCut = statusCount.cut > 0
    setCachedCut(hasCut)
    lsSet('netmap-devices-cut', hasCut ? '1' : '0')
  }, [data, statusCount.cut])
  const showCut = data ? statusCount.cut > 0 : cachedCut
  const chips = STATUS_VALS.filter((v) => (v !== 'none' && v !== 'cut') || (v === 'cut' ? showCut : statusCount[v] > 0) || statusFilter === v)
  const anyFilter = activeCount + (statusFilter !== 'all' ? 1 : 0) + (kw ? 1 : 0)

  const statusChips = (
    <div role="radiogroup" aria-label="Saring status" className={cn('flex shrink-0 items-center gap-2', phone && '-mx-split overflow-x-auto overscroll-x-contain px-split scrollbar-none')}>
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
              'inline-flex h-8 shrink-0 cursor-pointer items-center gap-2 rounded-pill border px-3 text-caption font-emphasis whitespace-nowrap ctl-motion coarse:h-11',
              'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive',
              on ? 'border-interactive bg-surface-selected text-interactive' : 'border-line-strong bg-surface text-fg hover:bg-surface-subtle',
            )}
          >
            {on ? <Check aria-hidden="true" size={16} /> : v !== 'all' && <StatusGlyph tone={v === 'warn' ? 'warning' : v === 'none' ? 'unknown' : v} />}
            <span>{FILTER_LABEL[v]}</span>
            <span className={cn(NUM, 'inline-grid font-body', on ? 'text-interactive' : 'text-fg-muted')}>
              <span aria-hidden="true" className="invisible col-start-1 row-start-1">00</span>
              <span className="col-start-1 row-start-1 text-center">{data ? statusCount[v] : '\u2007'}</span>
            </span>
          </button>
        )
      })}
    </div>
  )

  // "/" dari mana pun (bukan saat mengetik) memfokuskan kolom cari, sesuai petunjuk Kbd di kolom
  const searchRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (phone) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return
      const t = e.target as HTMLElement | null
      if (t?.closest?.('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return
      if (!searchRef.current) return
      e.preventDefault()
      searchRef.current.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [phone])

  const searchInput = (
    <TextInput
      ref={searchRef}
      size={phone ? 'md' : 'sm'}
      type="search"
      label="Cari hostname, IP, atau ruang"
      isLabelHidden
      startIcon={<Search aria-hidden="true" size={16} />}
      // Ponsel: tombol Filter duduk di dalam kolom (kanan), jadi tombol hapus diganti Escape/hapus manual
      hasClear={!phone}
      shortcut={phone ? undefined : '/'}
      enterKeyHint="search"
      placeholder={phone ? 'Cari hostname, IP, atau ruang' : 'Cari hostname'}
      value={q}
      onChange={setQ}
      className={phone ? 'w-full' : 'w-40 min-w-0 ui-search-expand-w data-expanded:w-60 xl:w-70 xl:data-expanded:w-84'}
      controlClassName={phone ? 'pe-10' : undefined}
      onKeyDown={(e) => {
        if (e.key === 'ArrowDown') { e.preventDefault(); nav.focusList() }
        if (e.key === 'Escape' && q) { e.preventDefault(); setQ('') }
      }}
    />
  )

  const facetTriggers = facets.map((f) => (
    <span key={f.key} className="inline-flex max-w-full shrink-0 items-center gap-1">
      <Popover
        label={`Saring ${f.key.toLowerCase()}`}
        placement="below"
        alignment="start"
        width={320}
        content={<div className="p-2"><FacetList label={f.key} options={f.options} selected={f.selected} onChange={f.set} /></div>}
      >
        {/* native: label dua warna (kunci abu, nilai utama) seperti mockup; kelas dari buttonClasses src/ui */}
        <button type="button" aria-label={`${f.key}: ${chipText(f)}`} className={buttonClasses({ size: 'sm', variant: 'secondary', trailIcon: true, className: 'group ui-trigger-open max-w-60' })}>
          <span className="min-w-0 truncate"><span className="text-fg-muted">{f.key}:</span> {chipText(f)}</span>
          <ChevronDown aria-hidden="true" size={16} className="shrink-0 text-fg-subtle transition-transform group-aria-expanded:rotate-180 motion-reduce:transition-none" />
        </button>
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
          {!id && (
            <fieldset className="flex flex-col gap-1">
              <legend className="mb-2 text-caption text-fg-muted">Kolom</legend>
              {OPT_COLS.map((c) => <CheckboxInput key={c.key} size="sm" label={c.label} value={show(c.key)} onChange={(on) => toggleCol(c.key, on)} />)}
            </fieldset>
          )}
          <div className="flex flex-col items-start gap-2">
            <span className="text-caption text-fg-muted">Urutkan dalam grup</span>
            {sortMenu}
          </div>
          {portCheckbox}
          {/* Hanya bila 2+ saringan aktif: satu saringan sudah punya tombol hapusnya sendiri */}
          {anyFilter >= 2 && <Button size="sm" variant="ghost" label="Reset filter" onClick={resetFilters} />}
        </div>
      )}
    >
      <IconButton
        size="sm"
        variant="secondary"
        label={`${id ? 'Opsi daftar' : 'Atur kolom'}${activeCount ? `, ${activeCount} saringan aktif` : ''}`}
        icon={id ? <SlidersHorizontal aria-hidden="true" size={16} /> : <Columns3 aria-hidden="true" size={16} />}
      />
    </Popover>
  )

  const toolbar = phone ? (
    <div className="flex flex-col gap-3">
      <div className="relative">
        {searchInput}
        {/* Tombol Filter di dalam kolom cari (kanan), seperti mockup ponsel */}
        <span className="absolute inset-y-0 end-1 flex items-center">
          <IconButton ref={filterBtn} size="sm" variant="ghost" label={activeCount ? `Filter ${activeCount}` : 'Filter'} aria-expanded={sheetOpen} aria-controls="perangkat-filter" icon={<SlidersHorizontal aria-hidden="true" size={16} />} onClick={() => setSheetOpen(!sheetOpen)} indicator={activeCount ? { type: 'dot' } : undefined} />
        </span>
      </div>
      {statusChips}
      {activeCount > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          {facets.filter((f) => f.selected.length).map((f) => (
            <span key={f.key} className="inline-flex max-w-full items-center gap-1 text-body text-fg">
              <span className="wrap-anywhere">{f.key}: {chipText(f)}</span>
              {removeButton(f.key, () => f.set([]))}
            </span>
          ))}
        </div>
      )}
      {sheetOpen && (
        <div id="perangkat-filter" role="region" aria-label="Filter perangkat" className="flex flex-col gap-4 py-3 rule-t">
          <div className="flex items-center justify-between">
            <span className="text-body font-emphasis text-fg">Filter</span>
            <Button size="sm" variant="ghost" label="Reset filter" onClick={resetFilters} />
          </div>
          <div>
            <p className="mb-2 text-caption text-fg-muted">Jenis</p>
            <FacetList inline label="Jenis" options={typeOptions} selected={activeTypes} onChange={(v) => setTypeFilter(v.join(','))} />
          </div>
          <div>
            <p className="mb-2 text-caption text-fg-muted">Gedung</p>
            <FacetList inline label="Gedung" options={buildingOptions} selected={activeBuildings} onChange={(v) => setBuildingFilter(v.join(','))} />
          </div>
          <div>
            <p className="mb-2 text-caption text-fg-muted">Urutkan dalam grup</p>
            {sortMenu}
          </div>
          {portCheckbox}
          {/* Saringan langsung berlaku (FacetList): tombol ini hanya menutup panel */}
          <Button size="md" variant="primary" label="Selesai" onClick={closeSheet} />
        </div>
      )}
    </div>
  ) : (
    // Mockup: satu baris (24 di bawah judul, 16 di atas tabel); di >= xl kolom cari 280 menyusut agar tidak turun baris
    <div className="mt-2 flex flex-wrap items-center gap-2 xl:flex-nowrap">
      {statusChips}
      <span className="min-w-0 grow" />
      {!id && facetTriggers}
      {id ? (
        <Popover label="Cari perangkat" placement="below" alignment="end" width={288} content={<div className="p-3">{searchInput}</div>}>
          <IconButton size="sm" variant="secondary" label={kw ? `Cari: ${q}` : 'Cari perangkat'} icon={<Search aria-hidden="true" size={16} />} />
        </Popover>
      ) : searchInput}
      <span className="flex shrink-0">{moreOptions}</span>
    </div>
  )

  const cols = colsOf(!!id, show)
  const since = (d: DeviceRow) => (d.tone !== 'up' && d.tone !== 'unknown' && d.since ? fmtAgo(d.since) : undefined)
  const latencyCell = (d: DeviceRow) => {
    const vals = (series?.[d.id]?.series ?? []).map((p) => p.avg).filter((v): v is number => typeof v === 'number')
    const dead = d.tone === 'down' || d.tone === 'cut'
    return (
      <span className="flex min-w-0 items-center justify-end gap-3">
        {vals.length > 1 && (
          <span className="flex min-w-0 items-end">
            <Sparkline values={vals} label={`Latensi 24 jam ${d.name}`} tone={d.tone === 'warning' ? 'warning' : 'neutral'} width={id ? 64 : 80} height={24} />
            {/* Garis berhenti saat perangkat tak menjawab: ekor titik-titik (merah bila Mati, abu bila Terputus) */}
            {dead && <span aria-hidden="true" className={cn('mb-1 w-3 border-t-2 border-dotted', d.tone === 'down' ? 'border-status-danger' : 'border-line-strong')} />}
          </span>
        )}
        <span className={cn('min-w-13 shrink-0 text-end text-caption', NUM, LAT_TEXT[d.tone] ?? 'text-fg')}>
          {dead ? 'Tidak ada' : d.latencyMs !== undefined && d.latencyMs !== null ? ms(d.latencyMs) : '-'}
        </span>
      </span>
    )
  }

  const copyIp = async (d: DeviceRow) => {
    if (!d.ip) return
    try {
      await navigator.clipboard.writeText(d.ip)
      toast.success(`IP ${d.ip} disalin`)
    } catch {
      toast.error('Gagal menyalin alamat IP')
    }
  }
  const rowMenu = (d: DeviceRow) => (
    <ActionMenu
      label={`Aksi untuk ${d.name}`}
      // Bukan perhentian Tab per baris (25 baris): aksi yang sama ada di panel detail yang dibuka Enter
      isInTabOrder={false}
      items={[
        { id: 'buka', label: 'Buka detail', onSelect: () => navigate(hrefOf(d.id)) },
        { id: 'twin', label: 'Lihat di digital twin', icon: <MapPin size={16} />, onSelect: () => navigate(`/digital-twin?node=${encodeURIComponent(d.id)}`) },
        ...(d.ip ? [{ id: 'ip', label: 'Salin alamat IP', icon: <Copy size={16} />, onSelect: () => void copyIp(d) }] : []),
        ...(editor ? [{ id: 'ubah', label: 'Ubah perangkat', onSelect: () => navigate(`${hrefOf(d.id)}${hrefOf(d.id).includes('?') ? '&' : '?'}form=ubah`) }] : []),
      ]}
    />
  )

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
      // Kanan atas: status berwarna penuh ("Mati · 14 mnt"); Peringatan menyebut masalahnya ("Latensi 182 ms")
      const status = d.tone === 'warning'
        ? <StatusWord tone={d.tone} word={reason(d, ms)} isCompact />
        : d.tone === 'up' || d.tone === 'unknown' ? <DeviceStatus tone={d.tone} />
          : <StatusWord tone={d.tone} after={since(d)} isCompact />
      // Mockup .it: ubin 32, baris atas nama 14/500 + status 13, baris bawah 12 (lokasi · IP, jenis), jarak 4, padding 12
      return (
        <a key={d.id} {...common} className={cn('flex items-center gap-3 py-3 rule-b last:border-b-0', FOCUS, selected && 'bg-surface-selected')}>
          <TypeTile type={d.type} tone={d.tone} />
          <span className="flex min-w-0 grow flex-col gap-1">
            <span className="flex min-w-0 items-center justify-between gap-2">
              <span className="truncate text-body font-emphasis text-fg">{d.name}</span>
              <span className="flex max-w-48 shrink-0 justify-end text-caption">{status}</span>
            </span>
            <span className="flex min-w-0 justify-between gap-2 text-caption text-fg-muted">
              <span className={cn('truncate', NUM)}>{[d.buildingName, shortFloor(d.floorName), d.ip || 'tanpa IP'].filter(Boolean).join(', ')}</span>
              <span className="shrink-0">{TYPE_LABEL[d.type] ?? 'Perangkat'}</span>
            </span>
          </span>
        </a>
      )
    }
    return (
      <div key={d.id} role="none" className="relative rule-b last:border-b-0">
        <a
          {...common}
          style={cols}
          className={cn('relative grid min-h-13 items-center py-2 text-caption', CELLS, FOCUS, selected ? 'bg-surface-selected' : 'hover:bg-surface-subtle')}
        >
          {selected && <span aria-hidden="true" className="absolute inset-y-0 start-0 w-0.5 bg-interactive" />}
          <span className="flex min-w-0 items-center gap-3">
            <TypeTile type={d.type} tone={d.tone} />
            <span className="flex min-w-0 flex-col">
              <span className="truncate font-emphasis text-fg">{d.name}</span>
              <span className={cn('truncate text-caption text-fg-muted', NUM)}>{reason(d, ms)}</span>
            </span>
          </span>
          <StatusWord tone={d.tone} after={id ? undefined : since(d)} className="min-w-0" />
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-fg">{id ? [d.buildingName, shortFloor(d.floorName)].filter(Boolean).join(', ') : place(d)}</span>
            {!id && d.room && <span className="truncate text-caption text-fg-muted">{d.room}</span>}
          </span>
          <span className={cn('truncate text-fg', NUM)}>{d.ip || 'tanpa IP'}</span>
          {!id && show('model') && <span className={cn('truncate', d.model ? 'text-fg-muted' : 'text-fg-subtle')}>{d.model || '-'}</span>}
          {show('latency') && latencyCell(d)}
          {!id && show('alarm') && (
            <span className="flex">
              {/* native: tag statis r4 h20 (mockup .tag); Badge src/ui berbentuk kapsul */}
              {alarm ? <span title={`Alarm #${alarm}`} className={cn('inline-flex h-5 items-center rounded-badge px-2 text-caption font-emphasis whitespace-nowrap', NUM, ALARM_TAG[d.tone] ?? 'bg-surface-subtle text-fg-muted')}>#{alarm}</span> : <span className="text-fg-subtle">-</span>}
            </span>
          )}
          {/* Tempat menu ⋯ (tombol di luar tautan agar tidak bersarang) */}
          {!id && <span aria-hidden="true" />}
        </a>
        {!id && <span className="absolute inset-y-0 end-2 flex items-center">{rowMenu(d)}</span>}
      </div>
    )
  }

  // Kepala kolom: Nama, Status, dan Latensi bisa diurutkan (klik lagi membalik arah); urutan berlaku di dalam grup
  const headSort = (k: SortKey, label: string, end?: boolean) => {
    const on = sortBy === k
    return (
      <span className={cn('flex min-w-0', end && 'justify-end')}>
        {/* native: kepala kolom yang bisa diurutkan; teks 13, aktif = teks utama + panah */}
        <button
          type="button"
          aria-label={`Urutkan menurut ${label}${on ? `, ${sortDir === 'asc' ? 'naik' : 'turun'}` : ''}`}
          onClick={() => (on ? setSortDir(sortDir === 'asc' ? 'desc' : 'asc') : setSort(k))}
          className={cn('inline-flex min-w-0 cursor-pointer items-center gap-1 rounded-badge font-emphasis hover:text-fg', FOCUS, on ? 'text-fg' : 'text-fg-subtle')}
        >
          <span className="truncate">{label}</span>
          {on && (sortDir === 'asc' ? <ArrowUp aria-hidden="true" size={12} className="shrink-0" /> : <ArrowDown aria-hidden="true" size={12} className="shrink-0" />)}
        </button>
      </span>
    )
  }
  const tableHead = !phone && data && rows.length > 0 && (
    // Kepala 40: teks 12/16 medium abu tersier (mockup th)
    <div style={cols} role="group" aria-label="Kepala tabel" className={cn('grid h-10 items-center text-caption font-emphasis text-fg-subtle rule-b', CELLS)}>
      {headSort('name', 'Nama')}
      {headSort('status', 'Status')}
      <span>Lokasi</span>
      <span>IP</span>
      {!id && show('model') && <span>Model</span>}
      {show('latency') && headSort('latency', 'Latensi 24 jam', true)}
      {!id && show('alarm') && <span>Alarm</span>}
      {!id && <span />}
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
      skeleton={(
        <DeviceListSkeleton
          phone={phone}
          narrow={!!id}
          cols={cols}
          showModel={show('model')}
          showLatency={show('latency')}
          showAlarm={show('alarm')}
          label="Memuat daftar perangkat"
        />
      )}
    />
  ) : !all.length ? empty(
    <EmptyState icon={<EmptyFigure name="Router" label="Router: belum ada perangkat" />}
      isCompact
      title="Belum ada perangkat"
      description={editor ? 'Tambah perangkat untuk memantau status online, latensi, port, dan tautan kabel di tiap gedung.' : 'Daftar perangkat, status online, latensi, dan alarm per gedung akan tampil di sini setelah ditambahkan di Digital twin.'}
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
    <div
      ref={listRef}
      role="listbox"
      aria-label="Daftar perangkat"
      className="fade-in"
      onKeyDown={nav.onKeyDown}
      onPointerDown={(e) => warmUp(e, 0)}
      onPointerOver={(e) => { if (e.pointerType === 'mouse') warmUp(e, 80) }}
      onPointerLeave={(e) => { if (e.pointerType === 'mouse') coolDown() }} // sentuh: leave tiba sebelum click
      onPointerCancel={coolDown}
    >
      {pg.sections.map((s) => (
        <div key={s.key} role="group" aria-label={`${s.label}, ${s.total}`}>
          <div aria-hidden="true" className={cn('flex min-w-0 items-center text-caption font-emphasis text-fg-muted', phone ? 'pt-4 pb-1' : 'h-8 bg-surface-subtle ps-6 pe-4 rule-b')}>
            <span className={cn('shrink-0', NUM)}>{s.label}, {s.total}</span>
            {s.key === 'cut' && !phone && cutText && <span className="truncate">&nbsp;, {cutText}</span>}
          </div>
          {s.rows.map(row)}
        </div>
      ))}
    </div>
  )

  const footer = data && rows.length > 0 && (
    <div className={cn('flex items-center justify-between gap-4 text-caption text-fg-muted', phone ? 'py-4' : 'h-12 ps-6 pe-4 rule-t')}>
      <span className={NUM}>Menampilkan <span className="font-emphasis text-fg">{pg.from}–{pg.to}</span> dari {rows.length}</span>
      {(pg.pages > 1 || !phone) && (
        <span className="flex items-center gap-2">
          <span className={NUM}>Halaman {pg.page} dari {pg.pages}</span>
          <IconButton size="sm" variant="secondary" label="Halaman sebelumnya" isDisabled={pg.page <= 1} icon={<ChevronLeft aria-hidden="true" size={16} />} onClick={() => setPage(pg.page - 1 > 1 ? String(pg.page - 1) : '')} />
          <IconButton size="sm" variant="secondary" label="Halaman berikutnya" isDisabled={pg.page >= pg.pages} icon={<ChevronRight aria-hidden="true" size={16} />} onClick={() => setPage(String(pg.page + 1))} />
        </span>
      )}
    </div>
  )

  const header = (
    <PageHeader
      // L8/H15: saat detail terbuka, h1 dipegang nama perangkat di panel detail
      as={id ? 'h2' : 'h1'}
      title="Perangkat"
      subtitle={data
        ? [`${all.length} perangkat`, id || phone ? '' : typeSummary(all), id || phone ? 'bermasalah di atas' : 'yang bermasalah selalu di atas'].filter(Boolean).join(', ')
        : (
          <span className="flex h-5 items-center max-lg:h-4">
            <Skeleton radius={1} className={cn('h-4 max-lg:h-3', id || phone ? 'w-48' : 'w-80 max-w-full')} />
          </span>
        )}
      actions={phone ? undefined : (
        <>
          <Button size="md" variant="secondary" label={id ? 'Ekspor' : 'Ekspor CSV'} icon={<Download aria-hidden="true" size={16} />} isDisabled={!rows.length} onClick={() => downloadCsv(devicesCsv(rows))} />
          {editor && !id && <Button size="md" variant="secondary" label="Impor CSV" icon={<Upload aria-hidden="true" size={16} />} onClick={() => setImportOpen(true)} />}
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

  const detailHref = shown ? hrefOf(shown) : '/perangkat'
  const shownRow = shown ? all.find((d) => d.id === shown) : undefined
  const onDetailClose = wide ? () => navigate(detailHref, { transition: true }) : closeDetail
  const detail = shown && (
    <div className={cn(layout === 'panel' && 'flex w-full shrink-0 grow flex-col')} inert={isHeld} aria-busy={isHeld}>
      <Suspense fallback={<DetailSkeleton id={shown} layout={layout} row={shownRow} onClose={onDetailClose} />}>
        <DeviceDetailPane
          key={shown}
          id={shown}
          row={shownRow}
          onClose={onDetailClose}
          // Form memakai id di URL; menu ponsel hidup di header (portal), di luar jangkauan inert
          onEdit={editor ? () => { if (!isHeld) setForm('ubah') } : undefined}
          // Konsol langsung ke tab Konsol (halaman lebar otomatis); selain itu halaman perangkat dengan tab pilihan
          onPage={(t) => navigate(`${detailHref}${detailHref.includes('?') ? '&' : '?'}${t === 'konsol' ? 'tab=konsol' : `lihat=halaman${t ? `&tab=${t}` : ''}`}`, { transition: true })}
          layout={layout}
        />
      </Suspense>
    </div>
  )

  const listView = (
    <div className={cn('flex w-full flex-col', phone ? 'gap-4' : 'mx-auto max-w-380 gap-4 px-split pt-1 pb-12 lg:px-10')}>
      {header}
      {notices}
      {toolbar}
      <section aria-label="Tabel perangkat" className={cn(!phone && 'overflow-hidden rounded-card border border-line bg-surface')}>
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
        <div className="px-split pt-1 pb-12">
          {id ? (
            <section ref={detailRef} tabIndex={-1} aria-label="Detail perangkat" className="outline-none">
              {detail}
            </section>
          ) : listView}
        </div>
      ) : wide ? (
        <section ref={detailRef} tabIndex={-1} aria-label="Halaman perangkat" className="h-full min-h-0 nm-toast-pad overflow-y-auto overscroll-contain outline-none">
          <div className="mx-auto w-full max-w-380">{detail}</div>
        </section>
      ) : (
        <div className="flex h-full min-h-0">
          <ViewTransition name="detail-list" default={LIST_MOTION}>
            <div className="min-h-0 min-w-0 flex-1 nm-toast-pad overflow-y-auto overscroll-contain bg-canvas">{listView}</div>
          </ViewTransition>
          {id && (
            <ViewTransition name="detail-panel" default="none" enter={PANEL_ENTER} exit={PANEL_EXIT} update={PANEL_UPDATE}>
            <aside ref={detailRef} tabIndex={-1} aria-label="Detail perangkat" className="flex min-h-0 w-100 shrink-0 flex-col nm-toast-pad overflow-y-auto overscroll-contain bg-surface outline-none rule-l">
              {detail}
            </aside>
            </ViewTransition>
          )}
        </div>
      )}
      {formNode}
      {editor && importOpen && <CsvImportDialog isOpen={importOpen} onClose={() => setImportOpen(false)} phone={phone} />}
    </Shell>
  )
}
