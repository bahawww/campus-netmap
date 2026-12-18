import { SegmentedControl, SegmentedControlItem } from '../../../ui'
import type { Icon } from '../../../icons'

export interface OptionSegmentItem { value: string; label: string; icon?: Icon; kbd?: string }
export interface OptionSegmentProps {
  label: string
  value: string
  onChange: (v: string) => void
  options: OptionSegmentItem[]
  size?: 'sm' | 'md'
  /** strip sentuh: tinggi ≥44 px lewat minHeight, tanpa label pintasan */
  mobile?: boolean
}

// Lebar mengikuti isi (layout hug): label tidak dipotong. kbd ditempel ke teks label karena Astryx hanya menerima label string.
export function OptionSegment({ label, value, onChange, options, size = 'sm', mobile = false }: OptionSegmentProps) {
  return (
    <SegmentedControl label={label} value={value} onChange={onChange} size={size} layout="hug" className={mobile ? 'whitespace-nowrap min-h-11 w-max max-w-none' : 'whitespace-nowrap max-w-full'}>
      {options.map(({ value: v, label: l, icon: Ic, kbd }) => (
        <SegmentedControlItem key={v} value={v} label={kbd && !mobile ? `${l} ${kbd}` : l} icon={Ic && <Ic className="w-4 h-4" aria-hidden />} />
      ))}
    </SegmentedControl>
  )
}
