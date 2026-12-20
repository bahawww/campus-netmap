import type { ReactNode } from 'react'
import { cn } from './cn'

// Judul pakai <p>, bukan heading: satu h1 per halaman dan hierarki heading milik halaman (bukan h3).
// Token B (layout.html §kosong): normal tinggi min 280, padding 48/32 (HP 32/16), ikon dalam lingkaran 48 abu,
// judul 16/24 medium, deskripsi 13/20 lebar maks 280, satu aksi berjarak 16. Ringkas: padding 16, judul 14/20, deskripsi 12/16.
export function EmptyState({ icon, title, description, isCompact, actions, className }: {
  icon?: ReactNode
  title: ReactNode
  description?: ReactNode
  isCompact?: boolean
  actions?: ReactNode
  className?: string
}) {
  return (
    <div className={cn('flex flex-col items-center justify-center text-center', isCompact ? 'gap-2 p-4' : 'min-h-70 px-8 py-12 phone:px-4 phone:py-8', className)}>
      {icon && (isCompact
        ? <div className="text-fg-subtle">{icon}</div>
        : <div aria-hidden="true" className="mb-4 flex size-12 items-center justify-center rounded-full bg-surface-subtle text-fg-muted">{icon}</div>)}
      <div className="flex w-full flex-col items-center gap-1">
        <p className={cn('font-emphasis text-fg', isCompact ? 'text-body' : 'text-body')}>{title}</p>
        {description && <p className={cn('text-fg-muted', isCompact ? 'max-w-90 text-caption' : 'max-w-70 text-caption')}>{description}</p>}
      </div>
      {actions && <div className={cn('flex flex-wrap items-center justify-center gap-2', isCompact ? 'mt-1' : 'mt-4')}>{actions}</div>}
    </div>
  )
}
