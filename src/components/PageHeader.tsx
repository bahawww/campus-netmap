import type { ReactNode } from 'react'
import { Heading } from '@astryxdesign/core/Heading'
import { Text } from '@astryxdesign/core/Text'
import { cx } from '../ui'

// Header halaman kanonis: judul, subjudul satu baris, aksi rata kanan (turun ke bawah judul di layar sempit). Breadcrumb tetap di Shell (topbar).
export function PageHeader({
  title,
  badge,
  subtitle,
  actions,
  className,
  as = 'h1',
  density,
}: {
  title: ReactNode
  badge?: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  className?: string
  as?: 'h1' | 'h2' // panel terbelah: h1 dipegang daftar, judul detail jadi h2
  density?: 'compact' // pita di atas panel terbelah (SplitPane band): skala judul sama, subjudul maks dua baris, jarak rapat
}) {
  const compact = density === 'compact'
  const heading = <Heading level={as === 'h2' ? 2 : 1} weight="semibold" className="min-w-0 break-words">{title}</Heading>
  return (
    <header className={cx('flex flex-wrap justify-between', compact ? 'items-center gap-x-4 gap-y-2' : 'items-end gap-3', className)}>
      {/* Blok judul mengisi sisa baris (basis 16rem): subjudul panjang membungkus di bawah judul, aksi tetap di kanan sampai wadah terlalu sempit */}
      <div className={cx('flex min-w-0 flex-[1_1_16rem] flex-col', compact ? 'gap-0' : 'gap-1')}>
        {badge ? (
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            {heading}
            {badge}
          </div>
        ) : heading}
        {subtitle && (compact
          ? <div className="line-clamp-2 text-body text-(--color-muted)" title={typeof subtitle === 'string' ? subtitle : undefined}>{subtitle}</div>
          : <Text as="div" type="supporting" color="secondary">{subtitle}</Text>)}
      </div>
      {/* Pita ringkas di bawah sm: aksi turun selebar penuh dan isinya merentang (D8: kontrol segmen selebar penuh) */}
      {actions && <div className={cx('flex flex-wrap items-center gap-2', compact && 'max-sm:basis-full max-sm:[&>*]:flex-1')}>{actions}</div>}
    </header>
  )
}
