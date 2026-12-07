import { Skeleton } from '@astryxdesign/core/Skeleton'

// Kerangka muat per layar: bentuknya meniru konten asli (grid 4px), tanpa dekorasi baru.
export function TableSkeleton({ rows = 5, cols = 4, label = 'Memuat tabel…' }: { rows?: number; cols?: number; label?: string }) {
  return (
    <div role="status" aria-label={label} className="flex flex-col gap-2">
      <Skeleton width="100%" height={32} />
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="grid gap-2" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
          {Array.from({ length: cols }, (_, c) => <Skeleton key={c} width="100%" height={36} />)}
        </div>
      ))}
      <span className="sr-only">{label}</span>
    </div>
  )
}

export function PanelSkeleton({ label = 'Memuat data…' }: { label?: string }) {
  return (
    <div role="status" aria-label={label} className="flex h-full flex-col gap-3 p-4">
      <Skeleton width="100%" height={36} />
      <div className="flex gap-2">
        <div className="flex-1"><Skeleton width="100%" height={32} /></div>
        <div className="flex-1"><Skeleton width="100%" height={32} /></div>
        <div className="flex-1"><Skeleton width="100%" height={32} /></div>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Skeleton width="100%" height={56} />
        <Skeleton width="100%" height={56} />
        <Skeleton width="100%" height={56} />
      </div>
      <Skeleton width="100%" height={64} />
      <Skeleton width="100%" height={64} />
      <Skeleton width="100%" height={64} />
      <span className="sr-only">{label}</span>
    </div>
  )
}

export function DeviceHistorySkeleton() {
  return (
    <div role="status" aria-label="Memuat riwayat perangkat" className="mt-4 space-y-2 border-t border-(--color-border) pt-3">
      <div className="flex items-center justify-between">
        <Skeleton width={112} height={16} />
        <Skeleton width={64} height={16} />
      </div>
      <Skeleton width="100%" height={40} />
      <span className="sr-only">Memuat riwayat perangkat…</span>
    </div>
  )
}

export function MonitoringSkeleton() {
  return (
    <div role="status" aria-label="Memuat dashboard monitoring" className="space-y-4 p-6 pt-16">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Skeleton width="100%" height={96} />
        <Skeleton width="100%" height={96} />
        <Skeleton width="100%" height={96} />
        <Skeleton width="100%" height={96} />
      </div>
      <Skeleton width="100%" height={224} />
      <Skeleton width="100%" height={256} />
      <span className="sr-only">Memuat dashboard monitoring…</span>
    </div>
  )
}

// Kerangka daftar kartu gedung di bawah peta Ringkasan: memesan tinggi daftar supaya baris panel di bawahnya tidak melompat saat data tiba (CLS)
export function CardListSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div aria-hidden="true" className="@container">
      <div className="grid grid-cols-1 gap-2 @md:grid-cols-2">
        {Array.from({ length: count }, (_, i) => <Skeleton key={i} width="100%" height={56} />)}
      </div>
    </div>
  )
}
