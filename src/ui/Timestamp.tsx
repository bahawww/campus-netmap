import { useEffect, useState } from 'react'
import { Tooltip } from './Tooltip'
import { cn } from './cn'

// Pengganti Timestamp Astryx (locale id-ID, zona waktu browser). value = detik Unix atau string ISO.
// format 'relative': "sekarang", "45 detik yang lalu", "kemarin", "dalam 1 menit". 'date_time': "17 Des 2026, 4.26".
// Tooltip: tanggal lengkap + zona (Astryx juga punya tombol Salin di kartu hover; tidak dipakai di sini).
export type TimestampFormat = 'relative' | 'date_time'

const LOCALE = 'id-ID'
// Kata khusus ("sekarang", "kemarin") hanya untuk detik 0 dan hari; unit lain selalu angka ("1 bulan yang lalu", bukan "bulan lalu")
const AUTO = new Intl.RelativeTimeFormat(LOCALE, { numeric: 'auto' })
const ALWAYS = new Intl.RelativeTimeFormat(LOCALE, { numeric: 'always' })
const DATE_TIME = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })
const FULL = new Intl.DateTimeFormat(LOCALE, { dateStyle: 'long', timeStyle: 'long' })
const NOW_BELOW = 10 // detik: di bawah ini "sekarang"

const toMs = (v: string | number): number => (typeof v === 'number' ? v * 1000 : new Date(v).getTime())

export function formatRelative(valueMs: number, nowMs: number): string {
  const diff = Math.round((valueMs - nowMs) / 1000)
  const abs = Math.abs(diff)
  const sign = diff < 0 ? -1 : 1
  if (abs < NOW_BELOW) return AUTO.format(0, 'second')
  if (abs < 60) return ALWAYS.format(sign * abs, 'second')
  if (abs < 3600) return ALWAYS.format(sign * Math.floor(abs / 60), 'minute')
  if (abs < 86400) return ALWAYS.format(sign * Math.floor(abs / 3600), 'hour')
  const days = Math.floor(abs / 86400)
  if (days < 30) return AUTO.format(sign * days, 'day')
  if (days < 365) return ALWAYS.format(sign * Math.floor(days / 30), 'month')
  return ALWAYS.format(sign * Math.floor(days / 365), 'year')
}

export function Timestamp({ value, format = 'relative', isLive, hasTooltip = true, className }: {
  value: string | number
  format?: TimestampFormat
  isLive?: boolean
  hasTooltip?: boolean
  className?: string
}) {
  const ms = toMs(value)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!isLive || format !== 'relative') return
    // Detik saat masih dalam menit pertama, selebihnya tiap menit
    const id = setInterval(() => setNow(Date.now()), Math.abs(Date.now() - ms) < 60_000 ? 1000 : 30_000)
    return () => clearInterval(id)
  }, [isLive, format, ms])
  if (Number.isNaN(ms)) return null
  const d = new Date(ms)
  const time = (
    <time dateTime={d.toISOString()} tabIndex={hasTooltip ? 0 : undefined} className="type-supporting text-muted">
      {format === 'relative' ? formatRelative(ms, now) : DATE_TIME.format(d)}
    </time>
  )
  return <span className={cn('type-supporting text-muted', className)}>{hasTooltip ? <Tooltip text={FULL.format(d)}>{time}</Tooltip> : time}</span>
}
