// Laporan SLA (hi-fi 18 Des): kepala (periode, Cetak laporan), pita KPI, kartu SLA per gedung dengan kotak hari
// (terburuk di atas), lalu Pusat ekspor. /laporan = seluruh kampus (juga /laporan/kampus),
// /laporan/:gedung = SLA perangkat satu gedung. Data dari /api/sla; ekspor: CSV, cetak, Excel, PDF denah. Periode di URL (?hari=7|30).
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { scrollInPane } from '../scrollInPane'
import { slaLevel, SLA_LEVEL, type SlaLevel } from '../slaLevel'
import { ChevronLeft, ChevronRight, Download, Layers, Printer, Server, TriangleAlert } from '../icons'
import { Table2 } from '../icons'
import { Button, Card, EmptyState, SegmentedControl, SegmentedControlItem, Skeleton, Table, pixel, proportional, useTableSortable, type TableColumn } from '../ui'
import { useDataStore } from '../dataStore'
import { authed, effStatus, useLive } from '../live'
import { devicePath, onLinkClick, reportPath, useQueryState, useRoute } from '../router'
import { useKept } from '../menuMemory'
import { csvCell, DEVICE_HEAD, exportAlarmsCsv, exportSlaCsv } from '../report'
import { fetchAlarms, type Alarm } from '../alarms'
import { floorName } from '../dataUtil'
import { MAP } from '../mapPalette'
import Shell from '../shell/Shell'
import { PageHeader } from '../components/PageHeader'
import { DayAxis, DayGrid, DayLegend } from '../components/DayGrid'
import { RouterLink } from '../components/Panel'
import { DATA_TIMEOUT_MS, DataState } from '../components/DataState'
import { Notice } from '../components/Notice'
import { KpiTiles, type Kpi } from './dashUi'
import { EmptyFigure } from '../components/EmptyFigure'
import { SlaRowsSkeleton } from '../components/Skeletons'
import { toast } from '../toast'
import { num, pct, unit, dateTime, NONE } from '../format'
import { cn } from '../ui/cn'

type SortDir = 'asc' | 'desc'

// Teks menurut tingkat SLA ('ok' tanpa warna teks)
const lvText = (l: SlaLevel | null | undefined) => (l === 'warn' ? 'text-status-warn' : l === 'crit' ? 'text-status-danger' : undefined)

// Salinan bentuk SlaRow di server/sla.ts (klien tidak meng-import dari server/)
interface Row extends Record<string, unknown> {
  id: string
  name: string
  building: string
  uptime: number | null
  rtt: number | null
  incidents: number
  longestDown: number
  coverage: number
  n: number
  up?: number
  devices?: Row[]
}
interface Report {
  days: number
  target: number
  from: number
  to: number
  rows: Row[]
  campusUptime?: number | null
  weightedUptime?: number | null
  summary?: { uptime?: number | null }
  orphan?: Row | null
  grid?: Record<string, string> // 30 huruf per gedung, lihat server/sla.ts dayGrid
  tz?: string
  prevIncidents?: number | null
}
type AlarmExt = Alarm & { note?: string | null }
type Days = '7' | '30'
type ExportKey = 'sla-csv' | 'sla-xlsx' | 'print' | 'dev-csv' | 'xlsx' | 'pdf' | 'alarm-csv'
type SortKey = 'name' | 'uptime' | 'rtt' | 'incidents' | 'longestDown' | 'coverage'

