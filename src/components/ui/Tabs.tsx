import { useId, useRef, type KeyboardEvent, type ReactNode } from 'react'
import { cx } from './cx'

export interface TabItem<T extends string> {
  id: T
  label: ReactNode
  icon?: ReactNode
  badge?: ReactNode
  disabled?: boolean
}

// Tablist kanonis: role=tablist/tab, roving tabindex, panah kiri/kanan + Home/End (PLAN.md §4).
export function Tabs<T extends string>({
  value,
  onChange,
  label,
  items,
  variant = 'track',
  layout = 'row',
  idPrefix,
  className,
}: {
  value: T | null
  onChange: (id: T) => void
  label: string
  items: readonly TabItem<T>[]
  variant?: 'track' | 'underline'
  layout?: 'row' | 'stack'
  idPrefix?: string
  className?: string
}) {
  const autoId = useId()
  const prefix = idPrefix ?? autoId
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const activeIdx = items.findIndex((x) => x.id === value && !x.disabled)
  const firstEnabled = items.findIndex((x) => !x.disabled)
  const focusableIdx = activeIdx >= 0 ? activeIdx : Math.max(0, firstEnabled)

  const move = (start: number, step: number) => {
    for (let k = 1; k <= items.length; k++) {
      const idx = (start + step * k + items.length) % items.length
      if (!items[idx].disabled) {
        onChange(items[idx].id)
        refs.current[idx]?.focus()
        return
      }
    }
  }

  const onKey = (e: KeyboardEvent, i: number) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); move(i, 1) }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); move(i, -1) }
    else if (e.key === 'Home') {
      e.preventDefault()
      const idx = items.findIndex((x) => !x.disabled)
      if (idx >= 0) { onChange(items[idx].id); refs.current[idx]?.focus() }
    } else if (e.key === 'End') {
      e.preventDefault()
      for (let idx = items.length - 1; idx >= 0; idx--) {
        if (!items[idx].disabled) { onChange(items[idx].id); refs.current[idx]?.focus(); break }
      }
    }
  }

  return (
    <div
      role="tablist"
      aria-label={label}
      className={cx(
        variant === 'track'
          ? cx('grid gap-1 bg-(--color-surface-2) p-0.5', layout === 'stack' ? 'rounded-ctl' : 'rounded-full')
          : 'flex items-center gap-1 border-b border-(--color-border)',
        className,
      )}
      style={variant === 'track' ? { gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` } : undefined}
    >
      {items.map((item, i) => {
        const on = value === item.id
        return (
          <button
            key={item.id}
            ref={(el) => { refs.current[i] = el }}
            id={`${prefix}-tab-${item.id}`}
            type="button"
            role="tab"
            aria-selected={on}
            aria-controls={idPrefix && on ? `${prefix}-panel-${item.id}` : undefined}
            disabled={item.disabled}
            tabIndex={i === focusableIdx ? 0 : -1}
            onClick={() => onChange(item.id)}
            onKeyDown={(e) => onKey(e, i)}
            className={cx(
              'relative flex cursor-pointer items-center justify-center font-title transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) focus-visible:outline-2 focus-visible:outline-(--color-accent) focus-visible:outline-offset-2 disabled:cursor-default disabled:opacity-50 pointer-coarse:min-h-11',
              layout === 'stack' ? 'flex-col gap-0.5 px-1 py-2 text-micro' : 'gap-2 px-3 py-2 text-caption',
              variant === 'track'
                ? cx(layout === 'stack' ? 'rounded-chip' : 'rounded-full', 'border', on ? 'border-(--color-border) bg-(--color-bg) text-(--color-accent)' : 'border-transparent text-(--color-muted) hover:text-(--color-fg)')
                : cx('-mb-px border-b-2 pb-2', on ? 'border-(--color-accent) text-(--color-fg)' : 'border-transparent text-(--color-muted) hover:text-(--color-fg)'),
            )}
          >
            {item.icon}
            <span className="truncate">{item.label}</span>
            {item.badge}
          </button>
        )
      })}
    </div>
  )
}

export function TabPanel<T extends string>({
  id,
  value,
  idPrefix,
  className,
  children,
}: {
  id: T
  value: T | null
  idPrefix?: string
  className?: string
  children: ReactNode
}) {
  if (id !== value) return null
  return (
    <div
      role="tabpanel"
      id={idPrefix ? `${idPrefix}-panel-${id}` : undefined}
      aria-labelledby={idPrefix ? `${idPrefix}-tab-${id}` : undefined}
      className={className}
    >
      {children}
    </div>
  )
}
