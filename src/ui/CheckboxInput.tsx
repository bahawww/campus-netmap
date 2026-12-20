import { useId, type ReactNode } from 'react'
import { cn } from './cn'
import { Check } from '../icons'
import type { ControlSize } from './control'

export type CheckboxInputProps = {
  label: string
  value: boolean
  onChange: (value: boolean) => void
  /** Kotak selalu 16 (token B); size mengatur teks label: sm 13, md dan lg 14. */
  size?: ControlSize
  isLabelHidden?: boolean
  isDisabled?: boolean
  description?: ReactNode
  htmlName?: string
  className?: string
}

const LABEL: Record<ControlSize, string> = { sm: 'text-caption', md: 'text-body', lg: 'text-body' }

// Kotak 16 radius 4, garis field-border; tercentang = isian tinta + centang 12 on-ink. Label 14 regular, jarak 12, baris min 32.
// Klik label ikut mencentang. Nonaktif: pudar 40%. Di layar sentuh input melebar 12 ke atas/bawah (target 44).
export function CheckboxInput({ label, value, onChange, size = 'md', isLabelHidden, isDisabled, description, htmlName, className }: CheckboxInputProps) {
  const id = useId()
  const descId = `${id}-desc`
  return (
    <div className={cn('flex min-h-8 min-w-0 gap-3', description ? 'items-start py-1' : 'items-center', isDisabled && 'opacity-40', className)} data-size={size}>
      <div className="relative flex h-5 shrink-0 items-center justify-center">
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
          'flex size-4 items-center justify-center rounded-badge border text-on-action ctl-motion',
          'peer-focus-visible:ring-2 peer-focus-visible:ring-interactive peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-canvas',
          value ? 'border-action bg-action' : 'border-line-input bg-surface peer-hover:peer-enabled:border-fg-subtle',
        )}>
          {value && <Check className="size-3" stroke={2.25} />}
        </span>
      </div>
      <div className={cn('flex min-w-0 flex-col', isLabelHidden && 'sr-only')}>
        <label htmlFor={id} className={cn('flex cursor-pointer items-center gap-1 font-body text-fg', LABEL[size], isDisabled && 'cursor-not-allowed')}>{label}</label>
        {description && <span id={descId} className="text-caption text-fg-muted">{description}</span>}
      </div>
    </div>
  )
}