const DAY_OPTS = ['7', '30'] as const
const CAMPUS = 'kampus' // /laporan/kampus = seluruh kampus
const keyOf = (r: Row) => r.id || 'tanpa-gedung'
const FMT_OPTS = { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' } as const
const fmtDate = (t: number | Date) => dateTime(t, FMT_OPTS)
const pctOf = (v: number | null, d = 2) => (v === null ? NONE : pct(v, d))
// Uptime tampil 2 desimal; di bawah target dibulatkan ke bawah agar 99,996 tidak tercetak "100,00 %" di samping "di bawah".
// Presisi ekspor (CSV/PDF) tidak ikut berubah.
const upPct = (v: number | null, target: number) => (v === null ? NONE : pct(v < target ? Math.floor(v * 100 + 1e-9) / 100 : v, 2))
// Durasi ringkas gaya mockup: angka + satuan kecil ("2 j 14" + "mnt", "58" + "mnt", "3 hari 4" + "j"). Ekspor tetap memakai menit mentah.
function shortDur(ms: number): { value: string; unit: string } {
  const m = Math.max(0, Math.round(ms / 60_000))
  if (ms > 0 && m === 0) return { value: '< 1', unit: 'mnt' }
  if (m < 60) return { value: num(m), unit: 'mnt' }
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60
  if (d > 0) return h ? { value: `${num(d)} hari ${h}`, unit: 'j' } : { value: num(d), unit: 'hari' }
  return mm ? { value: `${h} j ${mm}`, unit: 'mnt' } : { value: String(h), unit: 'j' }
}
const dur = (ms: number) => {
  if (!ms) return NONE
  const d = shortDur(ms)
  return `${d.value} ${d.unit}`
}
// Angka uptime tanpa tanda persen (pita KPI menaruh "%" sebagai satuan kecil); pembulatan sama dengan upPct
const upNum = (v: number | null, target: number) => (v === null ? NONE : num(v < target ? Math.floor(v * 100 + 1e-9) / 100 : v, 2))
const DAY_MS = 86_400_000
const stamp = () => new Date().toISOString().slice(0, 10)
function download(blob: Blob, name: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 5000)
}
const csvBlob = (lines: string[]) => new Blob(['\ufeff' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' })
const csvLine = (cells: (string | number)[]) => cells.map(csvCell).join(',')
const rttOf = (v: number | null) => (v === null ? NONE : unit(v, 'ms', 1))
// Cakupan sampel di bawah 80%: angka uptime mungkin kurang mewakili
const LOW_COVERAGE = 80
// "LTB", "LTB dan GKT", "LTB, GKT, dan 2 lainnya"
const names = (xs: string[]) => (xs.length <= 2 ? xs.join(' dan ') : `${xs.slice(0, 2).join(', ')}, dan ${num(xs.length - 2)} lainnya`)

/** Baris kedua sel uptime: selisih dari target atau "memenuhi". */
function uptimeNote(uptime: number | null, target: number) {
  if (uptime === null) return 'tanpa data'
  return uptime < target ? `${num(Math.max(0.01, Math.ceil((target - uptime) * 100 - 1e-9) / 100), 2)} di bawah` : 'memenuhi'
}

function UptimeCell({ uptime, target, end = true }: { uptime: number | null; target: number; end?: boolean }) {
  const level = slaLevel(uptime, target)
  const low = level === 'warn' || level === 'crit'
  return (
    <span className={cn('flex flex-col', end ? 'items-end text-end' : 'items-start')}>
      <span className={cn('whitespace-nowrap text-body tabular-nums slashed-zero', low ? lvText(level) : 'text-fg')}>
        {upPct(uptime, target)}
        {low && level && <span className="sr-only"> ({SLA_LEVEL[level].label.toLowerCase()})</span>}
      </span>
      <span className={cn('whitespace-nowrap text-caption tabular-nums slashed-zero', low ? lvText(level) : 'text-fg-muted')}>{uptimeNote(uptime, target)}</span>
    </span>
  )
}

function compareRows(a: Row, b: Row, key: SortKey, dir: SortDir): number {
  const mul = dir === 'asc' ? 1 : -1
  if (key === 'name') return a.name.localeCompare(b.name, 'id') * mul
  const av = a[key]
  const bv = b[key]
  if (av === null && bv === null) return a.name.localeCompare(b.name, 'id')
  if (av === null) return 1
  if (bv === null) return -1
  return (av - bv) * mul || a.name.localeCompare(b.name, 'id')
}

// Tabel (wadah kartu >= 56rem) atau daftar (lebih sempit, tanpa gulir horizontal di 390px). Wadah, bukan viewport.
// Mockup 1440: nama 14 + sub 12, angka 14, baris dua tingkat. Kolom nama lebar tetap (sub "3 lantai · 12 perangkat" utuh),
// kotak hari mengisi sisa; kolom angka cukup lebar untuk judul + ikon urut tanpa terpotong.
function RowsView({ rows, first, label, target, sortBy, sortDir, onSort, hrefOf, subOf, grid, tz, end, days }: {
  rows: Row[]
  first: string // judul kolom pertama
  label: string
  target: number
  sortBy: SortKey
  sortDir: SortDir
  onSort: (k: SortKey, dir: SortDir) => void
  hrefOf: (r: Row) => string
  subOf: (r: Row) => string | null
  grid?: Record<string, string>
  tz?: string
  end: number
  days: number // kotak hari yang tampil = periode laporan
}) {
  const daysOf = useCallback((r: Row) => (grid?.[r.id] ?? '-'.repeat(30)).slice(-days), [grid, days])
  const columns = useMemo<TableColumn<Row>[]>(() => {
    const cols: TableColumn<Row>[] = [
      {
        key: 'name',
        header: first,
        sortable: true,
        width: grid ? pixel(176) : proportional(1, { minWidth: 160 }),
        renderCell: (r) => {
          const sub = subOf(r)
          return (
            // py-1: baris dua tingkat setinggi 60 (mockup 1440), bukan 52 bawaan Table
            <span className="flex min-w-0 flex-col py-1">
              <a href={hrefOf(r)} onClick={(e) => onLinkClick(e)} title={r.name} className="block truncate rounded-badge text-body text-fg hover:underline hover:underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive">{r.name}</a>
              {sub && <span className="truncate text-caption text-fg-muted tabular-nums">{sub}</span>}
            </span>
          )
        },
      },
    ]
    if (grid) {
      const len = Math.min(days, 30)
      cols.push({
        key: 'grid',
        header: <DayAxis len={len} end={end} tz={tz} />,
        width: proportional(1, { minWidth: 248 }),
        renderCell: (r) => <DayGrid fill days={daysOf(r)} end={end} tz={tz} />,
      })
    }
    cols.push(
      { key: 'uptime', header: 'Uptime', align: 'end', sortable: true, width: pixel(120), renderCell: (r) => <UptimeCell uptime={r.uptime} target={target} /> },
      { key: 'incidents', header: 'Insiden', align: 'end', sortable: true, width: pixel(88), renderCell: (r) => <span className="text-body tabular-nums slashed-zero">{num(r.incidents)}</span> },
      { key: 'longestDown', header: 'Gangguan terlama', sortable: true, width: pixel(160), renderCell: (r) => <span className={cn('whitespace-nowrap text-body tabular-nums slashed-zero', !r.longestDown && 'text-fg-muted')}>{r.longestDown ? dur(r.longestDown) : 'Tidak ada'}</span> },
      { key: 'rtt', header: 'RTT rata-rata', align: 'end', sortable: true, width: pixel(120), renderCell: (r) => <span className="whitespace-nowrap text-body tabular-nums slashed-zero">{rttOf(r.rtt)}</span> },
      {
        key: 'coverage',
        header: 'Data ping',
        align: 'end',
        sortable: true,
        width: pixel(104),
        renderCell: (r) => {
          const low = r.coverage < LOW_COVERAGE
          return (
            <span title={low ? 'Sampel ping di bawah 80%; angka uptime mungkin kurang mewakili' : undefined} className={cn('whitespace-nowrap text-body tabular-nums slashed-zero', low && 'text-status-warn')}>
              {pctOf(r.coverage, 0)}
              {low && <span className="sr-only"> (sampel rendah)</span>}
            </span>
          )
        },
      },
      {
        key: 'go',
        header: <span className="sr-only">Buka</span>,
        align: 'end',
        width: pixel(40),
        // Tautan kedua ke tujuan yang sama: tidak masuk urutan Tab, nama baris sudah tautan
        renderCell: (r) => (
          <a href={hrefOf(r)} onClick={(e) => onLinkClick(e)} tabIndex={-1} aria-hidden="true" className="inline-flex text-fg-muted hover:text-fg">
            <ChevronRight size={16} />
          </a>
        ),
      },
    )
    return cols
  }, [first, target, hrefOf, subOf, grid, tz, end, days, daysOf])
  // Urutan dihitung induk (rows sudah terurut); plugin hanya menggambar indikator dan menerima klik header
  const sortPlugin = useTableSortable<Row, SortKey>({
    sort: [{ sortKey: sortBy, direction: sortDir === 'asc' ? 'ascending' : 'descending' }],
    onSortChange: (next) => {
      const s = next[0]
      if (s) onSort(s.sortKey, s.direction === 'ascending' ? 'asc' : 'desc')
    },
    allowUnsortedState: false,
  })
  return (
    <div>
      <div className="hidden border-t border-line @4xl:block print:block">
        <Table data={rows} idKey={(r) => r.id} columns={columns} density="default" plugins={{ sort: sortPlugin }} />
      </div>

      <ul aria-label={label} className="m-0 flex list-none flex-col p-0 @4xl:hidden print:hidden">
        {rows.map((r) => {
          const level = slaLevel(r.uptime, target)
          const low = r.coverage < LOW_COVERAGE
          return (
            <li key={r.id} className="flex flex-col gap-2 border-t border-line pt-3 pb-4 sm:px-6">
              <a href={hrefOf(r)} onClick={(e) => onLinkClick(e)} className="nm-hit flex items-center justify-between gap-3 rounded-badge text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive">
                <span className="flex min-w-0 items-baseline gap-2">
                  <span className="truncate text-body font-emphasis" title={r.name}>{r.name}</span>
                  <span className="shrink-0 text-caption text-fg-muted tabular-nums">{num(r.incidents)} insiden</span>
                </span>
                <span className={cn('shrink-0 whitespace-nowrap text-body tabular-nums slashed-zero', lvText(level))}>
                  {upPct(r.uptime, target)}
                  {level && level !== 'ok' && <span className="sr-only"> ({SLA_LEVEL[level].label.toLowerCase()})</span>}
                </span>
              </a>
              {grid ? <DayGrid fill days={daysOf(r)} end={end} tz={tz} /> : (
                // Daftar perangkat satu gedung (tanpa kotak hari): angka tabel di satu baris kecil
                <p className="m-0 flex flex-wrap gap-x-3 text-caption text-fg-muted tabular-nums slashed-zero">
                  <span>Gangguan terlama {dur(r.longestDown)}</span>
                  <span>RTT {rttOf(r.rtt)}</span>
                  <span className={cn(low && 'text-status-warn')}>Data ping {pctOf(r.coverage, 0)}</span>
                </p>
              )}
            </li>
          )
        })}
      </ul>
    </div>
  )
}

// Kerangka SLA perangkat satu gedung (/laporan/:gedung): memesan pita DayGrid 81 px di atas tabel, kepala 40 px, baris 52 + garis di @4xl,
// dan daftar 72 + garis di <@4xl agar kartu di bawahnya tidak bergeser saat data tiba.
const DEVICE_SLA_COLS = 'minmax(160px,1fr) 120px 88px 160px 120px 104px 40px'

function BuildingSlaSkeleton({ rows, label }: { rows: number; label: string }) {
  return (
    <div role="status" aria-label={label}>
      <div className="flex flex-col gap-2 border-t border-line py-4 sm:px-6">
        <div className="flex h-4 items-center justify-between gap-2">
          <Skeleton className="h-3 w-12" />
          <Skeleton className="h-3 w-12" />
          <Skeleton className="h-3 w-12" />
        </div>
        <Skeleton radius={1} className="h-6 w-full" />
      </div>
      <div className="hidden overflow-x-auto overflow-y-clip border-t border-line @4xl:block">
        <div className="grid h-10 items-center border-b border-line" style={{ gridTemplateColumns: DEVICE_SLA_COLS, minWidth: 792 }}>
          <div className="pl-6 pr-4"><Skeleton className="h-3 w-16" /></div>
          <div className="flex justify-end px-4"><Skeleton className="h-3 w-12" /></div>
          <div className="flex justify-end px-4"><Skeleton className="h-3 w-10" /></div>
          <div className="px-4"><Skeleton className="h-3 w-24" /></div>
          <div className="flex justify-end px-4"><Skeleton className="h-3 w-16" /></div>
          <div className="flex justify-end px-4"><Skeleton className="h-3 w-14" /></div>
          <div className="px-4" />
        </div>
        {Array.from({ length: rows }, (_, r) => (
          <div
            key={r}
            className={cn('grid h-13 items-center', r < rows - 1 && 'box-content border-b border-line')}
            style={{ gridTemplateColumns: DEVICE_SLA_COLS, minWidth: 792 }}
          >
            <div className="pl-6 pr-4"><Skeleton index={r} className="h-4 w-32 max-w-full" /></div>
            <div className="flex flex-col items-end gap-1 px-4">
              <Skeleton index={r} className="h-4 w-14" />
              <Skeleton index={r} className="h-3 w-20" />
            </div>
            <div className="flex justify-end px-4"><Skeleton index={r} className="h-4 w-6" /></div>
            <div className="px-4"><Skeleton index={r} className="h-4 w-12" /></div>
            <div className="flex justify-end px-4"><Skeleton index={r} className="h-4 w-14" /></div>
            <div className="flex justify-end px-4"><Skeleton index={r} className="h-4 w-8" /></div>
            <div className="flex justify-end px-4"><Skeleton index={r} className="h-4 w-4" /></div>
          </div>
        ))}
      </div>
      <div className="flex flex-col @4xl:hidden">
        {Array.from({ length: rows }, (_, r) => (
          <div key={r} className="flex flex-col gap-2 border-t border-line pt-3 pb-4 sm:px-6">
            <div className="flex h-5 items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2">
                <Skeleton index={r} className="h-4 w-24" />
                <Skeleton index={r} className="h-3 w-14" />
              </div>
              <Skeleton index={r} className="h-4 w-14 shrink-0" />
            </div>
            <div className="flex h-4 items-center gap-3">
              <Skeleton index={r} className="h-3 w-24" />
              <Skeleton index={r} className="h-3 w-14" />
              <Skeleton index={r} className="h-3 w-16" />
            </div>
          </div>
        ))}
      </div>
      <span className="sr-only">{label}</span>
    </div>
  )
}

// Kerangka daftar Gangguan berulang: py-3 + dua baris kanan (60 + garis = 61 px) di desktop maupun ponsel.
function RecurringFaultsSkeleton({ rows = 3, label }: { rows?: number; label: string }) {
  return (
    <div role="status" aria-label={label} className="flex flex-col">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-start justify-between gap-3 border-t border-line py-3 sm:px-6">
          <div className="flex min-w-0 flex-1 flex-col">
            <span className="flex h-5 items-center"><Skeleton index={i} className="h-4 w-32 max-w-full" /></span>
            <span className="flex h-4 items-center"><Skeleton index={i} className="h-3 w-48 max-w-full" /></span>
          </div>
          <div className="flex shrink-0 flex-col items-end">
            <span className="flex h-5 items-center"><Skeleton index={i} className="h-4 w-12" /></span>
            <span className="flex h-4 items-center"><Skeleton index={i} className="h-3 w-28" /></span>
          </div>
        </div>
      ))}
      <span className="sr-only">{label}</span>
    </div>
  )
}

