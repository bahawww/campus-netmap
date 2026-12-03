// StatStrip: KPI tanpa kartu, dipisah garis tipis (ui/StatStrip.tsx).
// Dipindah dari ui.tsx karena memakai Sparkline (recharts); ui.tsx harus tetap bebas recharts.
import type { ReactNode } from 'react'
import { TrendingDown, TrendingUp } from '../icons'
import { cx } from '../ui'
import { Sparkline } from './Sparkline'

export type DeltaTone = 'positive' | 'negative' | 'neutral'
// Delta KPI: panah + teks bernada (positif hijau, negatif merah); hanya dipakai strip ini
export function Delta({ tone = 'neutral', children }: { tone?: DeltaTone; children: ReactNode }) {
  return (
    <div className={cx('inline-flex items-center gap-1 text-caption tabular-nums', tone === 'positive' ? 'text-(--color-success)' : tone === 'negative' ? 'text-(--color-error)' : 'text-(--color-muted)')}>
      {tone === 'positive' ? <TrendingUp aria-hidden className="size-4 shrink-0" /> : tone === 'negative' ? <TrendingDown aria-hidden className="size-4" /> : null}
      {children}
    </div>
  )
}

export interface Stat { id: string; label: string; value: string; delta?: string; tone?: DeltaTone; note?: string; spark?: readonly number[] }
// fit: sesuaikan kolom dengan lebar wadah (panel detail yang sempit), bukan lebar layar
export function StatStrip({ items, label, fit = false }: { items: readonly Stat[]; label: string; fit?: boolean }) {
  const strip = (
    <section aria-label={label} className={cx('grid grid-cols-2 border-y border-(--color-border) bg-(--color-bg)', fit ? '@xl:grid-cols-4' : 'lg:grid-cols-4')}>
      {items.map((s, i) => {
        return (
          <div key={s.id} className={cx('flex min-w-0 items-start justify-between gap-3 border-(--color-border)', fit ? 'p-4' : 'p-5', i % 2 === 0 && 'border-r', i < 2 && (fit ? 'border-b @xl:border-b-0' : 'max-lg:border-b'), i === 1 && (fit ? '@xl:border-r' : 'lg:border-r'), i === 3 && (fit ? '@xl:border-r-0' : 'lg:border-r-0'))}>
            <div className="flex min-w-0 flex-col gap-1">
              <div className="truncate text-caption text-(--color-muted)">{s.label}</div>
              <div className="text-value font-figure text-(--color-fg) tabular-nums">{s.value}</div>
              {s.delta && <Delta tone={s.tone}>{s.delta}</Delta>}
              {s.note && <div className="max-sm:line-clamp-2 max-sm:break-words sm:truncate text-caption text-(--color-muted)">{s.note}</div>}
            </div>
            {s.spark && <span className="self-end max-sm:hidden"><Sparkline values={s.spark} label={`Tren ${s.label}`} /></span>}
          </div>
        )
      })}
    </section>
  )
  return fit ? <div className="@container">{strip}</div> : strip
}
