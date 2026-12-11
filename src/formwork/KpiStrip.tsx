// KpiStrip (redesign 2026-12): satu kotak berisi 4 sampai 5 KPI dipisah garis tegak. Label 12 + ikon, angka 28/700 tabular,
// delta 12 (merah buruk, hijau baik, abu netral). Setiap KPI tombol ke halaman sumbernya. Ponsel: 2 kolom, KPI terakhir penuh bila ganjil.
// Angka yang belum ada tampil sebagai skeleton, tidak pernah 0 palsu.
import type { ReactNode } from 'react'
import { Skeleton } from '@astryxdesign/core/Skeleton'
import { onLinkClick } from '../router'
import { cx } from '../ui'
import { Ticker } from '../components/Row'

export interface Kpi {
  id: string
  label: string
  icon?: ReactNode
  value: string | null // null = memuat
  unit?: string
  delta?: string
  tone?: 'good' | 'bad' | 'neutral'
  href?: string
}

const COLS: Record<number, string> = { 3: 'lg:grid-cols-3', 4: 'lg:grid-cols-4', 5: 'lg:grid-cols-5' }

export function KpiStrip({ items, label, className }: { items: readonly Kpi[]; label: string; className?: string }) {
  const odd = items.length % 2 === 1
  return (
    <section aria-label={label} className={cx('grid grid-cols-2 overflow-hidden rounded-card border border-(--color-border) bg-(--color-card)', COLS[items.length], className)}>
      {items.map((k, i) => {
        const body = (
          <>
            <span className="flex min-w-0 items-center gap-1.5 text-caption text-(--color-muted)">
              {k.icon && <span aria-hidden="true" className="inline-flex shrink-0 [&>svg]:size-3.5">{k.icon}</span>}
              <span className="truncate" title={k.label}>{k.label}</span>
            </span>
            <span className="mt-1 block text-value font-figure text-(--color-fg) tabular-nums max-lg:text-page">
              {k.value === null ? (
                <span role="status" aria-label={`Memuat ${k.label}`} aria-busy="true" className="inline-block align-middle"><Skeleton width={72} height={28} radius={2} /></span>
              ) : (
                <><Ticker value={k.value} />{k.unit && <small className="ms-1 text-body-lg font-title text-(--color-subtle)">{k.unit}</small>}</>
              )}
            </span>
            {k.delta && (
              <span className={cx('mt-0.5 block truncate text-caption', k.tone === 'bad' ? 'text-(--color-error)' : k.tone === 'good' ? 'text-(--color-success)' : 'text-(--color-subtle)')} title={k.delta}>{k.delta}</span>
            )}
          </>
        )
        const cls = cx(
          'block min-w-0 px-4 py-3 text-left lg:px-5 lg:py-4',
          // garis: kiri di tiap kolom kecuali pertama (desktop); di ponsel kolom genap bergaris kiri, baris kedua dst bergaris atas
          i > 0 && 'lg:border-l lg:border-(--color-border)',
          i % 2 === 1 && 'max-lg:border-l max-lg:border-(--color-border)',
          i >= 2 && 'max-lg:border-t max-lg:border-(--color-border)',
          odd && i === items.length - 1 && 'max-lg:col-span-2 max-lg:border-l-0',
        )
        return k.href ? (
          <a
            key={k.id}
            href={k.href}
            onClick={(e) => onLinkClick(e)}
            className={cx(cls, 'transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) hover:bg-(--color-canvas) focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-(--color-accent)')}
          >
            {body}
          </a>
        ) : (
          <div key={k.id} className={cls}>{body}</div>
        )
      })}
    </section>
  )
}
