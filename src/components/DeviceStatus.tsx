import { StatusDot } from '@astryxdesign/core/StatusDot'

export type DeviceStatusTone = 'up' | 'down' | 'warning' | 'unknown' | 'maintenance'

// Label status bahasa Indonesia; titik + teks, tanpa pil berwarna penuh
const STATUS: Record<DeviceStatusTone, { variant: 'success' | 'warning' | 'error' | 'neutral'; label: string }> = {
  up: { variant: 'success', label: 'Normal' },
  down: { variant: 'error', label: 'Mati' },
  warning: { variant: 'warning', label: 'Peringatan' },
  unknown: { variant: 'neutral', label: 'Tak diketahui' },
  maintenance: { variant: 'neutral', label: 'Pemeliharaan' },
}

export function DeviceStatus({ tone, label, className }: { tone: DeviceStatusTone; label?: string; className?: string }) {
  const s = STATUS[tone]
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-caption tabular-nums text-(--color-fg) ${className ?? ''}`}>
      <StatusDot variant={s.variant} label={label ?? s.label} />
      {label ?? s.label}
    </span>
  )
}
