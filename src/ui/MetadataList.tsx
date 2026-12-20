import type { ReactNode } from 'react'
import { cn } from './cn'

// MetadataList: <dl> dua kolom (label | nilai). `label.width` = lebar kolom label (satu-satunya pemakaian: 9rem).
// Token B (layout.html §kv): teks 13/20, label sekunder, nilai utama dengan angka tabular dan nol bergaris, jarak baris 8.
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
      <dt className="flex min-h-5 items-center gap-2 text-caption text-fg-muted">{label}</dt>
      <dd className="min-h-5 text-caption text-fg tabular-nums slashed-zero">{children}</dd>
    </>
  )
}
