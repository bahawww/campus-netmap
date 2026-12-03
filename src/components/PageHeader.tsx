import type { ReactNode } from 'react'
import { Heading } from '@astryxdesign/core/Heading'
import { Text } from '@astryxdesign/core/Text'
import { cx } from '../ui'

// Header halaman kanonis: judul, subjudul satu baris, aksi rata kanan. Breadcrumb tetap di Shell (topbar).
export function PageHeader({
  title,
  badge,
  subtitle,
  actions,
  className,
  as = 'h1',
}: {
  title: ReactNode
  badge?: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  className?: string
  as?: 'h1' | 'h2' // panel terbelah: h1 dipegang daftar, judul detail jadi h2
}) {
  const heading = <Heading level={as === 'h2' ? 2 : 1} weight="semibold" className="min-w-0 break-words">{title}</Heading>
  return (
    <header className={cx('flex flex-wrap items-end justify-between gap-3', className)}>
      <div className="flex min-w-0 flex-col gap-1">
        {badge ? (
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            {heading}
            {badge}
          </div>
        ) : heading}
        {subtitle && <Text as="div" type="supporting" color="secondary">{subtitle}</Text>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </header>
  )
}
