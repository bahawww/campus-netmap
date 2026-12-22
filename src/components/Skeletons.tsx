import { Skeleton } from '../ui'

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

// Kerangka tabel SLA (Laporan, di dalam @container kartu): tinggi baris sama dengan isi akhirnya (daftar 80 + garis, tabel 60 + garis
// dan kepala 40), jadi kartu di bawahnya tidak bergeser saat laporan tiba.
export function SlaRowsSkeleton({ rows, head = true, label }: { rows: number; head?: boolean; label: string }) {
  return (
    <div role="status" aria-label={label}>
      {head && <div className="hidden h-10 items-center border-t border-line px-6 @4xl:flex"><Skeleton width="100%" height={16} radius={1} /></div>}
      {Array.from({ length: rows }, (_, r) => (
        <div key={r} className="box-content flex h-20 items-center border-t border-line sm:px-6 @4xl:h-15"><Skeleton width="100%" height={36} radius={1} /></div>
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
    <div role="status" aria-label="Memuat riwayat perangkat" className="mt-4 border-t border-line pt-3">
      <div className="flex items-center justify-between mb-2">
        <Skeleton width={112} height={16} />
        <Skeleton width={64} height={16} />
      </div>
      <Skeleton width="100%" height={40} className="mb-2" />
      <span className="sr-only">Memuat riwayat perangkat…</span>
    </div>
  )
}

export function MonitoringSkeleton() {
  return (
    <div role="status" aria-label="Memuat dashboard monitoring">
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Skeleton width="100%" height={96} />
        <Skeleton width="100%" height={96} />
        <Skeleton width="100%" height={96} />
        <Skeleton width="100%" height={96} />
      </div>
      <Skeleton width="100%" height={224} className="mb-4" />
      <Skeleton width="100%" height={256} className="mb-4" />
      <span className="sr-only">Memuat dashboard monitoring…</span>
    </div>
  )
}

// Kerangka grid chip gedung di bawah peta Ringkasan: kisi dan tinggi yang sama dengan chip aslinya (tanpa grid di ponsel),
// supaya baris panel di bawahnya tidak melompat saat data tiba (CLS)
export function CardListSkeleton({ count = 8 }: { count?: number }) {
  return (
    <div aria-hidden="true" className="@container max-sm:hidden">
      <div className="grid grid-cols-2 gap-2 @2xl:grid-cols-4">
        {Array.from({ length: count }, (_, i) => <Skeleton key={i} width="100%" height={40} radius={1} />)}
      </div>
    </div>
  )
}
