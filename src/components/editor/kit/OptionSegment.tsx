import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl'
import type { Icon } from '../../../icons'

export interface OptionSegmentItem { value: string; label: string; icon?: Icon; kbd?: string }
export interface OptionSegmentProps {
  label: string
  value: string
  onChange: (v: string) => void
  options: OptionSegmentItem[]
  size?: 'sm' | 'md'
}

// Lebar mengikuti isi (layout hug): label tidak dipotong. kbd ditempel ke teks label karena Astryx hanya menerima label string.
export function OptionSegment({ label, value, onChange, options, size = 'md' }: OptionSegmentProps) {
  return (
    <SegmentedControl label={label} value={value} onChange={onChange} size={size} layout="hug" className="max-w-full whitespace-nowrap">
      {options.map(({ value: v, label: l, icon: Ic, kbd }) => (
        <SegmentedControlItem key={v} value={v} label={kbd ? `${l} ${kbd}` : l} icon={Ic && <Ic className="size-4" aria-hidden />} />
      ))}
    </SegmentedControl>
  )
}
