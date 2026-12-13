import * as stylex from '@stylexjs/stylex'
import { c } from '../styles/app.stylex'
import { t, withClass } from '../styles/ui'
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

const styles = stylex.create({
  root: { display: 'inline-flex', flexShrink: 0, alignItems: 'center', gap: '0.375rem', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums', color: c.fg },
})

export function DeviceStatus({ tone, label, className, xstyle }: { tone: DeviceStatusTone; label?: string; className?: string; xstyle?: stylex.StyleXStyles }) {
  return (
    <span {...withClass(className, stylex.props(styles.root, t.caption, xstyle))}>
      <StatusIcon tone={tone} />
      {label ?? STATUS[tone]}
    </span>
  )
}
