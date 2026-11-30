import { cx } from '../ui'
import { TONE_SURFACE } from '../formwork/styles'
import type { Tone } from '../formwork/styles'

// Warna avatar stabil per username, memakai pasangan surface/teks yang sama dengan Badge (sudah lolos AA).
const PAIRS: readonly [Tone, string][] = [
  ['accent', 'text-(--color-accent)'],
  ['success', 'text-(--color-success)'],
  ['warning', 'text-(--color-warning)'],
  ['neutral', 'text-(--color-fg)'],
]
const SIZE = { sm: 'size-7 text-caption', md: 'size-9 text-body', lg: 'size-16 text-xl' } as const

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return parts.map((p) => p[0]).slice(0, 2).join('').toUpperCase() || '?'
}

export function Avatar({ name, seed, size = 'md', className }: { name: string; seed: string; size?: keyof typeof SIZE; className?: string }) {
  let h = 0
  for (const c of seed) h = (h * 31 + c.charCodeAt(0)) >>> 0
  const [tone, text] = PAIRS[h % PAIRS.length]
  return (
    <span aria-hidden="true" className={cx('flex shrink-0 items-center justify-center rounded-full font-title select-none', SIZE[size], TONE_SURFACE[tone], text, className)}>
      {initials(name)}
    </span>
  )
}
