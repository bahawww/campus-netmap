import type { ReactNode } from 'react'
import { cn } from './cn'

// Token B: tint lembut untuk status (crit/warn/ok), netral abu, ink = tinta, solid = merah padat (hanya hitungan alarm di ikon).
// Nama lama tetap sah: error = crit, warning = warn, success = ok, info = tint aksen.
export type BadgeVariant = 'neutral' | 'crit' | 'warn' | 'ok' | 'ink' | 'solid' | 'info' | 'success' | 'warning' | 'error'
export type BadgeSize = 'sm' | 'md'

const TONE: Record<BadgeVariant, string> = {
  neutral: 'bg-surface-subtle text-fg-muted',
  crit: 'bg-status-danger-surface text-status-danger',
  warn: 'bg-status-warn-surface text-status-warn',
  ok: 'bg-status-ok-surface text-status-ok',
  ink: 'bg-action text-on-action',
  solid: 'bg-status-danger text-on-danger',
  info: 'bg-surface-selected text-interactive',
  success: 'bg-status-ok-surface text-status-ok',
  warning: 'bg-status-warn-surface text-status-warn',
  error: 'bg-status-danger-surface text-status-danger',
}
// Kapsul, lebar minimal = tinggi: sm 16 (teks 11), md 20 (teks 12).
const SIZE: Record<BadgeSize, string> = { sm: 'h-4 min-w-4 px-1 text-caption', md: 'h-5 min-w-5 px-2 text-caption' }

/** Badge statis (bukan tombol). `hasRing`: cincin 2 px warna latar saat menempel di ikon. */
export function Badge({ label, variant = 'neutral', size = 'md', icon, hasRing, className }: {
  label: string
  variant?: BadgeVariant
  size?: BadgeSize
  icon?: ReactNode
  hasRing?: boolean
  className?: string
}) {
  return (
    <span title={label} className={cn('inline-flex items-center justify-center gap-1 rounded-pill font-emphasis whitespace-nowrap tabular-nums', SIZE[size], TONE[variant], hasRing && 'ring-2 ring-canvas', className)}>
      {icon && <span className={cn('inline-flex shrink-0 items-center justify-center', size === 'sm' ? 'size-3' : 'size-4')}>{icon}</span>}
      <span className="overflow-hidden" dir="ltr">{label}</span>
    </span>
  )
}
