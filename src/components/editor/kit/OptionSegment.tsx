import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import type { Icon } from '../../../icons'
import { cx } from '../../../ui'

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
    <SegmentedControl label={label} value={value} onChange={onChange} size={mobile ? 'md' : size} layout="hug" className={cx('whitespace-nowrap', mobile ? 'min-h-11 w-max max-w-none' : 'max-w-full')}>
      {options.map(({ value: v, label: l, icon: Ic, kbd }) => (
        <SegmentedControlItem key={v} value={v} label={kbd && !mobile ? `${l} ${kbd}` : l} icon={Ic && <Ic className="size-4" aria-hidden />} />
      ))}
    </SegmentedControl>
  )
}
