import { useId, type ReactNode } from 'react'
import * as RS from '@radix-ui/react-select'
import { cn } from './cn'
import { FOCUS, HEIGHT, type ControlSize } from './control'
import { Check, ChevronDown } from '../icons'

export type SelectorOption = { value: string; label: string; isDisabled?: boolean }

// Radix menolak Item value="" (itu "kosongkan pilihan"), sedangkan app memakai '' sebagai opsi sah ("Bawaan").
const EMPTY = '\u0000empty'
const enc = (v: string) => (v === '' ? EMPTY : v)
const dec = (v: string) => (v === EMPTY ? '' : v)

export function Selector({ label, size, variant = 'input', value, onChange, options, placeholder, isLabelHidden, width, renderValue, status, isRequired, isDisabled, className }: {
  label: string
  size: ControlSize
  /** input = isian berisi; ghost = tanpa isi sampai disorot (bilah atas). */
  variant?: 'input' | 'ghost'
  /** undefined = belum memilih (tampilkan placeholder). */
  value: string | undefined
  onChange: (value: string) => void
  options: SelectorOption[]
  placeholder?: string
  isLabelHidden?: boolean
  width?: string | number
  /** Ganti teks nilai terpilih di pemicu. */
  renderValue?: () => ReactNode
  status?: { type: 'error'; message: string }
  isRequired?: boolean
  isDisabled?: boolean
  className?: string
}) {
  const id = useId()
  const errId = `${id}-err`
  return (
    <div className={cn('flex min-w-0 flex-col gap-1', className)} style={width === undefined ? undefined : { width }}>
      <label id={`${id}-label`} className={cn('text-caption font-title text-fg', isLabelHidden && 'sr-only')}>{label}</label>
      <RS.Root value={value === undefined ? '' : enc(value)} onValueChange={(v) => onChange(dec(v))} required={isRequired} disabled={isDisabled}>
        <RS.Trigger
          aria-labelledby={`${id}-label`}
          aria-invalid={status ? true : undefined}
          aria-describedby={status ? errId : undefined}
          className={cn(
            'flex w-full cursor-pointer items-center justify-between gap-2 rounded-pill border px-3 text-body text-fg disabled:cursor-not-allowed disabled:opacity-50',
            'data-placeholder:text-subtle',
            variant === 'input' ? 'bg-fill-tertiary' : 'enabled:hover:bg-fill-tertiary',
            status ? 'border-status-down' : 'border-transparent',
            HEIGHT[size],
            FOCUS,
          )}
        >
          <span className="min-w-0 flex-1 truncate text-left">
            <RS.Value placeholder={placeholder}>{renderValue?.()}</RS.Value>
          </span>
          <RS.Icon><ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted" /></RS.Icon>
        </RS.Trigger>
        <RS.Portal>
          <RS.Content position="popper" sideOffset={4} className="z-40 max-h-72 overflow-hidden rounded-tile border border-hairline bg-surface p-1 text-fg">
            <RS.Viewport>
              {options.map((o) => (
                <RS.Item
                  key={o.value}
                  value={enc(o.value)}
                  disabled={o.isDisabled}
                  className={cn(
                    'flex cursor-pointer items-center justify-between gap-2 rounded-ctl px-3 text-body select-none data-disabled:cursor-not-allowed data-disabled:opacity-50',
                    'data-highlighted:bg-fill-tertiary data-highlighted:outline-none',
                    HEIGHT[size],
                  )}
                >
                  <RS.ItemText>{o.label}</RS.ItemText>
                  <RS.ItemIndicator><Check aria-hidden="true" className="size-4 shrink-0 text-cta" /></RS.ItemIndicator>
                </RS.Item>
              ))}
            </RS.Viewport>
          </RS.Content>
        </RS.Portal>
      </RS.Root>
      {status && <p id={errId} role="alert" className="text-caption text-status-down">{status.message}</p>}
    </div>
  )
}
