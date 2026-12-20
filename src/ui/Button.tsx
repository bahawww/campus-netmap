import type { ComponentPropsWithRef, ElementType, MouseEvent, ReactElement, ReactNode } from 'react'
import { cn } from './cn'
import { buttonClasses, SPINNER_CLASS, type ButtonVariant, type ControlSize } from './control'
import { Tooltip } from './Tooltip'

/** Penanda di pojok tombol ikon: titik 8 atau angka (badge 16, 99+ di atas 99), cincin 2 px warna latar. */
export type ButtonIndicator = { type: 'dot' } | { type: 'count'; value: number }

type Own = {
  /** Teks tombol; saat `isIconOnly` jadi aria-label. */
  label: string
  variant: ButtonVariant
  size: ControlSize
  /** Ikon di kiri label. */
  icon?: ReactNode
  endContent?: ReactNode
  isDisabled?: boolean
  isLoading?: boolean
  /** Hanya ikon: label jadi aria-label dan tooltip. */
  isIconOnly?: boolean
  /** Penanda pojok, hanya untuk tombol ikon. Tidak dibacakan: sebut jumlahnya di `label`. */
  indicator?: ButtonIndicator
  /** Teks tooltip; bawaan = label saat isIconOnly. */
  tooltip?: string
  /** CSS width, mis. "100%". */
  width?: string | number
  /** Kelas tambahan pemanggil. */
  className?: string
  /** Elemen/komponen tautan (mis. RouterLink) saat `href` diberikan. */
  as?: ElementType
  href?: string
}
export type ButtonProps = Own & Omit<ComponentPropsWithRef<'button'>, keyof Own | 'children' | 'disabled'> & { target?: string; rel?: string }

/** Pemuat 16 px, garis 2. `inline`: menggantikan ikon depan; tanpa itu menimpa tengah tombol. */
export const Spinner = ({ inline }: { inline?: boolean }) => (
  <svg aria-hidden="true" viewBox="0 0 16 16" className={inline ? 'size-4 shrink-0 animate-spin motion-reduce:animate-none' : SPINNER_CLASS}>
    <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeDasharray="33 11" />
  </svg>
)

const ICON_BOX: Record<ControlSize, string> = { sm: 'size-4', md: 'size-4', lg: 'size-5' }
// Tombol ikon: ikon 16 di sm, 20 di md dan lg.
const ICON_ONLY_BOX: Record<ControlSize, string> = { sm: 'size-4', md: 'size-5', lg: 'size-5' }
// Titik penanda: pojok 4 di sm, 8 di md dan lg.
const DOT_AT: Record<ControlSize, string> = { sm: 'top-1 right-1', md: 'top-2 right-2', lg: 'top-2 right-2' }

function Indicator({ indicator, size }: { indicator: ButtonIndicator; size: ControlSize }) {
  if (indicator.type === 'dot') return <span aria-hidden="true" className={cn('pointer-events-none absolute size-2 rounded-full bg-status-danger-dot ring-2 ring-canvas', DOT_AT[size])} />
  const n = indicator.value > 99 ? '99+' : String(indicator.value)
  return (
    <span aria-hidden="true" className="pointer-events-none absolute -top-1 -right-1 inline-flex h-4 min-w-4 items-center justify-center rounded-pill bg-status-danger px-1 text-caption font-emphasis text-on-danger tabular-nums ring-2 ring-canvas">{n}</span>
  )
}

export function Button({ label, variant, size, icon, endContent, isDisabled, isLoading, isIconOnly, indicator, tooltip, width, className, as, href, style, onClick, ...rest }: ButtonProps) {
  const off = !!isDisabled || !!isLoading
  const hasIcon = !!icon
  const hasEnd = !isIconOnly && !!endContent
  // Memuat: dengan ikon depan, pemuat menggantikan ikon dan label tetap terbaca. Tanpa ikon (atau tombol ikon), isi tetap ada
  // (lebar tidak berubah) tapi tak terlihat, dan pemuat menimpa tengahnya.
  const spinIcon = !!isLoading && hasIcon && !isIconOnly
  const hide = isLoading && !spinIcon && 'invisible'
  const body = (
    <>
      {isLoading && !spinIcon && <Spinner />}
      {spinIcon && <Spinner inline />}
      {hasIcon && !spinIcon && <span className={cn('inline-flex shrink-0 items-center justify-center', isIconOnly ? ICON_ONLY_BOX[size] : ICON_BOX[size], hide)}>{icon}</span>}
      {!isIconOnly && <span className={cn('min-w-0 truncate py-1', hide)}>{label}</span>}
      {hasEnd && <span className={cn('inline-flex shrink-0 items-center', ICON_BOX[size], hide)}>{endContent}</span>}
      {isIconOnly && indicator && <Indicator indicator={indicator} size={size} />}
    </>
  )
  const shared = {
    className: buttonClasses({ size, variant, iconOnly: isIconOnly, leadIcon: hasIcon, trailIcon: hasEnd, linkDisabled: href !== undefined && !!isDisabled, className }),
    style: width === undefined ? style : { ...style, width },
    // data-variant/data-size: kontrak dengan aturan .nm-panel-foot di tokens.css (tarik tombol ghost ke tepi isi kaki kartu)
    'data-variant': variant,
    'data-size': size,
    // Label pendek yang terlihat boleh diberi nama aksesibel lebih lengkap lewat aria-label (mis. "Tunda" = "Tunda 1 jam")
    'aria-label': isIconOnly ? label : (rest as { 'aria-label'?: string })['aria-label'],
    'aria-busy': isLoading || undefined,
    onClick: isLoading ? (e: MouseEvent) => e.preventDefault() : onClick,
  }
  let el: ReactNode
  if (href !== undefined) {
    const Tag = as ?? 'a'
    // Tautan tak punya atribut disabled: aria-disabled + keluar dari urutan Tab.
    el = <Tag {...(rest as object)} {...shared} href={off ? undefined : href} aria-disabled={off || undefined} tabIndex={off ? -1 : undefined}>{body}</Tag>
  } else {
    el = <button type="button" {...rest} {...shared} disabled={!!isDisabled} aria-disabled={isLoading || undefined}>{body}</button>
  }
  const tip = tooltip ?? (isIconOnly ? label : undefined)
  return tip ? <Tooltip text={tip}>{el as ReactElement}</Tooltip> : el
}
