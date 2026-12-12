// Laporan SLA dan uptime sebagai panel terbelah: kiri "Seluruh kampus" lalu gedung, kanan laporan pilihan (ringkasan, tabel gedung atau perangkat,
// Pusat ekspor). Seleksi di URL: /laporan/:gedung (kampus = /laporan/kampus). Data dari /api/sla; ekspor: CSV, cetak, Excel, PDF denah, Label QR.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { slaLevel, SLA_LEVEL, type SlaLevel } from '../slaLevel'
import { AlertTriangle, Download, FileSpreadsheet, FileText, Printer, QrCode, Send } from '../icons'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { Banner } from '@astryxdesign/core/Banner'
import { Button } from '@astryxdesign/core/Button'
import { EmptyState } from '@astryxdesign/core/EmptyState'
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import { Table, pixel, proportional, useTableSortable, type TableColumn } from '@astryxdesign/core/Table'
import { useDataStore } from '../dataStore'
import { authed, useLive } from '../live'
import { devicePath, navigate, onLinkClick, reportPath, useQueryState, useRoute } from '../router'
import { useSplitNav, useWide } from '../splitNav'
import { exportSlaCsv } from '../report'
import Shell from '../shell/Shell'
import { cx } from '../ui'
import { ListSkeleton, SplitEmpty, SplitOption, SplitPane } from '../components/SplitPane'
import { PageHeader } from '../components/PageHeader'
import { DayGrid } from '../components/DayGrid'
import { ReportSchedule } from '../components/ReportSchedule'
import { Panel } from '../components/Panel'
import { ListRow, Meta, NumCell, Ticker } from '../components/Row'
import { EmptyFigure } from '../components/EmptyFigure'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { TableSkeleton } from '../components/Skeletons'
import { toast } from '../toast'
import { pct, unit, dateTime, formatDuration } from '../format'

type SortDir = 'asc' | 'desc'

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
const pctOf = (v: number | null, d = 2) => (v === null ? '-' : pct(v, d))
// Uptime tampil 2 desimal; di bawah target dibulatkan ke bawah agar 99,996 tidak tercetak "100,00 %" di samping "Di bawah target".
// Presisi ekspor (CSV/PDF) tidak ikut berubah.
const upPct = (v: number | null, target: number) => (v === null ? '-' : pct(v < target ? Math.floor(v * 100 + 1e-9) / 100 : v, 2))
const dur = (ms: number) => (ms ? formatDuration(ms) : '-')

function LevelTag({ level }: { level: SlaLevel }) {
  const l = SLA_LEVEL[level]
  return <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><StatusDot variant={l.dot} label={l.label} />{l.label}</span>
}

