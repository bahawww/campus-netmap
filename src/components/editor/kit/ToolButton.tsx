import type { MouseEvent } from 'react'
import { Tooltip, Kbd } from '../../../ui'
import type { Icon } from '../../../icons'
import { cn } from '../../../ui/cn'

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
        className={cn(
          'relative grid shrink-0 cursor-pointer place-items-center rounded-pill disabled:cursor-default disabled:opacity-35',
          'transition-colors duration-fast ease-out motion-reduce:transition-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent',
          mobile ? 'h-11 w-11 snap-start' : 'h-10.5 w-10.5 coarse:h-11 coarse:w-11',
          active ? 'bg-accent-fill text-on-fill' : 'text-muted enabled:hover:bg-surface enabled:hover:text-fg',
        )}
      >
        <Ic className="w-5 h-5" aria-hidden />
        {showKbd && <span aria-hidden className={cn('absolute right-0.75 bottom-0.5 font-mono text-micro leading-none', active ? 'text-on-fill/80' : 'text-subtle')}>{kbd}</span>}
        {hasVariants && <span aria-hidden className="absolute top-0.75 right-0.75 border-3 border-transparent border-t-current border-r-current opacity-55" />}
      </button>
  )
  // sentuh: tanpa tooltip hover (di iOS tertinggal menempel setelah diketuk); nama tetap lewat aria-label
  if (mobile) return button
  return <Tooltip content={<span className="inline-flex items-center gap-2">{label}{showKbd && <Kbd keys={kbd} />}</span>}>{button}</Tooltip>
}
