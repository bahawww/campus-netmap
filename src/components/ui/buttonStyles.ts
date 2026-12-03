import { cx } from '../../cx'

export type ButtonVariant = 'primary' | 'cta' | 'secondary' | 'ghost' | 'danger' | 'danger-solid'
export type ButtonSize = 'sm' | 'md' | 'lg'
export type IconButtonVariant = 'secondary' | 'ghost' | 'map'

// Semua tombol (teks, ikon, peta) memakai rounded-ctl supaya sudutnya seragam; rounded-full hanya untuk badge/titik non-interaktif.
const BASE =
  'inline-flex cursor-pointer items-center justify-center rounded-ctl border font-title whitespace-nowrap select-none transition-[background-color,border-color,color,opacity,transform] duration-(--motion-dur-fast) ease-(--motion-ease-out) motion-reduce:transition-none enabled:active:scale-[0.98] motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2 disabled:cursor-default disabled:opacity-50 pointer-coarse:min-h-11 [&_svg]:shrink-0'

const VARIANT: Record<ButtonVariant, string> = {
  primary: 'border-(--color-accent-fill) bg-(--color-accent-fill) text-(--color-on-fill) enabled:hover:border-(--color-cta-hover) enabled:hover:bg-(--color-cta-hover) enabled:active:opacity-90',
  // Aksi terpenting: maksimal satu per tampilan. Padat, tanpa glow/blur.
  cta: 'cta-solid enabled:active:opacity-90',
  secondary: 'border-(--color-border-strong) bg-(--color-bg) text-(--color-fg) enabled:hover:border-(--color-fg)/50 enabled:hover:bg-(--color-surface) enabled:active:bg-(--color-surface-2)',
  ghost: 'border-transparent bg-transparent text-(--color-muted) enabled:hover:bg-(--color-surface-2) enabled:hover:text-(--color-fg) enabled:active:bg-(--color-surface-2)',
  danger: 'border-(--color-error)/45 bg-(--color-bg) text-(--color-error) enabled:hover:border-(--color-error) enabled:hover:bg-(--color-surface-error) enabled:active:bg-(--color-surface-error)',
  'danger-solid': 'border-(--color-error-fill) bg-(--color-error-fill) text-(--color-on-fill) enabled:hover:opacity-90 enabled:active:opacity-85',
}

const PRESSED = 'border-(--color-accent) bg-(--color-surface-accent) text-(--color-accent) enabled:hover:bg-(--color-surface-accent)/80'

const SIZE: Record<ButtonSize, string> = {
  sm: 'h-7 gap-1.5 px-2.5 text-caption [&_svg]:size-3.5',
  md: 'h-8 gap-2 px-3 text-body [&_svg]:size-4',
  lg: 'h-10 gap-2 px-4 text-body [&_svg]:size-4',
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
  return cx(BASE, pressed ? PRESSED : VARIANT[variant], SIZE[size])
}

const ICON_VARIANT: Record<IconButtonVariant, string> = {
  secondary: 'border-(--color-border-strong) bg-(--color-bg) text-(--color-fg) enabled:hover:border-(--color-fg)/50 enabled:hover:bg-(--color-surface) enabled:active:bg-(--color-surface-2)',
  ghost: 'border-transparent bg-transparent text-(--color-muted) enabled:hover:bg-(--color-surface-2) enabled:hover:text-(--color-fg) enabled:active:bg-(--color-surface-2)',
  map: 'glass text-(--color-fg) enabled:hover:bg-(--color-surface) enabled:active:bg-(--color-surface-2)',
}

const ICON_SIZE: Record<ButtonSize, string> = {
  sm: 'size-7 [&_svg]:size-3.5',
  md: 'size-8 [&_svg]:size-4',
  lg: 'size-10 [&_svg]:size-4',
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
    'inline-flex shrink-0 cursor-pointer items-center justify-center rounded-ctl border transition-[background-color,border-color,color,opacity,transform] duration-(--motion-dur-fast) ease-(--motion-ease-out) motion-reduce:transition-none enabled:active:scale-[0.98] motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2 disabled:cursor-default disabled:opacity-50 pointer-coarse:size-11 [&_svg]:shrink-0',
    pressed ? PRESSED : ICON_VARIANT[variant],
    ICON_SIZE[size],
  )
}
