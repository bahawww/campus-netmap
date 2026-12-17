import * as stylex from '@stylexjs/stylex' // transisi Fase 4: hapus xstyle
import { AlertTriangle } from '../icons'
import { withClass } from '../styles/ui'
import { Button } from '../ui'
import { cn } from '../ui/cn'

// Kartu galat dari token peran (error) dan Button untuk Coba lagi
export function ErrorState({
  title,
  description,
  retryLabel = 'Coba lagi',
  onRetry,
  className,
  xstyle,
}: {
  title: string
  description?: string
  retryLabel?: string
  onRetry?: () => void
  className?: string
  xstyle?: stylex.StyleXStyles // transisi Fase 4: hapus xstyle
}) {
  return (
    <div
      role="alert"
      {...withClass(cn('enter text-caption flex items-start gap-3 rounded-card border border-error-fill/40 bg-surface-error px-4 py-3 text-error-fill', className), stylex.props(xstyle))}
    >
      <AlertTriangle className="relative top-0.5 size-4 shrink-0" aria-hidden="true" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <p className="font-title">{title}</p>
        {description && <p className="text-fg/85">{description}</p>}
      </div>
      {onRetry && <Button label={retryLabel} size="sm" variant="secondary" onClick={onRetry} />}
    </div>
  )
}
