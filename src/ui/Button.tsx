import type { ComponentPropsWithRef, ElementType, ReactElement, ReactNode } from 'react'
import { buttonClasses, type ButtonVariant, type ControlSize } from './control'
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
  /** Ganti `xstyle` Astryx. */
  className?: string
  /** Elemen/komponen tautan (mis. RouterLink) saat `href` diberikan. */
  as?: ElementType
  href?: string
}
export type ButtonProps = Own & Omit<ComponentPropsWithRef<'button'>, keyof Own | 'children' | 'disabled'> & { target?: string; rel?: string }

export function Button({ label, variant, size, icon, endContent, isDisabled, isLoading, isIconOnly, tooltip, width, className, as, href, style, ...rest }: ButtonProps) {
  const off = !!isDisabled || !!isLoading
  const body = (
    <>
      {icon}
      {!isIconOnly && <span>{label}</span>}
      {!isIconOnly && endContent}
    </>
  )
  const shared = {
    className: buttonClasses({ size, variant, iconOnly: isIconOnly, className }),
    style: width === undefined ? style : { ...style, width },
    'aria-label': isIconOnly ? label : undefined,
    'aria-busy': isLoading || undefined,
  }
  let el: ReactNode
  if (href !== undefined) {
    const Tag = as ?? 'a'
    // Tautan tak punya atribut disabled: aria-disabled + keluar dari urutan Tab.
    el = <Tag {...(rest as object)} {...shared} href={off ? undefined : href} aria-disabled={off || undefined} tabIndex={off ? -1 : undefined}>{body}</Tag>
  } else {
    el = <button type="button" {...rest} {...shared} disabled={off}>{body}</button>
  }
  const tip = tooltip ?? (isIconOnly ? label : undefined)
  return tip ? <Tooltip text={tip}>{el as ReactElement}</Tooltip> : el
}
