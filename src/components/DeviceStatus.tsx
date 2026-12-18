import { StatusDot } from '../ui'
import { cn } from '../ui/cn'
import { STATUS_LABEL } from '../labels'

export type DeviceStatusTone = 'up' | 'down' | 'warning' | 'unknown' | 'maintenance'

// Status rumah: titik 8 px + kata (Normal/Peringatan/Mati), sama dengan palet, Ringkasan, dan Pemantauan
const STATUS: Record<DeviceStatusTone, string> = STATUS_LABEL
const DOT: Record<DeviceStatusTone, 'success' | 'warning' | 'error' | 'neutral'> = { up: 'success', warning: 'warning', down: 'error', unknown: 'neutral', maintenance: 'neutral' }

export function DeviceStatus({ tone, label, className }: { tone: DeviceStatusTone; label?: string; className?: string }) {
  const word = label ?? STATUS[tone]
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-2 whitespace-nowrap tabular-nums text-fg text-caption', className)}>
      <StatusDot variant={DOT[tone]} label={word} />
      <span aria-hidden="true">{word}</span>
    </span>
  )
}
