import { Button } from '@astryxdesign/core/Button'
import { AlertTriangle } from '../icons'
import { cx } from '../ui'

// Tidak ada padanan Astryx; kartu galat dibangun dari token peran (error) dan Button Astryx untuk Coba lagi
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
      className={cx(
        'enter flex items-start gap-3 rounded-card border border-(--color-error)/40 bg-(--color-surface-error) px-4 py-3 text-caption text-(--color-error)',
        className,
      )}
    >
      <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="font-title">{title}</p>
        {description && <p className="mt-0.5 text-(--color-fg)/85">{description}</p>}
      </div>
      {onRetry && <Button label={retryLabel} size="sm" variant="secondary" onClick={onRetry} />}
    </div>
  )
}
