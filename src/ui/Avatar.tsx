import { UserRound } from '../icons'
import { cn } from './cn'

// Avatar: lingkaran isian netral + inisial (huruf pertama kata pertama dan terakhir, kapital).
export type AvatarSize = 'sm' | 'md' | 'lg'
// sm 24, md 32 (topbar, token B), lg 48; huruf dari skala tipe tema: 11, 12, 20.
const BOX: Record<AvatarSize, string> = { sm: 'size-6 text-caption', md: 'size-8 text-caption', lg: 'size-12 text-heading' }

export const initials = (name: string): string => {
  const w = name.trim().split(/\s+/).filter(Boolean)
  if (!w.length) return ''
  const first = [...w[0]!][0]!
  return (w.length > 1 ? first + [...w[w.length - 1]!][0]! : first).toUpperCase()
}

export function Avatar({ name, size, className }: { name: string; size: AvatarSize; className?: string }) {
  return (
    <div role="img" aria-label={name} className={cn('flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-surface-subtle font-emphasis text-fg-muted', BOX[size], className)}>
      {initials(name) ? <span aria-hidden="true" className="select-none">{initials(name)}</span> : <UserRound aria-hidden="true" className="size-1/2 text-line-strong" />}
    </div>
  )
}
