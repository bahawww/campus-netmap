import type { MouseEvent } from 'react'
import { Kbd } from '@astryxdesign/core/Kbd'
import { ChevronDown, ChevronRight, type Icon } from '../../../icons'
import * as stylex from '@stylexjs/stylex'
import { bp, c, r } from '../../../styles/app.stylex'
import { t, u } from '../../../styles/ui'
import { k } from './base'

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
      {...stylex.props(s.row, t.body, k.colors, k.ringIn, danger ? s.danger : s.fg)}
    >
      {Ic && <Ic {...stylex.props(k.i16, k.shrink, !danger && k.muted)} aria-hidden />}
      <span {...stylex.props(s.label, u.truncate)} title={label}>{label}</span>
      {kbd && <span {...stylex.props(s.kbd)}><Kbd keys={kbd} /></span>}
      {hasSubmenu && <ChevronRight aria-hidden {...stylex.props(k.i16, k.shrink, k.muted)} />}
      {expanded !== undefined && !hasSubmenu && <ChevronDown aria-hidden {...stylex.props(k.i16, k.shrink, k.muted, k.turn, expanded && k.flip)} />}
    </button>
  )
}

const s = stylex.create({
  row: {
    display: 'flex', height: { default: '2rem', [bp.coarse]: '2.75rem' }, width: '100%', alignItems: 'center', gap: '0.625rem', paddingInline: '0.5rem', textAlign: 'left',
    borderRadius: r.ctl,
    cursor: { default: 'pointer', ':disabled': 'default' },
    opacity: { default: null, ':disabled': 0.4 },
    backgroundColor: { default: null, ':enabled:hover': { default: null, [bp.hover]: c.surface } },
  },
  fg: { color: c.fg },
  danger: { color: c.error },
  label: { minWidth: 0, flex: 1 },
  kbd: { display: { default: null, [bp.coarse]: 'none' } },
})
