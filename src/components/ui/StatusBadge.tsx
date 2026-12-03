import { StatusDot } from '@astryxdesign/core/StatusDot'
import type { Tone } from '../../formwork/styles'
import { cx } from '../../cx'

export type DeviceStatusTone = 'up' | 'down' | 'warning' | 'unknown' | 'maintenance'

// Label status bahasa Indonesia (PLAN.md §4, §10 Q5)
const LABELS: Record<DeviceStatusTone, string> = {
  up: 'Normal',
  down: 'Mati',
  warning: 'Peringatan',
  unknown: 'Tak diketahui',
  maintenance: 'Pemeliharaan',
}

// Semua status memakai pil netral + titik warna + label teks (tanpa latar penuh berwarna).
const TEXT_CLS: Record<DeviceStatusTone, string> = {
  up: 'text-(--color-fg)',
  down: 'text-(--color-error)',
  warning: 'text-(--color-fg)',
  unknown: 'text-(--color-muted)',
  maintenance: 'text-(--color-muted)',
}

const DOT_TONE: Record<Exclude<DeviceStatusTone, 'maintenance'>, Tone> = {
  up: 'success',
  down: 'error',
  warning: 'warning',
  unknown: 'neutral',
}

export function StatusBadge({
  status,
  label,
  compact = false,
  className,
}: {
  status: DeviceStatusTone
  label?: string
  compact?: boolean
  className?: string
}) {
  return (
    <span
      className={cx(
        'inline-flex shrink-0 items-center gap-1.5 rounded-full bg-(--color-surface-2) font-title whitespace-nowrap tabular-nums',
        compact ? 'px-1.5 py-0.5 text-micro' : 'px-2 py-0.5 text-caption',
        TEXT_CLS[status],
        className,
      )}
    >
      {status === 'maintenance'
        ? <span aria-hidden="true" className="inline-block size-2 shrink-0 rounded-full bg-(--color-sig-maint)" />
        : <StatusDot variant={DOT_TONE[status]} label={label ?? LABELS[status]} />}
      <span>{label ?? LABELS[status]}</span>
    </span>
  )
}
