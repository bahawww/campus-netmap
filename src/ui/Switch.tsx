import { useId } from 'react'
import { cn } from './cn'
import type { ControlSize } from './control'

export type SwitchProps = {
  label: string
  value: boolean
  onChange: (value: boolean) => void
  size?: ControlSize
  isLabelHidden?: boolean
  isDisabled?: boolean
  htmlName?: string
  /** Pengganti `xstyle` Astryx (di app dipakai untuk target 44 px; sekarang sudah bawaan di coarse). */
  className?: string
}

const TRACK: Record<ControlSize, string> = { sm: 'h-5 w-8', md: 'h-6 w-10' }
const THUMB: Record<ControlSize, string> = { sm: 'size-4', md: 'size-5' }
const THUMB_OFF: Record<ControlSize, string> = { sm: 'size-3.5', md: 'size-4.5' }
const SHIFT: Record<ControlSize, string> = { sm: 'translate-x-3', md: 'translate-x-4' }

// Astryx: jalur pil 32x20 (sm) isi 2 px, bulatan putih 16. role="switch". Target sentuh: input menutupi jalur, tinggi baris min 44.
export function Switch({ label, value, onChange, size = 'md', isLabelHidden, isDisabled, htmlName, className }: SwitchProps) {
  const id = useId()
  return (
    <div className={cn('flex items-center gap-2', isDisabled && 'opacity-50', className)}>
      <div className="relative flex shrink-0 items-center">
        <input
          id={id}
          role="switch"
          type="checkbox"
          name={htmlName}
          checked={value}
          disabled={isDisabled}
          onChange={(e) => onChange(e.target.checked)}
          className="peer absolute inset-0 coarse:-inset-y-3 m-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
        />
        <div aria-hidden="true" className={cn('flex items-center rounded-pill p-0.5 transition-colors motion-reduce:transition-none peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-cta', TRACK[size], value ? 'bg-cta' : 'bg-field-border')}>
          <div className={cn('rounded-full bg-surface transition-transform motion-reduce:transition-none', value ? THUMB[size] : cn(THUMB_OFF[size], 'm-px'), value && SHIFT[size])} />
        </div>
      </div>
      <label htmlFor={id} className={cn('flex cursor-pointer items-center gap-1 text-secondary font-title text-fg coarse:text-coarse', isLabelHidden && 'sr-only', isDisabled && 'cursor-not-allowed')}>{label}</label>
    </div>
  )
}