// Kartu halaman Laporan (Card src/ui tanpa padding): kepala 24 px atas, baris berpisah garis rambut sampai tepi.
// Di ponsel tanpa bingkai (daftar langsung di halaman, sesuai mockup 390): subjudul disembunyikan, `meta` kecil di kanan judul.
function ReportCard({ id, title, subtitle, meta, aside, children, className }: { id: string; title: string; subtitle?: ReactNode; meta?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section id={id} aria-labelledby={`${id}-judul`} className={cn('@container flex min-w-0 flex-col', className)}>
      <Card padding={0} className="flex flex-col max-sm:rounded-none max-sm:bg-transparent max-sm:border-0">
        <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 pt-2 pb-4 sm:px-6 sm:pt-6">
          <div className="flex min-w-0 grow basis-64 flex-col">
            <h2 id={`${id}-judul`} className="text-body font-emphasis text-fg">{title}</h2>
            {subtitle && <p className={cn('m-0 text-caption text-fg-muted', meta != null && 'max-sm:hidden')}>{subtitle}</p>}
          </div>
          {meta && <span className="shrink-0 text-caption text-fg tabular-nums sm:hidden">{meta}</span>}
          {aside}
        </header>
        {children}
      </Card>
    </section>
  )
}

// Laporan terakhir per periode selama sesi (satu jawaban memuat semua gedung, jadi paling banyak dua entri) dan alarm terakhir:
// kunjungan ulang langsung penuh, lalu disegarkan. lastDays = periode yang terakhir tampil, ditahan sampai periode baru siap.
const slaCache = new Map<Days, Report>()
let lastDays: Days | null = null
let lastAlarms: AlarmExt[] | null = null

