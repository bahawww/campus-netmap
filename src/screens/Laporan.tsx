// Laporan SLA dan uptime sebagai panel terbelah: kiri "Seluruh kampus" lalu gedung, kanan laporan pilihan (ringkasan, tabel gedung atau perangkat,
// Pusat ekspor). Seleksi di URL: /laporan/:gedung (kampus = /laporan/kampus). Data dari /api/sla; ekspor: CSV, cetak, Excel, PDF denah, Label QR.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { scrollInPane } from '../scrollInPane'
import { slaLevel, SLA_LEVEL, type SlaLevel } from '../slaLevel'
import { AlertTriangle, Download, FileSpreadsheet, FileText, Printer, QrCode, Send } from '../icons'
import { Button, EmptyState, SegmentedControl, SegmentedControlItem, StatusDot, Table, pixel, proportional, useTableSortable, type TableColumn } from '../ui'
import { useDataStore } from '../dataStore'
import { authed, useLive } from '../live'
import { devicePath, navigate, onLinkClick, reportPath, useQueryState, useRoute } from '../router'
import { useSplitNav, useWide } from '../splitNav'
import { exportSlaCsv } from '../report'
import Shell from '../shell/Shell'
import { ListSkeleton, SplitEmpty, SplitOption, SplitPane } from '../components/SplitPane'
import { PageHeader } from '../components/PageHeader'
import { SubSwitch } from '../shell/BottomNav'
import { DayGrid, DayLegend } from '../components/DayGrid'
import { ReportSchedule } from '../components/ReportSchedule'
import { Panel } from '../components/Panel'
import { ListRow, Meta, NumCell } from '../components/Row'
import { DataState } from '../components/DataState'
import { KpiTiles, type Kpi } from './dashUi'
import { EmptyFigure } from '../components/EmptyFigure'
import { TableSkeleton } from '../components/Skeletons'
import { toast } from '../toast'
import { num, pct, unit, dateTime, formatDuration, NONE } from '../format'
import { cn } from '../ui/cn'

type SortDir = 'asc' | 'desc'

// Teks dan isi batang menurut tingkat SLA ('ok' tanpa warna teks)
const lvText = (l: SlaLevel | null | undefined) => (l === 'warn' ? 'text-status-warning' : l === 'crit' ? 'text-status-down' : undefined)
const lvFill = (l: SlaLevel) => (l === 'warn' ? 'bg-status-warning' : l === 'crit' ? 'bg-status-down' : 'bg-status-normal')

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
  grid?: Record<string, string> // 30 karakter per gedung, lihat server/sla.ts dayGrid
  tz?: string
  prevIncidents?: number | null
}
type Days = '7' | '30'
type ExportKey = 'sla-csv' | 'print' | 'xlsx' | 'pdf' | 'labels'
type SortKey = 'name' | 'uptime' | 'rtt' | 'incidents' | 'longestDown' | 'coverage'

