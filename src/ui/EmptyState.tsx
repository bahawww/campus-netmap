import type { ReactNode } from 'react'
import { cn } from './cn'

// Judul pakai <p>, bukan heading: satu h1 per halaman dan hierarki heading milik halaman.
export function EmptyState({ icon, title, description, isCompact, actions, className }: {
  icon?: ReactNode
  title: ReactNode
  description?: ReactNode
  isCompact?: boolean
  actions?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center gap-3 px-4 text-center', isCompact ? 'py-6' : 'py-12', className)}>
      {icon && <div className="flex text-muted">{icon}</div>}
      <div className="flex max-w-96 flex-col gap-1">
        <p className="text-title font-title text-fg">{title}</p>
        {description && <p className="text-secondary text-muted">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center justify-center gap-2">{actions}</div>}
    </div>
  )
}
