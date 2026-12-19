// Waktu kirim laporan terjadwal di sisi klien (Laporan). Aturan periode sama dengan server/reports.ts periodKey:
// mingguan berganti Senin 07.00, bulanan tanggal 1 07.00, waktu kampus.
export type ScheduleFreq = 'weekly' | 'monthly'

const DAY = 86_400_000
export const CAMPUS_TZ = 'Asia/Jakarta' // NETMAP_TZ bawaan server
export const WHEN: Record<ScheduleFreq, string> = { weekly: 'Tiap Senin, 07.00', monthly: 'Tiap tanggal 1, 07.00' }
export const SPAN: Record<ScheduleFreq, string> = { weekly: 'ringkasan 7 hari', monthly: 'ringkasan 30 hari' }

/** Selisih zona `tz` terhadap UTC (ms) pada waktu `t`. */
function offsetOf(t: number, tz: string) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' })
    .formatToParts(t).map((x) => [x.type, Number(x.value)]))
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(t / 60_000) * 60_000
}

/** Kiriman berikutnya sesudah `now`. Menyimpan jadwal menandai periode berjalan sudah lewat, jadi kiriman pertama = awal periode berikutnya. */
export function nextSend(freq: ScheduleFreq, now: number, tz = CAMPUS_TZ): number {
  const off = offsetOf(now, tz)
  const local = new Date(now + off) // jam dinding kampus dibaca lewat getUTC*
  const y = local.getUTCFullYear(), m = local.getUTCMonth(), d = local.getUTCDate()
  let at: number
  if (freq === 'monthly') {
    at = Date.UTC(y, m, 1, 7)
    if (at <= local.getTime()) at = Date.UTC(y, m + 1, 1, 7)
  } else {
    at = Date.UTC(y, m, d, 7) + ((8 - local.getUTCDay()) % 7) * DAY
    if (at <= local.getTime()) at += 7 * DAY
  }
  return at - off
}
