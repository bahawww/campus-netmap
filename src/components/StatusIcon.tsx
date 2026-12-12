import * as stylex from '@stylexjs/stylex'
import { net } from '../styles/app.stylex'
import { Wrench } from '../icons'

// Ikon H: status dibedakan oleh bentuk (bukan hanya warna). Isi padat, tanda di dalamnya berwarna latar.
export const STATUS_TONES = { up: 'check', warning: 'triangle', down: 'octagon', unknown: 'slash', maintenance: 'wrench' } as const
export type StatusTone = keyof typeof STATUS_TONES

const s = stylex.create({
  base: { display: 'inline-block', flexShrink: 0 },
  up: { color: net.up },
  warning: { color: net.warn },
  down: { color: net.down },
  unknown: { color: net.none },
  maintenance: { color: net.none },
})

const CUT = { fill: 'none', stroke: 'var(--color-background-surface)', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' } as const

export function StatusIcon({ tone, size = 14 }: { tone: StatusTone; size?: number }) {
  const shape = STATUS_TONES[tone]
  if (shape === 'wrench') return <Wrench width={size} height={size} aria-hidden="true" data-shape="wrench" {...stylex.props(s.base, s[tone])} />
  return (
    <svg viewBox="0 0 16 16" width={size} height={size} aria-hidden="true" fill="currentColor" data-shape={shape} {...stylex.props(s.base, s[tone])}>
      {shape === 'check' && <><circle cx="8" cy="8" r="7" /><path d="M4.9 8.2l2.2 2.2 4-4.3" {...CUT} /></>}
      {shape === 'triangle' && <><path d="M7.1 2a1 1 0 0 1 1.8 0l6 11a1 1 0 0 1-.9 1.5H2a1 1 0 0 1-.9-1.5Z" /><path d="M8 6v3.2M8 11.9v.1" {...CUT} /></>}
      {shape === 'octagon' && <><path d="M5.1 1h5.8L15 5.1v5.8L10.9 15H5.1L1 10.9V5.1Z" /><path d="M8 4.6v4M8 11.3v.1" {...CUT} /></>}
      {shape === 'slash' && <><circle cx="8" cy="8" r="7" /><path d="M4.4 4.4l7.2 7.2" {...CUT} /></>}
    </svg>
  )
}
