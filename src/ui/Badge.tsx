import type { ReactNode } from 'react'
import { cn } from './cn'

export type BadgeVariant = 'neutral' | 'info' | 'success' | 'warning' | 'error'

const TONE: Record<BadgeVariant, string> = {
  neutral: 'bg-badge-neutral-bg text-badge-neutral-fg',
  info: 'bg-surface-accent text-cta',
  success: 'bg-surface-success text-status-normal',
  warning: 'bg-surface-warning text-status-warning',
  error: 'bg-surface-error text-status-down',
}

export function Badge({ label, variant = 'neutral', icon, className }: { label: string; variant?: BadgeVariant; icon?: ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex h-5 shrink-0 items-center gap-1 rounded-pill px-2 text-micro font-title whitespace-nowrap', TONE[variant], className)}>
      {icon}
      {label}
    </span>
  )
}