function UptimeBar({ uptime, target }: { uptime: number | null; target: number }) {
  if (uptime === null) return null
  const clamped = Math.max(0, Math.min(100, uptime))
  const targetPos = Math.max(0, Math.min(100, target))
  const fillCls = SLA_LEVEL[slaLevel(uptime, target) ?? 'ok'].fill

  return (
    <span aria-hidden="true" className="relative inline-block h-1.5 w-12 shrink-0 overflow-hidden rounded-full bg-(--color-surface-2) print:hidden">
      <span
        className={cx('block h-full origin-left rounded-full', fillCls)}
        style={{ transform: `scaleX(${clamped / 100})` }}
      />
      <span
        className="absolute top-0 bottom-0 w-0.5 bg-(--color-fg)/60"
        style={{ left: `${targetPos}%` }}
      />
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

function Stat({ label, value, sub, warn }: { label: string; value: string; sub: string; warn?: boolean }) {
  return (
    <div className="flex min-w-0 flex-col gap-1 bg-(--color-bg) p-4">
      <span className="text-caption text-(--color-muted)">{label}</span>
      <span className={cx('whitespace-nowrap text-value font-title tabular-nums', warn ? 'text-(--color-warning)' : 'text-(--color-fg)')}><Ticker value={value} /></span>
      <span className="line-clamp-2 break-words text-caption text-(--color-subtle) tabular-nums" title={sub}>{sub}</span>
    </div>
  )
}

const LINK_CLS = 'rounded-chip text-(--color-fg) hover:underline focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2'

// Tabel (lebar wadah >= 48rem, Table Astryx dengan kolom urut) atau daftar kartu (sempit, tanpa gulir horizontal di 390px).
// Wadah, bukan viewport, karena detail berbagi lebar dengan daftar.
// Lebar kolom eksplisit: Table Astryx memakai table-layout fixed dan membagi rata tanpa width (Uptime terpotong di 1440).
// Jumlah kolom angka 568px; nama mengisi sisanya (>= 120px pada lebar tabel terkecil, 688px di ambang @3xl).
function RowsView({ rows, first, label, target, sortBy, sortDir, onSort, hrefOf, grid, tz }: {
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
            <a href={hrefOf(r)} onClick={(e) => onLinkClick(e)} title={r.name} className={cx(LINK_CLS, 'block truncate font-title')}>{r.name}</a>
            {r.devices && <span className="whitespace-nowrap text-caption text-(--color-muted) tabular-nums">{r.devices.length} perangkat</span>}
            {grid && <span className="pt-1"><DayGrid days={grid[r.id] ?? '-'.repeat(30)} tz={tz} /></span>}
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
                className={low && level ? cx('font-title', SLA_LEVEL[level].text) : undefined}
                icon={low && <AlertTriangle aria-hidden="true" className="size-4 shrink-0" />}
                value={<>{upPct(r.uptime, target)}{low && level && <span className="sr-only"> ({SLA_LEVEL[level].label.toLowerCase()})</span>}</>}
              />
            </span>
          )
        },
      },
      { key: 'rtt', header: 'RTT', align: 'end', sortable: true, width: pixel(grid ? 72 : 88), renderCell: (r) => <span className="whitespace-nowrap tabular-nums">{r.rtt === null ? '-' : unit(r.rtt, 'ms', 1)}</span> },
      { key: 'incidents', header: 'Insiden', align: 'end', sortable: true, width: pixel(grid ? 80 : 88), renderCell: (r) => <span className="tabular-nums">{r.incidents}</span> },
      { key: 'longestDown', header: 'Mati terlama', align: 'end', sortable: true, width: pixel(112), renderCell: (r) => <span className="whitespace-nowrap tabular-nums">{dur(r.longestDown)}</span> },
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
                className={lowCoverage ? 'text-(--color-warning)' : 'text-(--color-muted)'}
                icon={lowCoverage && <AlertTriangle aria-hidden="true" className="size-4 shrink-0" />}
                value={<>{pctOf(r.coverage, 1)}{lowCoverage && <span className="sr-only"> (cakupan sampel rendah)</span>}</>}
              />
            </span>
          )
        },
      },
    ],
    [first, target, hrefOf, grid, tz],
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
        <Table data={rows} idKey={(r) => r.id} columns={columns} density="compact" plugins={{ sort: sortPlugin }} />
      </div>

      <ul aria-label={label} className="flex flex-col divide-rule @3xl:hidden print:hidden">
        {rows.map((r) => {
          const level = slaLevel(r.uptime, target)
          const lowCoverage = r.coverage < 80
          return (
            <li key={r.id} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
              <a href={hrefOf(r)} onClick={(e) => onLinkClick(e)} className={cx(LINK_CLS, 'flex min-h-11 items-center justify-between gap-2')}>
                <span className="min-w-0 truncate text-body font-title" title={r.name}>{r.name}</span>
                <span className="flex shrink-0 items-center gap-2">
                  {level && level !== 'ok' && <span className="text-caption text-(--color-muted)"><LevelTag level={level} /></span>}
                  <span className={cx('whitespace-nowrap text-body font-title tabular-nums', level && SLA_LEVEL[level].text)}>{upPct(r.uptime, target)}</span>
                </span>
              </a>
              {grid && <DayGrid days={grid[r.id] ?? '-'.repeat(30)} tz={tz} />}
              <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-caption">
                <div className="flex justify-between gap-2"><dt className="text-(--color-muted)">RTT</dt><dd className="whitespace-nowrap tabular-nums text-(--color-fg)">{r.rtt === null ? '-' : unit(r.rtt, 'ms', 1)}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-(--color-muted)">Insiden</dt><dd className="tabular-nums text-(--color-fg)">{r.incidents}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-(--color-muted)">Down terlama</dt><dd className="whitespace-nowrap tabular-nums text-(--color-fg)">{dur(r.longestDown)}</dd></div>
                <div className="flex justify-between gap-2"><dt className="text-(--color-muted)">Cakupan</dt><dd className={cx('whitespace-nowrap tabular-nums', lowCoverage ? 'text-(--color-warning)' : 'text-(--color-fg)')}>{pctOf(r.coverage, 1)}</dd></div>
              </dl>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

export default function Laporan({ building }: { building?: string }) {
  const [days, setDays] = useQueryState<Days>('hari', '7', DAY_OPTS)
  const [rep, setRep] = useState<Report | null>(null)
  const [loading, setLoading] = useState(true)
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
      requestAnimationFrame(() => document.getElementById('ekspor')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    }
  }, [])

  useEffect(() => {
    let live = true
    setLoading(true)
    setErr(false)
    void fetch(`/api/sla?days=${days}&by=building`)
      .then(authed)
      .then((r) => {
        if (!r.ok) throw new Error(String(r.status))
        return r.json() as Promise<Report>
      })
      .then(
        (r) => {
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
    const met = withUptime.filter((r) => (r.uptime ?? 0) >= rep.target).length
    const below = withUptime.length - met
    const totalIncidents = rep.rows.reduce((acc, r) => acc + r.incidents, 0)
    const avgCoverage = rep.rows.reduce((acc, r) => acc + r.coverage, 0) / rep.rows.length
    const belowNames = withUptime.filter((r) => (r.uptime ?? 0) < rep.target).map((r) => r.name)
    const worst = rep.rows.reduce<Row | null>((w, r) => (r.longestDown > (w?.longestDown ?? 0) ? r : w), null)
    return { avgUptime, met, monitored: withUptime.length, below, belowNames, worst, totalIncidents, avgCoverage }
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

  const retryState = (
    <Banner
      status="error"
      title="Gagal memuat laporan SLA"
      description="Server tidak menjawab /api/sla. Periksa koneksi lalu coba lagi."
      endContent={<Button variant="secondary" size="sm" label="Coba lagi" onClick={retry} />}
    />
  )

  // Pita halaman (satu-satunya h1) di atas daftar dan detail; periode 7/30 hari di kanan pita
  const band = (
    <PageHeader
      density="compact"
      className="print:hidden"
      title="Laporan"
      subtitle={`SLA, uptime, dan ekspor dokumen jaringan kampus.${rep ? ` Target uptime ${pct(rep.target, 1)}.` : ''}`}
      actions={
        <SegmentedControl label="Periode laporan" layout="fill" className="sm:w-48" value={days} onChange={(v) => setDays(v as Days)}>
          <SegmentedControlItem value="7" label="7 hari" />
          <SegmentedControlItem value="30" label="30 hari" />
        </SegmentedControl>
      }
    />
  )

  const listHeader = (
    <div className="flex items-baseline justify-between gap-2">
      <span className="text-body font-title text-(--color-fg)">Gedung</span>
      {rep && !loading && <span className="tabular-nums text-caption text-(--color-muted)">{rep.rows.length} gedung</span>}
    </div>
  )

  const list = err ? (
    <div className="px-(--split-x) py-3">{retryState}</div>
  ) : loading && !rep ? (
    <ListSkeleton label="Memuat daftar gedung" />
  ) : (
    <div ref={listRef} role="listbox" aria-label="Daftar laporan" aria-busy={loading} onKeyDown={nav.onKeyDown} className="fade-in">
      <SplitOption id={CAMPUS} href={hrefOf(CAMPUS)} selected={effective === CAMPUS} tabbable={nav.tabbableId === CAMPUS}>
        <ListRow
          as="span"
          title="Seluruh kampus"
          meta={<Meta items={rep ? [`${rep.rows.length} gedung`, `${summary?.totalIncidents ?? 0} insiden`] : ['-']} />}
          trail={
            <span className={cx('font-title', rep && SLA_LEVEL[slaLevel(summary?.avgUptime ?? null, rep.target) ?? 'ok'].text)}>
              {rep ? upPct(summary?.avgUptime ?? null, rep.target) : '-'}
            </span>
          }
        />
      </SplitOption>
      {rep && listRows.length === 0 && (
        <div className="px-(--split-x) py-3">
          <EmptyState isCompact title="Belum ada data pemantauan" description={`Tidak ada sampel status dalam ${days} hari terakhir.`} />
        </div>
      )}
      {rep && listRows.map((r) => {
        const level = slaLevel(r.uptime, rep.target)
        return (
          <SplitOption key={keyOf(r)} id={keyOf(r)} href={hrefOf(keyOf(r))} selected={effective === keyOf(r)} tabbable={nav.tabbableId === keyOf(r)}>
            <ListRow
              as="span"
              title={r.name}
              meta={<Meta items={[`${r.devices?.length ?? 0} perangkat`, `${r.incidents} insiden`]} />}
              trail={<span className={cx('font-title', level && SLA_LEVEL[level].text)}>{upPct(r.uptime, rep.target)}</span>}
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

  const detail = !effective ? null : err ? (
    <div className="p-4 sm:p-6">{retryState}</div>
  ) : !loading && rep && effective !== CAMPUS && !selRow ? (
    <div className="mx-auto w-full max-w-[960px] p-4 sm:p-6">
      <EmptyState
        title="Gedung tidak ditemukan"
        description={`Tidak ada data pemantauan untuk "${effective}" dalam ${days} hari terakhir.`}
        actions={<Button variant="secondary" label="Kembali ke daftar laporan" onClick={closeDetail} />}
      />
    </div>
  ) : (
    <div className="@container w-full">
      <div className="mx-auto flex w-full max-w-[960px] flex-col gap-4 p-4 sm:p-6">
        {/* Kop laporan khusus mode cetak */}
        <div className="hidden rule-b pb-3 print:block">
          <p className="text-xl font-title text-(--color-fg)">Laporan SLA dan uptime NetTwin Kampus: {title}</p>
          <p className="mt-1 text-caption text-(--color-muted) tabular-nums">
            Periode {days} hari
            {rep ? ` (${fmtDate(rep.from)} s.d. ${fmtDate(rep.to)})` : ''}
            {rep ? `, target SLA ${pct(rep.target, 0)}` : ''}
            {printedAt ? `, dicetak ${printedAt}` : ''}
          </p>
        </div>

        <PageHeader
          as="h2"
          className="print:hidden"
          title={title}
          subtitle={period ? <>Periode {days} hari, {period}.</> : `Periode ${days} hari.`}
          actions={
            // Satu lokasi ekspor (H22): "Ke pusat ekspor" hanya membawa ke bagian di bawah
            <>
            <Button variant="secondary" size="sm" label="Kirim terjadwal" icon={<Send aria-hidden="true" className="size-4 shrink-0" />} onClick={() => setScheduling(true)} />
            <Button
              variant="secondary"
              size="sm"
              label="Ke pusat ekspor"
              icon={<Download aria-hidden="true" className="size-4 shrink-0" />}
              onClick={() => document.getElementById('ekspor')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            />
            </>
          }
        />

        {loading ? (
          <section aria-label="Memuat ringkasan SLA" className="grid grid-cols-2 gap-px overflow-hidden rounded-card border border-(--color-hairline) bg-(--color-hairline) bg-clip-padding @3xl:grid-cols-4 print:hidden">
            {Array.from({ length: 4 }, (_, i) => (
              <div key={i} className="flex flex-col gap-2 bg-(--color-bg) p-4">
                <Skeleton width={96} height={14} />
                <Skeleton width={80} height={28} />
                <Skeleton width={112} height={12} />
              </div>
            ))}
          </section>
        ) : rep && effective === CAMPUS && summary ? (
          <section aria-label="Ringkasan SLA kampus" className="fade-in grid grid-cols-2 gap-px overflow-hidden rounded-card border border-(--color-hairline) bg-(--color-hairline) bg-clip-padding @3xl:grid-cols-4">
            <Stat label="Uptime rata-rata" value={upPct(summary.avgUptime, rep.target)} sub={`Target ${pct(rep.target, 1)}${summary.avgCoverage < 80 ? `, sampel baru ${pctOf(summary.avgCoverage, 0)}` : ''}`} warn={summary.avgUptime !== null && summary.avgUptime < rep.target} />
            <Stat label="Gedung di bawah target" value={`${summary.below} dari ${summary.monitored}`} sub={summary.below ? summary.belowNames.join(', ') : 'Semua gedung sesuai target'} warn={summary.below > 0} />
            <Stat label="Total insiden" value={String(summary.totalIncidents)} sub={rep.prevIncidents == null ? `Dalam ${days} hari terakhir` : `${summary.totalIncidents - rep.prevIncidents >= 0 ? '+' : ''}${summary.totalIncidents - rep.prevIncidents} dari ${days} hari sebelumnya`} />
            <Stat label="Down terlama" value={dur(summary.worst?.longestDown ?? 0)} sub={summary.worst ? summary.worst.name : 'Tidak ada yang mati'} />
          </section>
        ) : rep && selRow ? (
          <section aria-label={`Ringkasan SLA ${selRow.name}`} className="fade-in grid grid-cols-2 gap-px overflow-hidden rounded-card border border-(--color-hairline) bg-(--color-hairline) bg-clip-padding @3xl:grid-cols-4">
            <Stat label="Uptime" value={upPct(selRow.uptime, rep.target)} sub={`Target ${pct(rep.target, 1)}`} warn={selRow.uptime !== null && selRow.uptime < rep.target} />
            <Stat label="RTT rata-rata" value={selRow.rtt === null ? '-' : unit(selRow.rtt, 'ms', 1)} sub={`${selRow.devices?.length ?? 0} perangkat`} />
            <Stat label="Insiden" value={String(selRow.incidents)} sub={`Down terlama ${dur(selRow.longestDown)}`} />
            <Stat label="Cakupan data" value={pctOf(selRow.coverage, 1)} sub={selRow.coverage < 80 ? 'Sampel pemantauan sebagian' : 'Sampel tersedia'} warn={selRow.coverage < 80} />
          </section>
        ) : null}

        {showReport && (
          // container={false}: kueri @3xl tabel mengukur lebar detail, bukan isi Panel
          <Panel
            as="section"
            container={false}
            title={reportLabel}
            subtitle={effective === CAMPUS && rep?.grid && rep.rows.length ? 'Satu kotak = 1 hari. Penuh hijau semua online, separuh kuning gangguan sebagian, merah gedung mati, kosong tanpa data.' : 'Uptime dihitung dari sampel pemantauan; jam tanpa sampel tidak dihitung sebagai down.'}
          >
            {loading ? (
              <TableSkeleton rows={5} cols={6} label="Memuat tabel laporan SLA…" />
            ) : !rep || !rep.rows.length ? (
              <EmptyState
                icon={<EmptyFigure name="Plot" label="Plot: belum ada data pemantauan" />}
                title="Belum ada data pemantauan"
                description={`Tidak ada sampel status dalam ${days} hari terakhir. Laporan terisi setelah pemantau berjalan.`}
              />
            ) : effective === CAMPUS ? (
              <RowsView grid={rep.grid} tz={rep.tz} rows={sortedBuildings} first="Gedung" label={`SLA dan uptime per gedung ${days} hari terakhir`} target={rep.target} sortBy={sortBy} sortDir={sortDir} onSort={handleSort} hrefOf={(r) => hrefOf(keyOf(r))} />
            ) : sortedDevices.length ? (
              <RowsView rows={sortedDevices} first="Perangkat" label={`SLA dan uptime perangkat ${days} hari terakhir`} target={rep.target} sortBy={sortBy} sortDir={sortDir} onSort={handleSort} hrefOf={(r) => devicePath(r.id)} />
            ) : (
              <EmptyState isCompact icon={<EmptyFigure name="Plot" label="Plot: belum ada perangkat dipantau" />} title="Belum ada perangkat" description="Gedung ini belum punya perangkat yang dipantau." />
            )}
          </Panel>
        )}

        <div className="print:hidden"><ReportSchedule isOpen={scheduling} onOpenChange={setScheduling} /></div>

        <Panel
          as="section"
          id="ekspor"
          className="print:hidden"
          title="Pusat ekspor"
          subtitle={`Semua format dokumen dalam satu tempat. PDF denah dan Label QR mengikuti pilihan di daftar: ${scopeName}.`}
        >
          <ul className="flex flex-col divide-rule">
            {exportRows.map((item) => {
              const Icon = item.icon
              const isBusy = busy === item.key
              return (
                <li key={item.key} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-1 last:pb-1">
                  <div className="flex min-w-0 flex-1 basis-56 items-start gap-3">
                    <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-(--color-muted)" />
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="text-body font-title text-(--color-fg)">{item.title}</span>
                      <span className="text-caption text-(--color-muted)">{item.desc}</span>
                    </div>
                  </div>
                  {/* Tombol aksi selebar sama (D4) */}
                  <span className="min-w-36 shrink-0 [&>*]:w-full">
                    <Button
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
    <Shell crumbs={[{ label: 'NetTwin Kampus', href: '/' }, { label: 'Laporan', href: building ? `/laporan${search}` : undefined }, ...(building ? [{ label: selRow?.name ?? (building === CAMPUS ? 'Seluruh kampus' : building) }] : [])]} bleed="split">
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
        backLabel="Daftar laporan"
        detail={detail ?? (
          <SplitEmpty figure="Plot" label="Plot: pilih laporan" title="Pilih laporan" description="Pilih seluruh kampus atau satu gedung untuk melihat SLA, uptime, dan opsi ekspornya." />
        )}
      />
    </Shell>
  )
}
