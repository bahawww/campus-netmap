// Kotak 30 hari (Laporan E): satu kotak = satu hari, terlama di kiri. Beda bentuk, bukan hanya warna: penuh, separuh, merah bergaris, kosong.
import { cn } from '../ui/cn'

// Ukuran kotak 5x18 dan radius 1 di luar kisi 4 px: tetap inline (pengecualian optik)
const CELL = { width: 5, height: 18, borderRadius: 1 }
// Garis putus di tengah kotak merah (celah surface 7-11px dari atas)
const GAP = { backgroundImage: 'linear-gradient(transparent 7px, var(--color-surface) 7px, var(--color-surface) 11px, transparent 11px)' }
const FILL: Record<string, string> = { u: 'h-full bg-success', p: 'h-11/20 bg-warning', d: 'h-full bg-error' }

const WORD: Record<string, string> = { u: 'semua normal', p: 'gangguan sebagian', d: 'gedung mati', '-': 'tanpa data' }

export function DayGrid({ days, tz }: { days: string; tz?: string }) {
  const count = (c: string) => [...days].filter((x) => x === c).length
  const label = `${days.length} hari: ${count('u')} semua normal, ${count('p')} gangguan sebagian, ${count('d')} gedung mati, ${count('-')} tanpa data`
  return (
    <span role="img" aria-label={label} className="inline-flex gap-0.5 align-middle">
      {[...days].map((c, i) => {
        const date = new Date(Date.now() - (days.length - 1 - i) * 86_400_000).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', timeZone: tz }) // hari dihitung server di zona kampus
        return (
          <span key={i} title={`${date}: ${WORD[c]}`} className={cn('flex items-end overflow-hidden', c === '-' && 'bg-disabled opacity-25')} style={CELL}>
            {c !== '-' && <span className={cn('w-full', FILL[c])} style={c === 'd' ? GAP : undefined} />}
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
          <span aria-hidden="true" className={cn('flex items-end overflow-hidden', k === '-' && 'bg-disabled opacity-25')} style={CELL}>
            {k !== '-' && <span className={cn('w-full', FILL[k])} style={k === 'd' ? GAP : undefined} />}
          </span>
          {WORD[k][0].toUpperCase() + WORD[k].slice(1)}
        </li>
      ))}
      <li className="inline-flex items-center gap-2 ms-auto">1 kotak = 1 hari</li>
    </ul>
  )
}
