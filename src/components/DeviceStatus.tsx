import * as stylex from '@stylexjs/stylex'
import { StatusDot } from '../ui'
import { cn } from '../ui/cn'
import { STATUS_LABEL } from '../labels'

export type DeviceStatusTone = 'up' | 'down' | 'warning' | 'unknown' | 'maintenance'

// Status rumah: titik 8 px + kata (Normal/Peringatan/Mati), sama dengan palet, Ringkasan, dan Pemantauan
const STATUS: Record<DeviceStatusTone, string> = STATUS_LABEL
const DOT: Record<DeviceStatusTone, 'success' | 'warning' | 'error' | 'neutral'> = { up: 'success', warning: 'warning', down: 'error', unknown: 'neutral', maintenance: 'neutral' }

export function DeviceStatus({ tone, label, className, xstyle }: { tone: DeviceStatusTone; label?: string; className?: string; xstyle?: stylex.StyleXStyles /* transisi Fase 4: hapus xstyle */ }) {
  const word = label ?? STATUS[tone]
  const sx = stylex.props(xstyle)
  return (
    <span className={cn('inline-flex shrink-0 items-center gap-2 whitespace-nowrap tabular-nums text-fg text-caption', className, sx.className)} style={sx.style}>
      <StatusDot variant={DOT[tone]} label={word} />
      <span aria-hidden="true">{word}</span>
    </span>
  )
}
