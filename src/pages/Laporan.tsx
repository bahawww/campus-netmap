// Laporan SLA dan uptime per gedung (diperluas per perangkat) dari /api/sla + Pusat ekspor terpadu (CSV, cetak, Excel, PDF denah, Label QR).
import { Fragment, useEffect, useState } from 'react'
import { ChevronRight, Download, FileSpreadsheet, FileText, Printer, QrCode } from 'lucide-react'
import { useDataStore } from '../dataStore'
import { authed, useLive } from '../live'
import { devicePath, onLinkClick, useQueryState } from '../router'
import { exportSlaCsv } from '../report'
import Shell from '../shell/Shell'
import { cx } from '../ui'
import { Button } from '../components/ui/Button'
import { Table, TableBody, TableHead, TableRow, TableTd, TableTh } from '../components/ui/DataTable'
import { Select } from '../components/ui/Field'
import { toast } from '../components/ui/Toast'
import { Card, EmptyState, Segmented } from '../formwork/ui'

// Salinan bentuk SlaRow di server/sla.ts (klien tidak meng-import dari server/)
interface Row { id: string; name: string; building: string; uptime: number | null; rtt: number | null; incidents: number; longestDown: number; coverage: number; n: number; devices?: Row[] }
interface Report { days: number; target: number; from: number; to: number; rows: Row[] }
type Days = '7' | '30'
type ExportKey = 'sla-csv' | 'print' | 'xlsx' | 'pdf' | 'labels'

const DAY_OPTS = ['7', '30'] as const
const FMT = new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
const pct = (v: number | null, d = 2) => (v === null ? '–' : `${v.toFixed(d)}%`)
const dur = (ms: number) => { const m = Math.round(ms / 60_000); return !ms ? '–' : m < 60 ? `${m} mnt` : m < 1440 ? `${Math.floor(m / 60)} j ${m % 60} mnt` : `${Math.floor(m / 1440)} hari ${Math.floor((m % 1440) / 60)} j` }

function Cells({ r, target }: { r: Row; target: number }) {
  const low = r.uptime !== null && r.uptime < target
  return (
    <>
      <TableTd numeric className={cx(low && 'font-title text-(--color-warning)')}>{pct(r.uptime, 3)}{low && <span className="sr-only"> (di bawah target)</span>}</TableTd>
      <TableTd numeric>{r.rtt === null ? '–' : `${r.rtt.toFixed(1)} ms`}</TableTd>
      <TableTd numeric>{r.incidents}</TableTd>
      <TableTd numeric>{dur(r.longestDown)}</TableTd>
      <TableTd numeric muted>{pct(r.coverage, 1)}</TableTd>
    </>
  )
}

