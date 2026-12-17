import { cn } from './cn'

export type StatusDotVariant = 'success' | 'error' | 'warning' | 'neutral' | 'info'

const TONE: Record<StatusDotVariant, string> = {
  success: 'bg-status-normal',
  error: 'bg-status-down',
  warning: 'bg-status-warning',
  neutral: 'bg-status-unknown',
  info: 'bg-cta',
}

// Warna saja tidak cukup untuk pembaca layar: label jadi nama aksesibel.
export function StatusDot({ variant, label, className }: { variant: StatusDotVariant; label: string; className?: string }) {
  return <span role="img" aria-label={label} className={cn('inline-block size-2 shrink-0 rounded-pill', TONE[variant], className)} />
}
