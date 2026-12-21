import { useEffect, useRef, type ComponentPropsWithRef, type ReactElement, type ReactNode } from 'react'
import { prefersReducedMotion } from '../formwork/motionTokens'
import { mergeRefs } from '../formwork/spring'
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

export function ToggleButton({ label, size, isPressed, onPressedChange, icon, isDisabled, isLoading, isIconOnly, tooltip, className, ref, ...rest }: ToggleButtonProps) {
  const elRef = useRef<HTMLButtonElement>(null)
  const prevRef = useRef(isPressed)
  const animRef = useRef<Animation | null>(null)

  useEffect(() => {
    if (prevRef.current === isPressed) return
    prevRef.current = isPressed
    const el = elRef.current
    if (!el || prefersReducedMotion() || typeof el.animate !== 'function') return
    animRef.current?.cancel()
    animRef.current = el.animate(
      { scale: ['1 1', '0.95 1.04', '1.02 0.98', '1 1'], offset: [0, 0.35, 0.72, 1] },
      { duration: 240, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
    )
    return () => { animRef.current?.cancel() }
  }, [isPressed])

  // Bentuk: tombol ghost; tertekan = isian nav-ind + teks utama (token B: netral aktif = nav-ind).
  // Salinan tebal tak terlihat menjaga lebar tetap saat berganti. Memuat: pemuat menimpa tengah, isi tak terlihat.
  const hide = isLoading && 'invisible'
  const el = (
    <button
      type="button"
      {...rest}
      ref={mergeRefs(elRef, ref)}
      aria-pressed={isPressed}
      aria-label={isIconOnly ? label : undefined}
      aria-busy={isLoading || undefined}
      aria-disabled={isLoading || undefined}
      data-loading={isLoading ? '' : undefined}
      disabled={!!isDisabled}
      onClick={isLoading ? undefined : () => onPressedChange(!isPressed)}
      className={buttonClasses({ size, variant: 'ghost', iconOnly: isIconOnly, leadIcon: !!icon, className: cn('ui-press aria-pressed:bg-surface-active aria-pressed:font-emphasis aria-pressed:text-fg', isLoading && 'ui-btn-progress overflow-hidden', className) })}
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
