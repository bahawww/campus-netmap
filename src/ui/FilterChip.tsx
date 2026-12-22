import { useRef, type ReactNode } from 'react'
import { useVelocityTilt } from '../formwork/spring'
import { Check, X } from '../icons'
import { cn } from './cn'
import { FOCUS } from './control'

export type FilterChipSize = 'sm' | 'md'

// Token B (forms.html §13 chip filter): kapsul sm 28 / md 32, padding 12 (sisi ikon 8), teks 13/20 medium, garis tegas, isi permukaan.
// Hover muted. Terpilih: tint aksen + garis aksen 40% + teks aksen, ikon depan diganti centang 16. Jumlah 400 abu (terpilih aksen).
// Nonaktif pudar 40%. Layar sentuh: 44 (aturan 10).
const SIZE: Record<FilterChipSize, string> = { sm: 'h-7 coarse:h-11', md: 'h-8 coarse:h-11' }

/**
 * Chip filter yang bisa diklik (bukan tag statis). Bawaan tombol toggle (aria-pressed); `role="radio"` untuk satu pilihan
 * dalam grup (pembungkus role="radiogroup" milik pemanggil). Sebut jumlah di `count`; `onRemove` = tombol hapus 16 di kanan.
 */
export function FilterChip({ label, size, isSelected, onChange, count, icon, isDisabled, role, onRemove, className }: {
  label: string
  size: FilterChipSize
  isSelected: boolean
  /** Dipanggil dengan keadaan berikutnya (radio selalu true). */
  onChange: (selected: boolean) => void
  count?: number | string
  /** Ikon depan 16 (mis. titik status atau ikon jenis); diganti centang saat terpilih. */
  icon?: ReactNode
  isDisabled?: boolean
  role?: 'radio'
  /** Tombol hapus kecil di kanan (chip filter aktif yang bisa dicabut). */
  onRemove?: () => void
  className?: string
}) {
  const btnRef = useRef<HTMLButtonElement>(null)
  useVelocityTilt(btnRef, { enabled: !isDisabled, maxDeg: 2.5 })
  const radio = role === 'radio'
  const lead = isSelected ? <Check aria-hidden="true" className="size-4 shrink-0" /> : icon
  return (
    <span className={cn('inline-flex shrink-0 items-center', isDisabled && 'opacity-40', className)}>
      <button
        ref={btnRef}
        type="button"
        role={radio ? 'radio' : undefined}
        aria-checked={radio ? isSelected : undefined}
        aria-pressed={radio ? undefined : isSelected}
        disabled={isDisabled}
        onClick={() => onChange(radio ? true : !isSelected)}
        data-selected={isSelected ? '' : undefined}
        className={cn(
          'inline-flex cursor-pointer items-center gap-2 rounded-pill border text-caption font-emphasis whitespace-nowrap select-none ctl-motion ui-velocity-tilt ui-press disabled:cursor-not-allowed',
          SIZE[size],
          lead ? 'ps-2' : 'ps-3',
          onRemove ? 'pe-7' : 'pe-3',
          isSelected
            ? 'border-interactive/40 bg-surface-selected text-interactive hover:not-disabled:bg-surface-hover active:not-disabled:bg-surface-active'
            : 'border-line-strong bg-surface text-fg hover:not-disabled:bg-surface-hover active:not-disabled:bg-surface-active',
          FOCUS,
        )}
      >
        {lead && <span aria-hidden="true" className={cn('inline-flex size-4 shrink-0 items-center justify-center', isSelected ? 'text-interactive' : 'text-fg-subtle')}>{lead}</span>}
        <span>{label}</span>
        {count !== undefined && <span className={cn('font-body tabular-nums slashed-zero', isSelected ? 'text-interactive' : 'text-fg-subtle')}>{count}</span>}
      </button>
      {onRemove && (
        <button
          type="button"
          aria-label={`Hapus filter ${label}`}
          disabled={isDisabled}
          onClick={onRemove}
          className={cn('-ms-6 inline-flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-full', isSelected ? 'text-interactive' : 'text-fg-subtle hover:text-fg', FOCUS)}
        >
          <X aria-hidden="true" className="size-3 shrink-0" />
        </button>
      )}
    </span>
  )
}
