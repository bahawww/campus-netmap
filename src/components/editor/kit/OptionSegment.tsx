import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import type { Icon } from '../../../icons'
import * as stylex from '@stylexjs/stylex'
import { k } from './base'

export interface OptionSegmentItem { value: string; label: string; icon?: Icon; kbd?: string }
export interface OptionSegmentProps {
  label: string
  value: string
  onChange: (v: string) => void
  options: OptionSegmentItem[]
  size?: 'sm' | 'md'
  /** strip sentuh: ukuran md, tinggi ≥44 px, tanpa label pintasan */
  mobile?: boolean
}

// Lebar mengikuti isi (layout hug): label tidak dipotong. kbd ditempel ke teks label karena Astryx hanya menerima label string.
export function OptionSegment({ label, value, onChange, options, size = 'md', mobile = false }: OptionSegmentProps) {
  return (
    <SegmentedControl label={label} value={value} onChange={onChange} size={mobile ? 'md' : size} layout="hug" xstyle={[s.nowrap, mobile ? s.mobile : s.full]}>
      {options.map(({ value: v, label: l, icon: Ic, kbd }) => (
        <SegmentedControlItem key={v} value={v} label={kbd && !mobile ? `${l} ${kbd}` : l} icon={Ic && <Ic {...stylex.props(k.i16)} aria-hidden />} />
      ))}
    </SegmentedControl>
  )
}

const s = stylex.create({
  nowrap: { whiteSpace: 'nowrap' },
  mobile: { minHeight: '2.75rem', width: 'max-content', maxWidth: 'none' },
  full: { maxWidth: '100%' },
})
