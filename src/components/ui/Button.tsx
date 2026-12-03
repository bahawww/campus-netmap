import type { ButtonHTMLAttributes, ReactNode, Ref } from 'react'
import { Loader2 } from '../../icons'
import { cx } from '../../cx'
import { buttonCls, iconButtonCls, type ButtonSize, type ButtonVariant, type IconButtonVariant } from './buttonStyles'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  ref?: Ref<HTMLButtonElement>
  variant?: ButtonVariant
  size?: ButtonSize
  icon?: ReactNode
  iconEnd?: ReactNode
  loading?: boolean
  pressed?: boolean
}

export function Button({
  ref,
  variant = 'secondary',
  size = 'md',
  icon,
  iconEnd,
  loading = false,
  pressed,
  disabled,
  type = 'button',
  className,
  children,
  ...rest
}: ButtonProps) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      aria-pressed={pressed}
      className={cx(buttonCls({ variant, size, pressed: !!pressed }), className)}
      {...rest}
    >
      {loading ? <Loader2 aria-hidden="true" className="size-4 shrink-0 animate-spin motion-reduce:animate-none" /> : icon}
      {children}
      {iconEnd}
    </button>
  )
}

export interface IconButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children'> {
  ref?: Ref<HTMLButtonElement>
  label: string
  icon: ReactNode
  variant?: IconButtonVariant
  size?: ButtonSize
  pressed?: boolean
}

export function IconButton({
  ref,
  label,
  icon,
  variant = 'secondary',
  size = 'md',
  pressed,
  title,
  type = 'button',
  className,
  ...rest
}: IconButtonProps) {
  return (
    <button
      ref={ref}
      type={type}
      aria-label={label}
      title={title ?? label}
      aria-pressed={pressed}
      className={cx(iconButtonCls({ variant, size, pressed: !!pressed }), className)}
      {...rest}
    >
      {icon}
    </button>
  )
}
