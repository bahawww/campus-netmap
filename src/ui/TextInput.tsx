import { useId, type ComponentPropsWithRef, type CSSProperties, type ReactNode } from 'react'
import { cn } from './cn'
import { FIELD_SKIN, Field, StatusIcon, fieldBorder, type FieldStatus } from './formField'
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
  status?: FieldStatus
  /** Enter ditekan (bukan saat komposisi IME). */
  onEnter?: () => void
  width?: string | number
  isRequired?: boolean
  isDisabled?: boolean
  hasAutoFocus?: boolean
  hasSpellCheck?: boolean
  /** Ganti `name` HTML; sama dengan Astryx. */
  htmlName?: string
  className?: string
  /** Pengganti `controlXstyle` Astryx: kelas untuk elemen <input>. */
  controlClassName?: string
  /** Sama dengan `controlStyle` Astryx: gaya inline untuk elemen <input>. */
  controlStyle?: CSSProperties
}
export type TextInputProps = Own & Omit<ComponentPropsWithRef<'input'>, keyof Own | 'size' | 'children' | 'required' | 'autoFocus' | 'spellCheck' | 'name' | 'disabled' | 'style'>

export function TextInput({ label, size, value, onChange, isLabelHidden, description, startIcon, hasClear, status, onEnter, width, isRequired, isDisabled, hasAutoFocus, hasSpellCheck, htmlName, className, controlClassName, controlStyle, onKeyDown, type = 'text', ...rest }: TextInputProps) {
  const id = useId()
  const descId = `${id}-hint`
  const errId = `${id}-err`
  const describedBy = [description && descId, status && errId].filter(Boolean).join(' ') || undefined
  const search = type === 'search'
  return (
    <Field size={size} label={label} htmlFor={id} isLabelHidden={isLabelHidden} isRequired={isRequired} description={description} descId={descId} status={status} errId={errId} width={width} className={className}>
      <div className={cn(
        FIELD_SKIN, HEIGHT[size],
        // Kolom cari = isian tersier tanpa garis (tokens.css); garis hanya saat fokus
        search ? 'bg-fill-tertiary border-transparent focus-within:border-field-border' : cn('bg-surface', fieldBorder(!!status)),
        isDisabled && 'opacity-50',
      )}>
        {startIcon && <span aria-hidden="true" className="flex shrink-0 text-muted">{startIcon}</span>}
        <input
          {...rest}
          id={id}
          name={htmlName}
          type={type}
          value={value}
          required={isRequired}
          disabled={isDisabled}
          autoFocus={hasAutoFocus}
          spellCheck={hasSpellCheck}
          aria-invalid={status ? true : undefined}
          aria-describedby={describedBy}
          style={controlStyle}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            onKeyDown?.(e)
            if (e.key === 'Enter' && onEnter && !e.nativeEvent.isComposing) onEnter()
          }}
          className={cn('h-5 coarse:h-full min-w-0 flex-1 bg-transparent text-secondary text-fg outline-none placeholder:text-subtle disabled:cursor-not-allowed coarse:text-coarse', controlClassName)}
        />
        {hasClear && value && !isDisabled && (
          <button type="button" aria-label={`Hapus ${label}`} onClick={() => onChange('')} className={cn('flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-pill text-border-strong hover:bg-fill-tertiary', FOCUS)}>
            <X aria-hidden="true" className="size-4 shrink-0" />
          </button>
        )}
        {status && <StatusIcon />}
      </div>
    </Field>
  )
}
