import { AlertTriangle } from '../icons'
import { Button } from '../ui'
import { cn } from '../ui/cn'

// Kartu galat dari token peran (error) dan Button untuk Coba lagi
export function ErrorState({
  title,
  description,
  retryLabel = 'Coba lagi',
  onRetry,
  className,
}: {
  title: string
  description?: string
  retryLabel?: string
  onRetry?: () => void
  className?: string
}) {
  return (
    <div
      role="alert"
      className={cn('enter text-caption flex items-start gap-3 rounded-card border border-status-danger/40 bg-status-danger-surface px-4 py-3 text-status-danger', className)}
    >
      <AlertTriangle className="relative top-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <p className="font-emphasis">{title}</p>
        {description && <p className="text-fg/85">{description}</p>}
      </div>
      {onRetry && <Button label={retryLabel} size="sm" variant="secondary" onClick={onRetry} />}
    </div>
  )
}
