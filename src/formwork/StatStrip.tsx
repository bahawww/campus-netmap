// StatStrip: KPI dalam satu ubin bersudut kartu (18), sel dipisah garis tipis (ui/StatStrip.tsx).
// Dipindah dari ui.tsx karena memakai Sparkline (recharts); ui.tsx harus tetap bebas recharts.
import type { ReactNode } from 'react'
import { TrendingDown, TrendingUp } from '../icons'
import { Sparkline } from './Sparkline'
import { Ticker } from '../components/Row'
import { cn } from '../ui/cn'


const DELTA_TONE: Record<'positive' | 'negative' | 'neutral', string> = { positive: 'text-status-ok', negative: 'text-status-danger', neutral: 'text-fg-muted' }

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
    <div className={cn('inline-flex items-center gap-1 tabular-nums text-caption', DELTA_TONE[tone])}>
      {dir === 'up' ? <TrendingUp aria-hidden size={16} className="shrink-0" /> : dir === 'down' ? <TrendingDown aria-hidden size={16} className="shrink-0" /> : null}
      {children}
    </div>
  )
}

export interface Stat { id: string; label: string; value: string; delta?: string; tone?: DeltaTone; note?: string; spark?: readonly number[] }
// Kolom mengikuti lebar wadah (D8: 4 kolom mulai @2xl (42rem: panel detail 1440 ≈ 47rem tetap 4 kolom), selain itu 2). fit: padding rapat untuk panel detail yang sempit.
export function StatStrip({ items, label, fit = false }: { items: readonly Stat[]; label: string; fit?: boolean }) {
  const strip = (
    <section aria-label={label} className="grid grid-cols-2 overflow-hidden rounded-card bg-surface-hover @2xl:grid-cols-4">
      {items.map((s, i) => {
        return (
          <div key={s.id} className={cn('flex min-w-0 items-start justify-between gap-3', fit ? 'p-4' : 'p-5', i % 2 === 0 && 'rule-r', i < 2 && 'rule-b @2xl:border-b-0', i === 1 && '@2xl:rule-r')}>
            <div className="flex min-w-0 flex-col gap-1">
              <div className="truncate text-caption text-fg-muted" title={s.label}>{s.label}</div>
              <div className="text-heading font-emphasis text-fg tabular-nums"><Ticker value={s.value} /></div>
              {s.delta && <Delta tone={s.tone}>{s.delta}</Delta>}
              {s.note && <div className="line-clamp-2 wrap-break-word text-caption text-fg-muted" title={s.note}>{s.note}</div>}
            </div>
            {s.spark && <span className="self-end max-sm:hidden"><Sparkline values={s.spark} label={`Tren ${s.label}`} /></span>}
          </div>
        )
      })}
    </section>
  )
  return <div className="@container">{strip}</div>
}
