import type { ReactNode } from 'react'
import { cn } from './cn'

export type BadgeVariant = 'neutral' | 'info' | 'success' | 'warning' | 'error'

// Isian penuh seperti Astryx (bukan tint): netral abu, lainnya warna status dengan teks on-pill.
const TONE: Record<BadgeVariant, string> = {
  neutral: 'bg-pill-neutral text-on-pill-neutral',
  info: 'bg-pill-info text-on-pill',
  success: 'bg-pill-success text-on-pill',
  warning: 'bg-pill-warning text-on-pill',
  error: 'bg-pill-error text-on-pill',
}

export function Badge({ label, variant = 'neutral', icon, className }: { label: string; variant?: BadgeVariant; icon?: ReactNode; className?: string }) {
  return (
    <span title={label} className={cn('inline-flex h-5 min-h-5 items-center justify-center gap-1 rounded-pill px-2 text-hint max-lg:coarse:text-secondary font-ctl whitespace-nowrap', TONE[variant], className)}>
      {icon && <span className="inline-flex size-4 shrink-0 items-center justify-center">{icon}</span>}
      <span className="overflow-hidden" dir="ltr">{label}</span>
    </span>
  )
}
