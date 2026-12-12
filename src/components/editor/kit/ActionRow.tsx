import type { MouseEvent } from 'react'
import { Kbd } from '@astryxdesign/core/Kbd'
import { ChevronDown, ChevronRight, type Icon } from '../../../icons'
import { cx } from '../../../ui'

export interface ActionRowProps {
  icon?: Icon
  label: string
  /** pintasan, format Kbd Astryx: "ctrl+j", "delete", "s" */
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
      className={cx(
        'flex h-8 w-full cursor-pointer items-center gap-2.5 rounded-ctl px-2 text-left text-body transition-colors duration-(--motion-dur-fast) ease-(--motion-ease-out) motion-reduce:transition-none enabled:hover:bg-(--color-surface) focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-(--color-accent) disabled:cursor-default disabled:opacity-40 pointer-coarse:h-11',
        danger ? 'text-(--color-error)' : 'text-(--color-fg)',
      )}
    >
      {Ic && <Ic className={cx('size-4 shrink-0', !danger && 'text-(--color-muted)')} aria-hidden />}
      <span className="min-w-0 flex-1 truncate" title={label}>{label}</span>
      {kbd && <span className="pointer-coarse:hidden"><Kbd keys={kbd} /></span>}
      {hasSubmenu && <ChevronRight aria-hidden className="size-4 shrink-0 text-(--color-muted)" />}
      {expanded !== undefined && !hasSubmenu && <ChevronDown aria-hidden className={cx('size-4 shrink-0 text-(--color-muted) transition-transform motion-reduce:transition-none', expanded && 'rotate-180')} />}
    </button>
  )
}
