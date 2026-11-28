// Laporan SLA dan uptime per gedung (diperluas per perangkat) dari /api/sla: data pemantauan asli (rtt_hourly + status_events), bukan dummy.
import { Fragment, useEffect, useState } from 'react'
import { ChevronRight, Download, Printer } from 'lucide-react'
import { authed } from '../live'
import { devicePath, onLinkClick } from '../router'
import { exportSlaCsv } from '../report'
import Shell from '../shell/Shell'
import { cx } from '../ui'
import { Button } from '../components/ui/Button'
import { Table, TableBody, TableHead, TableRow, TableTd, TableTh } from '../components/ui/DataTable'
import { Card, EmptyState, Segmented } from '../formwork/ui'

// Salinan bentuk SlaRow di server/sla.ts (klien tidak meng-import dari server/)
interface Row { id: string; name: string; building: string; uptime: number | null; rtt: number | null; incidents: number; longestDown: number; coverage: number; n: number; devices?: Row[] }
interface Report { days: number; target: number; from: number; to: number; rows: Row[] }
type Days = '7' | '30'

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
  const [days, setDays] = useState<Days>('7')
  const [rep, setRep] = useState<Report | null>(null), [err, setErr] = useState(false)
  const [open, setOpen] = useState<Set<string>>(new Set())
  useEffect(() => {
    let live = true
    void fetch(`/api/sla?days=${days}&by=building`).then(authed).then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json() as Promise<Report> })
      .then((r) => { if (live) { setRep(r); setErr(false) } }, () => { if (live) setErr(true) })
    return () => { live = false }
  }, [days])
  const toggle = (id: string) => setOpen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
  const below = rep?.rows.filter((r) => r.uptime !== null && r.uptime < rep.target).length ?? 0

  return (
    <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Laporan' }]}>
      <div className="mx-auto flex max-w-[1280px] flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
          <Segmented label="Periode laporan" value={days} onChange={setDays} options={[{ value: '7', label: '7 hari' }, { value: '30', label: '30 hari' }]} />
          <span className="flex gap-2">
            <Button icon={<Download aria-hidden="true" className="size-4" />} disabled={!rep} onClick={() => rep && exportSlaCsv(rep.rows, rep.days, rep.target)}>Ekspor CSV</Button>
            <Button icon={<Printer aria-hidden="true" className="size-4" />} onClick={() => window.print()}>Cetak</Button>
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
                              <ChevronRight aria-hidden className={cx('size-4 transition-transform duration-(--motion-dur-fast) print:hidden', on && 'rotate-90')} />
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
      </div>
    </Shell>
  )
}
