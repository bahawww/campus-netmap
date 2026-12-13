// StatStrip: KPI tanpa kartu, dipisah garis tipis (ui/StatStrip.tsx).
// Dipindah dari ui.tsx karena memakai Sparkline (recharts); ui.tsx harus tetap bebas recharts.
import type { ReactNode } from 'react'
import { TrendingDown, TrendingUp } from '../icons'
import * as stylex from '@stylexjs/stylex'
import { bp, c } from '../styles/app.stylex'
import { fw, t, u } from '../styles/ui'
import { Sparkline } from './Sparkline'
import { Ticker } from '../components/Row'

const wide = '@container (width >= 42rem)'
// Garis tipis app (--rule-*) per sisi sebagai longhand: shorthand border-* dibuang StyleX (u.ruleT/B/R belum jalan)
const styles = stylex.create({
  delta: { display: 'inline-flex', alignItems: 'center', gap: '0.25rem', fontVariantNumeric: 'tabular-nums' },
  positive: { color: c.success },
  negative: { color: c.error },
  neutral: { color: c.muted },
  icon: { flexShrink: 0 },
  strip: { display: 'grid', gridTemplateColumns: { default: 'repeat(2,minmax(0,1fr))', [wide]: 'repeat(4,minmax(0,1fr))' }, backgroundColor: c.bg },
  cell: { display: 'flex', minWidth: 0, alignItems: 'flex-start', justifyContent: 'space-between', gap: '0.75rem' },
  padFit: { padding: '1rem' },
  pad: { padding: '1.25rem' },
  // Satu objek: null di varian kemudian akan menghapus nilai dari ruleB, jadi lebar dasar ikut ditulis di sini
  ruleBNarrow: { borderBottomWidth: { default: 'var(--rule-w)', [wide]: 0 }, borderBottomStyle: 'solid', borderBottomColor: 'var(--rule-color)' },
  ruleT: { borderTopWidth: 'var(--rule-w)', borderTopStyle: 'solid', borderTopColor: 'var(--rule-color)' },
  ruleB: { borderBottomWidth: 'var(--rule-w)', borderBottomStyle: 'solid', borderBottomColor: 'var(--rule-color)' },
  ruleR: { borderRightWidth: 'var(--rule-w)', borderRightStyle: 'solid', borderRightColor: 'var(--rule-color)' },
  ruleRWide: { borderRightWidth: { default: null, [wide]: 'var(--rule-w)' }, borderRightStyle: { default: null, [wide]: 'solid' }, borderRightColor: { default: null, [wide]: 'var(--rule-color)' } },
  noRightWide: { borderRightWidth: { default: null, [wide]: 0 }, borderRightStyle: { default: null, [wide]: 'solid' } },
  col: { display: 'flex', minWidth: 0, flexDirection: 'column', gap: '0.25rem' },
  label: { color: c.muted },
  value: { color: c.fg, fontVariantNumeric: 'tabular-nums' },
  note: { color: c.muted, overflowWrap: 'break-word', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', display: '-webkit-box', overflow: 'hidden' },
  spark: { alignSelf: 'flex-end', display: { default: null, [bp.maxSm]: 'none' } },
  root: { containerType: 'inline-size' },
})

export type DeltaTone = 'positive' | 'negative' | 'neutral'
// Delta KPI (H16): arah panah mengikuti tanda angka (+ naik, - turun), warna mengikuti baik atau buruk (tone).
// Jadi CPU +17% yang buruk = panah naik berwarna merah, bukan panah turun.
export const deltaDir = (text: ReactNode): 'up' | 'down' | null => {
  const t = typeof text === 'string' ? text.trim() : ''
  return t.startsWith('+') ? 'up' : t.startsWith('-') || t.startsWith('\u2212') ? 'down' : null
}
export function Delta({ tone = 'neutral', children }: { tone?: DeltaTone; children: ReactNode }) {
  const dir = deltaDir(children)
  return (
    <div {...stylex.props(styles.delta, t.caption, tone === 'positive' ? styles.positive : tone === 'negative' ? styles.negative : styles.neutral)}>
      {dir === 'up' ? <TrendingUp aria-hidden size={16} {...stylex.props(styles.icon)} /> : dir === 'down' ? <TrendingDown aria-hidden size={16} {...stylex.props(styles.icon)} /> : null}
      {children}
    </div>
  )
}

export interface Stat { id: string; label: string; value: string; delta?: string; tone?: DeltaTone; note?: string; spark?: readonly number[] }
// Kolom mengikuti lebar wadah (D8: 4 kolom mulai @2xl (42rem: panel detail 1440 ≈ 47rem tetap 4 kolom), selain itu 2). fit: padding rapat untuk panel detail yang sempit.
export function StatStrip({ items, label, fit = false }: { items: readonly Stat[]; label: string; fit?: boolean }) {
  const strip = (
    <section aria-label={label} {...stylex.props(styles.strip, styles.ruleT, styles.ruleB)}>
      {items.map((s, i) => {
        return (
          <div key={s.id} {...stylex.props(styles.cell, fit ? styles.padFit : styles.pad, i % 2 === 0 && styles.ruleR, i < 2 && styles.ruleBNarrow, i === 1 && styles.ruleRWide, i === 3 && styles.noRightWide)}>
            <div {...stylex.props(styles.col)}>
              <div {...stylex.props(u.truncate, t.caption, styles.label)} title={s.label}>{s.label}</div>
              <div {...stylex.props(t.value, fw.figure, styles.value)}><Ticker value={s.value} /></div>
              {s.delta && <Delta tone={s.tone}>{s.delta}</Delta>}
              {s.note && <div {...stylex.props(t.caption, styles.note)} title={s.note}>{s.note}</div>}
            </div>
            {s.spark && <span {...stylex.props(styles.spark)}><Sparkline values={s.spark} label={`Tren ${s.label}`} /></span>}
          </div>
        )
      })}
    </section>
  )
  return <div {...stylex.props(styles.root)}>{strip}</div>
}
