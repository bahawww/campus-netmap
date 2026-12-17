import type { ReactNode } from 'react'
import { cn } from './cn'

// Pengganti Heading Astryx. Ukuran eksplisit (`size`) menggantikan xstyle t.page / t.detail di PageHeader.
const SIZE = { page: 'text-page', detail: 'type-heading-detail' } as const

export function Heading({ level, size, className, children }: {
  level: 1 | 2
  size: keyof typeof SIZE
  className?: string
  children?: ReactNode
}) {
  const H = level === 1 ? 'h1' : 'h2'
  return <H className={cn('m-0 font-title text-fg', SIZE[size], className)}>{children}</H>
}
