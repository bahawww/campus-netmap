import type { MouseEvent } from 'react'
import { Tooltip } from '@astryxdesign/core/Tooltip'
import { Kbd } from '@astryxdesign/core/Kbd'
import type { Icon } from '../../../icons'
import { cx } from '../../../ui'

export interface ToolButtonProps {
  icon: Icon
  label: string
  /** huruf pintasan, tampil mono 9 px di pojok kanan bawah dan di tooltip */
  kbd?: string
  active?: boolean
  /** alat punya varian: segitiga kecil di pojok kanan atas */
  hasVariants?: boolean
  disabled?: boolean
  /** strip sentuh: 44 px, tanpa label pintasan, snap-start untuk gulir horizontal */
  mobile?: boolean
  onClick?: (e: MouseEvent<HTMLButtonElement>) => void
}

// Tombol dok 42 px (44 di layar sentuh): aktif = isi aksen + ikon putih
export function ToolButton({ icon: Ic, label, kbd, active = false, hasVariants, disabled, mobile = false, onClick }: ToolButtonProps) {
  const showKbd = !mobile && kbd
  const button = (
      <button
        type="button"
        data-kit-tool=""
        aria-label={label}
        aria-pressed={active}
        aria-keyshortcuts={kbd}
        disabled={disabled}
        onClick={onClick}
        className={cx(
          'relative grid shrink-0 cursor-pointer place-items-center rounded-ctl transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--color-accent) disabled:cursor-default disabled:opacity-35 pointer-coarse:size-11',
          mobile ? 'size-11 snap-start' : 'size-[42px]',
          active ? 'bg-(--color-accent-fill) text-(--color-on-fill)' : 'text-(--color-muted) enabled:hover:bg-(--color-surface) enabled:hover:text-(--color-fg)',
        )}
      >
        <Ic className="size-5" aria-hidden />
        {showKbd && <span aria-hidden className={cx('absolute right-[3px] bottom-[2px] font-mono leading-none', active ? 'text-(--color-on-fill)/80' : 'text-(--color-subtle)')} style={{ fontSize: 9 }}>{kbd}</span>}
        {hasVariants && <span aria-hidden className="absolute top-[3px] right-[3px] border-[3px] border-transparent border-t-current border-r-current opacity-55" />}
      </button>
  )
  // sentuh: tanpa tooltip hover (di iOS tertinggal menempel setelah diketuk); nama tetap lewat aria-label
  if (mobile) return button
  return <Tooltip content={<span className="inline-flex items-center gap-2">{label}{showKbd && <Kbd keys={kbd} />}</span>}>{button}</Tooltip>
}
