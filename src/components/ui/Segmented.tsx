import { useRef, type KeyboardEvent, type ReactNode } from 'react'
import { cx } from '../../cx'

export type SegmentedTone = 'accent' | 'success' | 'error'

export interface SegmentedOption<T extends string> {
  value: T
  label: ReactNode
  title?: string
  ariaLabel?: string
  tone?: SegmentedTone
  disabled?: boolean
}

const ACTIVE_TONE: Record<SegmentedTone, string> = {
  accent: 'bg-(--color-bg) text-(--color-accent)',
  success: 'bg-(--color-bg) text-(--color-success)',
  error: 'bg-(--color-bg) text-(--color-error)',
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
  const activeIdx = options.findIndex((o) => o.value === value && !o.disabled)
  const firstEnabled = options.findIndex((o) => !o.disabled)
  const focusableIdx = activeIdx >= 0 ? activeIdx : Math.max(0, firstEnabled)

  const move = (start: number, step: number) => {
    for (let k = 1; k <= options.length; k++) {
      const next = (start + step * k + options.length) % options.length
      if (!options[next].disabled) {
        onChange(options[next].value)
        refs.current[next]?.focus()
        return
      }
    }
  }

  const onKey = (e: KeyboardEvent, i: number) => {
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') { e.preventDefault(); move(i, 1) }
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') { e.preventDefault(); move(i, -1) }
    else if (e.key === 'Home') {
      e.preventDefault()
      const idx = options.findIndex((o) => !o.disabled)
      if (idx >= 0) { onChange(options[idx].value); refs.current[idx]?.focus() }
    } else if (e.key === 'End') {
      e.preventDefault()
      for (let idx = options.length - 1; idx >= 0; idx--) {
        if (!options[idx].disabled) { onChange(options[idx].value); refs.current[idx]?.focus(); break }
      }
    }
  }

  return (
    <div
      role="radiogroup"
      aria-label={label}
      title={title}
      className={cx(
        'gap-0.5 rounded-ctl bg-(--color-surface-2) p-0.5',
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
            disabled={o.disabled}
            tabIndex={i === focusableIdx ? 0 : -1}
            onClick={() => onChange(o.value)}
            onKeyDown={(e) => onKey(e, i)}
            className={cx(
              'flex min-w-10 cursor-pointer items-center justify-center gap-1.5 rounded-inset font-title whitespace-nowrap select-none transition-[background-color,border-color,color,opacity,transform] duration-(--motion-dur-fast) ease-(--motion-ease-out) motion-reduce:transition-none enabled:active:scale-[0.98] motion-reduce:active:scale-100 focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2 disabled:cursor-default disabled:opacity-50 pointer-coarse:min-h-11 [&_svg]:shrink-0',
              block && 'flex-1',
              size === 'sm' ? 'h-6 px-2.5 text-caption [&_svg]:size-3.5' : 'h-7 px-3 text-caption [&_svg]:size-4',
              on
                ? (o.tone ? ACTIVE_TONE[o.tone] : 'bg-(--color-bg) text-(--color-fg)')
                : 'text-(--color-muted) enabled:hover:bg-(--color-bg)/55 enabled:hover:text-(--color-fg)',
            )}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}
