// Anomali AI: anomali aktif, jumlah per hari (7 hari), dan riwayat penanganan dari /api/metrics/anomalies/history.
import { useMetricsGet } from '../metrics/client'
import type { AnomalyHistory, AnomalyRecord } from '../metrics/types'
import { devicePath, onLinkClick } from '../router'
import Shell from '../shell/Shell'
import { cx } from '../ui'
import { StackedBars } from '../formwork/BarChart'
import { BadgeDot, Card, Dot, StatStrip } from '../formwork/ui'
import { TONE_TEXT, type Tone } from '../formwork/styles'

const STATE: Record<AnomalyRecord['state'], { tone: Tone; label: string }> = { aktif: { tone: 'error', label: 'Aktif' }, ditangani: { tone: 'warning', label: 'Ditangani' }, ditutup: { tone: 'neutral', label: 'Ditutup' } }
const when = (t: number) => new Intl.DateTimeFormat('id-ID', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }).format(t)
const dur = (m: number) => (m < 60 ? `${m} mnt` : `${Math.floor(m / 60)} j ${m % 60} mnt`)

export default function Anomalies() {
  const h = useMetricsGet<AnomalyHistory>('anomalies/history')
  const items = h?.items ?? []
  const active = items.filter((x) => x.state === 'aktif')
  const week = h ? h.days.reduce((s, d) => s + d.critical + d.warning, 0) : 0
  const crit = h ? h.days.reduce((s, d) => s + d.critical, 0) : 0
  const th = 'py-2 pr-3 text-left text-caption font-body text-(--color-muted)'
  return (
    <Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Anomali AI' }]}>
      <div className="mx-auto flex max-w-[1280px] flex-col gap-4">
        <StatStrip label="Ringkasan anomali" items={[
          { id: 'act', label: 'Anomali aktif', value: String(active.length), tone: active.length ? 'negative' : 'positive', delta: active.length ? `${active.filter((a) => a.severity === 'critical').length} kritis` : 'aman', note: 'ambang skor 0.80' },
          { id: 'week', label: 'Terdeteksi 7 hari', value: String(week), note: `${crit} kritis, ${week - crit} peringatan` },
          { id: 'mttr', label: 'Rata-rata penanganan', value: h ? dur(h.mttrMin) : '-', tone: 'positive', delta: '-8 mnt', note: 'dari terdeteksi sampai ditutup' },
          { id: 'fp', label: 'Positif palsu', value: h ? `${h.falsePositivePct}%` : '-', note: 'ditandai admin sebagai bukan masalah' },
        ]} />
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <Card className="lg:col-span-8" title="Anomali per hari" subtitle="7 hari terakhir, merah kritis (skor 0.90 ke atas), kuning peringatan"
            footer={<><span>Sumbu Y mulai dari 0</span><span>Model: isolation forest per perangkat</span></>}>
            {h ? <StackedBars title="Anomali per hari" labels={h.days.map((d) => d.label)} a={h.days.map((d) => d.critical)} b={h.days.map((d) => d.warning)} aName="kritis" bName="peringatan" height={220} /> : <div className="h-[220px] animate-pulse rounded-chip bg-(--color-surface)" />}
          </Card>
          <Card className="lg:col-span-4" title="Sedang aktif" meta={<span className="tabular-nums">{active.length} aktif</span>}>
            <ul className="flex flex-col">
              {active.map((a) => {
                const tone: Tone = a.severity === 'critical' ? 'error' : 'warning'
                return (
                  <li key={a.id} className="border-b border-(--color-border) last:border-b-0">
                    <a href={devicePath(a.device)} onClick={(e) => onLinkClick(e)} className="flex items-start gap-3 py-3 hover:bg-(--color-surface)/60">
                      <span className="pt-1.5"><Dot tone={tone} /></span>
                      <span className="flex min-w-0 flex-1 flex-col"><span className="truncate text-body text-(--color-fg)">{a.title}</span><span className="truncate text-caption text-(--color-muted)">{a.deviceName}, {dur(a.durationMin)} berjalan</span></span>
                      <span className={cx('text-body tabular-nums', TONE_TEXT[tone])}>{a.score.toFixed(2)}</span>
                    </a>
                  </li>
                )
              })}
              {h && !active.length && <li className="py-3 text-body text-(--color-muted)">Tidak ada anomali aktif.</li>}
            </ul>
          </Card>
          <Card className="lg:col-span-12" title="Riwayat anomali" subtitle="Semua deteksi 7 hari terakhir dan siapa yang menanganinya" meta={<span className="tabular-nums">{items.length} kejadian</span>}>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] border-collapse text-body">
                <thead><tr className="border-b border-(--color-border)"><th scope="col" className={th}>Waktu</th><th scope="col" className={th}>Perangkat</th><th scope="col" className={th}>Jenis anomali</th><th scope="col" className={cx(th, 'text-right')}>Skor</th><th scope="col" className={th}>Status</th><th scope="col" className={th}>Penanganan</th><th scope="col" className={cx(th, 'text-right')}>Durasi</th></tr></thead>
                <tbody>
                  {items.map((x) => (
                    <tr key={x.id} className="border-b border-(--color-border) last:border-b-0">
                      <td className="py-2.5 pr-3 text-caption tabular-nums text-(--color-muted)">{when(x.t)}</td>
                      <td className="py-2.5 pr-3"><a href={devicePath(x.device)} onClick={(e) => onLinkClick(e)} className="text-(--color-fg) hover:underline">{x.deviceName}</a></td>
                      <td className="py-2.5 pr-3 text-(--color-fg)">{x.title}</td>
                      <td className={cx('py-2.5 pr-3 text-right tabular-nums', x.severity === 'critical' ? 'text-(--color-error)' : 'text-(--color-warning)')}>{x.score.toFixed(2)}</td>
                      <td className="py-2.5 pr-3"><BadgeDot tone={STATE[x.state].tone}>{STATE[x.state].label}</BadgeDot></td>
                      <td className="py-2.5 pr-3 text-caption text-(--color-muted)">{x.handler ?? 'Menunggu'}</td>
                      <td className="py-2.5 text-right tabular-nums text-(--color-fg)">{dur(x.durationMin)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      </div>
    </Shell>
  )
}
