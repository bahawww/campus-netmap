// Anotasi seri availability yang datar (S11): garis "stabil ... sejak ..." menggantikan area kosong.
import { pct, time } from './format'
import type { HourPoint } from './live'

// Jam:menit id-ID (pemisah titik), sama dengan jam di halaman lain
export const hhmm = (t: number) => time(t)

// Null bila data kurang dari 3 titik atau nilai terakhir belum stabil selama 3 titik berturut-turut
export function flatNote(hours: readonly HourPoint[], fmt = hhmm): string | null {
  const pts = hours.filter((h) => h.n).map((h) => ({ v: (h.up / h.n) * 100, t: h.t }))
  if (pts.length < 3) return null
  const last = pts[pts.length - 1]
  let start = pts.length - 1
  while (start > 0 && Math.abs(pts[start - 1].v - last.v) < 0.05) start--
  if (pts.length - start < 3) return null
  const v = pct(last.v, last.v >= 99.95 ? 0 : 1)
  return start === 0 ? `stabil ${v} sepanjang periode ini` : `stabil ${v} sejak ${fmt(pts[start].t)}`
}
