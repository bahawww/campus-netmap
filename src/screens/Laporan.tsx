// Laporan SLA (hi-fi 18 Des): kepala (periode, Cetak laporan, Kirim terjadwal), pita KPI, kartu SLA per gedung dengan kotak hari
// (terburuk di atas), lalu Kirim terjadwal dan Pusat ekspor berdampingan. /laporan = seluruh kampus (juga /laporan/kampus),
// /laporan/:gedung = SLA perangkat satu gedung. Data dari /api/sla; ekspor: CSV, cetak, Excel, PDF denah, Label QR. Periode di URL (?hari=7|30).
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { scrollInPane } from '../scrollInPane'
import { slaLevel, SLA_LEVEL, type SlaLevel } from '../slaLevel'
import { ChevronLeft, ChevronRight, Download, FileSpreadsheet, LayoutGrid, Layers, Printer, QrCode, Send } from '../icons'
import { Button, Card, EmptyState, SegmentedControl, SegmentedControlItem, Table, pixel, proportional, useTableSortable, type TableColumn } from '../ui'
import { useDataStore } from '../dataStore'
import { authed, useLive } from '../live'
import { devicePath, onLinkClick, reportPath, useQueryState, useRoute } from '../router'
import { exportSlaCsv } from '../report'
import Shell from '../shell/Shell'
import { PageHeader } from '../components/PageHeader'
import { SubSwitch } from '../shell/BottomNav'
import { DayAxis, DayGrid, DayLegend } from '../components/DayGrid'
import { ReportSchedule } from '../components/ReportSchedule'
import { RouterLink } from '../components/Panel'
import { DataState } from '../components/DataState'
import { KpiTiles, type Kpi } from './dashUi'
import { EmptyFigure } from '../components/EmptyFigure'
import { TableSkeleton } from '../components/Skeletons'
import { toast } from '../toast'
import { num, pct, unit, dateTime, formatDuration, NONE } from '../format'
import { cn } from '../ui/cn'

type SortDir = 'asc' | 'desc'

