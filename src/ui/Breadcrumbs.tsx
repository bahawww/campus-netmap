import { Children, cloneElement, isValidElement, type MouseEvent, type ReactElement, type ReactNode } from 'react'
import { cn } from './cn'
import { FOCUS } from './control'

// Pengganti Breadcrumbs/BreadcrumbItem Astryx. Pemisah dipasang sebelum tiap item kecuali yang pertama.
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
    <li className="flex items-center gap-1 type-body text-muted">
      {!isFirst && <span aria-hidden="true" className="flex items-center py-1">{separator}</span>}
      {isCurrent && !href ? (
        <span aria-current="page" className="flex items-center gap-1 font-title text-fg">{children}</span>
      ) : (
        <a href={href} onClick={onClick} aria-current={isCurrent ? 'page' : undefined} className={cn('flex items-center gap-1 rounded-chip py-1 text-muted no-underline', FOCUS)}>{children}</a>
      )}
    </li>
  )
}

export function Breadcrumbs({ label, separator = '/', className, children }: {
  label: string
  separator?: ReactNode
  className?: string
  children?: ReactNode
}) {
  const items = Children.toArray(children).filter(isValidElement) as ReactElement<ItemProps>[]
  return (
    <nav aria-label={label} className={className}>
      <ol className="m-0 flex list-none items-center gap-1 p-0">
        {items.map((el, i) => cloneElement(el, { separator, isFirst: i === 0 }))}
      </ol>
    </nav>
  )
}
