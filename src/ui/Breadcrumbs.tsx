import { Children, cloneElement, isValidElement, type MouseEvent, type ReactElement, type ReactNode } from 'react'
import { ChevronRight } from '../icons'
import { cn } from './cn'
import { FOCUS } from './control'

// Breadcrumbs/BreadcrumbItem: jejak navigasi dalam pil token B (layout.html §breadcrumb): tinggi 32 (HP 28), garis hairline,
// isi surface, padding 12, teks 13/20; induk sekunder, bagian aktif medium; pemisah chevron 14 tersier.
// Di HP bagian terakhir dipotong elipsis pada lebar 96. Pemisah dipasang sebelum tiap item kecuali yang pertama.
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
    <li className={cn('flex min-w-0 items-center gap-1 text-muted', isCurrent ? 'shrink' : 'shrink-0')}>
      {!isFirst && <span aria-hidden="true" className="flex shrink-0 items-center text-text-tertiary">{separator}</span>}
      {isCurrent && !href ? (
        <span aria-current="page" className="min-w-0 truncate font-title text-fg phone:max-w-24">{children}</span>
      ) : (
        <a href={href} onClick={onClick} aria-current={isCurrent ? 'page' : undefined} className={cn('flex min-w-0 items-center gap-1 rounded-chip no-underline hover:text-fg', isCurrent ? 'truncate font-title text-fg phone:max-w-24' : 'text-muted', FOCUS)}>{children}</a>
      )}
    </li>
  )
}

const CHEVRON = <ChevronRight aria-hidden="true" width={14} height={14} className="shrink-0" />

export function Breadcrumbs({ label, separator = CHEVRON, className, children }: {
  label: string
  separator?: ReactNode
  className?: string
  children?: ReactNode
}) {
  const items = Children.toArray(children).filter(isValidElement) as ReactElement<ItemProps>[]
  return (
    <nav aria-label={label} className={cn('min-w-0', className)}>
      <ol className="m-0 inline-flex h-8 max-w-full list-none items-center gap-1 rounded-pill border border-hairline bg-surface px-3 text-caption phone:h-7">
        {items.map((el, i) => cloneElement(el, { separator, isFirst: i === 0 }))}
      </ol>
    </nav>
  )
}
