import { AlertTriangle } from 'lucide-react'
import { btn, cx } from '../../ui'

export function ErrorState({
  title,
  description,
  retryLabel,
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
      style={{
        backgroundColor: 'var(--status-down-bg)',
        borderColor: 'var(--status-down-border)',
        color: 'var(--status-down-fg)',
      }}
      className={cx('flex items-start gap-2.5 rounded-xl border px-3 py-2.5 text-xs', className)}
    >
      <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{title}</p>
        {description && <p className="mt-0.5 opacity-90">{description}</p>}
      </div>
      {retryLabel && onRetry && (
        <button type="button" className={btn('default', 'sm')} onClick={onRetry}>
          {retryLabel}
        </button>
      )}
    </div>
  )
}
