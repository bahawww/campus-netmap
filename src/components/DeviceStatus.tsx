import * as stylex from '@stylexjs/stylex'
import { StatusDot } from '@astryxdesign/core/StatusDot'
import { c } from '../styles/app.stylex'
import { t, withClass } from '../styles/ui'
import { STATUS_LABEL } from '../labels'

export type DeviceStatusTone = 'up' | 'down' | 'warning' | 'unknown' | 'maintenance'

// Status rumah: titik 8 px + kata (Normal/Peringatan/Mati), sama dengan palet, Ringkasan, dan Pemantauan
const STATUS: Record<DeviceStatusTone, string> = STATUS_LABEL
const DOT: Record<DeviceStatusTone, 'success' | 'warning' | 'error' | 'neutral'> = { up: 'success', warning: 'warning', down: 'error', unknown: 'neutral', maintenance: 'neutral' }

const styles = stylex.create({
  root: { display: 'inline-flex', flexShrink: 0, alignItems: 'center', gap: '0.375rem', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums', color: c.fg },
})

export function DeviceStatus({ tone, label, className, xstyle }: { tone: DeviceStatusTone; label?: string; className?: string; xstyle?: stylex.StyleXStyles }) {
  const word = label ?? STATUS[tone]
  return (
    <span {...withClass(className, stylex.props(styles.root, t.caption, xstyle))}>
      <StatusDot variant={DOT[tone]} label={word} />
      <span aria-hidden="true">{word}</span>
    </span>
  )
}
