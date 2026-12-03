// Format tampilan bersama (locale id-ID). Hanya untuk teks layar; CSV/ekspor dan nilai ke server tetap mentah.
const THIN = ' '
const numFmt = new Map<number, Intl.NumberFormat>()
const dtFmt = new Map<string, Intl.DateTimeFormat>()
const rtf = new Intl.RelativeTimeFormat('id', { numeric: 'auto' })
/** Spasi tipis untuk satuan yang ditempel ke angka di grafik (prop unit AreaChart). */
export const THIN_SP = THIN

/** Angka dengan koma desimal dan pemisah ribuan titik. `digits` = jumlah desimal tetap. */
export function num(v: number, digits = 0): string {
  let f = numFmt.get(digits)
  if (!f) numFmt.set(digits, (f = new Intl.NumberFormat('id-ID', { minimumFractionDigits: digits, maximumFractionDigits: digits })))
  return f.format(v)
}

/** `v` sudah dalam persen (0–100): pct(99.9) -> `99,9 %`. */
export const pct = (v: number, digits = 1) => `${num(v, digits)}${THIN}%`

/** Nilai dengan satuan: unit(12.5, 'Mbps', 1) -> `12,5 Mbps`. */
export const unit = (v: number, u: string, digits = 0) => `${num(v, digits)}${THIN}${u}`

/** Waktu relatif ("5 menit yang lalu", "kemarin", "sekarang"). `now` untuk uji. */
export function relTime(t: number | Date, now = Date.now()): string {
  const s = (+t - now) / 1000
  const a = Math.abs(s)
  const [v, u] = a < 60 ? [s, 'second'] : a < 3600 ? [s / 60, 'minute'] : a < 86400 ? [s / 3600, 'hour'] : [s / 86400, 'day']
  return rtf.format(Math.round(v) || 0, u as Intl.RelativeTimeFormatUnit)
}

/** Tanggal/jam absolut. Opsi default: tanggal pendek + jam:menit 24 jam. Formatter di-cache. */
export function dateTime(t: number | Date, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false }): string {
  const key = JSON.stringify(opts)
  let f = dtFmt.get(key)
  if (!f) dtFmt.set(key, (f = new Intl.DateTimeFormat('id-ID', opts)))
  return f.format(t)
}

/** Jam:menit 24 jam. */
export const time = (t: number | Date) => dateTime(t, { hour: '2-digit', minute: '2-digit', hour12: false })
