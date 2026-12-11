// FilterChips (redesign 2026-12): chip 30 px (36 di layar sentuh), radius penuh, label + jumlah tebal. Aktif: garis dan teks kobalt, aria-pressed.
// Jumlah wajib dihitung dari data yang sama dengan daftar di bawahnya.
import { cx } from '../ui'

export interface ChipOption<T extends string> { value: T; label: string; count?: number }

export function FilterChips<T extends string>({ options, value, onChange, label, className }: {
  options: readonly ChipOption<T>[]; value: T; onChange: (v: T) => void; label: string; className?: string
}) {
  return (
    <div role="group" aria-label={label} className={cx('flex flex-wrap gap-1.5', className)}>
      {options.map((o) => {
        const on = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={on}
            onClick={() => onChange(o.value)}
            className={cx(
              'inline-flex h-7.5 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-caption font-title whitespace-nowrap transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-accent) pointer-coarse:h-9',
              on ? 'border-(--color-accent) bg-(--color-surface-accent) text-(--color-accent-text)' : 'border-(--color-border) bg-(--color-card) text-(--color-muted) hover:border-(--color-border-strong) hover:text-(--color-fg)',
            )}
          >
            {o.label}
            {o.count !== undefined && <b className={cx('font-figure tabular-nums', on ? 'text-(--color-accent-text)' : 'text-(--color-fg)')}>{o.count}</b>}
          </button>
        )
      })}
    </div>
  )
}
