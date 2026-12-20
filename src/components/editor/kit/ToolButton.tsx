import type { MouseEvent } from 'react'
import { Tooltip, Kbd } from '../../../ui'
import type { Icon } from '../../../icons'
import { cn } from '../../../ui/cn'

export interface ToolButtonProps {
  icon: Icon
  label: string
  /** huruf pintasan, tampil di tooltip */
  kbd?: string
  active?: boolean
  /** alat punya varian: segitiga kecil di pojok kanan atas */
  hasVariants?: boolean
  disabled?: boolean
  /** strip sentuh: 44 px, tanpa label pintasan, snap-start untuk gulir horizontal */
  mobile?: boolean
  onClick?: (e: MouseEvent<HTMLButtonElement>) => void
}

// Tombol dok 40 px (44 di layar sentuh): aktif = isi tinta + ikon on-ink, lainnya ikon abu dan hover muted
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
        className={cn(
          'relative grid shrink-0 cursor-pointer place-items-center rounded-pill disabled:cursor-default disabled:opacity-35',
          'transition-colors duration-fast ease-out motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-interactive',
          mobile ? 'h-11 w-11 snap-start' : 'h-10 w-10 coarse:h-11 coarse:w-11',
          active ? 'bg-action text-on-action' : 'text-fg-muted enabled:hover:bg-surface-subtle enabled:hover:text-fg',
        )}
      >
        <Ic className={cn('shrink-0', mobile ? 'w-5 h-5' : 'w-4.5 h-4.5')} aria-hidden />
        {hasVariants && <span aria-hidden className="absolute top-0.75 right-0.75 border-3 border-transparent border-t-current border-r-current opacity-55" />}
      </button>
  )
  // sentuh: tanpa tooltip hover (di iOS tertinggal menempel setelah diketuk); nama tetap lewat aria-label
  if (mobile) return button
  return <Tooltip content={<span className="inline-flex items-center gap-2">{label}{showKbd && <Kbd keys={kbd} />}</span>}>{button}</Tooltip>
}
