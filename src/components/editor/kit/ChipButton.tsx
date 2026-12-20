import type { MouseEvent } from 'react'
import { Check, type Icon } from '../../../icons'
import { cn } from '../../../ui/cn'

export interface ChipButtonProps {
  icon?: Icon
  label: string
  disabled?: boolean
  /** tombol sakelar (chip filter, alat aktif): aria-pressed + isi aksen tipis dan centang */
  pressed?: boolean
  onClick: (e: MouseEvent<HTMLButtonElement>) => void
}

// Chip filter kapsul 28 px (44 di layar sentuh). Terpilih = surface-accent, teks aksen, centang 12 px di kiri; lepas = garis rambut, teks abu.
export const ChipButton = ({ icon: Ic, label, disabled, pressed, onClick }: ChipButtonProps) => (
  <button
    type="button"
    disabled={disabled}
    aria-pressed={pressed}
    onClick={onClick}
    className={cn(
      'inline-flex h-7 coarse:h-11 shrink-0 cursor-pointer items-center gap-1 rounded-pill border px-3 whitespace-nowrap text-caption font-emphasis disabled:cursor-default disabled:opacity-40',
      'transition-colors duration-fast ease-out motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive',
      pressed ? 'border-transparent bg-surface-selected text-interactive' : 'border-line text-fg-muted enabled:hover:bg-surface-subtle enabled:hover:text-fg',
    )}
  >
    {pressed ? <Check className="w-3 h-3 shrink-0" aria-hidden /> : Ic && <Ic className="w-3 h-3 shrink-0" aria-hidden />}
    {label}
  </button>
)
