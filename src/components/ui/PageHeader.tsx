import type { ReactNode } from 'react'
import { cx } from './cx'

// Header halaman kanonis: judul, subjudul satu baris, aksi rata kanan. Breadcrumb tetap di Shell (topbar).
export function PageHeader({
  title,
  badge,
  subtitle,
  actions,
  className,
}: {
  title: ReactNode
  badge?: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  className?: string
}) {
  return (
    <header className={cx('flex flex-wrap items-end justify-between gap-3', className)}>
      <div className="flex min-w-0 flex-col gap-1">
        {badge ? (
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="min-w-0 text-page font-title break-words text-(--color-fg)">{title}</h1>
            {badge}
          </div>
        ) : (
          <h1 className="text-page font-title text-(--color-fg)">{title}</h1>
        )}
        {subtitle && <div className="text-body text-(--color-muted)">{subtitle}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}
