import type { ReactNode } from 'react'
import { cn } from './cn'

// Pengganti Card Astryx (padding 16 = 15 + garis 1). Garis rambut dilukis inset supaya kotak 16 px persis tanpa padding pecahan.
const PAD = { 0: '', 2: 'p-2', 3: 'p-3', 4: 'p-4' } as const

export function Card({ padding, className, children }: {
  padding: keyof typeof PAD
  className?: string
  children?: ReactNode
}) {
  return <div className={cn('overflow-clip rounded-card bg-surface inset-ring inset-ring-hairline', PAD[padding], className)}>{children}</div>
}
