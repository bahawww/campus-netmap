// StatusLabel (redesign 2026-12): titik 8 px + teks. Bentuk titik berbeda per status supaya status terbaca tanpa warna
// (mode abu-abu, buta warna): Normal bulat, Peringatan belah ketupat, Mati kotak, Tidak diketahui cincin, Pemeliharaan cincin putus.
import { statusLabel } from '../labels'
import { cx } from '../ui'

export type StatusKind = 'up' | 'warning' | 'down' | 'unknown' | 'maintenance'

const DOT: Record<StatusKind, string> = {
  up: 'rounded-full bg-(--color-status-normal)',
  warning: 'rotate-45 scale-[0.85] rounded-none bg-(--color-status-warning)',
  down: 'rounded-none bg-(--color-status-down)',
  unknown: 'rounded-full border-2 border-(--color-status-unknown)',
  maintenance: 'rounded-full border-2 border-dashed border-(--color-sig-maint)',
}
const TEXT: Record<StatusKind, string> = {
  up: 'text-(--color-success)',
  warning: 'text-(--color-warning)',
  down: 'text-(--color-error)',
  unknown: 'text-(--color-muted)',
  maintenance: 'text-(--color-muted)',
}

/** Normalisasi status mentah (live.ts, metrik, ping) ke lima jenis tampilan. */
export function statusKind(raw: string | null | undefined): StatusKind {
  switch (raw) {
    case 'up': case 'online': case 'normal': return 'up'
    case 'warning': case 'anomaly': case 'latency': return 'warning'
    case 'down': case 'offline': return 'down'
    case 'maintenance': return 'maintenance'
    default: return 'unknown'
  }
}

export function StatusDotShape({ status, className }: { status: StatusKind; className?: string }) {
  return <span aria-hidden="true" data-status={status} className={cx('inline-block size-2 shrink-0', DOT[status], className)} />
}

/** Titik + teks. label bawaan dari labels.ts (Normal, Peringatan, Mati, Tidak diketahui, Pemeliharaan). */
export function StatusLabel({ status, label, className, quiet = false }: { status: StatusKind; label?: string; className?: string; quiet?: boolean }) {
  const text = label ?? statusLabel(status)
  return (
    <span className={cx('inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-caption font-title', quiet ? 'text-(--color-fg)' : TEXT[status], className)}>
      <StatusDotShape status={status} />
      {text}
    </span>
  )
}
