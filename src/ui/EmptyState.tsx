import type { ReactNode } from 'react'
import { cn } from './cn'

// Judul pakai <p>, bukan heading: satu h1 per halaman dan hierarki heading milik halaman (Astryx memakai h3).
// Ukuran dan jarak persis Astryx 0.7.17: normal padding 32/24, jarak 16, judul 17/24; ringkas padding 16, jarak 8, judul 14/20, deskripsi 12/20.
export function EmptyState({ icon, title, description, isCompact, actions, className }: {
  icon?: ReactNode
  title: ReactNode
  description?: ReactNode
  isCompact?: boolean
  actions?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center text-center', isCompact ? 'gap-2 p-4' : 'gap-4 px-6 py-8', className)}>
      {icon && <div className="text-fg">{icon}</div>}
      <div className="flex w-full max-w-90 flex-col items-center">
        <p className={cn('font-title text-fg', isCompact ? 'type-body' : 'type-large')}>{title}</p>
        {description && <p className={cn('text-muted', isCompact ? 'type-supporting' : 'type-body')}>{description}</p>}
      </div>
      {actions && <div className="mt-1 flex flex-wrap items-center justify-center gap-2">{actions}</div>}
    </div>
  )
}
