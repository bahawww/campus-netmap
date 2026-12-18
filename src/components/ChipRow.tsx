// Baris chip filter ponsel: pengganti SegmentedControl bila segmen > 3. Satu baris yang digeser horizontal (tepi 16, jarak 8,
// scroll-snap proximity, tanpa scrollbar), chip pil 36 visual dengan area sentuh 44 (nm-hit), hitungan sebagai teks di dalam chip.
import { cn } from '../ui/cn'

export interface Chip<T extends string> { value: T; label: string; ariaLabel?: string }

export function ChipRow<T extends string>({ label, value, onChange, chips }: {
  label: string
  value: T
  onChange: (v: T) => void
  chips: readonly Chip<T>[]
}) {
  return (
    <div data-chiprow className="-mx-split px-split overflow-x-auto overscroll-x-contain snap-x snap-proximity scroll-px-split scrollbar-none">
      <div role="radiogroup" aria-label={label} className="flex w-max gap-2 py-1">
        {chips.map((ch) => (
          <button
            key={ch.value}
            type="button"
            role="radio"
            aria-checked={ch.value === value}
            aria-label={ch.ariaLabel}
            onClick={() => onChange(ch.value)}
            className={cn(
              'nm-hit shrink-0 snap-start cursor-pointer whitespace-nowrap rounded-pill border px-3 text-body font-title tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
              ch.value === value ? 'border-accent-fill bg-accent-fill text-on-fill' : 'border-border bg-surface text-fg',
            )}
            style={{ height: '2.25rem' }} // 36 px visual; area sentuh 44 px dari nm-hit
          >
            {ch.label}
          </button>
        ))}
      </div>
    </div>
  )
}
