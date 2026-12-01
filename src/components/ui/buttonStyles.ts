import { cx } from './cx'

export type ButtonVariant = 'primary' | 'cta' | 'secondary' | 'ghost' | 'danger' | 'danger-solid'
export type ButtonSize = 'sm' | 'md' | 'lg'
export type IconButtonVariant = 'secondary' | 'ghost' | 'map'

// Tombol teks & peta memakai rounded-ctl (konsentris di dalam kartu); tombol ikon bulat tetap rounded-full.
const BASE =
  'inline-flex cursor-pointer items-center justify-center gap-2 rounded-ctl border font-title whitespace-nowrap select-none transition-[background-color,border-color,color,opacity,transform] duration-(--motion-dur-fast) ease-(--motion-ease-out) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2 disabled:cursor-default disabled:opacity-50 pointer-coarse:min-h-11'

const VARIANT: Record<ButtonVariant, string> = {
  primary: 'border-(--color-accent-fill) bg-(--color-accent-fill) text-(--color-on-fill) enabled:hover:opacity-90',
  // Aksi terpenting: maksimal satu per tampilan. Padat, tanpa glow/blur.
  cta: 'cta-solid',
  secondary: 'border-(--color-border-strong) bg-(--color-bg) text-(--color-fg) enabled:hover:bg-(--color-surface)',
  ghost: 'border-transparent bg-transparent text-(--color-muted) enabled:hover:bg-(--color-surface-2) enabled:hover:text-(--color-fg)',
  danger: 'border-(--color-error)/45 bg-(--color-bg) text-(--color-error) enabled:hover:bg-(--color-surface-error) enabled:hover:border-(--color-error)',
  'danger-solid': 'border-(--color-error-fill) bg-(--color-error-fill) text-(--color-on-fill) enabled:hover:opacity-90',
}

const PRESSED = 'border-(--color-accent) bg-(--color-surface-accent) text-(--color-accent)'

const SIZE: Record<ButtonSize, string> = {
  sm: 'h-7 px-2 text-caption',
  md: 'h-8 px-3 text-body',
  lg: 'h-10 px-4 text-body',
}

export function buttonCls({
  variant = 'secondary',
  size = 'md',
  pressed = false,
}: {
  variant?: ButtonVariant
  size?: ButtonSize
  pressed?: boolean
} = {}) {
  const pressScale = size !== 'sm' && !pressed && variant !== 'ghost' ? 'active:scale-[0.98]' : ''
  return cx(BASE, pressed ? PRESSED : VARIANT[variant], pressScale, SIZE[size])
}

const ICON_VARIANT: Record<IconButtonVariant, string> = {
  secondary: 'border-(--color-border) bg-(--color-bg) text-(--color-fg) enabled:hover:bg-(--color-surface)',
  ghost: 'border-transparent bg-transparent text-(--color-muted) enabled:hover:bg-(--color-surface-2) enabled:hover:text-(--color-fg)',
  map: 'glass text-(--color-fg) enabled:hover:bg-(--color-surface) active:scale-[0.97]',
}

const ICON_SIZE: Record<ButtonSize, string> = {
  sm: 'size-7',
  md: 'size-8',
  lg: 'size-10',
}

export function iconButtonCls({
  variant = 'secondary',
  size = 'md',
  pressed = false,
}: {
  variant?: IconButtonVariant
  size?: ButtonSize
  pressed?: boolean
} = {}) {
  return cx(
    'inline-flex shrink-0 cursor-pointer items-center justify-center border transition-[background-color,border-color,color,transform] duration-(--motion-dur-fast) ease-(--motion-ease-out) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2 disabled:cursor-default disabled:opacity-50 pointer-coarse:size-11',
    variant === 'map' ? 'rounded-ctl' : 'rounded-full',
    pressed ? PRESSED : ICON_VARIANT[variant],
    ICON_SIZE[size],
  )
}
