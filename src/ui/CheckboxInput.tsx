import { useId, type ReactNode } from 'react'
import { cn } from './cn'
import { Check } from '../icons'
import type { ControlSize } from './control'

export type CheckboxInputProps = {
  label: string
  value: boolean
  onChange: (value: boolean) => void
  size?: ControlSize
  isLabelHidden?: boolean
  isDisabled?: boolean
  description?: ReactNode
  htmlName?: string
  className?: string
}

// Astryx: kotak 20 px radius 8 (garis 1 px), label 14/600. Di layar sentuh input menutup seluruh baris (target 44).
export function CheckboxInput({ label, value, onChange, size = 'md', isLabelHidden, isDisabled, description, htmlName, className }: CheckboxInputProps) {
  const id = useId()
  const descId = `${id}-desc`
  return (
    <div className={cn('flex min-w-0 items-center gap-2', className)} data-size={size}>
      <div className="relative flex shrink-0 items-center justify-center">
        <input
          id={id}
          type="checkbox"
          name={htmlName}
          checked={value}
          disabled={isDisabled}
          aria-describedby={description ? descId : undefined}
          onChange={(e) => onChange(e.target.checked)}
          className="peer absolute inset-0 coarse:-inset-y-3 m-0 size-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
        />
        <span aria-hidden="true" className={cn(
          'flex items-center justify-center rounded-check border text-on-cta peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-cta',
          size === 'md' ? 'size-6' : 'size-5',
          isDisabled ? cn('opacity-50 border-hairline', value ? 'bg-cta' : 'bg-field-disabled') : value ? 'border-cta bg-cta' : 'border-field-border bg-surface',
        )}>
          {value && <Check className="size-3" strokeWidth={3} />}
        </span>
      </div>
      <div className={cn('flex flex-col', isLabelHidden && 'sr-only')}>
        <label htmlFor={id} className={cn('flex cursor-pointer items-center gap-1 text-secondary font-title coarse:text-coarse', isDisabled ? 'cursor-not-allowed text-disabled' : 'text-fg')}>{label}</label>
        {description && <span id={descId} className="text-hint text-muted coarse:text-secondary">{description}</span>}
      </div>
    </div>
  )
}
