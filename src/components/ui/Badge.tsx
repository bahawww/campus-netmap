import type { ReactNode } from 'react'
import { cx } from './cx'
import { TONE_BG, TONE_SURFACE, TONE_TEXT, type Tone } from '../../formwork/styles'

const SOLID: Record<Tone, string> = {
  success: 'bg-(--color-success-fill) text-(--color-on-fill)',
  warning: 'bg-(--color-warning-fill) text-(--color-on-fill)',
  error: 'bg-(--color-error-fill) text-(--color-on-fill)',
  accent: 'bg-(--color-accent-fill) text-(--color-on-fill)',
  neutral: 'bg-(--color-ink) text-(--color-on-ink)',
}

const OUTLINE: Record<Tone, string> = {
  success: 'border border-(--color-success)/40 bg-(--color-bg) text-(--color-success)',
  warning: 'border border-(--color-warning)/40 bg-(--color-bg) text-(--color-warning)',
  error: 'border border-(--color-error)/40 bg-(--color-bg) text-(--color-error)',
  accent: 'border border-(--color-accent)/40 bg-(--color-bg) text-(--color-accent)',
  neutral: 'border border-(--color-border) bg-(--color-bg) text-(--color-muted)',
}

export function Badge({
  tone = 'neutral',
  variant = 'soft',
  size = 'md',
  dot = false,
  className,
  children,
}: {
  tone?: Tone
  variant?: 'soft' | 'solid' | 'outline'
  size?: 'sm' | 'md'
  dot?: boolean
  className?: string
  children: ReactNode
}) {
  const toneCls = variant === 'solid' ? SOLID[tone] : variant === 'outline' ? OUTLINE[tone] : cx(TONE_SURFACE[tone], TONE_TEXT[tone])
  return (
    <span
      className={cx(
        'inline-flex shrink-0 items-center gap-1.5 rounded-chip font-title whitespace-nowrap',
        size === 'sm' ? 'px-1.5 py-0.5 text-micro' : 'px-2 py-0.5 text-caption',
        toneCls,
        className,
      )}
    >
      {dot && <span aria-hidden="true" className={cx('inline-block size-2 shrink-0 rounded-full', variant === 'solid' ? 'bg-current' : TONE_BG[tone])} />}
      {children}
    </span>
  )
}