const DAY_OPTS = ['7', '30'] as const
const CAMPUS = 'kampus' // kunci seleksi untuk laporan seluruh kampus
const keyOf = (r: Row) => r.id || 'tanpa-gedung'
const FMT_OPTS = { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' } as const
const fmtDate = (t: number | Date) => dateTime(t, FMT_OPTS)
const pctOf = (v: number | null, d = 2) => (v === null ? NONE : pct(v, d))
// Uptime tampil 2 desimal; di bawah target dibulatkan ke bawah agar 99,996 tidak tercetak "100,00 %" di samping "Di bawah target".
// Presisi ekspor (CSV/PDF) tidak ikut berubah.
const upPct = (v: number | null, target: number) => (v === null ? NONE : pct(v < target ? Math.floor(v * 100 + 1e-9) / 100 : v, 2))
const dur = (ms: number) => (ms ? formatDuration(ms) : NONE)
const rttOf = (v: number | null) => (v === null ? NONE : unit(v, 'ms', 1))
// Tingkat SLA ke nada titik KPI (bentuk sama dengan Ringkasan dan Pemantauan)
const toneOf = (l: SlaLevel | null) => (l === 'crit' ? 'down' : l === 'warn' ? 'warn' : undefined)

function LevelTag({ level }: { level: SlaLevel }) {
  const l = SLA_LEVEL[level]
  return <span className="inline-flex items-center gap-2 whitespace-nowrap"><StatusDot variant={l.dot} label={l.label} />{l.label}</span>
}

function UptimeBar({ uptime, target }: { uptime: number | null; target: number }) {
  if (uptime === null) return null
  const clamped = Math.max(0, Math.min(100, uptime))
  const targetPos = Math.max(0, Math.min(100, target))
  const fill = lvFill(slaLevel(uptime, target) ?? 'ok')

  return (
    // Batang data (6 x 48 px), bukan jarak tata letak
    <span aria-hidden="true" className="relative inline-block h-1.5 w-12 shrink-0 overflow-hidden rounded-pill bg-surface-2 print:hidden">
      <span className={cn('block h-full origin-left rounded-pill', fill)} style={{ transform: `scaleX(${clamped / 100})` }} />
      <span className="absolute top-0 bottom-0 w-0.5 bg-fg/60" style={{ left: `${targetPos}%` }} />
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

// Tabel (lebar wadah >= 48rem, Table Astryx dengan kolom urut) atau daftar kartu (sempit, tanpa gulir horizontal di 390px).
// Wadah, bukan viewport, karena detail berbagi lebar dengan daftar.
// Lebar kolom eksplisit: Table Astryx memakai table-layout fixed dan membagi rata tanpa width (Uptime terpotong di 1440).
// Jumlah kolom angka 568px; nama mengisi sisanya (>= 120px pada lebar tabel terkecil, 688px di ambang @3xl).
function RowsView({ rows, first, label, target, sortBy, sortDir, onSort, hrefOf, grid, tz, days = 30 }: {
  days?: number // kotak hari yang ditampilkan = periode laporan
  tz?: string
  grid?: Record<string, string>
  rows: Row[]
  first: string // judul kolom pertama
  label: string
  target: number
  sortBy: SortKey
  sortDir: SortDir
  onSort: (k: SortKey, dir: SortDir) => void
  hrefOf: (r: Row) => string
}) {
  const columns = useMemo<TableColumn<Row>[]>(
    () => [
      {
        key: 'name',
        header: first,
        sortable: true,
        width: proportional(1, { minWidth: grid ? 216 : 112 }),
        // Nama di baris 1 (terpotong + title), jumlah perangkat di baris 2: sama untuk setiap baris. Per gedung: kotak 30 hari di bawahnya
        renderCell: (r) => (
          <span className="flex min-w-0 flex-col">
            <a href={hrefOf(r)} onClick={(e) => onLinkClick(e)} title={r.name} className="rounded-ctl text-fg hover:underline focus-visible:outline-2 focus-visible:outline-cta focus-visible:outline-offset-2 block overflow-hidden text-ellipsis whitespace-nowrap font-title">{r.name}</a>
            {r.devices && <span className="whitespace-nowrap text-caption text-muted tabular-nums">{num(r.devices.length)} perangkat</span>}
            {grid && <span className="pt-1"><DayGrid days={(grid[r.id] ?? '-'.repeat(30)).slice(-days)} tz={tz} /></span>}
          </span>
        ),
      },
      {
        key: 'uptime',
        header: 'Uptime',
        align: 'end',
        sortable: true,
        width: pixel(grid ? 96 : 168),
        renderCell: (r) => {
          const level = slaLevel(r.uptime, target)
          const low = level === 'warn' || level === 'crit'
          return (
            // Batang di tepi kiri sel, angka di kanan: batang sejajar satu kolom walau lebar angka berbeda
            <span className="flex w-full items-center justify-between gap-2">
              {grid ? <span /> : <UptimeBar uptime={r.uptime} target={target} />}
              <NumCell
                className={low && level ? cn('font-title', lvText(level)) : undefined}
                icon={low && <AlertTriangle aria-hidden="true" size={16} className="shrink-0" />}
                value={<>{upPct(r.uptime, target)}{low && level && <span className="sr-only"> ({SLA_LEVEL[level].label.toLowerCase()})</span>}</>}
              />
            </span>
          )
        },
      },
      { key: 'rtt', header: 'RTT', align: 'end', sortable: true, width: pixel(grid ? 72 : 88), renderCell: (r) => <span className="whitespace-nowrap tabular-nums">{rttOf(r.rtt)}</span> },
      { key: 'incidents', header: 'Insiden', align: 'end', sortable: true, width: pixel(grid ? 80 : 88), renderCell: (r) => <span className="tabular-nums">{num(r.incidents)}</span> },
      { key: 'longestDown', header: 'Mati terlama', align: 'end', sortable: true, width: pixel(136), renderCell: (r) => <span className="whitespace-nowrap tabular-nums">{dur(r.longestDown)}</span> },
      {
        key: 'coverage',
        header: 'Cakupan',
        align: 'end',
        sortable: true,
        width: pixel(112),
        renderCell: (r) => {
          const lowCoverage = r.coverage < 80
          return (
            <span className="inline-flex" title={lowCoverage ? 'Cakupan sampel di bawah 80%; angka uptime mungkin kurang mewakili' : undefined}>
              <NumCell
                className={lowCoverage ? 'text-status-warning' : 'text-muted'}
                icon={lowCoverage && <AlertTriangle aria-hidden="true" size={16} className="shrink-0" />}
                value={<>{pctOf(r.coverage, 1)}{lowCoverage && <span className="sr-only"> (cakupan sampel rendah)</span>}</>}
              />
            </span>
          )
        },
      },
    ],
    [first, target, hrefOf, grid, tz, days],
  )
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
      <div className="hidden @3xl:block print:block">
        <Table className="-mx-4" data={rows} idKey={(r) => r.id} columns={columns} density="compact" plugins={{ sort: sortPlugin }} />
      </div>

      <ul aria-label={label} className="nm-divide-rule flex flex-col @3xl:hidden print:hidden">
        {rows.map((r) => {
          const level = slaLevel(r.uptime, target)
          const lowCoverage = r.coverage < 80
          return (
            <li key={r.id} className="flex flex-col gap-2 pt-3 pb-3 first:pt-0 last:pb-0">
              <a href={hrefOf(r)} onClick={(e) => onLinkClick(e)} className="rounded-ctl text-fg hover:underline focus-visible:outline-2 focus-visible:outline-cta focus-visible:outline-offset-2 flex min-h-11 items-center justify-between gap-2">
                <span className="min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-body font-title" title={r.name}>{r.name}</span>
                <span className="shrink-0 flex items-center gap-2">
                  {level && level !== 'ok' && <span className="text-caption text-muted"><LevelTag level={level} /></span>}
                  <span className={cn('whitespace-nowrap text-body font-title tabular-nums', lvText(level))}>{upPct(r.uptime, target)}</span>
                </span>
              </a>
              {grid && <DayGrid days={(grid[r.id] ?? '-'.repeat(30)).slice(-days)} tz={tz} />}
              <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-caption">
                <div className="flex justify-between gap-2"><dt className="text-muted">RTT</dt><dd className="whitespace-nowrap tabular-nums text-fg">{rttOf(r.rtt)}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-muted">Insiden</dt><dd className="tabular-nums text-fg">{num(r.incidents)}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-muted">Mati terlama</dt><dd className="whitespace-nowrap tabular-nums text-fg">{dur(r.longestDown)}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-muted">Cakupan</dt><dd className={cn('whitespace-nowrap tabular-nums', lowCoverage ? 'text-status-warning' : 'text-fg')}>{pctOf(r.coverage, 1)}</dd></div>
              </dl>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

const slaCache = new Map<string, Report>()

export default function Laporan({ building }: { building?: string }) {
  const [days, setDays] = useQueryState<Days>('hari', '7', DAY_OPTS)
  const [rep, setRep] = useState<Report | null>(() => slaCache.get(days) ?? null) // stale-while-revalidate: kunjungan ulang tanpa skeleton
  const [loading, setLoading] = useState(() => !slaCache.has(days))
  const [err, setErr] = useState(false)
  const [reloadTick, setReloadTick] = useState(0)
  const [busy, setBusy] = useState<ExportKey | null>(null)
  const [sortBy, setSortBy] = useState<SortKey>('uptime')
  const [sortDir, setSortDir] = useState<Exclude<SortDir, null>>('asc')
  const [printedAt, setPrintedAt] = useState<string>('')
  const [scheduling, setScheduling] = useState(false)
  const data = useDataStore((s) => s.data)
  const search = useRoute((s) => s.search)
  const wide = useWide()
  // /laporan#ekspor (tombol "Ekspor laporan" di Ringkasan) harus tampil walau layar sempit: dianggap memilih seluruh kampus sampai kembali ke daftar
  const [jump, setJump] = useState(() => typeof location !== 'undefined' && location.hash === '#ekspor')

  useEffect(() => {
    if (location.hash === '#ekspor') {
      requestAnimationFrame(() => scrollInPane(document.getElementById('ekspor'), 'start'))
    }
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

  // Daftar kiri: terburuk dulu (uptime naik, tanpa data di akhir), sama dengan urutan awal tabel lama
  const listRows = useMemo(() => (rep ? [...rep.rows].sort((a, b) => compareRows(a, b, 'uptime', 'asc')) : []), [rep])

  const summary = useMemo(() => {
    if (!rep || !rep.rows.length) return null
    const withUptime = rep.rows.filter((r) => r.uptime !== null)
    const avgUptime = withUptime.length
      ? withUptime.reduce((acc, r) => acc + (r.uptime ?? 0), 0) / withUptime.length
      : null
    // "Gedung" = gedung sungguhan; baris 'Tanpa gedung' (perangkat belum ditempatkan) tidak ikut dihitung
    const bldUptime = withUptime.filter((r) => r.id)
    const met = bldUptime.filter((r) => (r.uptime ?? 0) >= rep.target).length
    const below = bldUptime.length - met
    const totalIncidents = rep.rows.reduce((acc, r) => acc + r.incidents, 0)
    const avgCoverage = rep.rows.reduce((acc, r) => acc + r.coverage, 0) / rep.rows.length
    const belowNames = bldUptime.filter((r) => (r.uptime ?? 0) < rep.target).sort((a, b) => compareRows(a, b, 'uptime', 'asc')).map((r) => r.name)
    const worst = rep.rows.reduce<Row | null>((w, r) => (r.longestDown > (w?.longestDown ?? 0) ? r : w), null)
    return { avgUptime, met, monitored: bldUptime.length, below, belowNames, worst, totalIncidents, avgCoverage }
  }, [rep])

  // Seleksi: URL menang; di layar lebar tanpa seleksi, kanan menampilkan seluruh kampus (kiri menandainya terpilih)
  const effective = building ?? (wide || jump ? CAMPUS : null)
  const selRow = effective && effective !== CAMPUS ? rep?.rows.find((r) => keyOf(r) === effective) : undefined
  const scopeId = selRow ? selRow.id : ''
  const scopeName = selRow ? selRow.name : 'semua gedung'

  const closeDetail = () => {
    setJump(false)
    navigate(`/laporan${search}`)
  }
  const hrefOf = (id: string) => `${reportPath(id)}${search}`
  const detailRef = useRef<HTMLElement | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const ids = useMemo(() => [CAMPUS, ...listRows.map(keyOf)], [listRows])
  const nav = useSplitNav({
    ids,
    selectedId: building ?? null,
    onSelect: (id) => navigate(hrefOf(id), { replace: true }),
    onOpen: (id) => navigate(hrefOf(id)),
    onClear: closeDetail,
    listRef,
    detailRef,
  })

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
    setPrintedAt(fmtDate(new Date()))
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

  const exportRows: {
    key: ExportKey
    title: string
    desc: string
    actionLabel: string
    icon: typeof Download
    disabled: boolean
    onRun: () => void
  }[] = [
    {
      key: 'sla-csv',
      title: 'SLA CSV',
      desc: `Tabel uptime, RTT, insiden, dan cakupan data ${days} hari terakhir, seluruh gedung.`,
      actionLabel: 'Unduh CSV',
      icon: Download,
      disabled: !rep || loading,
      onRun: doSlaCsv,
    },
    {
      key: 'print',
      title: 'Cetak SLA',
      desc: 'Cetak atau simpan laporan yang sedang tampil lewat dialog cetak browser.',
      actionLabel: 'Cetak',
      icon: Printer,
      disabled: !rep || loading,
      onRun: doPrint,
    },
    {
      key: 'xlsx',
      title: 'Excel inventaris (.xlsx)',
      desc: 'Seluruh perangkat beserta status live dan daftar kabel antar perangkat.',
      actionLabel: 'Unduh Excel',
      icon: FileSpreadsheet,
      disabled: !data,
      onRun: doXlsx,
    },
    {
      key: 'pdf',
      title: 'PDF denah (.pdf)',
      desc: 'Denah per lantai dilengkapi tabel inventaris perangkat dan kabel sesuai cakupan gedung.',
      actionLabel: 'Unduh PDF',
      icon: FileText,
      disabled: !data,
      onRun: doPdf,
    },
    {
      key: 'labels',
      title: 'Label QR perangkat (.pdf)',
      desc: 'Lembar label QR A4 (3 × 8) untuk ditempel di perangkat atau rak sesuai cakupan gedung.',
      actionLabel: 'Unduh Label QR',
      icon: QrCode,
      disabled: !data,
      onRun: doLabels,
    },
  ]

  const sortedBuildings = useMemo(() => (rep ? [...rep.rows].sort((a, b) => compareRows(a, b, sortBy, sortDir)) : []), [rep, sortBy, sortDir])
  const sortedDevices = useMemo(() => [...(selRow?.devices ?? [])].sort((a, b) => compareRows(a, b, sortBy, sortDir)), [selRow, sortBy, sortDir])

  // Galat dan batas waktu memuat lewat DataState (10 dtk, Coba lagi terbatas), sama dengan halaman lain
  const slaState = (skeleton: ReactNode, className?: string) => (
    <DataState label="laporan SLA" loading={loading} error={err ? 'Server tidak menjawab /api/sla. Periksa koneksi lalu coba lagi' : null} onRetry={retry} skeleton={skeleton} className={className} />
  )

  // Pita halaman (satu-satunya h1) di atas daftar dan detail; periode 7/30 hari di kanan pita
  const periodSeg = (
    <SegmentedControl label="Periode laporan" size="md" layout="fill" className="sm:w-48" value={days} onChange={(v) => setDays(v as Days)}>
      <SegmentedControlItem value="7" label="7 hari" />
      <SegmentedControlItem value="30" label="30 hari" />
    </SegmentedControl>
  )
  const band = (
    <>
      <PageHeader
        density="compact"
        stack
        className="print:hidden"
        title="Laporan"
        subtitle={`SLA, uptime, dan ekspor dokumen jaringan kampus.${rep ? ` Target uptime ${pct(rep.target, 1)}.` : ''}`}
        actions={periodSeg}
      />
      {/* Ponsel: sub-menu (navigasi) dulu, periode di bawahnya, keduanya selebar penuh dengan jarak 12px */}
      <SubSwitch />
    </>
  )

  const listHeader = (
    <div className="flex items-baseline justify-between gap-2">
      <span className="text-body font-title text-fg">Gedung</span>
      {rep && !loading && <span className="tabular-nums text-caption text-muted">{rep.rows.filter((r) => r.id).length} gedung</span>}
    </div>
  )

  const list = err || (loading && !rep) ? (
    slaState(<ListSkeleton label="Memuat daftar gedung" />, 'px-split py-3')
  ) : (
    <div ref={listRef} role="listbox" aria-label="Daftar laporan" aria-busy={loading} onKeyDown={nav.onKeyDown} className="fade-in">
      <SplitOption id={CAMPUS} href={hrefOf(CAMPUS)} selected={effective === CAMPUS} tabbable={nav.tabbableId === CAMPUS}>
        <ListRow
          as="span"
          title="Seluruh kampus"
          meta={<Meta items={rep ? [`${num(rep.rows.filter((r) => r.id).length)} gedung`, `${num(summary?.totalIncidents ?? 0)} insiden`] : [NONE]} />}
          trail={
            <span className={cn('font-title', rep && lvText(slaLevel(summary?.avgUptime ?? null, rep.target) ?? 'ok'))}>
              {rep ? upPct(summary?.avgUptime ?? null, rep.target) : NONE}
            </span>
          }
          trailSub={rep && (() => { const l = slaLevel(summary?.avgUptime ?? null, rep.target); return l && l !== 'ok' ? <LevelTag level={l} /> : undefined })()}
        />
      </SplitOption>
      {rep && listRows.length === 0 && (
        <div className="px-split py-3">
          <EmptyState icon={<EmptyFigure name="Plot" label="Plot: belum ada data pemantauan" />} isCompact title="Belum ada data pemantauan" description={`Tidak ada sampel status dalam ${days} hari terakhir.`} />
        </div>
      )}
      {rep && listRows.map((r) => {
        const level = slaLevel(r.uptime, rep.target)
        return (
          <SplitOption key={keyOf(r)} id={keyOf(r)} href={hrefOf(keyOf(r))} selected={effective === keyOf(r)} tabbable={nav.tabbableId === keyOf(r)}>
            <ListRow
              as="span"
              title={r.name}
              meta={<Meta items={[`${num(r.devices?.length ?? 0)} perangkat`, `${num(r.incidents)} insiden`]} />}
              trail={<span className={cn('font-title', lvText(level))}>{upPct(r.uptime, rep.target)}</span>}
              trailSub={level && level !== 'ok' ? <LevelTag level={level} /> : <UptimeBar uptime={r.uptime} target={rep.target} />}
            />
          </SplitOption>
        )
      })}
    </div>
  )

  const title = effective === CAMPUS ? 'Seluruh kampus' : (selRow?.name ?? 'Laporan')
  const showReport = effective === CAMPUS || !!selRow
  const reportLabel = effective === CAMPUS ? `SLA dan uptime per gedung, ${days} hari terakhir` : `SLA dan uptime perangkat ${selRow?.name ?? ''}, ${days} hari terakhir`
  // Tanggal tidak terbelah di tengah saat subjudul membungkus
  const period = rep && !loading ? <><span className="whitespace-nowrap">{fmtDate(rep.from)}</span> s.d. <span className="whitespace-nowrap">{fmtDate(rep.to)}</span></> : null

  // KPI dengan pola ubin yang sama dengan Ringkasan dan Pemantauan; nada titik menurut tingkat SLA, angka tetap warna teks
  const kpis = useMemo<Kpi[] | null>(() => {
    const wait = 'Memuat…'
    if (loading || !rep) {
      if (!loading) return null
      const labels = effective === CAMPUS ? ['Uptime rata-rata', 'Gedung di bawah target', 'Total insiden', 'Mati terlama'] : ['Uptime', 'RTT rata-rata', 'Insiden', 'Cakupan data']
      return labels.map((label, i) => ({ id: String(i), label, value: NONE, note: wait }))
    }
    if (effective === CAMPUS && summary) {
      const delta = rep.prevIncidents == null ? null : summary.totalIncidents - rep.prevIncidents
      return [
        { id: 'up', label: 'Uptime rata-rata', value: upPct(summary.avgUptime, rep.target), tone: toneOf(slaLevel(summary.avgUptime, rep.target)), note: `Target ${pct(rep.target, 1)}${summary.avgCoverage < 80 ? `, sampel baru ${pctOf(summary.avgCoverage, 0)}` : ''}` },
        { id: 'below', label: 'Gedung di bawah target', value: `${num(summary.below)} dari ${num(summary.monitored)}`, tone: summary.below ? 'warn' : undefined, note: summary.below ? `Terburuk: ${summary.belowNames.slice(0, 2).join(', ')}${summary.below > 2 ? `, dan ${num(summary.below - 2)} lainnya` : ''}` : 'Semua gedung sesuai target' },
        { id: 'inc', label: 'Total insiden', value: num(summary.totalIncidents), note: delta === null ? `Dalam ${days} hari terakhir` : `${delta >= 0 ? '+' : '−'}${num(Math.abs(delta))} dari ${days} hari sebelumnya` },
        { id: 'down', label: 'Mati terlama', value: dur(summary.worst?.longestDown ?? 0), note: summary.worst ? summary.worst.name : 'Tidak ada yang mati' },
      ]
    }
    if (selRow) {
      return [
        { id: 'up', label: 'Uptime', value: upPct(selRow.uptime, rep.target), tone: toneOf(slaLevel(selRow.uptime, rep.target)), note: `Target ${pct(rep.target, 1)}` },
        { id: 'rtt', label: 'RTT rata-rata', value: rttOf(selRow.rtt), note: `${num(selRow.devices?.length ?? 0)} perangkat` },
        { id: 'inc', label: 'Insiden', value: num(selRow.incidents), note: `Mati terlama ${dur(selRow.longestDown)}` },
        { id: 'cov', label: 'Cakupan data', value: pctOf(selRow.coverage, 1), tone: selRow.coverage < 80 ? 'warn' : undefined, note: selRow.coverage < 80 ? 'Sampel pemantauan sebagian' : 'Sampel tersedia' },
      ]
    }
    return null
  }, [loading, rep, effective, summary, selRow, days])

  const detail = !effective ? null : err ? (
    <div className="w-full max-w-240 px-split py-4 sm:py-6">{slaState(null)}</div>
  ) : !loading && rep && effective !== CAMPUS && !selRow ? (
    <div className="w-full max-w-240 px-split py-4 sm:py-6">
      <EmptyState icon={<EmptyFigure name="Query" label="Query: gedung tidak ditemukan" page />}
        title="Gedung tidak ditemukan"
        description={`Tidak ada data pemantauan untuk "${effective}" dalam ${days} hari terakhir.`}
        actions={<Button variant="secondary" size="md" label="Kembali ke daftar laporan" onClick={closeDetail} />}
      />
    </div>
  ) : (
    <div className="@container w-full">
      <div className="w-full max-w-240 flex flex-col gap-4 px-split py-4 sm:py-6">
        {/* Kop laporan khusus mode cetak */}
        <div className="rule-b hidden pb-3 print:block">
          <p className="text-fg text-title font-title">Laporan SLA dan uptime Campus NetMap: {title}</p>
          <p className="text-caption mt-1 tabular-nums text-muted">
            Periode {days} hari
            {rep ? ` (${fmtDate(rep.from)} s.d. ${fmtDate(rep.to)})` : ''}
            {rep ? `, target SLA ${pct(rep.target, 0)}` : ''}
            {printedAt ? `, dicetak ${printedAt}` : ''}
          </p>
        </div>

        <PageHeader
          as="h2"
          size="detail"
          className="print:hidden"
          title={title}
          subtitle={period ? <>Periode {days} hari, {period}.</> : `Periode ${days} hari.`}
          actions={
            // Satu lokasi ekspor (H22): "Ke pusat ekspor" hanya membawa ke bagian di bawah
            <>
            <Button variant="secondary" size="sm" label="Kirim terjadwal" icon={<Send aria-hidden="true" size={16} className="shrink-0" />} onClick={() => { setScheduling(true); requestAnimationFrame(() => scrollInPane(document.getElementById('kirim-terjadwal'), 'center')) }} />
            <Button
              variant="secondary"
              size="sm"
              label="Ke pusat ekspor"
              icon={<Download aria-hidden="true" size={16} className="shrink-0" />}
              onClick={() => scrollInPane(document.getElementById('ekspor'), 'start')}
            />
            </>
          }
        />
        {/* Layar sempit: pita (dengan periode) tersembunyi saat detail terbuka, jadi periode juga bisa diganti di sini */}
        {!wide && <div className="flex print:hidden"><span className="inline-flex">{periodSeg}</span></div>}

        {kpis && <div className={cn('block print:hidden', !loading && 'fade-in')}><KpiTiles items={kpis} label={selRow ? `Ringkasan SLA ${selRow.name}` : 'Ringkasan SLA kampus'} /></div>}

        {showReport && (
          // container={false}: kueri @3xl tabel mengukur lebar detail, bukan isi Panel
          <Panel
            as="section"
            container={false}
            title={reportLabel}
            subtitle="Uptime dihitung dari sampel pemantauan; jam tanpa sampel tidak dihitung sebagai mati."
          >
            {!loading && effective === CAMPUS && rep?.grid && rep.rows.length ? <DayLegend /> : null}
            {loading ? (
              <TableSkeleton rows={5} cols={6} label="Memuat tabel laporan SLA…" />
            ) : !rep || !rep.rows.length ? (
              <EmptyState
                icon={<EmptyFigure name="Plot" label="Plot: belum ada data pemantauan" />}
                title="Belum ada data pemantauan"
                description={`Tidak ada sampel status dalam ${days} hari terakhir. Laporan terisi setelah pemantau berjalan.`}
              />
            ) : effective === CAMPUS ? (
              <RowsView grid={rep.grid} tz={rep.tz} days={rep.days} rows={sortedBuildings} first="Gedung" label={`SLA dan uptime per gedung ${days} hari terakhir`} target={rep.target} sortBy={sortBy} sortDir={sortDir} onSort={handleSort} hrefOf={(r) => hrefOf(keyOf(r))} />
            ) : sortedDevices.length ? (
              <RowsView rows={sortedDevices} first="Perangkat" label={`SLA dan uptime perangkat ${days} hari terakhir`} target={rep.target} sortBy={sortBy} sortDir={sortDir} onSort={handleSort} hrefOf={(r) => devicePath(r.id)} />
            ) : (
              <EmptyState isCompact icon={<EmptyFigure name="Plot" label="Plot: belum ada perangkat dipantau" />} title="Belum ada perangkat" description="Gedung ini belum punya perangkat yang dipantau." />
            )}
          </Panel>
        )}

        <Panel
          as="section"
          id="ekspor"
          className="print:hidden"
          title="Pusat ekspor"
          subtitle={`Semua format dokumen dalam satu tempat. PDF denah dan Label QR mengikuti pilihan di daftar: ${scopeName}.`}
        >
          <ReportSchedule isOpen={scheduling} onOpenChange={setScheduling} />
          <ul className={cn('nm-divide-rule', 'flex flex-col')}>
            {exportRows.map((item) => {
              const Icon = item.icon
              const isBusy = busy === item.key
              return (
                <li key={item.key} className="flex flex-wrap items-center justify-between gap-3 pt-3 pb-3 first:pt-1 last:pb-1">
                  <div className="flex min-w-0 grow shrink basis-56 items-start gap-3">
                    <Icon aria-hidden="true" size={16} className="shrink-0 text-muted" style={{ marginTop: 2 }} />
                    <div className="flex min-w-0 flex-col gap-1">
                      <span className="text-body font-title text-fg">{item.title}</span>
                      <span className="text-caption text-muted">{item.desc}</span>
                    </div>
                  </div>
                  {/* Tombol aksi selebar sama (D4) */}
                  <span className="min-w-36 shrink-0">
                    <Button
                      width="100%"
                      variant="secondary"
                      size="sm"
                      label={item.actionLabel}
                      isLoading={isBusy}
                      isDisabled={item.disabled || (busy !== null && !isBusy)}
                      onClick={item.onRun}
                    />
                  </span>
                </li>
              )
            })}
          </ul>
        </Panel>
      </div>
    </div>
  )

  return (
    <Shell crumbs={[{ label: 'Campus NetMap', href: '/' }, { label: 'Laporan', href: building ? `/laporan${search}` : undefined }, ...(building ? [{ label: selRow?.name ?? (building === CAMPUS ? 'Seluruh kampus' : building) }] : [])]} bleed="split">
      <SplitPane
        listLabel="Daftar laporan"
        detailLabel="Laporan"
        band={band}
        listHeader={listHeader}
        list={list}
        detailRef={detailRef}
        detailKey={building ?? ''}
        showDetail={!!building || jump}
        onBack={closeDetail}
        backLabel="Semua gedung"
        detail={detail ?? (
          <SplitEmpty figure="Plot" label="Plot: pilih laporan" title="Pilih laporan" description="Pilih seluruh kampus atau satu gedung untuk melihat SLA, uptime, dan opsi ekspornya." />
        )}
      />
    </Shell>
  )
}
