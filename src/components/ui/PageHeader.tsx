import type { ReactNode } from 'react'
import { cx } from './cx'

// Header halaman kanonis: judul, subjudul satu baris, aksi rata kanan. Breadcrumb tetap di Shell (topbar).
export function PageHeader({
  title,
  badge,
  subtitle,
  actions,
  className,
  as: Heading = 'h1',
}: {
  title: ReactNode
  badge?: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  className?: string
  as?: 'h1' | 'h2' // panel terbelah: h1 dipegang daftar, judul detail jadi h2
}) {
  return (
    <header className={cx('flex flex-wrap items-end justify-between gap-3', className)}>
      <div className="flex min-w-0 flex-col gap-1">
        {badge ? (
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            <Heading className="min-w-0 text-page font-title break-words text-(--color-fg)">{title}</Heading>
            {badge}
          </div>
        ) : (
          <Heading className="text-page font-title text-(--color-fg)">{title}</Heading>
        )}
        {subtitle && <div className="text-body text-(--color-muted)">{subtitle}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}
