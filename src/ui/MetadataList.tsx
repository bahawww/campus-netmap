import type { ReactNode } from 'react'
import { cn } from './cn'

// Pengganti MetadataList Astryx: <dl> dua kolom (label | nilai). `label.width` = lebar kolom label (satu-satunya pemakaian: 9rem).
export function MetadataList({ label, className, children }: {
  label?: { position?: 'start'; width?: string }
  className?: string
  children?: ReactNode
}) {
  return (
    <dl
      className={cn('grid items-baseline gap-x-4 gap-y-2', className)}
      style={{ gridTemplateColumns: `${label?.width ?? 'auto'} minmax(0, 1fr)` }}
    >
      {children}
    </dl>
  )
}

export function MetadataListItem({ label, children }: { label: ReactNode; children?: ReactNode }) {
  return (
    <>
      <dt className="flex min-h-6 items-center gap-2 font-tab type-body text-muted">{label}</dt>
      <dd className="min-h-6 type-body text-fg">{children}</dd>
    </>
  )
}
