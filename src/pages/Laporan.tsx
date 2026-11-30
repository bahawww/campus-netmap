// Laporan SLA dan uptime per gedung (diperluas per perangkat) dari /api/sla + Pusat ekspor terpadu (CSV, cetak, Excel, PDF denah, Label QR).
import { Fragment, useCallback, useEffect, useMemo, useState } from 'react'
import { AlertTriangle, ChevronRight, Download, FileSpreadsheet, FileText, Printer, QrCode } from 'lucide-react'
import { useDataStore } from '../dataStore'
import { authed, useLive } from '../live'
import { devicePath, onLinkClick, useQueryState } from '../router'
import { exportSlaCsv } from '../report'
import Shell from '../shell/Shell'
import { cx } from '../ui'
import { Button } from '../components/ui/Button'
import { Badge } from '../components/ui/Badge'
import { StatusBadge } from '../components/ui/StatusBadge'
import { Table, TableBody, TableHead, TableRow, TableTd, TableTh, type SortDir } from '../components/ui/DataTable'
import { EmptyState } from '../components/ui/EmptyState'
import { ErrorState } from '../components/ui/ErrorState'
import { Select } from '../components/ui/Field'
import { Segmented } from '../components/ui/Segmented'
import { Skeleton, TableSkeleton } from '../components/ui/Skeleton'
import { toast } from '../components/ui/Toast'
import { Card } from '../formwork/ui'

// Salinan bentuk SlaRow di server/sla.ts (klien tidak meng-import dari server/)
interface Row {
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
}
type Days = '7' | '30'
type ExportKey = 'sla-csv' | 'print' | 'xlsx' | 'pdf' | 'labels'
type SortKey = 'name' | 'uptime' | 'rtt' | 'incidents' | 'longestDown' | 'coverage'

const DAY_OPTS = ['7', '30'] as const
const FMT = new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
const pct = (v: number | null, d = 2) => (v === null ? '-' : `${v.toFixed(d)}%`)
const dur = (ms: number) => {
  if (!ms) return '-'
  const m = Math.round(ms / 60_000)
  return m < 60
    ? `${m} mnt`
    : m < 1440
      ? `${Math.floor(m / 60)} j ${m % 60} mnt`
      : `${Math.floor(m / 1440)} hari ${Math.floor((m % 1440) / 60)} j`
}

