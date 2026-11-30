import { AlertTriangle, CheckCircle2, HelpCircle, Wrench, XCircle } from 'lucide-react'
import { cx } from './cx'

export type DeviceStatusTone = 'up' | 'down' | 'warning' | 'unknown' | 'maintenance'

// Label status bahasa Indonesia (PLAN.md §4, §10 Q5)
const LABELS: Record<DeviceStatusTone, string> = {
  up: 'Normal',
  down: 'Mati',
  warning: 'Peringatan',
  unknown: 'Tak diketahui',
  maintenance: 'Pemeliharaan',
}

// Semua status memakai pil tint (permukaan status + teks status), termasuk down (showcase Opsi 0, papan baris "0 · Apple dipoles").
const TONE_CLS: Record<DeviceStatusTone, string> = {
  up: 'bg-(--color-surface-success) text-(--color-success)',
  down: 'bg-(--color-surface-error) text-(--color-error)',
  warning: 'bg-(--color-surface-warning) text-(--color-warning)',
  unknown: 'bg-(--color-surface-2) text-(--color-muted)',
  maintenance: 'bg-(--color-surface-2) text-(--color-muted)',
}

const ICONS = {
  up: CheckCircle2,
  down: XCircle,
  warning: AlertTriangle,
  unknown: HelpCircle,
  maintenance: Wrench,
} as const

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
  const Icon = ICONS[status]
  return (
    <span
      className={cx(
        'inline-flex shrink-0 items-center gap-1 rounded-full font-title whitespace-nowrap',
        compact ? 'px-1.5 py-0.5 text-micro' : 'px-2 py-0.5 text-caption',
        TONE_CLS[status],
        className,
      )}
    >
      <Icon className={compact ? 'size-3 shrink-0' : 'size-3.5 shrink-0'} aria-hidden="true" />
      <span>{label ?? LABELS[status]}</span>
    </span>
  )
}
