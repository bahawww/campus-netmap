import { cn } from './cn'

// Dua tingkat ukuran (docs/design-rules.md §1): md 32 px halaman, sm 28 px panel; 44 px di layar sentuh. Wajib eksplisit, tanpa bawaan.
export type ControlSize = 'md' | 'sm'
export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'destructive'

export const HEIGHT: Record<ControlSize, string> = { md: 'h-8 coarse:h-11', sm: 'h-7 coarse:h-11' }
const SQUARE: Record<ControlSize, string> = { md: 'w-8 coarse:w-11', sm: 'w-7 coarse:w-11' }

// Warna diukur dari Astryx + tema netmap. Hover/tekan sama untuk semua varian (ctl-wash di globals.css).
const VARIANT: Record<ButtonVariant, string> = {
  primary: 'bg-cta text-on-cta',
  secondary: 'bg-fill-secondary-btn text-fg enabled:hover:bg-btn-hover',
  ghost: 'text-fg',
  destructive: 'bg-status-down text-on-error-muted',
}

// Cincin fokus hanya untuk papan ketik (design-rules §7). Warna cincin = warna isian tombol, tebal 2, jarak 3 (Astryx).
export const FOCUS = 'outline-none focus-visible:outline-solid focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-cta'
const FOCUS_ERR = 'focus-visible:outline-status-down'

export function buttonClasses(o: { size: ControlSize; variant: ButtonVariant; iconOnly?: boolean; className?: string }): string {
  return cn(
    'relative inline-flex items-center justify-center gap-2 rounded-pill text-secondary max-lg:coarse:text-touch font-ctl whitespace-nowrap select-none cursor-pointer',
    'ctl-motion ctl-wash max-w-full aria-disabled:cursor-default disabled:opacity-50 disabled:cursor-default',
    FOCUS,
    o.variant === 'destructive' && FOCUS_ERR,
    HEIGHT[o.size],
    o.iconOnly ? SQUARE[o.size] : 'px-3',
    VARIANT[o.variant],
    o.className,
  )
}

/** Putaran pemuat di tengah tombol (Astryx Spinner 14 px, garis 2). */
export const SPINNER_CLASS = 'absolute inset-0 m-auto size-3.5 animate-spin motion-reduce:animate-none'
