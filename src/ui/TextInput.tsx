import { useId, useState, type ComponentPropsWithRef, type CSSProperties, type ReactNode } from 'react'
import { cn } from './cn'
import { CLEAR_BTN, FIELD_INPUT, FIELD_SKIN, Field, SEARCH_STATE, describedBy, fieldSize, fieldState, sizeKey, type FieldStatus } from './formField'
import { FOCUS, type ControlSize } from './control'
import { Kbd } from './Kbd'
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
  /** type="password": tombol teks Tampilkan/Sembunyikan (kapsul 32) di dalam isian. */
  hasReveal?: boolean
  /** type="search": petunjuk pintasan (mis. "mod+k") selagi kosong; berganti Esc saat fokus. */
  shortcut?: string
  /** Ganti `name` HTML. */
  htmlName?: string
  className?: string
  /** Kelas untuk elemen <input>. */
  controlClassName?: string
  /** Gaya inline untuk elemen <input>. */
  controlStyle?: CSSProperties
}
export type TextInputProps = Own & Omit<ComponentPropsWithRef<'input'>, keyof Own | 'size' | 'children' | 'required' | 'autoFocus' | 'spellCheck' | 'name' | 'disabled' | 'style'>

// Tombol Tampilkan berjarak sama dari tepi atas dan samping: md 4, lg 8 (sm 0: tombol 32 = tinggi isian)
const REVEAL_PAD: Record<string, string> = { sm: 'pr-0', md: 'pr-1', lg: 'pr-2' }
// Kolom cari: kanan sm 4, md/lg 8 supaya Kbd 20 dan tombol hapus 24 sejajar tepi
const SEARCH_PAD: Record<string, string> = { sm: 'pr-1', md: 'pr-2', lg: 'pr-2' }

export function TextInput({ label, size, value, onChange, isLabelHidden, description, startIcon, hasClear, status, onEnter, width, isRequired, isDisabled, hasAutoFocus, hasSpellCheck, hasReveal, shortcut, htmlName, className, controlClassName, controlStyle, onKeyDown, onFocus, onBlur, type = 'text', ...rest }: TextInputProps) {
  const id = useId()
  const descId = `${id}-hint`
  const errId = `${id}-err`
  const [shown, setShown] = useState(false)
  const [focused, setFocused] = useState(false)
  const ariaDesc = describedBy(description !== undefined && descId, !!status && errId)
  const search = type === 'search'
  const reveal = type === 'password' && !!hasReveal
  const k = sizeKey(size)
  const s = fieldSize(k, { icon: !!startIcon, pr: (search && SEARCH_PAD[k]) || (reveal && REVEAL_PAD[k]) })
  return (
    <Field label={label} htmlFor={id} isLabelHidden={isLabelHidden} isRequired={isRequired} description={description} descId={descId} status={status} errId={errId} width={width} dataExpanded={search && (focused || !!value)} className={className}>
      <div className={cn(
        FIELD_SKIN, s.h, s.pad, s.text,
        search && 'ui-search-field',
        search && !isDisabled ? SEARCH_STATE : fieldState({ error: !!status, disabled: isDisabled, within: true }),
      )}>
        {startIcon && <span aria-hidden="true" className={cn('flex size-4 shrink-0 items-center justify-center text-fg-subtle', search && 'transition-transform duration-base ease-out motion-reduce:transition-none', search && focused && 'scale-105 text-fg')}>{startIcon}</span>}
        <input
          {...rest}
          id={id}
          name={htmlName}
          type={reveal && shown ? 'text' : type}
          value={value}
          required={isRequired}
          disabled={isDisabled}
          autoFocus={hasAutoFocus}
          spellCheck={hasSpellCheck}
          aria-invalid={status ? true : undefined}
          aria-describedby={ariaDesc}
          style={controlStyle}
          onChange={(e) => onChange(e.target.value)}
          onFocus={(e) => { setFocused(true); onFocus?.(e) }}
          onBlur={(e) => { setFocused(false); onBlur?.(e) }}
          onKeyDown={(e) => {
            onKeyDown?.(e)
            if (e.key === 'Enter' && onEnter && !e.nativeEvent.isComposing) onEnter()
          }}
          className={cn(FIELD_INPUT, controlClassName)}
        />
        {search && shortcut && !value && !isDisabled && <Kbd key={focused ? 'esc' : shortcut} keys={focused ? 'esc' : shortcut} className="shrink-0 ui-pop-in" />}
        {hasClear && value && !isDisabled && (
          <button type="button" aria-label={`Hapus ${label}`} onClick={() => onChange('')} className={cn(CLEAR_BTN, 'ui-pop-in', FOCUS)}>
            <X aria-hidden="true" className="size-4 shrink-0" />
          </button>
        )}
        {reveal && !isDisabled && (
          <button
            type="button"
            aria-pressed={shown}
            aria-controls={id}
            onClick={() => setShown((v) => !v)}
            className={cn('h-8 shrink-0 cursor-pointer rounded-full px-3 text-caption font-emphasis whitespace-nowrap text-fg-muted ctl-motion hover:bg-surface-hover hover:text-fg active:bg-surface-active coarse:h-11', FOCUS)}
          >
            <span className="grid text-center">
              <span className="col-start-1 row-start-1">{shown ? 'Sembunyikan' : 'Tampilkan'}</span>
              <span aria-hidden="true" className="invisible col-start-1 row-start-1">Sembunyikan</span>
            </span>
          </button>
        )}
      </div>
    </Field>
  )
}
