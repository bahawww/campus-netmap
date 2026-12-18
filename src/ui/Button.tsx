import type { ComponentPropsWithRef, ElementType, MouseEvent, ReactElement, ReactNode } from 'react'
import { cn } from './cn'
import { buttonClasses, SPINNER_CLASS, type ButtonVariant, type ControlSize } from './control'
import { Tooltip } from './Tooltip'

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

export const Spinner = () => (
  <svg aria-hidden="true" viewBox="0 0 14 14" className={SPINNER_CLASS}>
    <circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeDasharray="11.78 19.63" />
  </svg>
)

export function Button({ label, variant, size, icon, endContent, isDisabled, isLoading, isIconOnly, tooltip, width, className, as, href, style, onClick, ...rest }: ButtonProps) {
  const off = !!isDisabled || !!isLoading
  // Saat memuat, isi tetap ada (lebar tidak berubah) tapi tak terlihat; pemuat menimpa tengahnya.
  const body = (
    <>
      {isLoading && <Spinner />}
      {icon && <span className={cn('inline-flex size-4 shrink-0 items-center justify-center', isLoading && 'invisible')}>{icon}</span>}
      {!isIconOnly && <span className={cn('min-w-0 truncate', isLoading && 'invisible')}>{label}</span>}
      {!isIconOnly && endContent && <span className={cn('inline-flex size-4 shrink-0 items-center', isLoading && 'invisible')}>{endContent}</span>}
    </>
  )
  const shared = {
    className: buttonClasses({ size, variant, iconOnly: isIconOnly, className: cn(href !== undefined && isDisabled && 'opacity-50', className) }),
    style: width === undefined ? style : { ...style, width },
    // data-variant/data-size: kontrak dengan aturan .nm-panel-foot di tokens.css (tarik tombol ghost ke tepi isi kaki kartu)
    'data-variant': variant,
    'data-size': size,
    'aria-label': isIconOnly ? label : undefined,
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
