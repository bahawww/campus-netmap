import { cn } from './cn'

// disconnected = Terputus: cincin putus-putus abu tanpa isi (tidak dihitung mati).
export type StatusDotVariant = 'success' | 'error' | 'warning' | 'neutral' | 'info' | 'disconnected'

const TONE: Record<StatusDotVariant, string> = {
  success: 'bg-dot-success',
  error: 'bg-status-down',
  warning: 'bg-status-warning',
  neutral: 'bg-border-strong',
  info: 'bg-cta',
  disconnected: 'border border-dashed border-border-strong bg-transparent',
}

// Titik 8. Warna saja tidak cukup untuk pembaca layar: label jadi nama aksesibel.
export function StatusDot({ variant, label, className }: { variant: StatusDotVariant; label: string; className?: string }) {
  return <span role="img" aria-label={label} className={cn('inline-block size-2 shrink-0 rounded-full', TONE[variant], className)} />
}
