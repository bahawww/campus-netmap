// Laporan SLA dan uptime sebagai panel terbelah: kiri "Seluruh kampus" lalu gedung, kanan laporan pilihan (ringkasan, tabel gedung atau perangkat,
// Pusat ekspor). Seleksi di URL: /laporan/:gedung (kampus = /laporan/kampus). Data dari /api/sla; ekspor: CSV, cetak, Excel, PDF denah, Label QR.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { scrollInPane } from '../scrollInPane'
import { slaLevel, SLA_LEVEL, type SlaLevel } from '../slaLevel'
import { AlertTriangle, Download, FileSpreadsheet, FileText, Printer, QrCode, Send } from '../icons'
import { StatusDot } from '@astryxdesign/core/StatusDot'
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
import * as stylex from '@stylexjs/stylex'
import { bp, c, r } from '../styles/app.stylex'
import { fw, t, u, withClass } from '../styles/ui'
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

type SortDir = 'asc' | 'desc'

const styles = stylex.create({
  shrink0: { flexShrink: 0 },
  // Ponsel: kontrol Astryx setinggi 44px walau pointer tidak terdeteksi kasar (target sentuh WCAG 2.5.5)

  fg: { color: c.fg },
  muted: { color: c.muted },
  warn: { color: c.warning },
  tabular: { fontVariantNumeric: 'tabular-nums' },
  nowrap: { whiteSpace: 'nowrap' },
  minW0: { minWidth: 0 },
  trunc: { overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  col: { display: 'flex', flexDirection: 'column' },
  full: { width: '100%' },
  // default berisi display aslinya: null akan menghapus display milik komponen (xstyle jatuh sesudahnya)
  noPrintFlex: { display: { default: 'flex', [bp.print]: 'none' } },
  noPrintGrid: { display: { default: 'grid', [bp.print]: 'none' } },
  noPrint: { display: { default: 'block', [bp.print]: 'none' } },
  levelTag: { display: 'inline-flex', alignItems: 'center', gap: '0.5rem', whiteSpace: 'nowrap' },
  bar: {
    position: 'relative',
    display: { default: 'inline-block', [bp.print]: 'none' },
    height: '0.375rem', // batang data, bukan jarak tata letak
    width: '3rem',
    flexShrink: 0,
    overflow: 'hidden',
    borderRadius: r.pill,
    backgroundColor: c.surface2,
  },
  barFill: { display: 'block', height: '100%', transformOrigin: '0', borderRadius: r.pill },
  barMark: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: '0.125rem',
    backgroundColor: 'color-mix(in oklab, var(--color-fg) 60%, transparent)',
  },
  link: {
    borderRadius: r.ctl,
    color: c.fg,
    textDecorationLine: { default: null, ':hover': { default: null, [bp.hover]: 'underline' } },
    outlineStyle: { default: null, ':focus-visible': 'solid' },
    outlineWidth: { default: null, ':focus-visible': 2 },
    outlineColor: { default: null, ':focus-visible': c.accent },
    outlineOffset: { default: null, ':focus-visible': 2 },
  },
  linkName: { display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' },
  linkRow: { display: 'flex', minHeight: '2.75rem', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' },
  nameCell: { display: 'flex', minWidth: 0, flexDirection: 'column' },
  gridPad: { paddingTop: '0.25rem' },
  upCell: { display: 'flex', width: '100%', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' },
  covCell: { display: 'inline-flex' },
  rowsWide: { display: { default: 'none', '@container (width >= 48rem)': 'block', [bp.print]: 'block' } },
  rowsNarrow: {
    display: { default: 'flex', '@container (width >= 48rem)': 'none', [bp.print]: 'none' },
    flexDirection: 'column',
  },
  card: {
    display: 'flex',
    flexDirection: 'column',
    gap: '0.5rem',
    paddingTop: { default: '0.75rem', ':first-child': 0 },
    paddingBottom: { default: '0.75rem', ':nth-last-child(1)': 0 },
  },
  cardHead: { flexShrink: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' },
  dl: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', columnGap: '1rem', rowGap: '0.25rem' },
  dlRow: { display: 'flex', justifyContent: 'space-between', gap: '0.5rem' },
  split: { paddingInline: 'var(--split-x)', paddingBlock: '0.75rem' },
  listHead: { display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '0.5rem' },
  periodSel: { width: { default: null, [bp.sm]: '12rem' } },
  // Tepi isi segaris dengan pita dan daftar (--split-x)
  pad: { paddingInline: 'var(--split-x)', paddingBlock: { default: '1rem', [bp.sm]: '1.5rem' } },
  // Rata kiri di talang --split-x seperti detail Perangkat; maxWidth tetap agar baris tidak terlalu panjang
  page: { width: '100%', maxWidth: 960 },
  periodRow: { paddingBlockStart: '0.75rem' },
  wrap: { containerType: 'inline-size', width: '100%' },
  inner: { display: 'flex', flexDirection: 'column', gap: '1rem' },
  printHead: { display: { default: 'none', [bp.print]: 'block' }, paddingBottom: '0.75rem' },
  printTitle: { color: c.fg },
  printMeta: { marginTop: '0.25rem', fontVariantNumeric: 'tabular-nums', color: c.muted },
  summary: { display: { default: 'block', [bp.print]: 'none' } },
  exportItem: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '0.75rem',
    paddingTop: { default: '0.75rem', ':first-child': '0.25rem' },
    paddingBottom: { default: '0.75rem', ':nth-last-child(1)': '0.25rem' },
  },
  exportMain: { display: 'flex', minWidth: 0, flex: '1 1 14rem', alignItems: 'flex-start', gap: '0.75rem' },
  exportIcon: { marginTop: '0.125rem', flexShrink: 0, color: c.muted },
  exportText: { display: 'flex', minWidth: 0, flexDirection: 'column', gap: '0.25rem' },
  exportBtn: { minWidth: '9rem', flexShrink: 0 },
})

// Teks dan isi batang menurut tingkat SLA ('ok' tanpa warna teks)
const lv = stylex.create({
  warnText: { color: c.warning },
  critText: { color: c.error },
  okFill: { backgroundColor: c.success },
  warnFill: { backgroundColor: c.warning },
  critFill: { backgroundColor: c.error },
})
const lvText = (l: SlaLevel | null | undefined) => (l === 'warn' ? lv.warnText : l === 'crit' ? lv.critText : null)
const lvFill = (l: SlaLevel) => (l === 'warn' ? lv.warnFill : l === 'crit' ? lv.critFill : lv.okFill)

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
  return <span {...stylex.props(styles.levelTag)}><StatusDot variant={l.dot} label={l.label} />{l.label}</span>
}

function UptimeBar({ uptime, target }: { uptime: number | null; target: number }) {
  if (uptime === null) return null
  const clamped = Math.max(0, Math.min(100, uptime))
  const targetPos = Math.max(0, Math.min(100, target))
  const fill = lvFill(slaLevel(uptime, target) ?? 'ok')

  return (
    <span aria-hidden="true" {...stylex.props(styles.bar)}>
      <span
        {...stylex.props(styles.barFill, fill)}
        style={{ transform: `scaleX(${clamped / 100})` }}
      />
      <span
        {...stylex.props(styles.barMark)}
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
          <span {...stylex.props(styles.nameCell)}>
            <a href={hrefOf(r)} onClick={(e) => onLinkClick(e)} title={r.name} {...stylex.props(styles.link, styles.linkName, fw.title)}>{r.name}</a>
            {r.devices && <span {...stylex.props(styles.nowrap, t.caption, styles.muted, styles.tabular)}>{num(r.devices.length)} perangkat</span>}
            {grid && <span {...stylex.props(styles.gridPad)}><DayGrid days={(grid[r.id] ?? '-'.repeat(30)).slice(-days)} tz={tz} /></span>}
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
            <span {...stylex.props(styles.upCell)}>
              {grid ? <span /> : <UptimeBar uptime={r.uptime} target={target} />}
              <NumCell
                xstyle={low && level ? [fw.title, lvText(level)] : undefined}
                icon={low && <AlertTriangle aria-hidden="true" size={16} {...stylex.props(styles.shrink0)} />}
                value={<>{upPct(r.uptime, target)}{low && level && <span {...stylex.props(u.srOnly)}> ({SLA_LEVEL[level].label.toLowerCase()})</span>}</>}
              />
            </span>
          )
        },
      },
      { key: 'rtt', header: 'RTT', align: 'end', sortable: true, width: pixel(grid ? 72 : 88), renderCell: (r) => <span {...stylex.props(styles.nowrap, styles.tabular)}>{rttOf(r.rtt)}</span> },
      { key: 'incidents', header: 'Insiden', align: 'end', sortable: true, width: pixel(grid ? 80 : 88), renderCell: (r) => <span {...stylex.props(styles.tabular)}>{num(r.incidents)}</span> },
      { key: 'longestDown', header: 'Mati terlama', align: 'end', sortable: true, width: pixel(136), renderCell: (r) => <span {...stylex.props(styles.nowrap, styles.tabular)}>{dur(r.longestDown)}</span> },
      {
        key: 'coverage',
        header: 'Cakupan',
        align: 'end',
        sortable: true,
        width: pixel(112),
        renderCell: (r) => {
          const lowCoverage = r.coverage < 80
          return (
            <span {...stylex.props(styles.covCell)} title={lowCoverage ? 'Cakupan sampel di bawah 80%; angka uptime mungkin kurang mewakili' : undefined}>
              <NumCell
                xstyle={lowCoverage ? styles.warn : styles.muted}
                icon={lowCoverage && <AlertTriangle aria-hidden="true" size={16} {...stylex.props(styles.shrink0)} />}
                value={<>{pctOf(r.coverage, 1)}{lowCoverage && <span {...stylex.props(u.srOnly)}> (cakupan sampel rendah)</span>}</>}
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
    <div {...stylex.props(u.fadeIn)}>
      <div {...stylex.props(styles.rowsWide)}>
        <Table data={rows} idKey={(r) => r.id} columns={columns} density="compact" plugins={{ sort: sortPlugin }} />
      </div>

      <ul aria-label={label} {...withClass('nm-divide-rule', stylex.props(styles.rowsNarrow))}>
        {rows.map((r) => {
          const level = slaLevel(r.uptime, target)
          const lowCoverage = r.coverage < 80
          return (
            <li key={r.id} {...stylex.props(styles.card)}>
              <a href={hrefOf(r)} onClick={(e) => onLinkClick(e)} {...stylex.props(styles.link, styles.linkRow)}>
                <span {...stylex.props(styles.minW0, styles.trunc, t.body, fw.title)} title={r.name}>{r.name}</span>
                <span {...stylex.props(styles.cardHead)}>
                  {level && level !== 'ok' && <span {...stylex.props(t.caption, styles.muted)}><LevelTag level={level} /></span>}
                  <span {...stylex.props(styles.nowrap, t.body, fw.title, styles.tabular, lvText(level))}>{upPct(r.uptime, target)}</span>
                </span>
              </a>
              {grid && <DayGrid days={(grid[r.id] ?? '-'.repeat(30)).slice(-days)} tz={tz} />}
              <dl {...stylex.props(styles.dl, t.caption)}>
                <div {...stylex.props(styles.dlRow)}><dt {...stylex.props(styles.muted)}>RTT</dt><dd {...stylex.props(styles.nowrap, styles.tabular, styles.fg)}>{rttOf(r.rtt)}</dd></div>
                <div {...stylex.props(styles.dlRow)}><dt {...stylex.props(styles.muted)}>Insiden</dt><dd {...stylex.props(styles.tabular, styles.fg)}>{num(r.incidents)}</dd></div>
                <div {...stylex.props(styles.dlRow)}><dt {...stylex.props(styles.muted)}>Mati terlama</dt><dd {...stylex.props(styles.nowrap, styles.tabular, styles.fg)}>{dur(r.longestDown)}</dd></div>
                <div {...stylex.props(styles.dlRow)}><dt {...stylex.props(styles.muted)}>Cakupan</dt><dd {...stylex.props(styles.nowrap, styles.tabular, lowCoverage ? styles.warn : styles.fg)}>{pctOf(r.coverage, 1)}</dd></div>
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
  const slaState = (skeleton: ReactNode, xstyle?: stylex.StyleXStyles) => (
    <DataState label="laporan SLA" loading={loading} error={err ? 'Server tidak menjawab /api/sla. Periksa koneksi lalu coba lagi' : null} onRetry={retry} skeleton={skeleton} xstyle={xstyle} />
  )

  // Pita halaman (satu-satunya h1) di atas daftar dan detail; periode 7/30 hari di kanan pita
  const periodSeg = (
    <SegmentedControl label="Periode laporan" size="md" layout="fill" xstyle={styles.periodSel} value={days} onChange={(v) => setDays(v as Days)}>
      <SegmentedControlItem value="7" label="7 hari" />
      <SegmentedControlItem value="30" label="30 hari" />
    </SegmentedControl>
  )
  const band = (
    <>
      <PageHeader
        density="compact"
        stack
        xstyle={styles.noPrintFlex}
        title="Laporan"
        subtitle={`SLA, uptime, dan ekspor dokumen jaringan kampus.${rep ? ` Target uptime ${pct(rep.target, 1)}.` : ''}`}
        actions={wide ? periodSeg : undefined}
      />
      {/* Ponsel: sub-menu (navigasi) dulu, periode di bawahnya, keduanya selebar penuh dengan jarak 12px */}
      <SubSwitch />
      {!wide && <div {...stylex.props(styles.periodRow)}>{periodSeg}</div>}
    </>
  )

  const listHeader = (
    <div {...stylex.props(styles.listHead)}>
      <span {...stylex.props(t.body, fw.title, styles.fg)}>Gedung</span>
      {rep && !loading && <span {...stylex.props(styles.tabular, t.caption, styles.muted)}>{rep.rows.filter((r) => r.id).length} gedung</span>}
    </div>
  )

  const list = err || (loading && !rep) ? (
    slaState(<ListSkeleton label="Memuat daftar gedung" />, styles.split)
  ) : (
    <div ref={listRef} role="listbox" aria-label="Daftar laporan" aria-busy={loading} onKeyDown={nav.onKeyDown} {...stylex.props(u.fadeIn)}>
      <SplitOption id={CAMPUS} href={hrefOf(CAMPUS)} selected={effective === CAMPUS} tabbable={nav.tabbableId === CAMPUS}>
        <ListRow
          as="span"
          title="Seluruh kampus"
          meta={<Meta items={rep ? [`${num(rep.rows.filter((r) => r.id).length)} gedung`, `${num(summary?.totalIncidents ?? 0)} insiden`] : [NONE]} />}
          trail={
            <span {...stylex.props(fw.title, rep && lvText(slaLevel(summary?.avgUptime ?? null, rep.target) ?? 'ok'))}>
              {rep ? upPct(summary?.avgUptime ?? null, rep.target) : NONE}
            </span>
          }
          trailSub={rep && (() => { const l = slaLevel(summary?.avgUptime ?? null, rep.target); return l && l !== 'ok' ? <LevelTag level={l} /> : undefined })()}
        />
      </SplitOption>
      {rep && listRows.length === 0 && (
        <div {...stylex.props(styles.split)}>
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
              trail={<span {...stylex.props(fw.title, lvText(level))}>{upPct(r.uptime, rep.target)}</span>}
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
  const period = rep && !loading ? <><span {...stylex.props(styles.nowrap)}>{fmtDate(rep.from)}</span> s.d. <span {...stylex.props(styles.nowrap)}>{fmtDate(rep.to)}</span></> : null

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
    <div {...stylex.props(styles.page, styles.pad)}>{slaState(null)}</div>
  ) : !loading && rep && effective !== CAMPUS && !selRow ? (
    <div {...stylex.props(styles.page, styles.pad)}>
      <EmptyState icon={<EmptyFigure name="Query" label="Query: gedung tidak ditemukan" page />}
        title="Gedung tidak ditemukan"
        description={`Tidak ada data pemantauan untuk "${effective}" dalam ${days} hari terakhir.`}
        actions={<Button variant="secondary" size="md" label="Kembali ke daftar laporan" onClick={closeDetail} />}
      />
    </div>
  ) : (
    <div {...stylex.props(styles.wrap)}>
      <div {...stylex.props(styles.page, styles.inner, styles.pad)}>
        {/* Kop laporan khusus mode cetak */}
        <div {...stylex.props(u.ruleB, styles.printHead)}>
          <p {...stylex.props(styles.printTitle, t.title, fw.title)}>Laporan SLA dan uptime Campus NetMap: {title}</p>
          <p {...stylex.props(t.caption, styles.printMeta)}>
            Periode {days} hari
            {rep ? ` (${fmtDate(rep.from)} s.d. ${fmtDate(rep.to)})` : ''}
            {rep ? `, target SLA ${pct(rep.target, 0)}` : ''}
            {printedAt ? `, dicetak ${printedAt}` : ''}
          </p>
        </div>

        <PageHeader
          as="h2"
          size="detail"
          xstyle={styles.noPrintFlex}
          title={title}
          subtitle={period ? <>Periode {days} hari, {period}.</> : `Periode ${days} hari.`}
          actions={
            // Satu lokasi ekspor (H22): "Ke pusat ekspor" hanya membawa ke bagian di bawah
            <>
            <Button variant="secondary" size="sm" label="Kirim terjadwal" icon={<Send aria-hidden="true" size={16} {...stylex.props(styles.shrink0)} />} onClick={() => { setScheduling(true); requestAnimationFrame(() => scrollInPane(document.getElementById('kirim-terjadwal'), 'center')) }} />
            <Button
              variant="secondary"
              size="sm"
              label="Ke pusat ekspor"
              icon={<Download aria-hidden="true" size={16} {...stylex.props(styles.shrink0)} />}
              onClick={() => scrollInPane(document.getElementById('ekspor'), 'start')}
            />
            </>
          }
        />
        {/* Layar sempit: pita (dengan periode) tersembunyi saat detail terbuka, jadi periode juga bisa diganti di sini */}
        {!wide && <div {...stylex.props(styles.noPrintFlex)}>{periodSeg}</div>}

        {kpis && <div {...stylex.props(styles.summary, !loading && u.fadeIn)}><KpiTiles items={kpis} label={selRow ? `Ringkasan SLA ${selRow.name}` : 'Ringkasan SLA kampus'} /></div>}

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
          xstyle={styles.noPrintFlex}
          title="Pusat ekspor"
          subtitle={`Semua format dokumen dalam satu tempat. PDF denah dan Label QR mengikuti pilihan di daftar: ${scopeName}.`}
        >
          <ReportSchedule isOpen={scheduling} onOpenChange={setScheduling} />
          <ul {...withClass('nm-divide-rule', stylex.props(styles.col))}>
            {exportRows.map((item) => {
              const Icon = item.icon
              const isBusy = busy === item.key
              return (
                <li key={item.key} {...stylex.props(styles.exportItem)}>
                  <div {...stylex.props(styles.exportMain)}>
                    <Icon aria-hidden="true" size={16} {...stylex.props(styles.exportIcon)} />
                    <div {...stylex.props(styles.exportText)}>
                      <span {...stylex.props(t.body, fw.title, styles.fg)}>{item.title}</span>
                      <span {...stylex.props(t.caption, styles.muted)}>{item.desc}</span>
                    </div>
                  </div>
                  {/* Tombol aksi selebar sama (D4) */}
                  <span {...stylex.props(styles.exportBtn)}>
                    <Button
                      xstyle={styles.full}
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
