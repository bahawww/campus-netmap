// Anotasi seri availability yang datar (S11): garis "stabil ... sejak ..." menggantikan area kosong.
import { pct } from './format'
import type { HourPoint } from './live'

export const hhmm = (t: number) => {
  const d = new Date(t)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

// Null bila data kurang dari 3 jam atau nilai terakhir belum stabil selama 3 jam berturut-turut
export function flatNote(hours: readonly HourPoint[]): string | null {
  const pts = hours.filter((h) => h.n).map((h) => ({ v: (h.up / h.n) * 100, t: h.t }))
  if (pts.length < 3) return null
  const last = pts[pts.length - 1]
  let start = pts.length - 1
  while (start > 0 && Math.abs(pts[start - 1].v - last.v) < 0.05) start--
  if (pts.length - start < 3) return null
  const v = pct(last.v, last.v >= 99.95 ? 0 : 1)
  return start === 0 ? `stabil ${v} sepanjang periode ini` : `stabil ${v} sejak ${hhmm(pts[start].t)}`
}
