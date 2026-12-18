import type { ComponentType, SVGProps } from 'react'
import { cn } from './cn'

// Icon: ikon Lucide dari src/icons.ts dengan ukuran tema (xsm 12, sm 16, md 20, lg 24) dan warna teks.
// Token B: secondary = teks ketiga (abu ikon), accent = biru aksen (keadaan terpilih, tautan).
export type IconSize = 'xsm' | 'sm' | 'md' | 'lg'
const SIZE: Record<IconSize, string> = { xsm: 'size-3', sm: 'size-4', md: 'size-5', lg: 'size-6' }

export function Icon({ icon: Glyph, size, color = 'secondary', className }: {
  icon: ComponentType<SVGProps<SVGSVGElement>>
  size: IconSize
  color?: 'primary' | 'secondary' | 'accent'
  className?: string
}) {
  return <Glyph aria-hidden="true" className={cn('shrink-0', SIZE[size], color === 'primary' ? 'text-fg' : color === 'accent' ? 'text-accent' : 'text-text-tertiary', className)} />
}
