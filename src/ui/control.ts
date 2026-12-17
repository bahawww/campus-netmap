import { cn } from './cn'

// Dua tingkat ukuran (docs/design-rules.md §1): md 32 px halaman, sm 28 px panel; 44 px di layar sentuh. Wajib eksplisit, tanpa bawaan.
export type ControlSize = 'md' | 'sm'
export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'destructive'

export const HEIGHT: Record<ControlSize, string> = { md: 'h-8 coarse:h-11', sm: 'h-7 coarse:h-11' }
const SQUARE: Record<ControlSize, string> = { md: 'w-8 coarse:w-11', sm: 'w-7 coarse:w-11' }
const PAD: Record<ControlSize, string> = { md: 'px-4 text-body', sm: 'px-3 text-caption' }

const VARIANT: Record<ButtonVariant, string> = {
  primary: 'bg-cta text-on-cta enabled:hover:bg-cta-hover',
  secondary: 'bg-fill-secondary-btn text-fg enabled:hover:bg-fill-tertiary',
  ghost: 'text-fg enabled:hover:bg-fill-tertiary',
  destructive: 'bg-status-down text-on-cta enabled:hover:opacity-90',
}

// Cincin fokus aksen hanya untuk papan ketik (design-rules §7).
export const FOCUS = 'outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cta'

export function buttonClasses(o: { size: ControlSize; variant: ButtonVariant; iconOnly?: boolean; className?: string }): string {
  return cn(
    'inline-flex shrink-0 items-center justify-center gap-2 rounded-pill font-title whitespace-nowrap select-none cursor-pointer',
    'transition-colors motion-reduce:transition-none disabled:opacity-50 disabled:cursor-not-allowed aria-disabled:opacity-50 aria-disabled:cursor-not-allowed',
    FOCUS,
    HEIGHT[o.size],
    o.iconOnly ? SQUARE[o.size] : PAD[o.size],
    VARIANT[o.variant],
    o.className,
  )
}
