import { cn } from './cn'

// Tiga tingkat ukuran (docs/design-rules.md §1, token B): sm 32 panel dan tabel, md 40 topbar dan form, lg 48 login dan aksi utama.
// Layar sentuh: sm dan md naik ke 44, lg tetap 48. Wajib eksplisit, tanpa bawaan.
export type ControlSize = 'sm' | 'md' | 'lg'
export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'destructive'

export const HEIGHT: Record<ControlSize, string> = { sm: 'h-8 coarse:h-11', md: 'h-10 coarse:h-11', lg: 'h-12' }
const SQUARE: Record<ControlSize, string> = { sm: 'w-8 coarse:w-11', md: 'w-10 coarse:w-11', lg: 'w-12' }
const TEXT: Record<ControlSize, string> = { sm: 'text-caption', md: 'text-body', lg: 'text-body' }
// Padding sisi 12/16/20; sisi yang memuat ikon dikurangi 4 (8/12/16).
const PAD_START: Record<ControlSize, readonly [plain: string, icon: string]> = { sm: ['ps-3', 'ps-2'], md: ['ps-4', 'ps-3'], lg: ['ps-5', 'ps-4'] }
const PAD_END: Record<ControlSize, readonly [plain: string, icon: string]> = { sm: ['pe-3', 'pe-2'], md: ['pe-4', 'pe-3'], lg: ['pe-5', 'pe-4'] }

// Isian tinta dan bahaya: hover 90%, tekan 75%. Netral: hover muted, tekan nav-ind.
// not-aria-disabled: tombol memuat (aria-disabled) tidak berubah warna. not-aria-pressed: ToggleButton tertekan tetap nav-ind saat hover.
const VARIANT: Record<ButtonVariant, string> = {
  primary: 'border-transparent bg-action text-on-action hover:not-aria-disabled:bg-action-hover active:not-aria-disabled:bg-action/75',
  secondary: 'border-line-strong bg-surface text-fg hover:not-aria-disabled:bg-surface-subtle active:not-aria-disabled:bg-surface-active',
  ghost: 'border-transparent bg-transparent text-fg hover:not-aria-pressed:not-aria-disabled:bg-surface-subtle active:not-aria-disabled:bg-surface-active',
  destructive: 'border-transparent bg-status-danger text-on-danger hover:not-aria-disabled:bg-status-danger/90 active:not-aria-disabled:bg-status-danger/75',
}
// Tombol ikon: ikon abu, hover jadi teks utama. primary = tinta, secondary = garis, ghost = tanpa isian.
const ICON_VARIANT: Record<ButtonVariant, string> = {
  primary: VARIANT.primary,
  secondary: 'border-line-strong bg-surface text-fg-muted hover:not-aria-disabled:bg-surface-subtle hover:not-aria-disabled:text-fg active:not-aria-disabled:bg-surface-active',
  ghost: 'border-transparent bg-transparent text-fg-muted hover:not-aria-pressed:not-aria-disabled:bg-surface-subtle hover:not-aria-disabled:text-fg active:not-aria-disabled:bg-surface-active',
  destructive: VARIANT.destructive,
}
// Nonaktif: isian muted + teks disabled; ghost tetap transparan. Tautan tidak punya :disabled, jadi lewat aria-disabled.
const DISABLED: Record<ButtonVariant, string> = {
  primary: 'disabled:bg-surface-subtle disabled:text-fg-disabled',
  secondary: 'disabled:border-transparent disabled:bg-surface-subtle disabled:text-fg-disabled',
  ghost: 'disabled:text-fg-disabled',
  destructive: 'disabled:bg-surface-subtle disabled:text-fg-disabled',
}
const DISABLED_LINK: Record<ButtonVariant, string> = {
  primary: 'aria-disabled:bg-surface-subtle aria-disabled:text-fg-disabled',
  secondary: 'aria-disabled:border-transparent aria-disabled:bg-surface-subtle aria-disabled:text-fg-disabled',
  ghost: 'aria-disabled:text-fg-disabled',
  destructive: 'aria-disabled:bg-surface-subtle aria-disabled:text-fg-disabled',
}

// Cincin fokus hanya untuk papan ketik (design-rules §7): cincin aksen 2 px dengan jarak 2 px warna latar.
export const FOCUS = 'outline-none focus-visible:ring-2 focus-visible:ring-interactive focus-visible:ring-offset-2 focus-visible:ring-offset-canvas'
const FOCUS_ERR = 'focus-visible:ring-status-danger'

export function buttonClasses(o: {
  size: ControlSize
  variant: ButtonVariant
  iconOnly?: boolean
  /** Ikon di depan label: padding kiri dikurangi 4. */
  leadIcon?: boolean
  /** Ikon di belakang label: padding kanan dikurangi 4. */
  trailIcon?: boolean
  /** Tautan nonaktif (tanpa atribut disabled): tampil seperti tombol nonaktif. */
  linkDisabled?: boolean
  className?: string
}): string {
  return cn(
    'relative inline-flex max-w-full cursor-pointer items-center justify-center gap-2 rounded-pill border font-emphasis whitespace-nowrap select-none',
    'ctl-motion disabled:cursor-not-allowed aria-disabled:cursor-default',
    FOCUS,
    o.variant === 'destructive' && FOCUS_ERR,
    HEIGHT[o.size],
    TEXT[o.size],
    o.iconOnly ? SQUARE[o.size] : cn(PAD_START[o.size][o.leadIcon ? 1 : 0], PAD_END[o.size][o.trailIcon ? 1 : 0]),
    (o.iconOnly ? ICON_VARIANT : VARIANT)[o.variant],
    DISABLED[o.variant],
    o.linkDisabled && DISABLED_LINK[o.variant],
    o.className,
  )
}

/** Putaran pemuat di tengah tombol tanpa ikon (16 px, garis 2). Tombol dengan ikon depan: pemuat menggantikan ikon. */
export const SPINNER_CLASS = 'absolute inset-0 m-auto size-4 animate-spin motion-reduce:animate-none'
