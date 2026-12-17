import type { ReactNode } from 'react'
import * as stylex from '@stylexjs/stylex' // transisi Fase 4: hapus xstyle
import { withClass } from '../styles/ui'
import { Heading } from '../ui'
import { cn } from '../ui/cn'

// Header halaman kanonis: judul 28 (24/32 di bawah lg), subjudul 14/20 sekunder (maks 2 baris di bawah lg), aksi rata kanan
// (turun ke bawah judul di layar sempit). Ukuran judul tidak ikut level semantik: h1/h2 hanya struktur, size='detail' = judul panel detail 20.
// Breadcrumb tetap di Shell (topbar).
export function PageHeader({
  title,
  badge,
  subtitle,
  actions,
  className,
  xstyle,
  as = 'h1',
  density,
  size = 'page',
  stack,
}: {
  title: ReactNode
  badge?: ReactNode
  subtitle?: ReactNode
  actions?: ReactNode
  className?: string
  xstyle?: stylex.StyleXStyles // transisi Fase 4: hapus xstyle
  as?: 'h1' | 'h2' // panel terbelah: h1 dipegang daftar, judul detail jadi h2
  density?: 'compact' // pita di atas panel terbelah (SplitPane band): skala judul sama, jarak rapat
  stack?: boolean // sub-menu Pemantauan|Laporan: bentuk atas sama di kedua halaman (aksi selebar penuh di bawah judul, subjudul 2 baris tercadangkan) supaya SubSwitch tidak melompat
  size?: 'page' | 'detail' // detail: judul panel detail di halaman terbelah (nama perangkat, alarm, pengguna)
}) {
  const compact = density === 'compact'
  const fill = compact || stack
  const heading = <Heading level={as === 'h2' ? 2 : 1} size={size} className="min-w-0 wrap-break-word">{title}</Heading>
  return (
    <header {...withClass(cn('flex flex-wrap justify-between', compact ? 'items-center gap-x-8 gap-y-2' : 'items-end gap-3', stack && 'max-sm:gap-y-2', className), stylex.props(xstyle))}>
      {/* Blok judul mengisi sisa baris (basis 16rem): subjudul panjang membungkus di bawah judul, aksi tetap di kanan sampai wadah terlalu sempit */}
      <div className={cn('flex min-w-0 grow shrink basis-64 flex-col gap-0', !compact && 'max-sm:basis-0 max-sm:min-w-40')}>
        {badge ? (
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            {heading}
            {badge}
          </div>
        ) : heading}
        {subtitle && <div className={cn('text-secondary text-muted wrap-break-word', stack && 'max-lg:min-h-10')}>{subtitle}</div>}
      </div>
      {/* Pita ringkas di bawah sm: aksi turun selebar penuh dan isinya merentang (D8: kontrol segmen selebar penuh) */}
      {actions && <div className={cn(fill && 'nm-fill-kids', 'flex flex-wrap items-center gap-2', fill && 'max-sm:basis-full')}>{actions}</div>}
    </header>
  )
}
