import type { MouseEvent } from 'react'
import type { Icon } from '../../../icons'
import { cx } from '../../../ui'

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
    className={cx('flex h-[30px] cursor-pointer items-center gap-1.5 pointer-coarse:h-11 rounded-ctl border border-(--color-border) bg-(--color-bg) px-2.5 text-caption font-title whitespace-nowrap text-(--color-fg) transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) motion-reduce:transition-none enabled:hover:bg-(--color-surface) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-accent) disabled:cursor-default disabled:opacity-40 pointer-coarse:h-11', pressed && 'border-(--color-accent) bg-(--color-surface-accent)')}
  >
    {Ic && <Ic className="size-4 text-(--color-muted)" aria-hidden />}
    {label}
  </button>
)
