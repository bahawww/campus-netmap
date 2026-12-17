import type { ReactNode } from 'react'
import { cn } from './cn'

// Astryx FormLayout (vertikal): kolom flex jarak 16 antar Field.
export function FormLayout({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('flex flex-col gap-4', className)}>{children}</div>
}
