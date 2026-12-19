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
    <li className={cn('flex min-w-0 items-center gap-1.5 text-muted', isCurrent ? 'shrink' : 'shrink-0')}>
      {!isFirst && <span aria-hidden="true" className="flex shrink-0 items-center text-text-tertiary">{separator}</span>}
      {!href ? (
        <span aria-current={isCurrent ? 'page' : undefined} className={cn('min-w-0 truncate', isCurrent ? 'font-title text-fg phone:max-w-24' : 'text-muted')}>{children}</span>
      ) : (
        <a href={href} onClick={onClick} aria-current={isCurrent ? 'page' : undefined} className={cn('flex min-w-0 items-center gap-1 rounded-chip no-underline hover:text-fg', isCurrent ? 'truncate font-title text-fg phone:max-w-24' : 'text-muted', FOCUS)}>{children}</a>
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
      <ol className="m-0 inline-flex max-w-full list-none items-center gap-1.5 p-0 text-body-lg">
        {items.map((el, i) => cloneElement(el, { separator, isFirst: i === 0 }))}
      </ol>
    </nav>
  )
}
