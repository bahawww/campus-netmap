// Glif halaman Perangkat: ubin jenis (32/40, berwarna status hanya untuk Mati/Peringatan) dan ikon status garis 16 px.
// Status dibedakan oleh bentuk, bukan hanya warna: Mati = lingkaran silang, Peringatan = segitiga, Terputus = lingkaran
// putus-putus abu (bukan merah), Normal = lingkaran centang, Tanpa data = lingkaran garis miring, Pemeliharaan = kunci.
import { Network, Router, Server, Wifi, Wrench } from '../icons'
import { cn } from '../ui/cn'
import { TONE_LABEL, TYPE_LABEL, type RowTone } from './devicesModel'

const TYPE_ICON = { router: Router, switch: Network, ap: Wifi, server: Server } as const

const TILE: Record<RowTone, string> = {
  down: 'bg-surface-error text-error',
  warning: 'bg-surface-warning text-warning',
  cut: 'bg-background-muted text-muted',
  maintenance: 'bg-background-muted text-muted',
  unknown: 'bg-background-muted text-muted',
  up: 'bg-background-muted text-muted',
}

export function TypeTile({ type, tone, size = 'sm' }: { type: string; tone: RowTone; size?: 'sm' | 'md' }) {
  const I = TYPE_ICON[type as keyof typeof TYPE_ICON] ?? Server
  return (
    <span className={cn('inline-flex shrink-0 items-center justify-center rounded-tile', size === 'md' ? 'size-10' : 'size-8', TILE[tone])}>
      <I aria-hidden="true" className={size === 'md' ? 'size-5' : 'size-4'} />
      <span className="sr-only">{TYPE_LABEL[type] ?? 'Perangkat'}</span>
    </span>
  )
}

const TONE_TEXT: Record<RowTone, string> = {
  down: 'text-error', warning: 'text-warning', cut: 'text-muted', maintenance: 'text-muted', unknown: 'text-muted', up: 'text-success',
}

const STROKE = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, strokeLinecap: 'round', strokeLinejoin: 'round' } as const

export function StatusGlyph({ tone, className }: { tone: RowTone; className?: string }) {
  const cls = cn('inline-block size-4 shrink-0', TONE_TEXT[tone], className)
  if (tone === 'maintenance') return <Wrench aria-hidden="true" className={cls} />
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" data-shape={tone} className={cls}>
      {tone === 'down' && <><circle cx="8" cy="8" r="6.25" {...STROKE} /><path d="M5.75 5.75l4.5 4.5M10.25 5.75l-4.5 4.5" {...STROKE} /></>}
      {tone === 'warning' && <><path d="M7.13 2.5a1 1 0 0 1 1.74 0l5.5 9.75a1 1 0 0 1-.87 1.5H2.5a1 1 0 0 1-.87-1.5Z" {...STROKE} /><path d="M8 6.25v3M8 11.5v.01" {...STROKE} /></>}
      {tone === 'cut' && <circle cx="8" cy="8" r="6.25" {...STROKE} strokeDasharray="2.4 2.2" />}
      {tone === 'up' && <><circle cx="8" cy="8" r="6.25" {...STROKE} /><path d="M5.5 8.25l1.75 1.75 3.25-3.5" {...STROKE} /></>}
      {tone === 'unknown' && <><circle cx="8" cy="8" r="6.25" {...STROKE} /><path d="M4.25 11.75l7.5-7.5" {...STROKE} /></>}
    </svg>
  )
}

/** Ikon + kata status (13/500), kata berwarna status kecuali Terputus dan Tanpa data. */
export function StatusWord({ tone, after, className }: { tone: RowTone; after?: string; className?: string }) {
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-2 whitespace-nowrap text-caption', className)}>
      <StatusGlyph tone={tone} />
      <span className={cn('font-title', tone === 'up' ? 'text-fg' : TONE_TEXT[tone])}>{TONE_LABEL[tone]}</span>
      {after && <span className="truncate tabular-nums text-muted">· {after}</span>}
    </span>
  )
}
