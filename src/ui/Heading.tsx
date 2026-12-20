import type { ReactNode } from 'react'
import { cn } from './cn'

// Heading halaman. Ukuran eksplisit (`size`): page atau detail, dipakai PageHeader.
const SIZE = { page: 'text-heading', detail: 'text-heading' } as const

export function Heading({ level, size, className, children }: {
  level: 1 | 2
  size: keyof typeof SIZE
  className?: string
  children?: ReactNode
}) {
  const H = level === 1 ? 'h1' : 'h2'
  return <H className={cn('m-0 font-emphasis text-fg', SIZE[size], className)}>{children}</H>
}