export default function Laporan() {
  const [days, setDays] = useQueryState<Days>('hari', '7', DAY_OPTS)
  const [rep, setRep] = useState<Report | null>(null)
  const [err, setErr] = useState(false)
  const [open, setOpen] = useState<Set<string>>(new Set())
  const [building, setBuilding] = useState('')
  const [busy, setBusy] = useState<ExportKey | null>(null)
  const data = useDataStore((s) => s.data)

  useEffect(() => {
    if (location.hash === '#ekspor') {
      requestAnimationFrame(() => document.getElementById('ekspor')?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
    }
  }, [])

  useEffect(() => {
    let live = true
    void fetch(`/api/sla?days=${days}&by=building`).then(authed).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<Report> })
      .then((r) => { if (live) { setRep(r); setErr(false) } }, () => { if (live) setErr(true) })
    return () => { live = false }
  }, [days])

  const toggle = (id: string) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const below = rep?.rows.filter((r) => r.uptime !== null && r.uptime < rep.target).length ?? 0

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
      disabled: !rep,
      onRun: doSlaCsv,
    },
    {
      key: 'print',
      title: 'Cetak SLA',
      desc: 'Cetak atau simpan halaman laporan SLA saat ini lewat dialog cetak browser.',
      actionLabel: 'Cetak',
      icon: Printer,
      disabled: !rep,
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
      desc: 'Lembar label QR A4 (3 × 8) untuk ditempel di perangkat/rak sesuai cakupan gedung.',
      actionLabel: 'Unduh Label QR',
      icon: QrCode,
      disabled: !data,
      onRun: doLabels,
    },
  ]

  return (
    <Shell crumbs={[{ label: 'NetTwin Kampus', href: '/' }, { label: 'Laporan' }]}>
      <div className="mx-auto flex max-w-[1280px] flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-title font-title text-(--color-fg)">Laporan</h1>
            <Segmented
              label="Periode laporan"
              value={days}
              onChange={setDays}
              options={[{ value: '7', label: '7 hari' }, { value: '30', label: '30 hari' }]}
            />
          </div>
          <span className="flex flex-wrap items-center gap-2">
            <Button
              icon={<Download aria-hidden="true" className="size-4" />}
              disabled={!rep || (busy !== null && busy !== 'sla-csv')}
              loading={busy === 'sla-csv'}
              onClick={doSlaCsv}
            >
              Ekspor CSV
            </Button>
            <Button
              icon={<Printer aria-hidden="true" className="size-4" />}
              disabled={!rep || (busy !== null && busy !== 'print')}
              loading={busy === 'print'}
              onClick={doPrint}
            >
              Cetak
            </Button>
          </span>
        </div>

        <Card
          title={`SLA dan uptime, ${days} hari terakhir`}
          subtitle={rep ? `${FMT.format(rep.from)} s.d. ${FMT.format(rep.to)}. Uptime dihitung dari sampel pemantauan; jam tanpa sampel tidak dihitung sebagai down.` : 'Uptime dihitung dari sampel pemantauan; jam tanpa sampel tidak dihitung sebagai down.'}
          meta={rep && <span className="tabular-nums">Target {rep.target}%, {below} gedung di bawah target</span>}
        >
          {err ? <EmptyState title="Gagal memuat laporan" description="Server tidak menjawab /api/sla. Coba muat ulang halaman." />
            : !rep ? <EmptyState title="Memuat laporan" description="Mengambil data pemantauan dari server." />
            : !rep.rows.length ? <EmptyState title="Belum ada data pemantauan" description={`Tidak ada sampel status dalam ${days} hari terakhir. Laporan terisi setelah pemantau berjalan.`} />
            : (
              <Table caption={`SLA dan uptime ${days} hari terakhir`} minWidth="min-w-[760px] print:min-w-0">
                <TableHead>
                  <TableTh>Gedung / perangkat</TableTh>
                  <TableTh align="right">Uptime</TableTh>
                  <TableTh align="right">RTT rata-rata</TableTh>
                  <TableTh align="right">Insiden</TableTh>
                  <TableTh align="right">Down terlama</TableTh>
                  <TableTh align="right">Cakupan data</TableTh>
                </TableHead>
                <TableBody>
                  {rep.rows.map((b) => {
                    const on = open.has(b.id), low = b.uptime !== null && b.uptime < rep.target
                    return (
                      <Fragment key={b.id}>
                        <TableRow tone={low ? 'warning' : undefined} className="break-inside-avoid">
                          <TableTd as="th" scope="row" className="font-title">
                            <button type="button" aria-expanded={on} onClick={() => toggle(b.id)} className="inline-flex cursor-pointer items-center gap-1.5 rounded-chip text-(--color-fg) hover:underline focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2">
                              <ChevronRight aria-hidden="true" className={cx('size-4 transition-transform duration-(--motion-dur-fast) print:hidden', on && 'rotate-90')} />
                              {b.name} <span className="font-body text-caption text-(--color-muted)">({b.devices?.length ?? 0} perangkat)</span>
                            </button>
                          </TableTd>
                          <Cells r={b} target={rep.target} />
                        </TableRow>
                        {on && b.devices?.map((d) => (
                          <TableRow key={d.id} tone={d.uptime !== null && d.uptime < rep.target ? 'warning' : undefined} className="break-inside-avoid">
                            <TableTd className="pl-7"><a href={devicePath(d.id)} onClick={(e) => onLinkClick(e)} className="text-(--color-fg) hover:underline">{d.name}</a></TableTd>
                            <Cells r={d} target={rep.target} />
                          </TableRow>
                        ))}
                      </Fragment>
                    )
                  })}
                </TableBody>
              </Table>
            )}
        </Card>

        <Card
          id="ekspor"
          className="print:hidden"
          title="Pusat ekspor"
          subtitle="Semua format dokumen dalam satu tempat. Pilihan gedung berlaku untuk PDF denah dan Label QR."
          meta={
            <label className="flex items-center gap-2 text-caption text-(--color-muted)">
              <span className="whitespace-nowrap">Gedung</span>
              <Select
                size="sm"
                aria-label="Pilih gedung untuk PDF denah dan Label QR"
                value={building}
                onChange={(e) => setBuilding(e.target.value)}
                disabled={!data}
                className="w-44"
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
                  <div className="flex min-w-0 flex-1 items-start gap-2.5">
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
