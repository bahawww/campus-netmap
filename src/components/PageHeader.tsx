import type { ReactNode } from 'react'
import { Heading } from '../ui'
import { cn } from '../ui/cn'

// Kepala halaman (sistem desain 05, .ph/.psub): judul text-page 32/40 (28/36 di bawah lg), meta 14/20 abu 4 px di bawahnya (di bawah lg
// 13/20 rapat di bawah judul), aksi rata bawah di kanan.
// Di bawah sm aksi turun ke baris sendiri dengan lebar sama. Ukuran judul tidak ikut level semantik: h1/h2 hanya struktur,
// size='detail' = judul panel detail. Halaman utama tanpa breadcrumb di atas judul; remah halaman detail ada di topbar Shell.
export function PageHeader({
  title,
  badge,
  subtitle,
  actions,
  className,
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
  as?: 'h1' | 'h2' // panel terbelah: h1 dipegang daftar, judul detail jadi h2
  density?: 'compact' // pita di atas panel terbelah (SplitPane band): skala judul sama, jarak rapat
  stack?: boolean // sub-menu Pemantauan|Laporan: bentuk atas sama di kedua halaman (aksi selebar penuh di bawah judul, subjudul 2 baris tercadangkan) supaya SubSwitch tidak melompat
  size?: 'page' | 'detail' // detail: judul panel detail di halaman terbelah (nama perangkat, alarm, pengguna)
}) {
  const compact = density === 'compact'
  const heading = <Heading level={as === 'h2' ? 2 : 1} size={size} className="min-w-0 wrap-break-word">{title}</Heading>
  return (
    <header className={cn('flex flex-wrap justify-between', compact ? 'items-center gap-x-8 gap-y-2' : 'items-end gap-3', stack && 'max-sm:gap-y-2', className)}>
      {/* Blok judul mengisi sisa baris (basis 16rem): subjudul panjang membungkus di bawah judul, aksi tetap di kanan sampai wadah terlalu sempit */}
      <div className={cn('flex min-w-0 grow shrink basis-64 flex-col gap-0', !compact && 'max-sm:basis-0 max-sm:min-w-40')}>
        {badge ? (
          <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
            {heading}
            {badge}
          </div>
        ) : heading}
        {subtitle && <div className={cn('text-secondary text-muted wrap-break-word max-lg:text-caption', !compact && 'mt-1 max-lg:mt-0', stack && 'max-lg:min-h-10')}>{subtitle}</div>}
      </div>
      {/* Di bawah sm aksi turun ke baris sendiri selebar penuh dan anaknya sama lebar (D8: kontrol segmen selebar penuh) */}
      {actions && <div className="flex flex-wrap items-center gap-2 nm-fill-kids max-sm:basis-full">{actions}</div>}
    </header>
  )
}
