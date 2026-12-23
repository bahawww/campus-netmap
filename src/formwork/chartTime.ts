// Label waktu sumbu X dan tooltip grafik (AreaChart), diturunkan dari waktu tiap titik.
import { dateTime, time } from '../format'

const DAY = 24 * 3_600_000
const date = (t: number) => dateTime(t, { day: 'numeric', month: 'short' })
const span = (times: readonly number[], from = 0, to = times.length - 1) => (times[to] ?? 0) - (times[from] ?? 0)

/** Label satu titik: jam saja bila grafik memuat paling lama 24 jam, selain itu tanggal dan jam (spasi tak terputus). */
export const pointLabel = (t: number, times: readonly number[]) => (span(times) <= DAY ? time(t) : `${date(t)} ${time(t)}`.replaceAll(' ', '\u00a0'))

/** Calon label sumbu untuk jendela yang tampil: per hari bila lebih dari 3 hari, selain itu per titik.
 * Yang bertabrakan dijarangkan merata oleh Recharts sesuai lebar layar. */
export function timeTicks(times: readonly number[], from: number, to: number): { at: number; label: string }[] {
  const multiDay = span(times) > DAY, byDay = span(times, from, to) > 3 * DAY
  const out: { at: number; label: string }[] = []
  for (let i = from; i <= to; i++) {
    const newDay = i > 0 && date(times[i]) !== date(times[i - 1])
    if (byDay && !newDay) continue
    out.push({ at: i, label: multiDay && newDay ? date(times[i]) : time(times[i]) })
  }
  return out
}
