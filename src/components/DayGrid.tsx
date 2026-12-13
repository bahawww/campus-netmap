// Kotak 30 hari (Laporan E): satu kotak = satu hari, terlama di kiri. Beda bentuk, bukan hanya warna: penuh, separuh, merah bergaris, kosong.
import * as stylex from '@stylexjs/stylex'
import { net } from '../styles/app.stylex'

const WORD: Record<string, string> = { u: 'semua online', p: 'gangguan sebagian', d: 'gedung mati', '-': 'tanpa data' }

export function DayGrid({ days, tz }: { days: string; tz?: string }) {
  const count = (c: string) => [...days].filter((x) => x === c).length
  const label = `${days.length} hari: ${count('u')} semua online, ${count('p')} gangguan sebagian, ${count('d')} gedung mati, ${count('-')} tanpa data`
  return (
    <span role="img" aria-label={label} {...stylex.props(s.grid)}>
      {[...days].map((c, i) => {
        const date = new Date(Date.now() - (days.length - 1 - i) * 86_400_000).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', timeZone: tz }) // hari dihitung server di zona kampus
        return (
          <span key={i} title={`${date}: ${WORD[c]}`} {...stylex.props(s.cell, c === '-' && s.none)}>
            {c !== '-' && <span {...stylex.props(s.fill, c === 'u' && s.up, c === 'p' && s.part, c === 'd' && s.down)} />}
          </span>
        )
      })}
    </span>
  )
}

const s = stylex.create({
  grid: { display: 'inline-flex', gap: 2, verticalAlign: 'middle' },
  cell: { display: 'flex', alignItems: 'flex-end', width: 5, height: 18, borderRadius: 1, overflow: 'hidden' },
  none: { boxShadow: `inset 0 0 0 1px ${net.none}`, opacity: 0.6 },
  fill: { width: '100%', height: '100%' },
  up: { backgroundColor: net.up },
  part: { height: '55%', backgroundColor: net.warn },
  down: { backgroundColor: net.down, backgroundImage: 'linear-gradient(transparent 7px, var(--color-background-surface) 7px, var(--color-background-surface) 11px, transparent 11px)' },
})
