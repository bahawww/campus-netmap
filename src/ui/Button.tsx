import { useEffect, useRef, type ComponentPropsWithRef, type CSSProperties, type ElementType, type MouseEvent, type PointerEvent, type ReactElement, type ReactNode, type Ref } from 'react'
import { prefersReducedMotion } from '../formwork/motionTokens'
import { mergeRefs, useHoldToConfirm, useMagnetic } from '../formwork/spring'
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
  /** Tarikan magnet lembut pada pointer halus (bawaan true). */
  magnetic?: boolean
  /** Tahan untuk konfirmasi pada klik pointer (true = 650 ms, atau angka ms). */
  holdToConfirm?: boolean | number
  /** Kemajuan 0..100 pada bilah halus di bawah tombol. */
  progress?: number
  /** Kelas tambahan pemanggil. */
  className?: string
  /** Elemen/komponen tautan (mis. RouterLink) saat `href` diberikan. */
  as?: ElementType
  href?: string
}
export type ButtonProps = Own & Omit<ComponentPropsWithRef<'button'>, keyof Own | 'children' | 'disabled'> & { target?: string; rel?: string }

/** Pemuat 16 px, garis 2. `inline`: menggantikan ikon depan; tanpa itu menimpa tengah tombol. */
export const Spinner = ({ inline }: { inline?: boolean }) => (
  <svg aria-hidden="true" viewBox="0 0 16 16" className={inline ? 'size-4 shrink-0 animate-spin ui-progress-in motion-reduce:animate-none' : cn(SPINNER_CLASS, 'ui-progress-in')}>
    <circle cx="8" cy="8" r="7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeDasharray="33 11" className="ui-spinner-arc" />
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

export function Button({ label, variant, size, icon, endContent, isDisabled, isLoading, isIconOnly, indicator, tooltip, width, magnetic = true, holdToConfirm = false, progress, className, as, href, style, onClick, ref, onPointerDown, onPointerUp, onPointerLeave, onPointerCancel, ...rest }: ButtonProps) {
  const off = !!isDisabled || !!isLoading
  const hasIcon = !!icon
  const hasEnd = !isIconOnly && !!endContent
  const elRef = useRef<HTMLElement>(null)
  const wasLoadingRef = useRef(!!isLoading)
  const clampedProgress = progress === undefined ? undefined : Math.min(100, Math.max(0, progress))
  const showProgressBar = !!isLoading || clampedProgress !== undefined
  const clipOverflow = !!(holdToConfirm || (showProgressBar && !(isIconOnly && indicator)))

  useMagnetic(elRef, {
    enabled: magnetic !== false && !off,
    maxX: width === '100%' ? 2.5 : isIconOnly ? 4 : 3.5,
    maxY: width === '100%' ? 2 : isIconOnly ? 4 : 2.5,
  })

  const holdDuration = typeof holdToConfirm === 'number' ? holdToConfirm : 650
  const hold = useHoldToConfirm(elRef, {
    enabled: !!holdToConfirm,
    durationMs: holdDuration,
    disabled: off,
    onComplete: () => {
      const el = elRef.current
      if (!el) return
      if (onClick) {
        onClick({
          currentTarget: el,
          target: el,
          preventDefault() {},
          stopPropagation() {},
          nativeEvent: new window.MouseEvent('click', { bubbles: true, cancelable: true }),
        } as unknown as MouseEvent<HTMLButtonElement>)
      } else if (rest.type === 'submit' && el instanceof HTMLButtonElement && el.form) {
        el.form.requestSubmit(el)
      }
    },
  })

  useEffect(() => {
    const prev = wasLoadingRef.current
    wasLoadingRef.current = !!isLoading
    if (!prev || isLoading || prefersReducedMotion()) return
    const el = elRef.current
    if (!el) return
    const kids = Array.from(el.children)
    const anims: Animation[] = []
    for (const child of kids) {
      if (!(child instanceof HTMLElement) || typeof child.animate !== 'function') continue
      if (child.className.includes('absolute')) continue
      anims.push(child.animate(
        { opacity: [0, 1], transform: ['translateY(2px) scale(0.96)', 'none'] },
        { duration: 240, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      ))
    }
    return () => { for (const a of anims) a.cancel() }
  }, [isLoading])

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
  const mergedStyle: CSSProperties | undefined = width === undefined && clampedProgress === undefined
    ? style
    : {
      ...style,
      ...(width !== undefined ? { width } : null),
      ...(clampedProgress !== undefined ? { '--btn-progress': String(clampedProgress / 100) } as CSSProperties : null),
    }
  const shared = {
    ref: mergeRefs(elRef, ref as Ref<HTMLElement> | undefined),
    className: buttonClasses({
      size,
      variant,
      iconOnly: isIconOnly,
      leadIcon: hasIcon,
      trailIcon: hasEnd,
      linkDisabled: href !== undefined && !!isDisabled,
      className: cn(
        'ui-magnetic',
        holdToConfirm ? 'ui-hold-confirm' : 'ui-press',
        showProgressBar && 'ui-btn-progress',
        clipOverflow && 'overflow-hidden',
        className,
      ),
    }),
    style: mergedStyle,
    // data-variant/data-size: kontrak dengan aturan .nm-panel-foot di tokens.css (tarik tombol ghost ke tepi isi kaki kartu)
    'data-variant': variant,
    'data-size': size,
    'data-loading': isLoading ? '' : undefined,
    'data-progress': clampedProgress !== undefined ? '' : undefined,
    // Label pendek yang terlihat boleh diberi nama aksesibel lebih lengkap lewat aria-label (mis. "Tunda" = "Tunda 1 jam")
    'aria-label': isIconOnly ? label : (rest as { 'aria-label'?: string })['aria-label'],
    'aria-busy': isLoading || undefined,
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      onPointerDown?.(e as PointerEvent<HTMLButtonElement>)
      hold.onPointerDown(e)
    },
    onPointerUp: (e: PointerEvent<HTMLElement>) => {
      onPointerUp?.(e as PointerEvent<HTMLButtonElement>)
      hold.onPointerUp()
    },
    onPointerLeave: (e: PointerEvent<HTMLElement>) => {
      onPointerLeave?.(e as PointerEvent<HTMLButtonElement>)
      hold.onPointerLeave()
    },
    onPointerCancel: (e: PointerEvent<HTMLElement>) => {
      onPointerCancel?.(e as PointerEvent<HTMLButtonElement>)
      hold.onPointerCancel()
    },
    onClick: isLoading ? (e: MouseEvent) => e.preventDefault() : hold.wrapClick(onClick as ((e: MouseEvent<HTMLElement>) => void) | undefined),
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
