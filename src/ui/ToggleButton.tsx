import type { ComponentPropsWithRef, ReactElement, ReactNode } from 'react'
import { cn } from './cn'
import { buttonClasses, type ControlSize } from './control'
import { Spinner } from './Button'
import { Tooltip } from './Tooltip'

type Own = {
  label: string
  size: ControlSize
  isPressed: boolean
  onPressedChange: (pressed: boolean) => void
  icon?: ReactNode
  isDisabled?: boolean
  isLoading?: boolean
  isIconOnly?: boolean
  tooltip?: string
  className?: string
}
export type ToggleButtonProps = Own & Omit<ComponentPropsWithRef<'button'>, keyof Own | 'children' | 'disabled' | 'onClick'>

export function ToggleButton({ label, size, isPressed, onPressedChange, icon, isDisabled, isLoading, isIconOnly, tooltip, className, ...rest }: ToggleButtonProps) {
  // Bentuk: tombol ghost; tertekan = isian nav-ind + teks utama (token B: netral aktif = nav-ind).
  // Salinan tebal tak terlihat menjaga lebar tetap saat berganti. Memuat: pemuat menimpa tengah, isi tak terlihat.
  const hide = isLoading && 'invisible'
  const el = (
    <button
      type="button"
      {...rest}
      aria-pressed={isPressed}
      aria-label={isIconOnly ? label : undefined}
      aria-busy={isLoading || undefined}
      aria-disabled={isLoading || undefined}
      disabled={!!isDisabled}
      onClick={isLoading ? undefined : () => onPressedChange(!isPressed)}
      className={buttonClasses({ size, variant: 'ghost', iconOnly: isIconOnly, leadIcon: !!icon, className: cn('aria-pressed:bg-surface-active aria-pressed:font-emphasis aria-pressed:text-fg', className) })}
    >
      {isLoading && <Spinner />}
      {icon && <span className={cn('inline-flex shrink-0 items-center justify-center', isIconOnly && size !== 'sm' ? 'size-5' : 'size-4', hide)}>{icon}</span>}
      {!isIconOnly && (
        <span className={cn('inline-grid min-w-0', hide)}>
          <span className="col-start-1 row-start-1 truncate">{label}</span>
          <span aria-hidden="true" className="col-start-1 row-start-1 h-0 overflow-hidden font-emphasis">{label}</span>
        </span>
      )}
    </button>
  )
  const tip = tooltip ?? (isIconOnly ? label : undefined)
  return tip ? <Tooltip text={tip}>{el as ReactElement}</Tooltip> : el
}
