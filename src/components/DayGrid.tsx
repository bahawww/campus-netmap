// Kotak 30 hari (Laporan E): satu kotak = satu hari, terlama di kiri. Beda bentuk, bukan hanya warna: penuh, separuh, merah bergaris, kosong.
import { cn } from '../ui/cn'

const WORD: Record<string, string> = { u: 'semua normal', p: 'gangguan sebagian', d: 'gedung mati', '-': 'tanpa data' }

// shortcut: radius 1 px dan pita gradien tak punya token; satu pemakai, naikkan bila kotak hari dipakai di tempat lain
const cell = (c: string) => cn('flex h-4.5 w-1.25 items-end overflow-hidden', c === '-' && 'bg-disabled opacity-25')
const fill = (c: string) => cn('w-full', c === 'p' ? 'h-11/20' : 'h-full', c === 'u' && 'bg-status-normal', c === 'p' && 'bg-status-warning', c === 'd' && 'bg-status-down')
const ROUND = { borderRadius: 1 }
const STRIPE = { backgroundImage: 'linear-gradient(transparent 7px, var(--color-background-surface) 7px, var(--color-background-surface) 11px, transparent 11px)' }

export function DayGrid({ days, tz }: { days: string; tz?: string }) {
  const count = (c: string) => [...days].filter((x) => x === c).length
  const label = `${days.length} hari: ${count('u')} semua normal, ${count('p')} gangguan sebagian, ${count('d')} gedung mati, ${count('-')} tanpa data`
  return (
    <span role="img" aria-label={label} className="inline-flex gap-0.5 align-middle">
      {[...days].map((c, i) => {
        const date = new Date(Date.now() - (days.length - 1 - i) * 86_400_000).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', timeZone: tz }) // hari dihitung server di zona kampus
        return (
          <span key={i} title={`${date}: ${WORD[c]}`} className={cell(c)} style={ROUND}>
            {c !== '-' && <span className={fill(c)} style={c === 'd' ? STRIPE : undefined} />}
          </span>
        )
      })}
    </span>
  )
}

// Legenda kotak hari: bentuk sama dengan kotaknya, satu baris yang membungkus (bukan kalimat panjang di subjudul)
export function DayLegend() {
  return (
    <ul aria-label="Arti kotak hari" className="text-caption flex flex-wrap items-center gap-x-4 gap-y-1 m-0 p-0 list-none text-muted">
      {(['u', 'p', 'd', '-'] as const).map((k) => (
        <li key={k} className="inline-flex items-center gap-2">
          <span aria-hidden="true" className={cell(k)} style={ROUND}>
            {k !== '-' && <span className={fill(k)} style={k === 'd' ? STRIPE : undefined} />}
          </span>
          {WORD[k][0].toUpperCase() + WORD[k].slice(1)}
        </li>
      ))}
      <li className="inline-flex items-center gap-2 ms-auto">1 kotak = 1 hari</li>
    </ul>
  )
}
