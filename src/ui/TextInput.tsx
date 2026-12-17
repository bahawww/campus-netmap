import { useId, type ComponentPropsWithRef, type ReactNode } from 'react'
import { cn } from './cn'
import { FOCUS, HEIGHT, type ControlSize } from './control'
import { X } from '../icons'

type Own = {
  label: string
  size: ControlSize
  value: string
  onChange: (value: string) => void
  isLabelHidden?: boolean
  description?: ReactNode
  startIcon?: ReactNode
  hasClear?: boolean
  status?: { type: 'error'; message: string }
  /** Enter ditekan (bukan saat komposisi IME). */
  onEnter?: () => void
  width?: string | number
  isRequired?: boolean
  hasAutoFocus?: boolean
  hasSpellCheck?: boolean
  /** Ganti `name` HTML; sama dengan Astryx. */
  htmlName?: string
  className?: string
}
export type TextInputProps = Own & Omit<ComponentPropsWithRef<'input'>, keyof Own | 'size' | 'children' | 'required' | 'autoFocus' | 'spellCheck' | 'name'>

export function TextInput({ label, size, value, onChange, isLabelHidden, description, startIcon, hasClear, status, onEnter, width, isRequired, hasAutoFocus, hasSpellCheck, htmlName, className, onKeyDown, type = 'text', ...rest }: TextInputProps) {
  const id = useId()
  const hintId = `${id}-hint`
  const errId = `${id}-err`
  const describedBy = [description && hintId, status && errId].filter(Boolean).join(' ') || undefined
  return (
    <div className={cn('flex min-w-0 flex-col gap-1', className)} style={width === undefined ? undefined : { width }}>
      <label htmlFor={id} className={cn('text-caption font-title text-fg', isLabelHidden && 'sr-only')}>{label}</label>
      <div className={cn(
        'flex items-center gap-2 rounded-ctl border bg-fill-tertiary px-3 text-fg focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-cta',
        status ? 'border-status-down' : 'border-transparent',
        HEIGHT[size],
      )}>
        {startIcon && <span aria-hidden="true" className="flex shrink-0 text-muted">{startIcon}</span>}
        <input
          {...rest}
          id={id}
          name={htmlName}
          type={type}
          value={value}
          required={isRequired}
          autoFocus={hasAutoFocus}
          spellCheck={hasSpellCheck}
          aria-invalid={status ? true : undefined}
          aria-describedby={describedBy}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            onKeyDown?.(e)
            if (e.key === 'Enter' && onEnter && !e.nativeEvent.isComposing) onEnter()
          }}
          className="min-w-0 flex-1 text-body text-fg outline-none placeholder:text-subtle disabled:cursor-not-allowed disabled:opacity-50"
        />
        {hasClear && value && (
          <button type="button" aria-label="Hapus isian" onClick={() => onChange('')} className={cn('flex shrink-0 cursor-pointer rounded-pill text-muted hover:text-fg', FOCUS)}>
            <X aria-hidden="true" className="size-4 shrink-0" />
          </button>
        )}
      </div>
      {description && <p id={hintId} className="text-caption text-muted">{description}</p>}
      {status && <p id={errId} role="alert" className="text-caption text-status-down">{status.message}</p>}
    </div>
  )
}
