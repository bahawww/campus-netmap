import type { MouseEvent } from 'react'
import type { Icon } from '../../../icons'
import { cn } from '../../../ui/cn'

export interface ChipButtonProps {
  icon?: Icon
  label: string
  disabled?: boolean
  /** tombol sakelar (alat aktif): aria-pressed + isi aksen */
  pressed?: boolean
  onClick: (e: MouseEvent<HTMLButtonElement>) => void
}

export const ChipButton = ({ icon: Ic, label, disabled, pressed, onClick }: ChipButtonProps) => (
  <button
    type="button"
    disabled={disabled}
    aria-pressed={pressed}
    onClick={onClick}
    className={cn(
      'flex h-7.5 coarse:h-11 cursor-pointer items-center gap-2 rounded-pill border px-3 whitespace-nowrap text-fg text-caption font-title disabled:cursor-default disabled:opacity-40',
      'transition-colors duration-fast ease-out motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
      pressed ? 'border-accent bg-surface-accent enabled:hover:bg-surface' : 'border-border bg-bg enabled:hover:bg-surface',
    )}
  >
    {Ic && <Ic className="w-4 h-4 text-muted" aria-hidden />}
    {label}
  </button>
)
