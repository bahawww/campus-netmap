import { Children, cloneElement, isValidElement, type MouseEvent, type ReactElement, type ReactNode } from 'react'
import { ChevronRight } from '../icons'
import { cn } from './cn'
import { FOCUS } from './control'

// Breadcrumbs/BreadcrumbItem: jejak navigasi datar tanpa kapsul (teks 15/22 selaras kepala sidebar); induk sekunder,
// bagian aktif medium; pemisah chevron tersier. Pemisah dipasang sebelum tiap item kecuali yang pertama.
type ItemProps = {
  href?: string
  isCurrent?: boolean
  onClick?: (e: MouseEvent<HTMLAnchorElement>) => void
  children?: ReactNode
  /** Diisi Breadcrumbs. */
  separator?: ReactNode
  isFirst?: boolean
}

export function BreadcrumbItem({ href, isCurrent, onClick, children, separator, isFirst }: ItemProps) {
  return (
    <li className={cn('flex min-w-0 items-center gap-1 text-fg-muted', isCurrent ? 'shrink' : 'shrink-0')}>
      {!isFirst && <span aria-hidden="true" className="flex shrink-0 items-center text-fg-subtle">{separator}</span>}
      {!href ? (
        <span aria-current={isCurrent ? 'page' : undefined} className={cn('min-w-0 truncate', isCurrent ? 'font-emphasis text-fg phone:max-w-24' : 'text-fg-muted')}>{children}</span>
      ) : (
        <a href={href} onClick={onClick} aria-current={isCurrent ? 'page' : undefined} className={cn('flex min-w-0 items-center gap-1 rounded-badge px-1 ctl-motion no-underline hover:bg-surface-hover hover:text-fg active:bg-surface-active', isCurrent ? 'truncate font-emphasis text-fg phone:max-w-24' : 'text-fg-muted', FOCUS)}>{children}</a>
      )}
    </li>
  )
}

const CHEVRON = <ChevronRight aria-hidden="true" width={16} height={16} className="shrink-0" />

export function Breadcrumbs({ label, separator = CHEVRON, className, children }: {
  label: string
  separator?: ReactNode
  className?: string
  children?: ReactNode
}) {
  const items = Children.toArray(children).filter(isValidElement) as ReactElement<ItemProps>[]
  return (
    <nav aria-label={label} className={cn('min-w-0', className)}>
      <ol className="m-0 inline-flex max-w-full list-none items-center gap-1 p-0 text-body">
        {items.map((el, i) => cloneElement(el, { separator, isFirst: i === 0 }))}
      </ol>
    </nav>
  )
}
