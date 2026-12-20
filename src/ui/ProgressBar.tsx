import { cn } from './cn'

export type ProgressBarVariant = 'accent' | 'neutral' | 'warning' | 'error'

const FILL: Record<ProgressBarVariant, string> = {
  accent: 'bg-action',
  neutral: 'bg-meter-fill',
  warning: 'bg-status-warn',
  error: 'bg-meter-danger',
}

/** Batang kemajuan 0-100, tinggi 4 di jalur muted (token B). `label` jadi nama aksesibel (tak pernah tampil; semua pemakai memakai isLabelHidden). */
export function ProgressBar({ value, variant = 'accent', label, className }: { value: number; variant?: ProgressBarVariant; label: string; isLabelHidden?: boolean; className?: string }) {
  const v = Math.min(100, Math.max(0, value))
  return (
    <div role="progressbar" aria-label={label} aria-valuenow={v} aria-valuemin={0} aria-valuemax={100} className={cn('h-1 w-full overflow-hidden rounded-pill bg-surface-subtle', className)}>
      <div className={cn('size-full rounded-pill transition-transform duration-300 ease-standard motion-reduce:transition-none', FILL[variant])} style={{ transform: `translateX(${v - 100}%)` }} />
    </div>
  )
}
