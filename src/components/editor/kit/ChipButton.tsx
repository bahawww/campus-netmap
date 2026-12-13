import type { MouseEvent } from 'react'
import * as stylex from '@stylexjs/stylex'
import type { Icon } from '../../../icons'
import { bp, c, r } from '../../../styles/app.stylex'
import { fw, t } from '../../../styles/ui'
import { k } from './base'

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
    {...stylex.props(s.chip, t.caption, fw.title, k.colors, k.ring, pressed && s.on)}
  >
    {Ic && <Ic {...stylex.props(k.i16, s.icon)} aria-hidden />}
    {label}
  </button>
)


const s = stylex.create({
  chip: {
    display: 'flex', height: { default: 30, [bp.coarse]: '2.75rem' }, cursor: { default: 'pointer', ':disabled': 'default' }, alignItems: 'center', gap: '0.375rem',
    borderRadius: r.ctl, borderWidth: 1, borderStyle: 'solid', borderColor: c.border, paddingInline: '0.625rem',
    whiteSpace: 'nowrap', color: c.fg,
    backgroundColor: { default: c.bg, ':enabled:hover': { default: null, [bp.hover]: c.surface } },
    opacity: { default: null, ':disabled': 0.4 },
  },
  on: { borderColor: c.accent, backgroundColor: { default: c.surfaceAccent, ':enabled:hover': { default: null, [bp.hover]: c.surface } } },
  icon: { color: c.muted },
})
