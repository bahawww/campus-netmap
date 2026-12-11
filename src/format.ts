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

/** `v` sudah dalam persen (0–100): pct(99.9) -> `99,9%`. Tanda persen menempel ke angka (gaya id-ID di UI). */
export const pct = (v: number, digits = 1) => `${num(v, digits)}%`
/** Nama lain pct, sesuai nama di rencana UI (formatPercent). */
export const formatPercent = pct
/** Nama lain num, sesuai nama di rencana UI (formatNumber). */
export const formatNumber = num

/**
 * Durasi dalam kata lengkap, dua satuan terbesar: `45 menit`, `2 jam 5 menit`, `5 hari 21 jam`.
 * Satuan yang nol di belakang dibuang (`3 jam`, `2 hari`). Di bawah 1 menit: `< 1 menit`.
 * Input dalam milidetik; pakai formatDurationMin untuk menit.
 */
export function formatDuration(ms: number): string {
  const m = Math.max(0, Math.round(ms / 60_000))
  if (ms > 0 && m === 0) return '< 1 menit'
  if (m < 60) return `${num(m)} menit`
  const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mm = m % 60
  if (d > 0) return h ? `${num(d)} hari ${h} jam` : `${num(d)} hari`
  return mm ? `${h} jam ${mm} menit` : `${h} jam`
}
/** formatDuration untuk nilai dalam menit (mis. AnomalyRecord.durationMin). */
export const formatDurationMin = (min: number) => formatDuration(min * 60_000)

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
