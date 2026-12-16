// Baris chip filter ponsel: pengganti SegmentedControl bila segmen > 3. Satu baris yang digeser horizontal (tepi 16, jarak 8,
// scroll-snap proximity, tanpa scrollbar), chip pil 36 visual dengan area sentuh 44 (nm-hit), hitungan sebagai teks di dalam chip.
import * as stylex from '@stylexjs/stylex'
import { c } from '../styles/app.stylex'
import { withClass } from '../styles/ui'

export interface Chip<T extends string> { value: T; label: string; ariaLabel?: string }

const s = stylex.create({
  // Menembus padding kolom (margin negatif) supaya chip pertama sejajar margin halaman dan baris digeser sampai tepi layar
  scroll: {
    marginInline: 'calc(var(--split-x) * -1)',
    paddingInline: 'var(--split-x)',
    overflowX: 'auto',
    overscrollBehaviorX: 'contain',
    scrollSnapType: 'x proximity',
    scrollPaddingInline: 'var(--split-x)',
    scrollbarWidth: 'none',
    '::-webkit-scrollbar': { display: 'none' },
  },
  row: { display: 'flex', width: 'max-content', gap: '0.5rem', paddingBlock: '0.25rem' },
  chip: {
    flexShrink: 0,
    scrollSnapAlign: 'start',
    height: '2.25rem',
    paddingInline: '0.75rem',
    borderRadius: 999,
    borderWidth: 1,
    borderStyle: 'solid',
    borderColor: c.border,
    backgroundColor: c.surface,
    color: c.fg,
    fontSize: 'var(--text-body)',
    lineHeight: '1.25rem',
    fontWeight: 'var(--font-weight-title)',
    fontVariantNumeric: 'tabular-nums',
    whiteSpace: 'nowrap',
    cursor: 'pointer',
    outlineStyle: { default: null, ':focus-visible': 'solid' },
    outlineWidth: { default: null, ':focus-visible': 2 },
    outlineOffset: { default: null, ':focus-visible': 2 },
    outlineColor: { default: null, ':focus-visible': c.accent },
  },
  on: { backgroundColor: c.accentFill, borderColor: c.accentFill, color: c.onFill },
})

export function ChipRow<T extends string>({ label, value, onChange, chips }: {
  label: string
  value: T
  onChange: (v: T) => void
  chips: readonly Chip<T>[]
}) {
  return (
    <div data-chiprow {...stylex.props(s.scroll)}>
      <div role="radiogroup" aria-label={label} {...stylex.props(s.row)}>
        {chips.map((ch) => (
          <button
            key={ch.value}
            type="button"
            role="radio"
            aria-checked={ch.value === value}
            aria-label={ch.ariaLabel}
            onClick={() => onChange(ch.value)}
            {...withClass('nm-hit', stylex.props(s.chip, ch.value === value && s.on))}
          >
            {ch.label}
          </button>
        ))}
      </div>
    </div>
  )
}