// Teks menurut tingkat SLA ('ok' tanpa warna teks)
const lvText = (l: SlaLevel | null | undefined) => (l === 'warn' ? 'text-status-warning' : l === 'crit' ? 'text-status-down' : undefined)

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
  devices?: Row[]
}
interface Report {
  days: number
  target: number
  from: number
  to: number
  rows: Row[]
  grid?: Record<string, string> // 30 huruf per gedung, lihat server/sla.ts dayGrid
  tz?: string
  prevIncidents?: number | null
}
type Days = '7' | '30'
type ExportKey = 'sla-csv' | 'print' | 'xlsx' | 'pdf' | 'labels'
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
const dur = (ms: number) => (ms ? formatDuration(ms) : NONE)
const rttOf = (v: number | null) => (v === null ? NONE : unit(v, 'ms', 1))
// Tingkat SLA ke nada titik KPI (bentuk sama dengan Ringkasan dan Pemantauan)
const toneOf = (l: SlaLevel | null) => (l === 'crit' ? 'down' : l === 'warn' ? 'warn' : undefined)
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
      <span className={cn('whitespace-nowrap tabular-nums slashed-zero', low ? lvText(level) : 'text-fg')}>
        {upPct(uptime, target)}
        {low && level && <span className="sr-only"> ({SLA_LEVEL[level].label.toLowerCase()})</span>}
      </span>
      <span className={cn('whitespace-nowrap text-caption tabular-nums slashed-zero', low ? lvText(level) : 'text-muted')}>{uptimeNote(uptime, target)}</span>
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
// Kolom kotak hari dan nama berbagi sisa lebar (2:1); kolom angka lebar tetap.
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
        width: proportional(1, { minWidth: 112 }),
        renderCell: (r) => {
          const sub = subOf(r)
          return (
            <span className="flex min-w-0 flex-col">
              <a href={hrefOf(r)} onClick={(e) => onLinkClick(e)} title={r.name} className="block truncate rounded-chip text-fg hover:underline hover:underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">{r.name}</a>
              {sub && <span className="truncate text-caption text-muted tabular-nums">{sub}</span>}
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
        width: proportional(2, { minWidth: 248 }),
        renderCell: (r) => <DayGrid fill days={daysOf(r)} end={end} tz={tz} />,
      })
    }
    cols.push(
      { key: 'uptime', header: 'Uptime', align: 'end', sortable: true, width: pixel(112), renderCell: (r) => <UptimeCell uptime={r.uptime} target={target} /> },
      { key: 'incidents', header: 'Insiden', align: 'end', sortable: true, width: pixel(80), renderCell: (r) => <span className="tabular-nums slashed-zero">{num(r.incidents)}</span> },
      { key: 'longestDown', header: 'Gangguan terlama', sortable: true, width: pixel(144), renderCell: (r) => <span className={cn('whitespace-nowrap tabular-nums slashed-zero', !r.longestDown && 'text-muted')}>{r.longestDown ? formatDuration(r.longestDown) : 'Tidak ada'}</span> },
      { key: 'rtt', header: 'RTT rata-rata', align: 'end', sortable: true, width: pixel(112), renderCell: (r) => <span className="whitespace-nowrap tabular-nums slashed-zero">{rttOf(r.rtt)}</span> },
      {
        key: 'coverage',
        header: 'Data ping',
        align: 'end',
        sortable: true,
        width: pixel(96),
        renderCell: (r) => {
          const low = r.coverage < LOW_COVERAGE
          return (
            <span title={low ? 'Sampel ping di bawah 80%; angka uptime mungkin kurang mewakili' : undefined} className={cn('whitespace-nowrap tabular-nums slashed-zero', low && 'text-status-warning')}>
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
        width: pixel(48),
        // Tautan kedua ke tujuan yang sama: tidak masuk urutan Tab, nama baris sudah tautan
        renderCell: (r) => (
          <a href={hrefOf(r)} onClick={(e) => onLinkClick(e)} tabIndex={-1} aria-hidden="true" className="inline-flex text-muted hover:text-fg">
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
    <div className="fade-in">
      <div className="hidden border-t border-hairline sm:px-2 @4xl:block print:block">
        <Table data={rows} idKey={(r) => r.id} columns={columns} density="default" plugins={{ sort: sortPlugin }} />
      </div>

      <ul aria-label={label} className="m-0 flex list-none flex-col p-0 @4xl:hidden print:hidden">
        {rows.map((r) => {
          const level = slaLevel(r.uptime, target)
          const low = r.coverage < LOW_COVERAGE
          return (
            <li key={r.id} className="flex flex-col gap-2 border-t border-hairline py-4 sm:px-6">
              <a href={hrefOf(r)} onClick={(e) => onLinkClick(e)} className="flex min-h-11 items-center justify-between gap-3 rounded-chip text-fg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent">
                <span className="flex min-w-0 items-baseline gap-2">
                  <span className="truncate text-body font-title" title={r.name}>{r.name}</span>
                  <span className="shrink-0 text-caption text-muted tabular-nums">{num(r.incidents)} insiden</span>
                </span>
                <span className={cn('shrink-0 whitespace-nowrap text-body tabular-nums slashed-zero', lvText(level))}>
                  {upPct(r.uptime, target)}
                  {level && level !== 'ok' && <span className="sr-only"> ({SLA_LEVEL[level].label.toLowerCase()})</span>}
                </span>
              </a>
              {grid && <DayGrid fill days={daysOf(r)} end={end} tz={tz} />}
              <p className="m-0 flex flex-wrap gap-x-3 text-caption text-muted tabular-nums slashed-zero">
                <span>Gangguan terlama {dur(r.longestDown)}</span>
                <span>RTT {rttOf(r.rtt)}</span>
                <span className={cn(low && 'text-status-warning')}>Data ping {pctOf(r.coverage, 0)}</span>
              </p>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

// Kartu halaman Laporan (Card src/ui tanpa padding): kepala 24 px, baris berpisah garis rambut sampai tepi.
// Di ponsel tanpa bingkai (daftar langsung di halaman, sesuai mockup 390).
function ReportCard({ id, title, subtitle, aside, children, className }: { id: string; title: string; subtitle?: ReactNode; aside?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section id={id} aria-labelledby={`${id}-judul`} className={cn('@container flex min-w-0 flex-col', className)}>
      <Card padding={0} className="flex flex-col max-sm:rounded-none max-sm:bg-transparent max-sm:inset-ring-0">
        <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3 pt-5 pb-4 sm:px-6">
          <div className="flex min-w-0 grow basis-64 flex-col">
            <h2 id={`${id}-judul`} className="text-title font-title text-fg">{title}</h2>
            {subtitle && <p className="m-0 text-caption text-muted">{subtitle}</p>}
          </div>
          {aside}
        </header>
        {children}
      </Card>
    </section>
  )
}

const slaCache = new Map<string, Report>()

export default function Laporan({ building }: { building?: string }) {
  const [days, setDays] = useQueryState<Days>('hari', '30', DAY_OPTS)
  const [rep, setRep] = useState<Report | null>(() => slaCache.get(days) ?? null) // stale-while-revalidate: kunjungan ulang tanpa skeleton
  const [loading, setLoading] = useState(() => !slaCache.has(days))
  const [err, setErr] = useState(false)
  const [reloadTick, setReloadTick] = useState(0)
  const [busy, setBusy] = useState<ExportKey | null>(null)
  const [sortBy, setSortBy] = useState<SortKey>('uptime')
  const [sortDir, setSortDir] = useState<SortDir>('asc')
  const [printedAt, setPrintedAt] = useState<string>('')
  const [scheduling, setScheduling] = useState(false)
  const data = useDataStore((s) => s.data)
  const search = useRoute((s) => s.search)

  // /laporan#ekspor: langsung ke Pusat ekspor
  useEffect(() => {
    if (location.hash === '#ekspor') requestAnimationFrame(() => scrollInPane(document.getElementById('ekspor'), 'start'))
  }, [])

  useEffect(() => {
    let live = true
    const hit = slaCache.get(days)
    setRep(hit ?? null)
    setLoading(!hit)
    setErr(false)
    void fetch(`/api/sla?days=${days}&by=building`)
      .then(authed)
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status))
        return r.json() as Promise<Report>
      })
      .then(
        (r) => {
          slaCache.set(days, r)
          if (!live) return
          setRep(r)
          setErr(false)
          setLoading(false)
          setPrintedAt(fmtDate(r.to))
        },
        () => {
          if (!live) return
          setErr(true)
          setLoading(false)
        },
      )
    return () => {
      live = false
    }
  }, [days, reloadTick])

  const retry = useCallback(() => {
    setReloadTick((n) => n + 1)
  }, [])

  const handleSort = (key: SortKey, dir: SortDir) => {
    setSortBy(key)
    setSortDir(dir)
  }

  const summary = useMemo(() => {
    if (!rep || !rep.rows.length) return null
    const withUptime = rep.rows.filter((r) => r.uptime !== null)
    const avgUptime = withUptime.length ? withUptime.reduce((acc, r) => acc + (r.uptime ?? 0), 0) / withUptime.length : null
    // "Gedung" = gedung sungguhan; baris 'Tanpa gedung' (perangkat belum ditempatkan) tidak ikut dihitung
    const bldUptime = withUptime.filter((r) => r.id)
    const belowRows = bldUptime.filter((r) => (r.uptime ?? 0) < rep.target).sort((a, b) => compareRows(a, b, 'uptime', 'asc'))
    const totalIncidents = rep.rows.reduce((acc, r) => acc + r.incidents, 0)
    const avgCoverage = rep.rows.reduce((acc, r) => acc + r.coverage, 0) / rep.rows.length
    const worst = rep.rows.reduce<Row | null>((w, r) => (r.longestDown > (w?.longestDown ?? 0) ? r : w), null)
    return { avgUptime, monitored: bldUptime.length, below: belowRows.length, belowNames: belowRows.map((r) => r.name), worst, totalIncidents, avgCoverage }
  }, [rep])

  // Seleksi dari URL: tanpa gedung atau "kampus" = seluruh kampus
  const isCampus = !building || building === CAMPUS
  const selRow = useMemo(() => (!isCampus ? rep?.rows.find((r) => keyOf(r) === building) : undefined), [isCampus, rep, building])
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

  const doLabels = () => {
    if (!data) return
    const only = scopeId ? { building: scopeId } : undefined
    void runExport('labels', `Label QR perangkat (${scopeName}) diunduh`, async () => {
      const { exportLabels } = await import('../report')
      await exportLabels(data, location.origin, only)
    })
  }

  const deviceCount = data ? (selRow ? data.devices.features.filter((f) => f.properties.building === selRow.id).length : data.devices.features.length) : null
  const exportRows: {
    id: string
    title: string
    desc: string
    icon: typeof Download
    actions: { key: ExportKey; label: string; disabled: boolean; onRun: () => void; print?: boolean }[]
  }[] = [
    {
      id: 'sla',
      title: 'SLA per gedung',
      desc: rep ? `Uptime, RTT, insiden, dan data ping ${days} hari, ${num(bldCount)} gedung` : `Uptime, RTT, insiden, dan data ping ${days} hari`,
      icon: LayoutGrid,
      actions: [
        { key: 'sla-csv', label: 'CSV', disabled: !rep || loading, onRun: doSlaCsv },
        { key: 'print', label: 'Cetak', disabled: !rep || loading, onRun: doPrint, print: true },
      ],
    },
    {
      id: 'inventaris',
      title: 'Daftar perangkat',
      desc: data ? `${num(data.devices.features.length)} perangkat dengan IP, MAC, lokasi, dan status, plus daftar kabel` : 'Semua perangkat dengan IP, MAC, lokasi, dan status, plus daftar kabel',
      icon: FileSpreadsheet,
      actions: [{ key: 'xlsx', label: 'Excel', disabled: !data, onRun: doXlsx }],
    },
    {
      id: 'denah',
      title: 'Denah lantai',
      desc: `PDF per lantai dengan tabel perangkat dan kabel, ${scopeName}`,
      icon: Layers,
      actions: [{ key: 'pdf', label: 'PDF', disabled: !data, onRun: doPdf }],
    },
    {
      id: 'label',
      title: 'Label QR perangkat',
      desc: `Kertas A4, 24 label per halaman, ${scopeName}${deviceCount === null ? '' : ` (${num(deviceCount)} perangkat)`}`,
      icon: QrCode,
      actions: [{ key: 'labels', label: 'PDF', disabled: !data, onRun: doLabels }],
    },
  ]

  const sortedBuildings = useMemo(() => (rep ? [...rep.rows].sort((a, b) => compareRows(a, b, sortBy, sortDir)) : []), [rep, sortBy, sortDir])
  const sortedDevices = useMemo(() => [...(selRow?.devices ?? [])].sort((a, b) => compareRows(a, b, sortBy, sortDir)), [selRow, sortBy, sortDir])

  const tz = rep?.tz
  const day = (t: number, year = false) => dateTime(t, { day: 'numeric', month: 'short', ...(year && { year: 'numeric' }), timeZone: tz })
  const zone = !tz || tz === 'Asia/Jakarta' ? ' WIB' : ''
  const asOf = rep ? `${dateTime(rep.to, { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: tz })}${zone}` : null
  const span = rep && !loading ? `${day(rep.from)} sampai ${day(rep.to, true)}` : `${days} hari terakhir`
  const pageTitle = isCampus ? 'Laporan' : (selRow?.name ?? 'Laporan')
  const subtitle = (
    <span className="tabular-nums">
      {isCampus ? 'SLA jaringan kampus' : `SLA perangkat ${selRow?.name ?? building}`}
      <span className="meta-sep" />{span}
      {rep && <><span className="meta-sep" />target uptime {pct(rep.target, 1)}</>}
    </span>
  )

  // KPI lewat KpiTiles bersama; nada titik menurut tingkat SLA, angka tetap warna teks
  const kpis = useMemo<Kpi[] | null>(() => {
    if (loading || !rep) {
      if (!loading) return null
      const labels = isCampus ? ['Uptime kampus', 'Di bawah target', 'Insiden', 'Gangguan terlama'] : ['Uptime', 'RTT rata-rata', 'Insiden', 'Data ping']
      return labels.map((label, i) => ({ id: String(i), label, value: NONE, note: 'Memuat…' }))
    }
    if (isCampus && summary) {
      const delta = rep.prevIncidents == null ? null : summary.totalIncidents - rep.prevIncidents
      const level = slaLevel(summary.avgUptime, rep.target)
      return [
        {
          id: 'up', label: 'Uptime kampus', value: upPct(summary.avgUptime, rep.target), tone: toneOf(level),
          note: `${level === null ? 'Belum ada sampel' : level === 'ok' ? 'Di atas target' : 'Di bawah target'} ${pct(rep.target, 1)}${summary.avgCoverage < LOW_COVERAGE ? `, sampel baru ${pctOf(summary.avgCoverage, 0)}` : ''}`,
        },
        {
          id: 'below', label: 'Di bawah target', value: `${num(summary.below)} dari ${num(summary.monitored)} gedung`, tone: summary.below ? 'warn' : undefined,
          note: summary.below ? names(summary.belowNames) : 'Semua gedung memenuhi target',
        },
        {
          id: 'inc', label: 'Insiden', value: num(summary.totalIncidents),
          note: delta === null ? `Dalam ${days} hari terakhir` : delta === 0 ? `Sama dengan ${days} hari sebelumnya` : `${delta > 0 ? 'Naik' : 'Turun'} ${num(Math.abs(delta))} dari ${days} hari sebelumnya`,
        },
        { id: 'down', label: 'Gangguan terlama', value: dur(summary.worst?.longestDown ?? 0), note: summary.worst ? summary.worst.name : 'Tidak ada gangguan' },
      ]
    }
    if (selRow) {
      return [
        { id: 'up', label: 'Uptime', value: upPct(selRow.uptime, rep.target), tone: toneOf(slaLevel(selRow.uptime, rep.target)), note: `Target ${pct(rep.target, 1)}` },
        { id: 'rtt', label: 'RTT rata-rata', value: rttOf(selRow.rtt), note: `${num(selRow.devices?.length ?? 0)} perangkat` },
        { id: 'inc', label: 'Insiden', value: num(selRow.incidents), note: selRow.longestDown ? `Terlama ${dur(selRow.longestDown)}` : 'Tanpa gangguan' },
        { id: 'cov', label: 'Data ping', value: pctOf(selRow.coverage, 1), tone: selRow.coverage < LOW_COVERAGE ? 'warn' : undefined, note: selRow.coverage < LOW_COVERAGE ? 'Sampel pemantauan sebagian' : 'Sampel tersedia' },
      ]
    }
    return null
  }, [loading, rep, isCampus, summary, selRow, days])

  // Kepala: periode + aksi. Di ponsel aksi turun ke baris sendiri di bawah KPI (dua tombol sama lebar)
  const periodSeg = (
    <SegmentedControl label="Periode laporan" size="md" layout="fill" className="sm:w-48" value={days} onChange={(v) => setDays(v as Days)}>
      <SegmentedControlItem value="7" label="7 hari" />
      <SegmentedControlItem value="30" label="30 hari" />
    </SegmentedControl>
  )
  const printBtn = (wide?: boolean) => (
    <Button variant="secondary" size="md" label="Cetak laporan" width={wide ? '100%' : undefined} icon={<Printer aria-hidden="true" size={16} className="shrink-0" />} isDisabled={!rep || loading || busy !== null} onClick={doPrint} />
  )
  const scheduleBtn = (wide?: boolean) => (
    <Button variant="primary" size="md" label="Kirim terjadwal" width={wide ? '100%' : undefined} aria-haspopup="dialog" icon={<Send aria-hidden="true" size={16} className="shrink-0" />} onClick={() => setScheduling(true)} />
  )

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
      skeleton={<div className="border-t border-hairline py-4 sm:px-6"><TableSkeleton rows={5} cols={6} label="Memuat tabel laporan SLA…" /></div>}
      className="border-t border-hairline py-4 sm:px-6"
    >
      {!rep || !rep.rows.length ? (
        <div className="border-t border-hairline py-4 sm:px-6">
          <EmptyState icon={<EmptyFigure name="Plot" label="Plot: belum ada data pemantauan" />} title="Belum ada data pemantauan" description={`Tidak ada sampel status dalam ${days} hari terakhir. Laporan terisi setelah pemantau berjalan.`} />
        </div>
      ) : isCampus ? (
        <RowsView
          grid={rep.grid} tz={tz} end={rep.to} days={rep.days} rows={sortedBuildings} first="Gedung" label={`SLA per gedung ${days} hari terakhir`} target={rep.target}
          sortBy={sortBy} sortDir={sortDir} onSort={handleSort} hrefOf={(r) => hrefOf(keyOf(r))}
          subOf={(r) => {
            const floors = r.id ? floorsOf(r.id) : undefined
            return [floors ? `${num(floors)} lantai` : r.id ? null : 'belum ditempatkan', `${num(r.devices?.length ?? 0)} perangkat`].filter(Boolean).join(' · ')
          }}
        />
      ) : sortedDevices.length && selRow ? (
        <>
          {rep.grid && (
            <div className="flex flex-col gap-2 border-t border-hairline py-4 sm:px-6">
              <span className="text-muted"><DayAxis len={Math.min(rep.days, 30)} end={rep.to} tz={tz} /></span>
              <DayGrid fill days={(rep.grid[selRow.id] ?? '-'.repeat(30)).slice(-rep.days)} end={rep.to} tz={tz} />
            </div>
          )}
          <RowsView
            end={rep.to} days={rep.days} rows={sortedDevices} first="Perangkat" label={`SLA perangkat ${selRow.name} ${days} hari terakhir`} target={rep.target}
            sortBy={sortBy} sortDir={sortDir} onSort={handleSort} hrefOf={(r) => devicePath(r.id)} subOf={() => null}
          />
        </>
      ) : (
        <div className="border-t border-hairline py-4 sm:px-6">
          <EmptyState isCompact icon={<EmptyFigure name="Plot" label="Plot: belum ada perangkat dipantau" />} title="Belum ada perangkat" description="Gedung ini belum punya perangkat yang dipantau." />
        </div>
      )}
    </DataState>
  )

  const crumbs = [{ label: 'Campus NetMap', href: '/' }, { label: 'Laporan', href: isCampus ? undefined : `/laporan${search}` }, ...(isCampus ? [] : [{ label: selRow?.name ?? building ?? '' }])]

  return (
    <Shell crumbs={crumbs}>
      <div className="mx-auto flex max-w-300 flex-col gap-4 text-body text-fg sm:gap-6">
        {/* Kop laporan khusus mode cetak */}
        <div className="rule-b hidden pb-3 print:block">
          <p className="text-title font-title text-fg">Laporan SLA dan uptime Campus NetMap: {isCampus ? 'seluruh kampus' : (selRow?.name ?? building)}</p>
          <p className="mt-1 text-caption text-muted tabular-nums">
            Periode {days} hari
            {rep ? ` (${fmtDate(rep.from)} s.d. ${fmtDate(rep.to)})` : ''}
            {rep ? `, target SLA ${pct(rep.target, 1)}` : ''}
            {printedAt ? `, dicetak ${printedAt}` : ''}
          </p>
        </div>

        {!isCampus && (
          <Button as={RouterLink} href={`/laporan${search}`} variant="ghost" size="sm" label="Semua gedung" icon={<ChevronLeft aria-hidden="true" size={16} className="shrink-0" />} className="-mb-2 -ms-3 self-start print:hidden" />
        )}
        <PageHeader
          title={pageTitle}
          subtitle={subtitle}
          stack
          className="print:hidden"
          actions={
            <>
              {periodSeg}
              <span className="flex gap-2 max-sm:hidden">{printBtn()}{scheduleBtn()}</span>
            </>
          }
        />
        <div className="-my-1 block sm:my-0 lg:hidden print:hidden"><SubSwitch /></div>

        {notFound ? (
          <EmptyState
            icon={<EmptyFigure name="Query" label="Query: gedung tidak ditemukan" page />}
            title="Gedung tidak ditemukan"
            description={`Tidak ada data pemantauan untuk "${building}" dalam ${days} hari terakhir.`}
            actions={<Button as={RouterLink} href={`/laporan${search}`} variant="secondary" size="md" label="Kembali ke laporan kampus" />}
          />
        ) : (
          <>
            {kpis && <div className={cn('print:hidden', !loading && 'fade-in')}><KpiTiles items={kpis} label={selRow ? `Ringkasan SLA ${selRow.name}` : 'Ringkasan SLA kampus'} /></div>}
            <div className="grid grid-cols-2 gap-2 sm:hidden print:hidden">{printBtn(true)}{scheduleBtn(true)}</div>

            <ReportCard id="sla" title={slaTitle} subtitle={slaSub} aside={rep?.grid && !err ? <DayLegend className="basis-full sm:basis-auto" /> : undefined}>
              {slaBody}
            </ReportCard>
          </>
        )}

        <div className="grid grid-cols-1 items-start gap-4 sm:gap-6 xl:grid-cols-2 print:hidden">
          <ReportSchedule isOpen={scheduling} onOpenChange={setScheduling} />
          <ReportCard id="ekspor" title="Pusat ekspor" subtitle={`Unduh sekali, memakai periode ${days} hari di atas.`} className="print:hidden">
            <ul className="m-0 flex list-none flex-col p-0">
              {exportRows.map((row) => {
                const Icon = row.icon
                return (
                  <li key={row.id} className="flex flex-wrap items-center gap-3 border-t border-hairline py-4 sm:px-6">
                    <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-tile bg-background-muted text-muted"><Icon size={16} /></span>
                    <span className="flex min-w-0 grow basis-48 flex-col">
                      <span className="text-body font-title text-fg">{row.title}</span>
                      <span className="text-caption text-muted tabular-nums">{row.desc}</span>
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
                            icon={a.print ? <Printer aria-hidden="true" size={16} className="shrink-0" /> : <Download aria-hidden="true" size={16} className="shrink-0" />}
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
