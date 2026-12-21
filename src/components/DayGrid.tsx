// Kotak hari SLA (Laporan): satu kotak = satu hari, terlama di kiri, kotak hari ini bergaris.
// Arti huruf dari server/sla.ts dayGrid: u semua normal, p gangguan sebagian, d ada jam saat seluruh gedung mati, m pemeliharaan terjadwal, - tanpa data.
// Hari tanpa gangguan hijau pudar supaya gangguan menonjol; hari tanpa data = kotak garis putus abu, tidak dihitung sebagai mati.
import { dateTime } from '../format'
import { cn } from '../ui/cn'

const DAY = 86_400_000
const BASE_KEYS = ['u', 'p', 'd', '-'] as const
const ALL_KEYS = ['u', 'p', 'd', 'm', '-'] as const
type Mark = (typeof ALL_KEYS)[number]

const DAY_WORD: Record<Mark, string> = {
  u: 'Tanpa gangguan',
  p: 'Gangguan sebagian',
  d: 'Gedung mati',
  m: 'Pemeliharaan terjadwal',
  '-': 'Tanpa data, tidak dihitung',
}
// Legenda ponsel (mockup 390): kata pendek supaya legenda muat dua baris
const DAY_SHORT: Partial<Record<Mark, string>> = { '-': 'Tanpa data', m: 'Pemeliharaan' }
const CELL: Record<Mark, string> = {
  u: 'bg-status-ok-dot/40',
  p: 'bg-status-warn-dot',
  d: 'bg-status-danger-dot',
  m: 'bg-surface-selected border border-interactive',
  '-': 'border border-dashed border-line-input',
}
const markOf = (c: string): Mark => (c === 'u' || c === 'p' || c === 'd' || c === 'm' ? c : '-')

/** Tanggal pendek ("3 Des") untuk kotak ke-i dari `len` kotak yang berakhir di hari `end`, di zona kampus. */
const dayLabel = (i: number, len: number, end: number, tz?: string) =>
  dateTime(end - (len - 1 - i) * DAY, { day: 'numeric', month: 'short', timeZone: tz })

/**
 * days: satu huruf per hari. end: waktu hari terakhir (to laporan). fill: kotak merentang selebar wadah (daftar ponsel);
 * bawaan lebar tetap 8 px (kolom tabel).
 */
export function DayGrid({ days, end, tz, fill }: { days: string; end: number; tz?: string; fill?: boolean }) {
  const marks = [...days].map(markOf)
  const count = (k: Mark) => marks.filter((x) => x === k).length
  const shownKeys = count('m') > 0 ? ALL_KEYS : BASE_KEYS
  const label = `${marks.length} hari: ${shownKeys.map((k) => `${count(k)} ${DAY_WORD[k].toLowerCase()}`).join(', ')}`
  return (
    <span role="img" aria-label={label} className={cn('items-center', fill ? 'flex w-full gap-1' : 'inline-flex gap-1')}>
      {marks.map((k, i) => {
        const today = i === marks.length - 1
        return (
          <span
            key={i}
            title={`${today ? 'Hari ini' : dayLabel(i, marks.length, end, tz)}: ${DAY_WORD[k]}`}
            className={cn('h-6 shrink-0 rounded-badge', fill ? 'min-w-1 flex-1' : 'w-2', CELL[k], today && 'outline-solid outline-1 outline-offset-1 outline-fg')}
          />
        )
      })}
    </span>
  )
}

// Sumbu di atas kotak: tanggal pertama, tengah (periode >= 14 hari), dan "Hari ini" rata kanan
export function DayAxis({ len, end, tz }: { len: number; end: number; tz?: string }) {
  return (
    <span className="flex w-full items-center justify-between gap-2 text-caption tabular-nums">
      <span>{dayLabel(0, len, end, tz)}</span>
      {len >= 14 && <span>{dayLabel(Math.floor(len / 2), len, end, tz)}</span>}
      <span className="text-fg">Hari ini</span>
    </span>
  )
}

// Legenda: kotak warna 10 px (bentuk sama dengan kotak hari, mockup) + arti, satu baris yang membungkus
export function DayLegend({ className, showMaint = false }: { className?: string; showMaint?: boolean }) {
  const keys = showMaint ? ALL_KEYS : BASE_KEYS
  return (
    <ul aria-label="Arti kotak hari" className={cn('m-0 flex list-none flex-wrap items-center gap-x-4 gap-y-1 p-0 text-caption text-fg-muted', className)}>
      {keys.map((k) => (
        <li key={k} className="inline-flex items-center gap-2">
          <span aria-hidden="true" className={cn('size-2.5 shrink-0 rounded-badge', CELL[k])} />
          {/* Kata lengkap tetap terbaca pembaca layar di ponsel; versi pendek hanya visual */}
          {DAY_SHORT[k] ? <><span className="max-sm:sr-only">{DAY_WORD[k]}</span><span aria-hidden="true" className="sm:hidden">{DAY_SHORT[k]}</span></> : DAY_WORD[k]}
        </li>
      ))}
    </ul>
  )
}
