// Laporan SLA dan uptime per gedung (diperluas per perangkat) dari /api/sla: data pemantauan asli (rtt_hourly + status_events), bukan dummy.
import { Fragment, useEffect, useState } from 'react'
import { ChevronRight, Download, Printer } from 'lucide-react'
import { authed } from '../live'
import { devicePath, onLinkClick } from '../router'
import { exportSlaCsv } from '../report'
import Shell from '../shell/Shell'
import { cx } from '../ui'
import { Card, EmptyState, Segmented } from '../formwork/ui'
import { outlineBtn, TONE_SURFACE } from '../formwork/styles'

// Salinan bentuk SlaRow di server/sla.ts (klien tidak meng-import dari server/)
interface Row { id: string; name: string; building: string; uptime: number | null; rtt: number | null; incidents: number; longestDown: number; coverage: number; n: number; devices?: Row[] }
interface Report { days: number; target: number; from: number; to: number; rows: Row[] }
type Days = '7' | '30'

const FMT = new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
const pct = (v: number | null, d = 2) => (v === null ? '–' : `${v.toFixed(d)}%`)
const dur = (ms: number) => { const m = Math.round(ms / 60_000); return !ms ? '–' : m < 60 ? `${m} mnt` : m < 1440 ? `${Math.floor(m / 60)} j ${m % 60} mnt` : `${Math.floor(m / 1440)} hari ${Math.floor((m % 1440) / 60)} j` }
const th = 'py-2 pr-3 text-left text-caption font-body text-(--color-muted)'
const td = 'py-2.5 pr-3 tabular-nums'

function Cells({ r, target }: { r: Row; target: number }) {
  const low = r.uptime !== null && r.uptime < target
  return (
    <>
      <td className={cx(td, low && 'font-title text-(--color-warning)')}>{pct(r.uptime, 3)}{low && <span className="sr-only"> (di bawah target)</span>}</td>
      <td className={td}>{r.rtt === null ? '–' : `${r.rtt.toFixed(1)} ms`}</td>
      <td className={td}>{r.incidents}</td>
      <td className={td}>{dur(r.longestDown)}</td>
      <td className={cx(td, 'text-(--color-muted)')}>{pct(r.coverage, 1)}</td>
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
            <button type="button" className={cx(outlineBtn, 'gap-2')} disabled={!rep} onClick={() => rep && exportSlaCsv(rep.rows, rep.days, rep.target)}><Download aria-hidden className="size-4" />Ekspor CSV</button>
            <button type="button" className={cx(outlineBtn, 'gap-2')} onClick={() => window.print()}><Printer aria-hidden className="size-4" />Cetak</button>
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
              <div className="overflow-x-auto print:overflow-visible">
                <table className="w-full min-w-[760px] border-collapse text-body print:min-w-0">
                  <thead><tr className="border-b border-(--color-border)">
                    <th scope="col" className={th}>Gedung / perangkat</th><th scope="col" className={th}>Uptime</th><th scope="col" className={th}>RTT rata-rata</th>
                    <th scope="col" className={th}>Insiden</th><th scope="col" className={th}>Down terlama</th><th scope="col" className={th}>Cakupan data</th>
                  </tr></thead>
                  <tbody>
                    {rep.rows.map((b) => {
                      const on = open.has(b.id), low = b.uptime !== null && b.uptime < rep.target
                      return (
                        <Fragment key={b.id}>
                          <tr className={cx('border-b border-(--color-border) break-inside-avoid', low && TONE_SURFACE.warning)}>
                            <th scope="row" className="py-2.5 pr-3 text-left font-title">
                              <button type="button" aria-expanded={on} onClick={() => toggle(b.id)} className="inline-flex cursor-pointer items-center gap-1.5 text-(--color-fg) hover:underline">
                                <ChevronRight aria-hidden className={cx('size-4 transition-transform duration-(--motion-dur-fast) print:hidden', on && 'rotate-90')} />
                                {b.name} <span className="font-body text-caption text-(--color-muted)">({b.devices?.length ?? 0} perangkat)</span>
                              </button>
                            </th>
                            <Cells r={b} target={rep.target} />
                          </tr>
                          {on && b.devices?.map((d) => (
                            <tr key={d.id} className={cx('border-b border-(--color-border) break-inside-avoid', d.uptime !== null && d.uptime < rep.target && TONE_SURFACE.warning)}>
                              <td className="py-2 pr-3 pl-7"><a href={devicePath(d.id)} onClick={(e) => onLinkClick(e)} className="text-(--color-fg) hover:underline">{d.name}</a></td>
                              <Cells r={d} target={rep.target} />
                            </tr>
                          ))}
                        </Fragment>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
        </Card>
      </div>
    </Shell>
  )
}
