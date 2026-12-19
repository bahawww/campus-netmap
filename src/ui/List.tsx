import type { ReactNode } from 'react'
import { cn } from './cn'
import { FOCUS } from './control'

// List/ListItem: daftar baris. Satu-satunya pemakaian: hasDividers + edge="padded" (baris p-2, garis rambut antar baris, baris terakhir tanpa garis).
// Token B: baris tinggi min 48, label 14/20, deskripsi 13/20 sekunder.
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
      <span className="block truncate text-body text-fg">{label}</span>
      {description && <span className="block text-caption text-muted">{description}</span>}
    </>
  )
  return (
    <li className="relative flex min-h-12 items-center gap-2 p-2">
      {onClick ? (
        <button type="button" onClick={onClick} className={cn('flex min-w-0 flex-1 cursor-pointer flex-col rounded-inset bg-transparent p-0 text-start hover:text-fg', FOCUS)}>{body}</button>
      ) : (
        <div className="flex min-w-0 flex-1 flex-col">{body}</div>
      )}
      {endContent && <span className="flex shrink-0">{endContent}</span>}
    </li>
  )
}
