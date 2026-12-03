import type { ReactNode } from 'react'
import { cx } from './cx'
import { Button } from '@astryxdesign/core/Button'

// Satu EmptyState kanonis untuk halaman penuh maupun panel samping (PLAN.md §4). Tanpa garis tepi; ikon digambar garis tipis 1,5.
export function EmptyState({
  title,
  description,
  icon,
  action,
  actionLabel,
  onAction,
  align = 'start',
  compact = false,
  className,
}: {
  title: string
  description?: string
  icon?: ReactNode
  action?: ReactNode
  actionLabel?: string
  onAction?: () => void
  align?: 'start' | 'center'
  compact?: boolean
  className?: string
}) {
  const cta = action ?? (actionLabel && onAction ? <Button label={actionLabel} size="sm" onClick={onAction} /> : null)
  return (
    <div
      role="status"
      className={cx(
        'flex flex-col rounded-card bg-(--color-surface)',
        compact ? 'gap-2 p-4' : 'gap-3 p-6',
        align === 'center' ? 'items-center text-center' : 'items-start text-left',
        className,
      )}
    >
      {icon && <span aria-hidden="true" className="inline-flex text-(--color-muted) [&_svg]:[stroke-width:1.5]">{icon}</span>}
      <div className={cx('font-title text-(--color-fg)', compact ? 'text-body' : 'text-title')}>{title}</div>
      {description && <p className={cx('max-w-[56ch] text-(--color-muted)', compact ? 'text-caption' : 'text-body')}>{description}</p>}
      {cta && <div className="mt-1">{cta}</div>}
    </div>
  )
}
