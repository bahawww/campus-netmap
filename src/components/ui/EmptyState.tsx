import type { ReactNode } from 'react'
import { Inbox } from 'lucide-react'
import { btn, cx } from '../../ui'

export function EmptyState({
  title,
  description,
  icon,
  actionLabel,
  onAction,
  className,
}: {
  title: string
  description?: string
  icon?: ReactNode
  actionLabel?: string
  onAction?: () => void
  className?: string
}) {
  return (
    <div className={cx('flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-6 text-center', className)}>
      <div className="mb-2 flex size-9 items-center justify-center rounded-full bg-slate-100 text-slate-500">
        {icon ?? <Inbox className="size-4" aria-hidden="true" />}
      </div>
      <p className="text-sm font-medium text-slate-800">{title}</p>
      {description && <p className="mt-1 max-w-xs text-xs text-slate-500">{description}</p>}
      {actionLabel && onAction && (
        <button type="button" className={cx(btn('default', 'sm'), 'mt-3')} onClick={onAction}>
          {actionLabel}
        </button>
      )}
    </div>
  )
}