export default function Laporan({ building }: { building?: string }) {
  const [picked, setDays] = useQueryState<Days>('hari', '30', DAY_OPTS)
  const [errDays, setErrDays] = useState<Days | null>(null)
  const [, setGot] = useState(0) // naik tiap jawaban tiba: laporan dibaca dari slaCache
  const [reloadTick, setReloadTick] = useState(0)
  const [busy, setBusy] = useState<ExportKey | null>(null)
  const [sortBy, setSortBy] = useKept<SortKey>('laporan.urut', 'uptime')
  const [sortDir, setSortDir] = useKept<SortDir>('laporan.arah', 'asc')
  const [printedAt, setPrintedAt] = useState<string>('')
  const [recentAlarms, setRecentAlarms] = useState<AlarmExt[] | null>(lastAlarms)
  const [alarmErr, setAlarmErr] = useState(false)
  const data = useDataStore((s) => s.data)
  const search = useRoute((s) => s.search)

  // `days` = periode angka yang sedang tampil, dipakai semua label; `picked` = pilihan pengguna. Berbeda hanya selama periode baru
  // dimuat (pending): isi lama ditahan dengan label lamanya. Periode baru yang gagal tidak menahan isi lama.
  const err = errDays === picked
  const days = slaCache.has(picked) || err || !lastDays ? picked : lastDays
  const rep = slaCache.get(days) ?? null
  const pending = days !== picked

  // /laporan#ekspor: langsung ke Pusat ekspor
  useEffect(() => {
    if (location.hash === '#ekspor') requestAnimationFrame(() => scrollInPane(document.getElementById('ekspor'), 'start'))
  }, [])

  useEffect(() => {
    let live = true
    if (slaCache.has(picked)) lastDays = picked
    setErrDays(null)
    // Isi lama tidak ditahan tanpa akhir: batasnya sama dengan DataState
    const giveUp = lastDays && lastDays !== picked ? setTimeout(() => setErrDays(picked), DATA_TIMEOUT_MS) : undefined
    void fetch(`/api/sla?days=${picked}&by=building`)
      .then(authed)
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status))
        return r.json() as Promise<Report>
      })
      .then(
        (r) => {
          slaCache.set(picked, r)
          if (!live) return
          clearTimeout(giveUp)
          lastDays = picked
          setErrDays(null)
          setGot((n) => n + 1)
          setPrintedAt(fmtDate(r.to))
        },
        () => {
          if (live) setErrDays(picked)
        },
      )
    return () => {
      live = false
      clearTimeout(giveUp)
    }
  }, [picked, reloadTick])

  useEffect(() => {
    let live = true
    void fetchAlarms('state=open,ack,resolved&limit=500').then(
      (rows) => { lastAlarms = rows as AlarmExt[]; if (live) { setRecentAlarms(lastAlarms); setAlarmErr(false) } },
      () => { if (live) setAlarmErr(true) },
    )
    return () => { live = false }
  }, [picked, reloadTick])

  const retry = useCallback(() => {
    setReloadTick((n) => n + 1)
  }, [])

  const handleSort = (key: SortKey, dir: SortDir) => {
    setSortBy(key)
    setSortDir(dir)
  }

  const summary = useMemo(() => {
    if (!rep || !rep.rows.length) return null
    // "Gedung" = gedung sungguhan; baris 'Tanpa gedung' (id kosong) dipisahkan dari KPI uptime kampus
    const bldRows = rep.rows.filter((r) => r.id)
    const orphanRows = rep.rows.filter((r) => !r.id)
    const bldWithSamples = bldRows.filter((r) => r.uptime !== null && r.n > 0)
    const totN = bldWithSamples.reduce((acc, r) => acc + r.n, 0)
    const allHaveUp = bldWithSamples.every((r) => typeof r.up === 'number')
    const clientWeighted = totN > 0
      ? allHaveUp
        ? (bldWithSamples.reduce((acc, r) => acc + (r.up ?? 0), 0) / totN) * 100
        : bldWithSamples.reduce((acc, r) => acc + (r.uptime ?? 0) * r.n, 0) / totN
      : null
    const serverWeighted = rep.weightedUptime ?? rep.campusUptime ?? rep.summary?.uptime ?? null
    const avgUptime = typeof serverWeighted === 'number' ? serverWeighted : clientWeighted
    const bldUptime = bldRows.filter((r) => r.uptime !== null)
    const belowRows = bldUptime.filter((r) => (r.uptime ?? 0) < rep.target).sort((a, b) => compareRows(a, b, 'uptime', 'asc'))
    const totalIncidents = bldRows.reduce((acc, r) => acc + r.incidents, 0)
    const avgCoverage = bldRows.length ? bldRows.reduce((acc, r) => acc + r.coverage, 0) / bldRows.length : 0
    const worst = bldRows.reduce<Row | null>((w, r) => (r.longestDown > (w?.longestDown ?? 0) ? r : w), null)
    const orphanDeviceCount = orphanRows.reduce((acc, r) => acc + (r.devices?.length ?? 1), 0)
    return {
      avgUptime,
      monitored: bldUptime.length,
      below: belowRows.length,
      belowNames: belowRows.map((r) => r.name),
      worst,
      totalIncidents,
      avgCoverage,
      orphanRows,
      orphanDeviceCount,
    }
  }, [rep])

  const windowSince = (rep?.to ?? Date.now()) - Number(days) * DAY_MS
  const alarmCapped = (recentAlarms?.length ?? 0) >= 500
  const recurringFaults = useMemo(() => {
    if (!recentAlarms) return []
    const byDev = new Map<string, { device: string; name: string; count: number; lastAt: number; lastNote: string | null }>()
    for (const a of recentAlarms) {
      if (a.parent || a.opened < windowSince) continue
      const cur = byDev.get(a.device)
      const note = a.note?.trim() || null
      if (!cur) {
        byDev.set(a.device, { device: a.device, name: a.name || a.device, count: 1, lastAt: a.opened, lastNote: note })
      } else {
        cur.count += 1
        if (a.opened >= cur.lastAt) {
          cur.lastAt = a.opened
          if (note) cur.lastNote = note
        } else if (!cur.lastNote && note) {
          cur.lastNote = note
        }
      }
    }
    return [...byDev.values()]
      .filter((x) => x.count >= 2)
      .sort((a, b) => b.count - a.count || b.lastAt - a.lastAt)
      .slice(0, 10)
  }, [recentAlarms, windowSince])

  // Seleksi dari URL: tanpa gedung atau "kampus" = seluruh kampus
  const isCampus = !building || building === CAMPUS
  const selRow = useMemo(() => (!isCampus ? rep?.rows.find((r) => keyOf(r) === building) : undefined), [isCampus, rep, building])
  // Kerangka hanya bila belum ada yang bisa ditampilkan: belum pernah ada laporan, atau gedung ini tidak ada di laporan yang ditahan
  const loading = !err && (!rep || (pending && !isCampus && !selRow))
  const scopeId = selRow ? selRow.id : ''
  const scopeName = selRow ? selRow.name : 'semua gedung'
  const hrefOf = useCallback((id: string) => `${reportPath(id)}${search}`, [search])
  const bldCount = rep ? rep.rows.filter((r) => r.id).length : 0
  const floorsOf = useCallback((id: string) => data?.buildings.find((b) => b.id === id)?.floors.length, [data])

  const runExport = async (key: ExportKey, okMsg: string, task: () => Promise<void> | void) => {
    if (busy) return
    setBusy(key)
    try {
      await task()
      toast.success(okMsg)
    } catch (e) {
      toast.error(e instanceof Error ? `Gagal mengekspor: ${e.message}` : 'Gagal menyiapkan ekspor')
    } finally {
      setBusy(null)
    }
  }

  const doSlaCsv = () => {
    if (!rep) return
    void runExport('sla-csv', `Laporan SLA ${rep.days} hari (CSV) diunduh`, () => {
      exportSlaCsv(rep.rows, rep.days, rep.target)
    })
  }

  const doPrint = () => {
    setPrintedAt(fmtDate(Date.now()))
    void runExport('print', 'Dialog cetak SLA dibuka', () => {
      window.print()
    })
  }

  const doXlsx = () => {
    if (!data) return
    void runExport('xlsx', 'Inventaris perangkat & kabel (Excel) diunduh', async () => {
      const { exportXlsx } = await import('../report')
      await exportXlsx(data, useLive.getState().devices)
    })
  }

  const doPdf = () => {
    if (!data) return
    const only = scopeId ? { building: scopeId } : undefined
    void runExport('pdf', `PDF denah (${scopeName}) diunduh`, async () => {
      const { exportPdf } = await import('../report')
      await exportPdf(data, only, useLive.getState().devices)
    })
  }

  // SLA per gedung ke Excel: kolom sama dengan CSV (satu baris gedung lalu baris perangkatnya)
  const doSlaXlsx = () => {
    if (!rep) return
    void runExport('sla-xlsx', `Laporan SLA ${rep.days} hari (Excel) diunduh`, async () => {
      const { default: writeXlsxFile } = await import('write-excel-file/browser')
      const head = ['Gedung', 'Perangkat', 'Uptime (%)', 'RTT rata-rata (ms)', 'Insiden', 'Mati terlama (menit)', 'Cakupan data (%)', 'Catatan']
      const line = (r: Row, dev: boolean) => [r.building || r.name, dev ? r.name : '', r.uptime === null ? '' : Number(r.uptime.toFixed(3)), r.rtt === null ? '' : Number(r.rtt.toFixed(1)), r.incidents, Math.round(r.longestDown / 60_000), Number(r.coverage.toFixed(1)), r.uptime !== null && r.uptime < rep.target ? 'Di bawah target' : '']
      const body = rep.rows.flatMap((b) => [line(b, false), ...(b.devices ?? []).map((d) => line(d, true))])
      const blob = await writeXlsxFile([
        { sheet: `SLA ${rep.days} hari`, data: [head.map((value) => ({ value, backgroundColor: MAP.light.surface.surface2 })), ...body.map((r) => r.map((v) => (v === '' ? null : { value: v })))], stickyRowsCount: 1, columns: head.map(() => ({ width: 18 })) },
      ] as never).toBlob()
      download(blob, `netmap-sla-${rep.days}hari-${stamp()}.xlsx`)
    })
  }

  // Daftar perangkat ke CSV: kolom sama dengan lembar Perangkat di Excel inventaris
  const doDevCsv = () => {
    if (!data) return
    void runExport('dev-csv', 'Daftar perangkat (CSV) diunduh', () => {
      const live = useLive.getState().devices
      const bld = (id: string) => data.buildings.find((b) => b.id === id)
      const TYPE: Record<string, string> = { router: 'Router', switch: 'Switch', ap: 'Access point', server: 'Server' }
      const ST: Record<string, string> = { up: 'UP', down: 'DOWN', none: 'Tidak dipantau' }
      const body = data.devices.features.map(({ properties: p }) => csvLine([p.name, TYPE[p.type] ?? p.type, bld(p.building)?.name ?? p.building, floorName(bld(p.building), p.level), p.room || '', p.ip || '', p.mac || '', p.model || '', p.ports ?? '', ST[effStatus(p, live)] ?? '', p.notes || '']))
      download(csvBlob([csvLine(DEVICE_HEAD), ...body]), `netmap-perangkat-${stamp()}.csv`)
    })
  }

  // Riwayat alarm periode laporan (maks 500 terbaru, batas /api/alarms) beserta kolom catatan handover
  const doAlarmCsv = () => {
    if (busy) return
    setBusy('alarm-csv')
    void (async () => {
      try {
        const since = (rep?.to ?? Date.now()) - Number(days) * DAY_MS
        const raw = (await fetchAlarms('state=open,ack,resolved&limit=500')) as AlarmExt[]
        const list = raw.filter((a) => a.opened >= since)
        exportAlarmsCsv(list, Number(days))
        toast.success(raw.length >= 500 ? `Riwayat alarm ${days} hari (CSV, maks 500 terbaru) diunduh` : `Riwayat alarm ${days} hari (CSV) diunduh`)
      } catch (e) {
        toast.error(e instanceof Error ? `Gagal mengekspor: ${e.message}` : 'Gagal menyiapkan ekspor')
      } finally {
        setBusy(null)
      }
    })()
  }

  const exportRows: {
    id: string
    title: string
    desc: string
    icon: typeof Download
    actions: { key: ExportKey; label: string; disabled: boolean; onRun: () => void }[]
  }[] = [
    {
      id: 'sla',
      title: 'SLA per gedung',
      desc: rep ? `Tabel di atas, ${days} hari, ${num(bldCount)} gedung` : `Tabel di atas, ${days} hari`,
      icon: Table2,
      actions: [
        { key: 'sla-csv', label: 'CSV', disabled: !rep || loading || pending, onRun: doSlaCsv },
        { key: 'sla-xlsx', label: 'Excel', disabled: !rep || loading || pending, onRun: doSlaXlsx },
      ],
    },
    {
      id: 'inventaris',
      title: 'Daftar perangkat',
      desc: data ? `${num(data.devices.features.length)} perangkat dengan IP, MAC, dan lokasi` : 'Semua perangkat dengan IP, MAC, dan lokasi',
      icon: Server,
      actions: [
        { key: 'dev-csv', label: 'CSV', disabled: !data, onRun: doDevCsv },
        { key: 'xlsx', label: 'Excel', disabled: !data, onRun: doXlsx },
      ],
    },
    {
      id: 'denah',
      title: 'Denah lantai',
      desc: `PDF per lantai dari digital twin, ${scopeName}`,
      icon: Layers,
      actions: [{ key: 'pdf', label: 'PDF', disabled: !data, onRun: doPdf }],
    },
    {
      id: 'alarm',
      title: 'Riwayat alarm',
      desc: alarmCapped ? `${days} hari, catatan teknisi (dibatasi 500 baris terbaru)` : `${days} hari, alarm dan catatan teknisi (maks 500 baris terbaru)`,
      icon: TriangleAlert,
      actions: [{ key: 'alarm-csv', label: 'CSV', disabled: false, onRun: doAlarmCsv }],
    },
  ]

  const sortedBuildings = useMemo(() => (rep ? [...rep.rows].filter((r) => r.id).sort((a, b) => compareRows(a, b, sortBy, sortDir)) : []), [rep, sortBy, sortDir])
  const hasMaintGrid = useMemo(() => Boolean(rep?.grid && Object.values(rep.grid).some((g) => g.includes('m'))), [rep?.grid])
  const sortedDevices = useMemo(() => [...(selRow?.devices ?? [])].sort((a, b) => compareRows(a, b, sortBy, sortDir)), [selRow, sortBy, sortDir])

  const tz = rep?.tz
  const day = (t: number) => dateTime(t, { day: 'numeric', month: 'short', timeZone: tz })
  const zone = !tz || tz === 'Asia/Jakarta' ? ' WIB' : ''
  const asOf = rep ? `${dateTime(rep.to, { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz })}${zone}` : null
  const pageTitle = isCampus ? 'Laporan' : (selRow?.name ?? 'Laporan')
  // Ponsel (mockup 390) memakai bentuk ringkas satu baris: "SLA 19 Nov sampai 18 Des · target 99,5%"
  const deskOnly = 'max-sm:hidden', phoneOnly = 'sm:hidden'
  const subtitle = (
    <span className="tabular-nums">
      {isCampus ? <><span className={phoneOnly}>SLA</span><span className={deskOnly}>{'SLA jaringan kampus'}</span></> : `SLA perangkat ${selRow?.name ?? building}`}
      {', '}
      {rep && !loading
        ? <>{day(rep.from)} sampai {day(rep.to)}<span className={deskOnly}> {dateTime(rep.to, { year: 'numeric', timeZone: tz })}</span></>
        : `${days} hari terakhir`}
      {rep && <>{', '}<span className={phoneOnly}>target {pct(rep.target, 1)}</span><span className={deskOnly}>target uptime {pct(rep.target, 1)}</span></>}
    </span>
  )

  // Pita KPI (mockup 1440: lima ubin, 390: 2x2): angka besar + satuan kecil ("99,69" + "%", "2" + "/8 gedung", "2 j 14" + "mnt").
  // Catatan: centang hijau saat memenuhi target, teks merah saat di bawah target; angka tetap warna teks.
  const kpis = useMemo<Kpi[] | null>(() => {
    if (loading || !rep) {
      if (!loading) return null
      // Kampus di pita lebar (@3xl): satu ubin memesan catatan dua baris (seperti Uptime/Insiden final); di 2x2 ponsel shortNote tetap satu baris
      const labels = isCampus ? ['Uptime kampus', 'Di bawah target', 'Insiden', 'Gangguan terlama', 'Data ping'] : ['Uptime', 'RTT rata-rata', 'Insiden', 'Data ping']
      return labels.map((label, i) => ({
        id: String(i),
        label,
        value: NONE,
        note: isCampus && i === 0 ? <>Memuat…<br />{'\u00a0'}</> : 'Memuat…',
        shortNote: isCampus && i === 0 ? 'Memuat…' : undefined,
        wideOnly: i === 4,
      }))
    }
    if (isCampus && summary) {
      const delta = rep.prevIncidents == null ? null : summary.totalIncidents - rep.prevIncidents
      const level = slaLevel(summary.avgUptime, rep.target)
      const worst = summary.worst?.longestDown ? shortDur(summary.worst.longestDown) : null
      const lowCov = summary.avgCoverage < LOW_COVERAGE
      return [
        {
          id: 'up', label: 'Uptime kampus', value: upNum(summary.avgUptime, rep.target), unit: summary.avgUptime === null ? undefined : '%',
          noteTone: level === 'ok' ? 'up' : level ? 'down' : undefined,
          note: `${level === null ? 'Belum ada sampel' : level === 'ok' ? 'Di atas target' : 'Di bawah target'} ${pct(rep.target, 1)}${lowCov ? `, sampel baru ${pctOf(summary.avgCoverage, 0)}` : ''}`,
          // Ponsel (mockup 390): catatan satu baris
          shortNote: level === null ? 'Belum ada sampel' : level === 'ok' ? 'Di atas target' : 'Di bawah target',
        },
        {
          id: 'below', label: 'Di bawah target', value: num(summary.below), unit: `/${num(summary.monitored)} gedung`, shortUnit: `/${num(summary.monitored)}`, noteTone: summary.below ? 'down' : undefined,
          note: summary.below ? names(summary.belowNames) : 'Semua gedung memenuhi target',
        },
        {
          id: 'inc', label: 'Insiden', value: num(summary.totalIncidents),
          note: delta === null ? `Dalam ${days} hari terakhir` : delta === 0 ? `Sama dengan ${days} hari sebelumnya` : `${delta > 0 ? 'Naik' : 'Turun'} ${num(Math.abs(delta))} dari ${days} hari sebelumnya`,
          shortNote: delta === null ? `${days} hari terakhir` : delta === 0 ? 'Sama' : `${delta > 0 ? 'Naik' : 'Turun'} ${num(Math.abs(delta))}`,
        },
        { id: 'down', label: 'Gangguan terlama', value: worst ? worst.value : NONE, unit: worst?.unit, note: summary.worst ? summary.worst.name : 'Tidak ada gangguan' },
        // Ubin kelima (hanya desktop): API belum memberi rata-rata waktu pulih, jadi cakupan sampel ping kampus yang ditampilkan
        { id: 'cov', label: 'Data ping', value: num(summary.avgCoverage, 0), unit: '%', noteTone: lowCov ? 'warn' : undefined, note: lowCov ? 'Sampel pemantauan sebagian' : `Sampel status ${days} hari`, wideOnly: true },
      ]
    }
    if (selRow) {
      const lvl = slaLevel(selRow.uptime, rep.target)
      return [
        { id: 'up', label: 'Uptime', value: upNum(selRow.uptime, rep.target), unit: selRow.uptime === null ? undefined : '%', noteTone: lvl === 'ok' ? 'up' : lvl ? 'down' : undefined, note: `Target ${pct(rep.target, 1)}` },
        { id: 'rtt', label: 'RTT rata-rata', value: selRow.rtt === null ? NONE : num(selRow.rtt, 1), unit: selRow.rtt === null ? undefined : 'ms', note: `${num(selRow.devices?.length ?? 0)} perangkat` },
        { id: 'inc', label: 'Insiden', value: num(selRow.incidents), note: selRow.longestDown ? `Terlama ${dur(selRow.longestDown)}` : 'Tanpa gangguan' },
        { id: 'cov', label: 'Data ping', value: num(selRow.coverage, 1), unit: '%', noteTone: selRow.coverage < LOW_COVERAGE ? 'warn' : undefined, note: selRow.coverage < LOW_COVERAGE ? 'Sampel pemantauan sebagian' : 'Sampel tersedia' },
      ]
    }
    return null
  }, [loading, rep, isCampus, summary, selRow, days])

  // Kepala desktop (mockup): segmen periode sm, Cetak laporan dan Kirim terjadwal sm di kanan judul.
  // Di bawah sm segmen pindah ke bawah sub-menu (selebar penuh) dan dua tombol ke bawah KPI, supaya kepala Laporan setinggi kepala
  // Pemantauan dan sub-menu Pemantauan|Laporan tidak melompat (e2e mobileSpec).
  const periodSeg = (fill?: boolean) => (
    <SegmentedControl label="Periode laporan" size="sm" layout={fill ? 'fill' : 'hug'} value={picked} onChange={(v) => setDays(v as Days)}>
      <SegmentedControlItem value="7" label="7 hari" />
      <SegmentedControlItem value="30" label="30 hari" />
    </SegmentedControl>
  )
  const printBtn = (wide?: boolean) => (
    <Button variant="secondary" size={wide ? 'md' : 'sm'} label="Cetak laporan" width={wide ? '100%' : undefined} icon={<Printer aria-hidden="true" size={16} className="shrink-0" />} isDisabled={!rep || loading || pending || busy !== null} onClick={doPrint} />
  )

  // Jumlah baris yang akan tampil (gedung berperangkat, atau perangkat gedung ini): kerangka setinggi isi akhirnya
  const expected = useMemo(() => {
    const devs = data?.devices.features ?? []
    return isCampus ? new Set(devs.map((f) => f.properties.building).filter(Boolean)).size : devs.filter((f) => f.properties.building === building).length
  }, [data, isCampus, building])
  // Isi yang ditahan meredup ringan bila periode baru belum siap dalam sekejap
  const dim = cn('transition-opacity duration-fast', pending && 'opacity-60 delay-150')
  const notFound = !isCampus && !loading && !err && rep && !selRow
  const slaTitle = isCampus ? 'SLA per gedung' : 'SLA per perangkat'
  const slaSub = (
    <>
      {isCampus ? 'Satu kotak satu hari, terburuk di atas.' : `Terburuk di atas. Kotak hari: seluruh ${selRow?.name ?? 'gedung'}.`}
      {asOf && <> Data per {asOf}.</>}
    </>
  )
  const slaBody = (
    <DataState
      label="laporan SLA"
      loading={loading}
      error={err ? 'Server tidak menjawab /api/sla. Periksa koneksi lalu coba lagi' : null}
      onRetry={retry}
      skeleton={
        isCampus
          ? <SlaRowsSkeleton rows={expected || 5} label="Memuat tabel laporan SLA…" />
          : <BuildingSlaSkeleton rows={expected || 5} label="Memuat tabel laporan SLA…" />
      }
      className="border-t border-line py-4 sm:px-6"
    >
      {!rep || !rep.rows.length ? (
        <div className="border-t border-line py-4 sm:px-6">
          <EmptyState icon={<EmptyFigure name="Plot" label="Plot: belum ada data pemantauan" />} title="Belum ada data pemantauan" description={`Tidak ada sampel status dalam ${days} hari terakhir. Laporan terisi setelah pemantau berjalan.`} />
        </div>
      ) : isCampus ? (
        <RowsView
          grid={rep.grid} tz={tz} end={rep.to} days={rep.days} rows={sortedBuildings} first="Gedung" label={`SLA per gedung ${days} hari terakhir`} target={rep.target}
          sortBy={sortBy} sortDir={sortDir} onSort={handleSort} hrefOf={(r) => hrefOf(keyOf(r))}
          subOf={(r) => {
            const floors = r.id ? floorsOf(r.id) : undefined
            return [floors ? `${num(floors)} lantai` : r.id ? null : 'belum ditempatkan', `${num(r.devices?.length ?? 0)} perangkat`].filter(Boolean).join(', ')
          }}
        />
      ) : sortedDevices.length && selRow ? (
        <>
          {rep.grid && (
            <div className="flex flex-col gap-2 border-t border-line py-4 sm:px-6">
              <span className="text-fg-muted"><DayAxis len={Math.min(rep.days, 30)} end={rep.to} tz={tz} /></span>
              <DayGrid fill days={(rep.grid[selRow.id] ?? '-'.repeat(30)).slice(-rep.days)} end={rep.to} tz={tz} />
            </div>
          )}
          <RowsView
            end={rep.to} days={rep.days} rows={sortedDevices} first="Perangkat" label={`SLA perangkat ${selRow.name} ${days} hari terakhir`} target={rep.target}
            sortBy={sortBy} sortDir={sortDir} onSort={handleSort} hrefOf={(r) => devicePath(r.id)} subOf={() => null}
          />
        </>
      ) : (
        <div className="border-t border-line py-4 sm:px-6">
          <EmptyState isCompact icon={<EmptyFigure name="Plot" label="Plot: belum ada perangkat dipantau" />} title="Belum ada perangkat" description="Gedung ini belum punya perangkat yang dipantau." />
        </div>
      )}
    </DataState>
  )

  const crumbs = [{ label: 'Campus NetMap', href: '/' }, { label: 'Laporan', href: isCampus ? undefined : `/laporan${search}` }, ...(isCampus ? [] : [{ label: selRow?.name ?? building ?? '' }])]

  return (
    <Shell crumbs={crumbs}>
      <div className="mx-auto flex w-full max-w-360 flex-col gap-4 text-body text-fg sm:gap-6">
        {/* Kop laporan khusus mode cetak */}
        <div className="rule-b hidden pb-3 print:block">
          <p className="text-body font-emphasis text-fg">Laporan SLA dan uptime Campus NetMap: {isCampus ? 'seluruh kampus' : (selRow?.name ?? building)}</p>
          <p className="mt-1 text-caption text-fg-muted tabular-nums">
            Periode {days} hari
            {rep ? ` (${fmtDate(rep.from)} s.d. ${fmtDate(rep.to)})` : ''}
            {rep ? `, target SLA ${pct(rep.target, 1)}` : ''}
            {printedAt ? `, dicetak ${printedAt}` : ''}
          </p>
        </div>

        {!isCampus && (
          <Button as={RouterLink} href={`/laporan${search}`} variant="ghost" size="sm" label="Semua gedung" icon={<ChevronLeft aria-hidden="true" size={16} className="shrink-0" />} className="-mb-2 -ms-3 self-start print:hidden" />
        )}
        {/* Di bawah lg aksi turun ke bawah kepala. Ponsel: segmen selebar penuh, tombol di bawah KPI. */}
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3 print:hidden">
          <PageHeader title={pageTitle} subtitle={subtitle} className="min-w-0 grow basis-64" />
          <div className="flex flex-wrap items-center gap-2 max-lg:hidden">{periodSeg()}{printBtn()}</div>
        </div>
        <div className="sm:hidden print:hidden">{periodSeg(true)}</div>
        <div className="flex flex-wrap items-center gap-2 max-sm:hidden lg:hidden print:hidden">{periodSeg()}{printBtn()}</div>

        {notFound ? (
          <EmptyState
            icon={<EmptyFigure name="Query" label="Query: gedung tidak ditemukan" page />}
            title="Gedung tidak ditemukan"
            description={`Tidak ada data pemantauan untuk "${building}" dalam ${days} hari terakhir.`}
            actions={<Button as={RouterLink} href={`/laporan${search}`} variant="secondary" size="md" label="Kembali ke laporan kampus" />}
          />
        ) : (
          <>
            {kpis && <div className={cn('print:hidden', dim)}><KpiTiles items={kpis} label={selRow ? `Ringkasan SLA ${selRow.name}` : 'Ringkasan SLA kampus'} /></div>}
            <div className="sm:hidden print:hidden">{printBtn(true)}</div>

            <ReportCard id="sla" className={cn('sm:mt-4', dim)} title={slaTitle} subtitle={slaSub} meta={`${days} hari`} aside={(rep ? rep.grid : true) && !err ? <DayLegend showMaint={hasMaintGrid} className="basis-full sm:basis-auto" /> : undefined}>
              {slaBody}
            </ReportCard>

            {isCampus && summary && summary.orphanRows.length > 0 && (
              <Notice
                status="info"
                title={`Perangkat tanpa gedung (${num(summary.orphanDeviceCount)}) dipisahkan dari KPI uptime kampus`}
                description="Perangkat yang belum ditetapkan ke gedung tetap tersedia di laporan perangkat, tetapi tidak dicampur ke rata-rata berbobot gedung."
                action={<Button as={RouterLink} href={hrefOf('tanpa-gedung')} variant="secondary" size="sm" label="Lihat tanpa gedung" />}
              />
            )}

            {isCampus && (
              <ReportCard
                id="berulang"
                className={dim}
                title="Gangguan berulang"
                subtitle={alarmCapped ? `Perangkat dengan minimal 2 insiden dalam ${days} hari (dari maks 500 alarm terbaru)` : `Perangkat dengan minimal 2 insiden akar dalam ${days} hari terakhir`}
              >
                {alarmErr ? (
                  <div className="border-t border-line p-4 sm:px-6">
                    <Notice status="warning" title="Ringkasan gangguan berulang belum dapat dimuat" description="Server tidak menjawab permintaan /api/alarms." />
                  </div>
                ) : !recentAlarms ? (
                  <RecurringFaultsSkeleton rows={3} label="Memuat gangguan berulang…" />
                ) : recurringFaults.length === 0 ? (
                  <div className="border-t border-line py-4 sm:px-6">
                    <EmptyState
                      isCompact
                      icon={<EmptyFigure name="Hub" label="Hub: tidak ada gangguan berulang" />}
                      title="Tidak ada gangguan berulang"
                      description={`Tidak ada perangkat yang mengalami 2 insiden atau lebih dalam ${days} hari terakhir.`}
                    />
                  </div>
                ) : (
                  <ul aria-label="Perangkat dengan gangguan berulang" className="m-0 flex list-none flex-col p-0">
                    {recurringFaults.map((f) => (
                      <li key={f.device} className="flex flex-wrap items-start justify-between gap-3 border-t border-line py-3 sm:px-6">
                        <div className="flex min-w-0 flex-1 flex-col gap-1">
                          <a href={devicePath(f.device)} onClick={(e) => onLinkClick(e)} className="text-body font-emphasis text-fg hover:underline underline-offset-4">
                            {f.name}
                          </a>
                          {f.lastNote && <span className="text-caption text-fg-muted wrap-anywhere">Catatan terakhir: {f.lastNote}</span>}
                        </div>
                        <span className="flex shrink-0 flex-col items-end text-right text-caption tabular-nums">
                          <span className="text-body font-emphasis text-status-warn">{num(f.count)} kali</span>
                          <span className="text-fg-muted">Terakhir {fmtDate(f.lastAt)}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </ReportCard>
            )}
          </>
        )}

        <div className="sm:-mt-2 print:hidden">
          <ReportCard id="ekspor" title="Pusat ekspor" subtitle={`Unduh sekali, memakai periode ${days} hari di atas.`} className="print:hidden">
            <ul className="m-0 flex list-none flex-col p-0">
              {exportRows.map((row) => {
                const Icon = row.icon
                return (
                  <li key={row.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 border-t border-line py-4 sm:px-6">
                    <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-inset bg-surface-subtle text-fg-muted"><Icon size={16} /></span>
                    <span className="flex min-w-0 grow basis-48 flex-col">
                      <span className="text-body font-emphasis text-fg">{row.title}</span>
                      <span className="text-caption text-fg-muted tabular-nums">{row.desc}</span>
                    </span>
                    <span role="group" aria-label={row.title} className="flex shrink-0 gap-2 max-sm:ms-13">
                      {row.actions.map((a) => {
                        const isBusy = busy === a.key
                        return (
                          <Button
                            key={a.key}
                            variant="secondary"
                            size="sm"
                            label={a.label}
                            icon={<Download aria-hidden="true" size={16} className="shrink-0" />}
                            isLoading={isBusy}
                            isDisabled={a.disabled || (busy !== null && !isBusy)}
                            onClick={a.onRun}
                          />
                        )
                      })}
                    </span>
                  </li>
                )
              })}
            </ul>
          </ReportCard>
        </div>
      </div>
    </Shell>
  )
}
