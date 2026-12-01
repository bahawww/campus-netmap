import { useRef, type KeyboardEvent, type ReactNode } from 'react'
import { cx } from './cx'

export type SegmentedTone = 'accent' | 'success' | 'error'

export interface SegmentedOption<T extends string> {
  value: T
  label: ReactNode
  title?: string
  ariaLabel?: string
  tone?: SegmentedTone
}

const ACTIVE_TONE: Record<SegmentedTone, string> = {
  accent: 'border-(--color-border) bg-(--color-surface-accent) text-(--color-accent)',
  success: 'border-(--color-border) bg-(--color-surface-success) text-(--color-success)',
  error: 'border-(--color-border) bg-(--color-surface-error) text-(--color-error)',
}

// Satu kontrol segmen dengan radiogroup + roving tabindex + panah/Home/End (PLAN.md §4).
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  label,
  size = 'md',
  block = false,
  title,
  className,
}: {
  value: T | null | undefined
  options: readonly SegmentedOption<T>[]
  onChange: (v: T) => void
  label: string
  size?: 'sm' | 'md'
  block?: boolean
  title?: string
  className?: string
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const activeIdx = options.findIndex((o) => o.value === value)
  const focusableIdx = activeIdx >= 0 ? activeIdx : 0

  const onKey = (e: KeyboardEvent, i: number) => {
    let next = -1
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (i + 1) % options.length
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (i - 1 + options.length) % options.length
    else if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = options.length - 1
    if (next < 0) return
    e.preventDefault()
    onChange(options[next].value)
    refs.current[next]?.focus()
  }

  return (
    <div
      role="radiogroup"
      aria-label={label}
      title={title}
      className={cx(
        'gap-0.5 rounded-full bg-(--color-surface-2) p-0.5',
        block ? 'flex w-full' : 'inline-flex shrink-0',
        className,
      )}
    >
      {options.map((o, i) => {
        const on = o.value === value
        return (
          <button
            key={o.value}
            ref={(el) => { refs.current[i] = el }}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={o.ariaLabel}
            title={o.title}
            tabIndex={i === focusableIdx ? 0 : -1}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => onKey(e, i)}
            className={cx(
              'flex min-w-10 cursor-pointer items-center justify-center gap-1 rounded-full border px-3 text-caption font-title whitespace-nowrap transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2 pointer-coarse:min-h-11',
              block && 'flex-1',
              size === 'sm' ? 'h-6.5' : 'h-7',
              on
                ? (o.tone ? ACTIVE_TONE[o.tone] : 'border-(--color-border) bg-(--color-bg) text-(--color-fg)')
                : 'border-transparent text-(--color-muted) hover:text-(--color-fg)',
            )}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}