function UptimeBar({ uptime, target }: { uptime: number | null; target: number }) {
  if (uptime === null) return null
  const clamped = Math.max(0, Math.min(100, uptime))
  const targetPos = Math.max(0, Math.min(100, target))
  const severe = uptime < target - 1
  const low = uptime < target
  const fillCls = severe
    ? 'bg-(--color-error)'
    : low
      ? 'bg-(--color-warning)'
      : 'bg-(--color-success)'

  return (
    <span aria-hidden="true" className="relative inline-block h-1.5 w-14 shrink-0 overflow-hidden rounded-full bg-(--color-surface-2) print:hidden">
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

function Cells({ r, target }: { r: Row; target: number }) {
  const low = r.uptime !== null && r.uptime < target
  const lowCoverage = r.coverage < 80
  return (
    <>
      <TableTd numeric className={cx(low && 'font-title text-(--color-warning)')}>
        <span className="inline-flex items-center justify-end gap-2">
          <UptimeBar uptime={r.uptime} target={target} />
          <span>{pct(r.uptime, 3)}</span>
          {low && (
            <>
              <AlertTriangle aria-hidden="true" className="size-3.5 shrink-0 text-(--color-warning)" />
              <span className="sr-only"> (di bawah target)</span>
            </>
          )}
        </span>
      </TableTd>
      <TableTd numeric>{r.rtt === null ? '-' : `${r.rtt.toFixed(1)} ms`}</TableTd>
      <TableTd numeric>{r.incidents}</TableTd>
      <TableTd numeric>{dur(r.longestDown)}</TableTd>
      <TableTd numeric muted={!lowCoverage} className={cx(lowCoverage && 'text-(--color-warning)')}>
        <span className="inline-flex items-center justify-end gap-1" title={lowCoverage ? 'Cakupan sampel di bawah 80%; angka uptime mungkin kurang mewakili' : undefined}>
          {lowCoverage && <AlertTriangle aria-hidden="true" className="size-3.5 shrink-0" />}
          <span>{pct(r.coverage, 1)}</span>
          {lowCoverage && <span className="sr-only"> (cakupan sampel rendah)</span>}
        </span>
      </TableTd>
    </>
  )
}

function compareRows(a: Row, b: Row, key: SortKey, dir: Exclude<SortDir, null>): number {
  const mul = dir === 'asc' ? 1 : -1
  if (key === 'name') return a.name.localeCompare(b.name, 'id') * mul
  const av = a[key]
  const bv = b[key]
  if (av === null && bv === null) return a.name.localeCompare(b.name, 'id')
  if (av === null) return 1
  if (bv === null) return -1
  return (av - bv) * mul || a.name.localeCompare(b.name, 'id')
}

export default function Laporan() {
  const [days, setDays] = useQueryState<Days>('hari', '7', DAY_OPTS)
  const [rep, setRep] = useState<Report | null>(null)
  const [loading, setLoading] = useState(true)
  const [err, setErr] = useState(false)
  const [reloadTick, setReloadTick] = useState(0)
  const [open, setOpen] = useState<Set<string>>(() => new Set())
  const [building, setBuilding] = useState('')
  const [busy, setBusy] = useState<ExportKey | null>(null)
  const [sortBy, setSortBy] = useState<SortKey>('uptime')
  const [sortDir, setSortDir] = useState<Exclude<SortDir, null>>('asc')
  const [printedAt, setPrintedAt] = useState<string>('')
  const data = useDataStore((s) => s.data)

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
          setPrintedAt(FMT.format(r.to))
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

  const toggle = (id: string) =>
    setOpen((s) => {
      const n = new Set(s)
      if (n.has(id)) n.delete(id)
      else n.add(id)
      return n
    })

  const sortedRows = useMemo(() => {
    if (!rep) return []
    return [...rep.rows].sort((a, b) => compareRows(a, b, sortBy, sortDir))
  }, [rep, sortBy, sortDir])

  const handleSort = (key: SortKey) => {
    if (sortBy === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortBy(key)
      setSortDir(key === 'name' || key === 'uptime' ? 'asc' : 'desc')
    }
  }

  const allExpanded = Boolean(rep && rep.rows.length > 0 && rep.rows.every((r) => open.has(r.id)))
  const toggleAll = () => {
    if (!rep) return
    setOpen(allExpanded ? new Set() : new Set(rep.rows.map((r) => r.id)))
  }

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
    return { avgUptime, met, monitored: withUptime.length, below, totalIncidents, avgCoverage }
  }, [rep])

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
    setPrintedAt(FMT.format(new Date()))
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
    const only = building ? { building } : undefined
    const scopeName = building ? (data.buildings.find((b) => b.id === building)?.name ?? building) : 'semua gedung'
    void runExport('pdf', `PDF denah (${scopeName}) diunduh`, async () => {
      const { exportPdf } = await import('../report')
      await exportPdf(data, only, useLive.getState().devices)
    })
  }

  const doLabels = () => {
    if (!data) return
    const only = building ? { building } : undefined
    const scopeName = building ? (data.buildings.find((b) => b.id === building)?.name ?? building) : 'semua gedung'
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
      desc: `Tabel uptime, RTT, insiden, dan cakupan data ${days} hari terakhir.`,
      actionLabel: 'Unduh CSV',
      icon: Download,
      disabled: !rep || loading,
      onRun: doSlaCsv,
    },
    {
      key: 'print',
      title: 'Cetak SLA',
      desc: 'Cetak atau simpan halaman laporan SLA saat ini lewat dialog cetak browser.',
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

  const below = summary?.below ?? 0

  return (
    <Shell crumbs={[{ label: 'NetTwin Kampus', href: '/' }, { label: 'Laporan' }]}>
      <div className="mx-auto flex max-w-[1440px] flex-col gap-4">
        {/* Kop laporan khusus mode cetak */}
        <div className="hidden border-b border-(--color-border-strong) pb-3 print:block">
          <p className="text-xl font-title text-(--color-fg)">Laporan SLA dan uptime NetTwin Kampus</p>
          <p className="mt-1 text-caption text-(--color-muted) tabular-nums">
            Periode {days} hari
            {rep ? ` (${FMT.format(rep.from)} s.d. ${FMT.format(rep.to)})` : ''}
            {rep ? `, target SLA ${rep.target}%` : ''}
            {printedAt ? `, dicetak ${printedAt}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-xl font-title text-(--color-fg)">Laporan</h1>
            <Segmented
              label="Periode laporan"
              value={days}
              onChange={setDays}
              options={[{ value: '7', label: '7 hari' }, { value: '30', label: '30 hari' }]}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              icon={<Download aria-hidden="true" className="size-4" />}
              disabled={!rep || loading || (busy !== null && busy !== 'sla-csv')}
              loading={busy === 'sla-csv'}
              onClick={doSlaCsv}
            >
              Ekspor CSV
            </Button>
            <Button
              icon={<Printer aria-hidden="true" className="size-4" />}
              disabled={!rep || loading || (busy !== null && busy !== 'print')}
              loading={busy === 'print'}
              onClick={doPrint}
            >
              Cetak
            </Button>
          </div>
        </div>

        {/* Strip ringkasan SLA kampus */}
        {loading ? (
          <section aria-label="Memuat ringkasan SLA" className="grid grid-cols-2 gap-px overflow-hidden rounded-card border border-(--color-border) bg-(--color-border) sm:grid-cols-4 print:hidden">
            {Array.from({ length: 4 }, (_, i) => (
              <div key={i} className="flex flex-col gap-2 bg-(--color-bg) p-4">
                <Skeleton className="h-3.5 w-24" />
                <Skeleton className="h-7 w-20" />
                <Skeleton className="h-3 w-28" />
              </div>
            ))}
          </section>
        ) : summary && rep ? (
          <section aria-label="Ringkasan SLA kampus" className="grid grid-cols-2 gap-px overflow-hidden rounded-card border border-(--color-border) bg-(--color-border) sm:grid-cols-4">
            <div className="flex min-w-0 flex-col gap-1 bg-(--color-bg) p-4">
              <span className="truncate text-caption text-(--color-muted)">Uptime rata-rata</span>
              <span className={cx('text-value font-figure font-mono tabular-nums', summary.avgUptime !== null && summary.avgUptime < rep.target ? 'text-(--color-warning)' : 'text-(--color-fg)')}>
                {pct(summary.avgUptime, 2)}
              </span>
              <span className="truncate text-caption text-(--color-subtle) tabular-nums">Target {rep.target}%</span>
            </div>
            <div className="flex min-w-0 flex-col gap-1 bg-(--color-bg) p-4">
              <span className="truncate text-caption text-(--color-muted)">Memenuhi target</span>
              <span className="text-value font-figure text-(--color-fg) font-mono tabular-nums">
                {summary.met}/{summary.monitored}
              </span>
              <span className="truncate text-caption text-(--color-subtle)">
                {summary.below > 0 ? `${summary.below} gedung di bawah target` : 'Semua gedung sesuai target'}
              </span>
            </div>
            <div className="flex min-w-0 flex-col gap-1 bg-(--color-bg) p-4">
              <span className="truncate text-caption text-(--color-muted)">Total insiden</span>
              <span className="text-value font-figure text-(--color-fg) font-mono tabular-nums">{summary.totalIncidents}</span>
              <span className="truncate text-caption text-(--color-subtle)">Dalam {days} hari terakhir</span>
            </div>
            <div className="flex min-w-0 flex-col gap-1 bg-(--color-bg) p-4">
              <span className="truncate text-caption text-(--color-muted)">Cakupan data</span>
              <span className={cx('text-value font-figure font-mono tabular-nums', summary.avgCoverage < 80 ? 'text-(--color-warning)' : 'text-(--color-fg)')}>
                {pct(summary.avgCoverage, 1)}
              </span>
              <span className="truncate text-caption text-(--color-subtle)">
                {summary.avgCoverage < 80 ? 'Sampel pemantauan sebagian' : 'Rata-rata sampel tersedia'}
              </span>
            </div>
          </section>
        ) : null}

        <Card variant="plain"
          title={`SLA dan uptime, ${days} hari terakhir`}
          subtitle={
            rep && !loading
              ? `${FMT.format(rep.from)} s.d. ${FMT.format(rep.to)}. Uptime dihitung dari sampel pemantauan; jam tanpa sampel tidak dihitung sebagai down.`
              : 'Uptime dihitung dari sampel pemantauan; jam tanpa sampel tidak dihitung sebagai down.'
          }
          meta={
            rep && !loading && rep.rows.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="tabular-nums">
                  Target {rep.target}%, {below} gedung di bawah target
                </span>
                <Button variant="ghost" size="sm" className="print:hidden" onClick={toggleAll}>
                  {allExpanded ? 'Tutup semua' : 'Buka semua'}
                </Button>
              </div>
            ) : undefined
          }
        >
          {err ? (
            <ErrorState
              title="Gagal memuat laporan SLA"
              description="Server tidak menjawab /api/sla. Periksa koneksi lalu coba lagi."
              onRetry={retry}
            />
          ) : loading ? (
            <TableSkeleton rows={5} cols={6} label="Memuat tabel laporan SLA…" />
          ) : !rep || !rep.rows.length ? (
            <EmptyState
              title="Belum ada data pemantauan"
              description={`Tidak ada sampel status dalam ${days} hari terakhir. Laporan terisi setelah pemantau berjalan.`}
            />
          ) : (
            <>
              <Table
                caption={`SLA dan uptime ${days} hari terakhir`}
                minWidth="min-w-[700px] print:min-w-0"
                wrapperClassName="max-md:hidden print:block"
              >
                <TableHead>
                  <TableTh sort={sortBy === 'name' ? sortDir : null} onSort={() => handleSort('name')}>
                    Gedung / perangkat
                  </TableTh>
                  <TableTh align="right" sort={sortBy === 'uptime' ? sortDir : null} onSort={() => handleSort('uptime')}>
                    Uptime
                  </TableTh>
                  <TableTh align="right" sort={sortBy === 'rtt' ? sortDir : null} onSort={() => handleSort('rtt')}>
                    RTT rata-rata
                  </TableTh>
                  <TableTh align="right" sort={sortBy === 'incidents' ? sortDir : null} onSort={() => handleSort('incidents')}>
                    Insiden
                  </TableTh>
                  <TableTh align="right" sort={sortBy === 'longestDown' ? sortDir : null} onSort={() => handleSort('longestDown')}>
                    Down terlama
                  </TableTh>
                  <TableTh align="right" sort={sortBy === 'coverage' ? sortDir : null} onSort={() => handleSort('coverage')}>
                    Cakupan data
                  </TableTh>
                </TableHead>
                <TableBody>
                  {sortedRows.map((b) => {
                    const on = open.has(b.id)
                    const low = b.uptime !== null && b.uptime < rep.target
                    return (
                      <Fragment key={b.id}>
                        <TableRow tone={low ? 'warning' : undefined} className="break-inside-avoid">
                          <TableTd as="th" scope="row" className="font-title">
                            <button
                              type="button"
                              aria-expanded={on}
                              onClick={() => toggle(b.id)}
                              className="inline-flex cursor-pointer items-center gap-1.5 rounded-chip text-(--color-fg) hover:underline focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2"
                            >
                              <ChevronRight
                                aria-hidden="true"
                                className={cx('size-4 transition-transform duration-(--motion-dur-fast) print:hidden', on && 'rotate-90')}
                              />
                              <span>{b.name}</span>
                              <span className="font-body text-caption text-(--color-muted)">
                                ({b.devices?.length ?? 0} perangkat)
                              </span>
                            </button>
                          </TableTd>
                          <Cells r={b} target={rep.target} />
                        </TableRow>
                        {on &&
                          b.devices?.map((d) => (
                            <TableRow
                              key={d.id}
                              tone={d.uptime !== null && d.uptime < rep.target ? 'warning' : undefined}
                              className="break-inside-avoid"
                            >
                              <TableTd className="pl-7">
                                <a href={devicePath(d.id)} onClick={(e) => onLinkClick(e)} className="text-(--color-fg) hover:underline">
                                  {d.name}
                                </a>
                              </TableTd>
                              <Cells r={d} target={rep.target} />
                            </TableRow>
                          ))}
                      </Fragment>
                    )
                  })}
                </TableBody>
              </Table>

              {/* Daftar akordeon ponsel (< md) agar bebas gulir horizontal di 390px */}
              <ul aria-label={`Daftar SLA ${days} hari terakhir`} className="flex flex-col gap-2.5 md:hidden print:hidden">
                {sortedRows.map((b) => {
                  const on = open.has(b.id)
                  const low = b.uptime !== null && b.uptime < rep.target
                  const lowCoverage = b.coverage < 80
                  return (
                    <li
                      key={b.id}
                      className={cx(
                        'flex flex-col gap-2.5 rounded-card border border-(--color-border) p-3.5',
                        low ? 'bg-(--color-surface-warning)' : 'bg-(--color-bg)',
                      )}
                    >
                      <button
                        type="button"
                        aria-expanded={on}
                        onClick={() => toggle(b.id)}
                        className="flex min-h-11 w-full cursor-pointer items-start justify-between gap-2 rounded-chip text-left focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2"
                      >
                        <span className="flex min-w-0 items-start gap-2">
                          <ChevronRight
                            aria-hidden="true"
                            className={cx('mt-0.5 size-4 shrink-0 text-(--color-muted) transition-transform duration-(--motion-dur-fast)', on && 'rotate-90')}
                          />
                          <span className="flex min-w-0 flex-col">
                            <span className="truncate text-body font-title text-(--color-fg)">{b.name}</span>
                            <span className="text-caption text-(--color-muted)">{b.devices?.length ?? 0} perangkat</span>
                          </span>
                        </span>
                        <span className="flex shrink-0 flex-col items-end gap-1">
                          <span className={cx('text-body font-figure font-mono tabular-nums', low ? 'text-(--color-warning)' : 'text-(--color-fg)')}>
                            {pct(b.uptime, 3)}
                          </span>
                          {low && <StatusBadge status="warning" label="Di bawah target" compact />}
                        </span>
                      </button>

                      <dl className="grid grid-cols-2 gap-2 border-t border-(--color-border) pt-2.5 text-caption">
                        <div className="flex justify-between gap-2">
                          <dt className="text-(--color-muted)">RTT</dt>
                          <dd className="font-mono tabular-nums text-(--color-fg)">{b.rtt === null ? '-' : `${b.rtt.toFixed(1)} ms`}</dd>
                        </div>
                        <div className="flex justify-between gap-2">
                          <dt className="text-(--color-muted)">Insiden</dt>
                          <dd className="font-mono tabular-nums text-(--color-fg)">{b.incidents}</dd>
                        </div>
                        <div className="flex justify-between gap-2">
                          <dt className="text-(--color-muted)">Down terlama</dt>
                          <dd className="font-mono tabular-nums text-(--color-fg)">{dur(b.longestDown)}</dd>
                        </div>
                        <div className="flex justify-between gap-2">
                          <dt className="text-(--color-muted)">Cakupan</dt>
                          <dd className={cx('font-mono tabular-nums', lowCoverage ? 'text-(--color-warning)' : 'text-(--color-fg)')}>
                            {pct(b.coverage, 1)}
                          </dd>
                        </div>
                      </dl>

                      {on && b.devices && b.devices.length > 0 && (
                        <ul className="flex flex-col divide-y divide-(--color-border) border-t border-(--color-border) pt-1">
                          {b.devices.map((d) => {
                            const dLow = d.uptime !== null && d.uptime < rep.target
                            return (
                              <li key={d.id} className="flex items-center justify-between gap-2 py-2">
                                <a
                                  href={devicePath(d.id)}
                                  onClick={(e) => onLinkClick(e)}
                                  className="min-w-0 truncate text-body text-(--color-fg) hover:underline"
                                >
                                  {d.name}
                                </a>
                                <span className="flex shrink-0 items-center gap-2 text-caption font-mono tabular-nums">
                                  <span className={cx(dLow ? 'font-title text-(--color-warning)' : 'text-(--color-fg)')}>
                                    {pct(d.uptime, 3)}
                                  </span>
                                  {d.incidents > 0 && (
                                    <Badge tone={dLow ? 'warning' : 'neutral'} size="sm">
                                      {d.incidents} insiden
                                    </Badge>
                                  )}
                                </span>
                              </li>
                            )
                          })}
                        </ul>
                      )}
                    </li>
                  )
                })}
              </ul>
            </>
          )}
        </Card>

        <Card variant="plain"
          id="ekspor"
          className="print:hidden"
          title="Pusat ekspor"
          subtitle="Semua format dokumen dalam satu tempat. Pilihan gedung berlaku untuk PDF denah dan Label QR."
          meta={
            <label className="flex w-full items-center gap-2 text-caption text-(--color-muted) sm:w-auto">
              <span className="whitespace-nowrap">Gedung</span>
              <Select
                size="sm"
                aria-label="Pilih gedung untuk PDF denah dan Label QR"
                value={building}
                onChange={(e) => setBuilding(e.target.value)}
                disabled={!data}
                className="w-full min-w-36 sm:w-48"
              >
                <option value="">Semua gedung</option>
                {(data?.buildings ?? []).map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </Select>
            </label>
          }
        >
          <ul className="flex flex-col divide-y divide-(--color-border)">
            {exportRows.map((item) => {
              const Icon = item.icon
              const isBusy = busy === item.key
              return (
                <li key={item.key} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-1 last:pb-1">
                  <div className="flex min-w-0 flex-1 basis-56 items-start gap-2.5">
                    <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-(--color-muted)" />
                    <div className="flex min-w-0 flex-col gap-0.5">
                      <span className="text-body font-title text-(--color-fg)">{item.title}</span>
                      <span className="text-caption text-(--color-muted)">{item.desc}</span>
                    </div>
                  </div>
                  <Button
                    variant="secondary"
                    size="sm"
                    loading={isBusy}
                    disabled={item.disabled || (busy !== null && !isBusy)}
                    onClick={item.onRun}
                  >
                    {item.actionLabel}
                  </Button>
                </li>
              )
            })}
          </ul>
        </Card>
      </div>
    </Shell>
  )
}
