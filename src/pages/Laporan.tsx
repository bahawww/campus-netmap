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
import * as stylex from '@stylexjs/stylex'
import { colorVars } from '@astryxdesign/core/theme/tokens.stylex'
import { bp, c, mq, r } from '../styles/app.stylex'
import { fw, t, u, withClass } from '../styles/ui'
import { ListSkeleton, SplitEmpty, SplitOption, SplitPane } from '../components/SplitPane'
import { PageHeader } from '../components/PageHeader'
import { DayGrid, DayLegend } from '../components/DayGrid'
import { ReportSchedule } from '../components/ReportSchedule'
import { Panel } from '../components/Panel'
import { ListRow, Meta, NumCell, Ticker } from '../components/Row'
import { EmptyFigure } from '../components/EmptyFigure'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { TableSkeleton } from '../components/Skeletons'
import { toast } from '../toast'
import { pct, unit, dateTime, formatDuration } from '../format'

type SortDir = 'asc' | 'desc'

const styles = stylex.create({
  shrink0: { flexShrink: 0 },
  // Ponsel: kontrol Astryx setinggi 44px walau pointer tidak terdeteksi kasar (target sentuh WCAG 2.5.5)
  touch: { display: 'contents', '--size-element-sm': { default: null, [mq.phone]: '44px' }, '--size-element-md': { default: null, [mq.phone]: '44px' }, '--size-element-lg': { default: null, [mq.phone]: '44px' } },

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
  levelTag: { display: 'inline-flex', alignItems: 'center', gap: '0.375rem', whiteSpace: 'nowrap' },
  bar: {
    position: 'relative',
    display: { default: 'inline-block', [bp.print]: 'none' },
    height: '0.375rem',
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
  stat: { display: 'flex', minWidth: 0, flexDirection: 'column', gap: '0.25rem', backgroundColor: colorVars['--color-background-surface'], padding: '1rem' },
  statVal: { whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' },
  // Tanpa clamp: sub-baris membungkus utuh, tidak ada nama yang terpotong
  statSub: { overflowWrap: 'break-word', fontVariantNumeric: 'tabular-nums', color: c.muted },
  link: {
    borderRadius: r.chip,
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
  pad: { padding: { default: '1rem', [bp.sm]: '1.5rem' } },
  page: { marginInline: 'auto', width: '100%', maxWidth: 960 },
  wrap: { containerType: 'inline-size', width: '100%' },
  inner: { display: 'flex', flexDirection: 'column', gap: '1rem' },
  printHead: { display: { default: 'none', [bp.print]: 'block' }, paddingBottom: '0.75rem' },
  printTitle: { fontSize: '1.25rem', lineHeight: 'calc(1.75 / 1.25)', color: c.fg },
  printMeta: { marginTop: '0.25rem', fontVariantNumeric: 'tabular-nums', color: c.muted },
  summary: {
    display: 'grid',
    gridTemplateColumns: { default: 'repeat(2, minmax(0, 1fr))', '@container (width >= 48rem)': 'repeat(4, minmax(0, 1fr))' },
    gap: 1,
    overflow: 'hidden',
    borderRadius: r.card,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: c.hairline,
    backgroundColor: c.hairline,
    backgroundClip: 'padding-box',
  },
  skelStat: { display: 'flex', flexDirection: 'column', gap: '0.5rem', backgroundColor: colorVars['--color-background-surface'], padding: '1rem' },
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
  exportText: { display: 'flex', minWidth: 0, flexDirection: 'column', gap: '0.125rem' },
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
const pctOf = (v: number | null, d = 2) => (v === null ? '-' : pct(v, d))
// Uptime tampil 2 desimal; di bawah target dibulatkan ke bawah agar 99,996 tidak tercetak "100,00 %" di samping "Di bawah target".
// Presisi ekspor (CSV/PDF) tidak ikut berubah.
const upPct = (v: number | null, target: number) => (v === null ? '-' : pct(v < target ? Math.floor(v * 100 + 1e-9) / 100 : v, 2))
const dur = (ms: number) => (ms ? formatDuration(ms) : '-')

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

function Stat({ label, value, sub, warn }: { label: string; value: string; sub: string; warn?: boolean }) {
  return (
    <div {...stylex.props(styles.stat)}>
      <span {...stylex.props(t.caption, styles.muted)}>{label}</span>
      <span {...stylex.props(styles.statVal, t.value, fw.title, warn ? styles.warn : styles.fg)}><Ticker value={value} /></span>
      <span {...stylex.props(styles.statSub, t.caption)}>{sub}</span>
    </div>
  )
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
            {r.devices && <span {...stylex.props(styles.nowrap, t.caption, styles.muted, styles.tabular)}>{r.devices.length} perangkat</span>}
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
      { key: 'rtt', header: 'RTT', align: 'end', sortable: true, width: pixel(grid ? 72 : 88), renderCell: (r) => <span {...stylex.props(styles.nowrap, styles.tabular)}>{r.rtt === null ? '-' : unit(r.rtt, 'ms', 1)}</span> },
      { key: 'incidents', header: 'Insiden', align: 'end', sortable: true, width: pixel(grid ? 80 : 88), renderCell: (r) => <span {...stylex.props(styles.tabular)}>{r.incidents}</span> },
      { key: 'longestDown', header: 'Mati terlama', align: 'end', sortable: true, width: pixel(112), renderCell: (r) => <span {...stylex.props(styles.nowrap, styles.tabular)}>{dur(r.longestDown)}</span> },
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
                <div {...stylex.props(styles.dlRow)}><dt {...stylex.props(styles.muted)}>RTT</dt><dd {...stylex.props(styles.nowrap, styles.tabular, styles.fg)}>{r.rtt === null ? '-' : unit(r.rtt, 'ms', 1)}</dd></div>
                <div {...stylex.props(styles.dlRow)}><dt {...stylex.props(styles.muted)}>Insiden</dt><dd {...stylex.props(styles.tabular, styles.fg)}>{r.incidents}</dd></div>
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
    const belowNames = withUptime.filter((r) => (r.uptime ?? 0) < rep.target).sort((a, b) => compareRows(a, b, 'uptime', 'asc')).map((r) => r.name)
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
      endContent={<Button variant="secondary" label="Coba lagi" onClick={retry} />}
    />
  )

  // Pita halaman (satu-satunya h1) di atas daftar dan detail; periode 7/30 hari di kanan pita
  const band = (
    <PageHeader
      density="compact"
      xstyle={styles.noPrintFlex}
      title="Laporan"
      subtitle={`SLA, uptime, dan ekspor dokumen jaringan kampus.${rep ? ` Target uptime ${pct(rep.target, 1)}.` : ''}`}
      actions={
        <SegmentedControl label="Periode laporan" layout="fill" className="nm-coarse-kids" xstyle={styles.periodSel} value={days} onChange={(v) => setDays(v as Days)}>
          <SegmentedControlItem value="7" label="7 hari" />
          <SegmentedControlItem value="30" label="30 hari" />
        </SegmentedControl>
      }
    />
  )

  const listHeader = (
    <div {...stylex.props(styles.listHead)}>
      <span {...stylex.props(t.body, fw.title, styles.fg)}>Gedung</span>
      {rep && !loading && <span {...stylex.props(styles.tabular, t.caption, styles.muted)}>{rep.rows.length} gedung</span>}
    </div>
  )

  const list = err ? (
    <div {...stylex.props(styles.split)}>{retryState}</div>
  ) : loading && !rep ? (
    <ListSkeleton label="Memuat daftar gedung" />
  ) : (
    <div ref={listRef} role="listbox" aria-label="Daftar laporan" aria-busy={loading} onKeyDown={nav.onKeyDown} {...stylex.props(u.fadeIn)}>
      <SplitOption id={CAMPUS} href={hrefOf(CAMPUS)} selected={effective === CAMPUS} tabbable={nav.tabbableId === CAMPUS}>
        <ListRow
          as="span"
          title="Seluruh kampus"
          meta={<Meta items={rep ? [`${rep.rows.length} gedung`, `${summary?.totalIncidents ?? 0} insiden`] : ['-']} />}
          trail={
            <span {...stylex.props(fw.title, rep && lvText(slaLevel(summary?.avgUptime ?? null, rep.target) ?? 'ok'))}>
              {rep ? upPct(summary?.avgUptime ?? null, rep.target) : '-'}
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
              meta={<Meta items={[`${r.devices?.length ?? 0} perangkat`, `${r.incidents} insiden`]} />}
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

  const detail = !effective ? null : err ? (
    <div {...stylex.props(styles.pad)}>{retryState}</div>
  ) : !loading && rep && effective !== CAMPUS && !selRow ? (
    <div {...stylex.props(styles.page, styles.pad)}>
      <EmptyState icon={<EmptyFigure name="Query" label="Query: gedung tidak ditemukan" page />}
        title="Gedung tidak ditemukan"
        description={`Tidak ada data pemantauan untuk "${effective}" dalam ${days} hari terakhir.`}
        actions={<Button variant="secondary" label="Kembali ke daftar laporan" onClick={closeDetail} />}
      />
    </div>
  ) : (
    <div {...stylex.props(styles.wrap)}>
      <div {...stylex.props(styles.page, styles.inner, styles.pad)}>
        {/* Kop laporan khusus mode cetak */}
        <div {...stylex.props(u.ruleB, styles.printHead)}>
          <p {...stylex.props(styles.printTitle, fw.title)}>Laporan SLA dan uptime NetTwin Kampus: {title}</p>
          <p {...stylex.props(t.caption, styles.printMeta)}>
            Periode {days} hari
            {rep ? ` (${fmtDate(rep.from)} s.d. ${fmtDate(rep.to)})` : ''}
            {rep ? `, target SLA ${pct(rep.target, 0)}` : ''}
            {printedAt ? `, dicetak ${printedAt}` : ''}
          </p>
        </div>

        <PageHeader
          as="h2"
          xstyle={styles.noPrintFlex}
          title={title}
          subtitle={period ? <>Periode {days} hari, {period}.</> : `Periode ${days} hari.`}
          actions={
            // Satu lokasi ekspor (H22): "Ke pusat ekspor" hanya membawa ke bagian di bawah
            <>
            <Button variant="secondary" label="Kirim terjadwal" icon={<Send aria-hidden="true" size={16} {...stylex.props(styles.shrink0)} />} onClick={() => { setScheduling(true); requestAnimationFrame(() => document.getElementById('kirim-terjadwal')?.scrollIntoView({ behavior: 'smooth', block: 'center' })) }} />
            <Button
              variant="secondary"
             
              label="Ke pusat ekspor"
              icon={<Download aria-hidden="true" size={16} {...stylex.props(styles.shrink0)} />}
              onClick={() => document.getElementById('ekspor')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            />
            </>
          }
        />

        {loading ? (
          <section aria-label="Memuat ringkasan SLA" {...stylex.props(styles.summary, styles.noPrintGrid)}>
            {Array.from({ length: 4 }, (_, i) => (
              <div key={i} {...stylex.props(styles.skelStat)}>
                <Skeleton width={96} height={14} />
                <Skeleton width={80} height={28} />
                <Skeleton width={112} height={12} />
              </div>
            ))}
          </section>
        ) : rep && effective === CAMPUS && summary ? (
          <section aria-label="Ringkasan SLA kampus" {...stylex.props(styles.summary, u.fadeIn)}>
            <Stat label="Uptime rata-rata" value={upPct(summary.avgUptime, rep.target)} sub={`Target ${pct(rep.target, 1)}${summary.avgCoverage < 80 ? `, sampel baru ${pctOf(summary.avgCoverage, 0)}` : ''}`} warn={summary.avgUptime !== null && summary.avgUptime < rep.target} />
            <Stat label="Gedung di bawah target" value={`${summary.below} dari ${summary.monitored}`} sub={summary.below ? `Terburuk: ${summary.belowNames.slice(0, 2).join(', ')}${summary.below > 2 ? `, dan ${summary.below - 2} lainnya` : ''}` : 'Semua gedung sesuai target'} warn={summary.below > 0} />
            <Stat label="Total insiden" value={String(summary.totalIncidents)} sub={rep.prevIncidents == null ? `Dalam ${days} hari terakhir` : `${summary.totalIncidents - rep.prevIncidents >= 0 ? '+' : ''}${summary.totalIncidents - rep.prevIncidents} dari ${days} hari sebelumnya`} />
            <Stat label="Mati terlama" value={dur(summary.worst?.longestDown ?? 0)} sub={summary.worst ? summary.worst.name : 'Tidak ada yang mati'} />
          </section>
        ) : rep && selRow ? (
          <section aria-label={`Ringkasan SLA ${selRow.name}`} {...stylex.props(styles.summary, u.fadeIn)}>
            <Stat label="Uptime" value={upPct(selRow.uptime, rep.target)} sub={`Target ${pct(rep.target, 1)}`} warn={selRow.uptime !== null && selRow.uptime < rep.target} />
            <Stat label="RTT rata-rata" value={selRow.rtt === null ? '-' : unit(selRow.rtt, 'ms', 1)} sub={`${selRow.devices?.length ?? 0} perangkat`} />
            <Stat label="Insiden" value={String(selRow.incidents)} sub={`Mati terlama ${dur(selRow.longestDown)}`} />
            <Stat label="Cakupan data" value={pctOf(selRow.coverage, 1)} sub={selRow.coverage < 80 ? 'Sampel pemantauan sebagian' : 'Sampel tersedia'} warn={selRow.coverage < 80} />
          </section>
        ) : null}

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
      <div {...stylex.props(styles.touch)}>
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
      </div>
    </Shell>
  )
}
