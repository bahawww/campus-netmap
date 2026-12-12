import { StatusIcon } from './StatusIcon'

export type DeviceStatusTone = 'up' | 'down' | 'warning' | 'unknown' | 'maintenance'

// Label status bahasa Indonesia; ikon bentuk (Ikon H) + teks, tanpa pil berwarna penuh
const STATUS: Record<DeviceStatusTone, string> = {
  up: 'Normal',
  down: 'Mati',
  warning: 'Peringatan',
  unknown: 'Tak diketahui',
  maintenance: 'Pemeliharaan',
}

export function DeviceStatus({ tone, label, className }: { tone: DeviceStatusTone; label?: string; className?: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap text-caption tabular-nums text-(--color-fg) ${className ?? ''}`}>
      <StatusIcon tone={tone} />
      {label ?? STATUS[tone]}
    </span>
  )
}
