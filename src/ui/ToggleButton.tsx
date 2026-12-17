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
  // Astryx: tombol ghost; tertekan = isian pressed + teks 600. Salinan 600 tak terlihat menjaga lebar tetap saat berganti.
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
      className={cn(buttonClasses({ size, variant: 'ghost', iconOnly: isIconOnly, className }), isPressed && 'bg-pressed font-title')}
    >
      {isLoading && <Spinner />}
      {icon && <span className={cn('inline-flex size-4 shrink-0 items-center justify-center', hide)}>{icon}</span>}
      {!isIconOnly && (
        <span className={cn('inline-grid min-w-0', hide)}>
          <span className="col-start-1 row-start-1 truncate">{label}</span>
          <span aria-hidden="true" className="col-start-1 row-start-1 h-0 overflow-hidden font-title">{label}</span>
        </span>
      )}
    </button>
  )
  const tip = tooltip ?? (isIconOnly ? label : undefined)
  return tip ? <Tooltip text={tip}>{el as ReactElement}</Tooltip> : el
}
