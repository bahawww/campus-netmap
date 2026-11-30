import { AlertTriangle, CheckCircle2, HelpCircle, XCircle } from 'lucide-react'
import { cx } from '../../ui'

export type DeviceStatusTone = 'up' | 'down' | 'warning' | 'unknown'

const LABELS: Record<DeviceStatusTone, string> = {
  up: 'UP',
  down: 'DOWN',
  warning: 'WARN',
  unknown: 'N/A',
}

const STYLES: Record<DeviceStatusTone, React.CSSProperties> = {
  up: { backgroundColor: 'var(--status-up-bg)', color: 'var(--status-up-fg)', borderColor: 'var(--status-up-border)' },
  down: { backgroundColor: 'var(--status-down-bg)', color: 'var(--status-down-fg)', borderColor: 'var(--status-down-border)' },
  warning: { backgroundColor: 'var(--status-warn-bg)', color: 'var(--status-warn-fg)', borderColor: 'var(--status-warn-border)' },
  unknown: { backgroundColor: 'var(--status-unknown-bg)', color: 'var(--status-unknown-fg)', borderColor: 'var(--status-unknown-border)' },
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
  const Icon = status === 'down' ? XCircle : status === 'warning' ? AlertTriangle : status === 'up' ? CheckCircle2 : HelpCircle
  return (
    <span
      style={STYLES[status]}
      className={cx(
        'inline-flex shrink-0 items-center gap-1 rounded-full border font-semibold tracking-wide',
        compact ? 'px-1.5 py-0.5 text-[11px] leading-none' : 'px-2 py-0.5 text-xs leading-tight',
        status === 'down' && 'ring-1 ring-[var(--status-down-ring)]',
        className,
      )}
    >
      <Icon className={compact ? 'size-3 shrink-0' : 'size-3.5 shrink-0'} aria-hidden="true" />
      <span>{label ?? LABELS[status]}</span>
    </span>
  )
}
