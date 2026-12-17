import { UserRound } from '../icons'
import { cn } from './cn'

// Pengganti Avatar Astryx: lingkaran isian netral + inisial (huruf pertama kata pertama dan terakhir, kapital).
export type AvatarSize = 'sm' | 'md' | 'lg'
const BOX: Record<AvatarSize, { cls: string; px: number }> = { sm: { cls: 'size-6', px: 24 }, md: { cls: 'size-9', px: 36 }, lg: { cls: 'size-12', px: 48 } }

export const initials = (name: string): string => {
  const w = name.trim().split(/\s+/).filter(Boolean)
  if (!w.length) return ''
  const first = [...w[0]!][0]!
  return (w.length > 1 ? first + [...w[w.length - 1]!][0]! : first).toUpperCase()
}

export function Avatar({ name, size, className }: { name: string; size: AvatarSize; className?: string }) {
  const { cls, px } = BOX[size]
  return (
    <div role="img" aria-label={name} className={cn('flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-avatar-fill font-tab text-fg', cls, className)}>
      {/* Ukuran huruf = 40% sisi: nilai turunan, bukan token */}
      {initials(name) ? <span aria-hidden="true" className="select-none" style={{ fontSize: px * 0.4 }}>{initials(name)}</span> : <UserRound aria-hidden="true" className="size-1/2 text-border-strong" />}
    </div>
  )
}
