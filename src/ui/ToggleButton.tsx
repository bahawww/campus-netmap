import type { ComponentPropsWithRef, ReactElement, ReactNode } from 'react'
import { cn } from './cn'
import { buttonClasses, type ControlSize } from './control'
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
  // Mati = secondary; tertekan = isi aksen lembut + teks aksen (aksen hanya untuk keadaan terpilih, design-rules §4).
  const el = (
    <button
      type="button"
      {...rest}
      aria-pressed={isPressed}
      aria-label={isIconOnly ? label : undefined}
      aria-busy={isLoading || undefined}
      disabled={!!isDisabled || !!isLoading}
      onClick={() => onPressedChange(!isPressed)}
      className={cn(buttonClasses({ size, variant: 'secondary', iconOnly: isIconOnly, className }), isPressed && 'bg-surface-accent text-cta')}
    >
      {icon}
      {!isIconOnly && <span>{label}</span>}
    </button>
  )
  const tip = tooltip ?? (isIconOnly ? label : undefined)
  return tip ? <Tooltip text={tip}>{el as ReactElement}</Tooltip> : el
}
