import type { ReactNode } from 'react'
import { cn } from './cn'

// Text: teks isi. Ukuran lewat type-* (skala 14/20, naik ke 16/24 di layar sentuh < 1024 px), bukan text-body (15/22 berdasarkan lebar).
export type TextType = 'supporting' | 'body' | 'large'
const TYPE: Record<TextType, string> = { supporting: 'text-caption', body: 'text-body', large: 'text-body' }

export function Text({ type = 'body', color = 'primary', weight, hasTabularNumbers, as: As = 'span', className, children }: {
  type?: TextType
  color?: 'primary' | 'secondary'
  weight?: 'emphasis' | 'semibold'
  hasTabularNumbers?: boolean
  as?: 'span' | 'p' | 'div'
  className?: string
  children?: ReactNode
}) {
  return (
    <As className={cn(TYPE[type], color === 'secondary' ? 'text-fg-muted' : 'text-fg', (weight === 'emphasis' || weight === 'semibold') && 'font-emphasis', hasTabularNumbers && 'tabular-nums slashed-zero', className)}>
      {children}
    </As>
  )
}
