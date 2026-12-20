import type { MouseEvent } from 'react'
import { Kbd } from '../../../ui'
import { ChevronDown, ChevronRight, type Icon } from '../../../icons'
import { cn } from '../../../ui/cn'

export interface ActionRowProps {
  icon?: Icon
  label: string
  /** pintasan, format Kbd: "ctrl+j", "delete", "s" */
  kbd?: string
  danger?: boolean
  disabled?: boolean
  /** baris pembuka bagian sebaris: aria-expanded + panah */
  expanded?: boolean
  /** role=menuitem untuk menu klik kanan; bawaan tombol biasa */
  role?: 'menuitem'
  /** baris pembuka submenu: panah kanan, aria-haspopup */
  hasSubmenu?: boolean
  /** roving tabindex di menu */
  tabIndex?: number
  onClick: (e: MouseEvent<HTMLButtonElement>) => void
}

export function ActionRow({ icon: Ic, label, kbd, danger, disabled, expanded, hasSubmenu, role, tabIndex, onClick }: ActionRowProps) {
  return (
    <button
      type="button"
      role={role}
      tabIndex={tabIndex}
      disabled={disabled}
      aria-keyshortcuts={kbd}
      aria-haspopup={hasSubmenu ? 'menu' : undefined}
      aria-expanded={expanded}
      onClick={onClick}
      className={cn('flex h-8 w-full items-center gap-3 px-2 text-left rounded-inset cursor-pointer coarse:h-11 disabled:cursor-default disabled:opacity-40 enabled:hover:bg-surface-subtle text-caption transition-colors duration-fast ease-out motion-reduce:transition-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-interactive', danger ? 'text-status-danger' : 'text-fg')}
    >
      {Ic && <Ic className={cn('w-4 h-4 shrink-0', !danger && 'text-fg-subtle')} aria-hidden />}
      <span className="min-w-0 flex-1 truncate" title={label}>{label}</span>
      {kbd && <span className="coarse:hidden"><Kbd keys={kbd} /></span>}
      {hasSubmenu && <ChevronRight aria-hidden className="w-4 h-4 shrink-0 text-fg-subtle" />}
      {expanded !== undefined && !hasSubmenu && <ChevronDown aria-hidden className={cn('w-4 h-4 shrink-0 text-fg-subtle transition-transform duration-150 motion-reduce:transition-none', expanded && 'rotate-180')} />}
    </button>
  )
}

