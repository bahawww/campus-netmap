import type { ReactNode } from 'react'
import { cn } from './cn'
import { FOCUS } from './control'

// Pengganti List/ListItem Astryx. Satu-satunya pemakaian: hasDividers + edge="padded" (baris p-2, garis rambut antar baris, baris terakhir tanpa garis).
export function List({ hasDividers, edge, className, children }: {
  hasDividers?: boolean
  edge: 'padded'
  className?: string
  children?: ReactNode
}) {
  return <ul role="list" data-edge={edge} data-dividers={hasDividers ? '' : undefined} className={cn('m-0 flex list-none flex-col p-0', hasDividers && 'divide-y divide-hairline', className)}>{children}</ul>
}

export function ListItem({ label, description, endContent, onClick }: {
  label: ReactNode
  description?: ReactNode
  endContent?: ReactNode
  onClick?: () => void
}) {
  const body = (
    <>
      <span className="block truncate type-body text-fg">{label}</span>
      {description && <span className="block type-supporting text-muted">{description}</span>}
    </>
  )
  return (
    <li className="relative flex items-center gap-2 p-2">
      {onClick ? (
        <button type="button" onClick={onClick} className={cn('flex min-w-0 flex-1 cursor-pointer flex-col bg-transparent p-0 text-start', FOCUS)}>{body}</button>
      ) : (
        <div className="flex min-w-0 flex-1 flex-col">{body}</div>
      )}
      {endContent && <span className="flex shrink-0">{endContent}</span>}
    </li>
  )
}
