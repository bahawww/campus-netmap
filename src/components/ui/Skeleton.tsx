import { cx } from '../../ui'

export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cx('animate-pulse rounded-lg bg-slate-200/80', className)} />
}

export function PanelSkeleton({ label = 'Memuat data…' }: { label?: string }) {
  return (
    <div role="status" aria-label={label} className="flex h-full flex-col gap-3 p-4">
      <Skeleton className="h-9 w-full" />
      <div className="flex gap-2">
        <Skeleton className="h-8 flex-1" />
        <Skeleton className="h-8 flex-1" />
        <Skeleton className="h-8 flex-1" />
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Skeleton className="h-14" />
        <Skeleton className="h-14" />
        <Skeleton className="h-14" />
      </div>
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-16 w-full" />
      <Skeleton className="h-16 w-full" />
      <span className="sr-only">{label}</span>
    </div>
  )
}

export function DeviceHistorySkeleton() {
  return (
    <div role="status" aria-label="Memuat riwayat perangkat" className="mt-4 space-y-2 border-t border-slate-200 pt-3">
      <div className="flex items-center justify-between">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-4 w-16" />
      </div>
      <Skeleton className="h-10 w-full" />
      <span className="sr-only">Memuat riwayat perangkat…</span>
    </div>
  )
}

export function MonitoringSkeleton() {
  return (
    <div role="status" aria-label="Memuat dashboard monitoring" className="space-y-4 p-6 pt-16">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
        <Skeleton className="h-24" />
      </div>
      <Skeleton className="h-56 w-full" />
      <Skeleton className="h-64 w-full" />
      <span className="sr-only">Memuat dashboard monitoring…</span>
    </div>
  )
}
