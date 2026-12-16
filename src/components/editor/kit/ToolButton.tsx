import type { MouseEvent } from 'react'
import { Tooltip } from '@astryxdesign/core/Tooltip'
import { Kbd } from '@astryxdesign/core/Kbd'
import type { Icon } from '../../../icons'
import * as stylex from '@stylexjs/stylex'
import { bp, c, r } from '../../../styles/app.stylex'
import { k } from './base'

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
        {...stylex.props(s.btn, k.colors, k.ring, mobile ? s.mobile : s.desk, active ? s.on : s.off)}
      >
        <Ic {...stylex.props(k.i20)} aria-hidden />
        {showKbd && <span aria-hidden {...stylex.props(s.kbd, active ? s.kbdOn : s.kbdOff)} style={{ fontSize: 'var(--text-micro)' }}>{kbd}</span>}
        {hasVariants && <span aria-hidden {...stylex.props(s.tri)} />}
      </button>
  )
  // sentuh: tanpa tooltip hover (di iOS tertinggal menempel setelah diketuk); nama tetap lewat aria-label
  if (mobile) return button
  return <Tooltip content={<span {...stylex.props(s.tip)}>{label}{showKbd && <Kbd keys={kbd} />}</span>}>{button}</Tooltip>
}

const s = stylex.create({
  btn: {
    position: 'relative', display: 'grid', flexShrink: 0, placeItems: 'center', borderRadius: r.pill,
    cursor: { default: 'pointer', ':disabled': 'default' }, opacity: { default: null, ':disabled': 0.35 },
  },
  desk: { width: { default: 42, [bp.coarse]: '2.75rem' }, height: { default: 42, [bp.coarse]: '2.75rem' } },
  mobile: { width: '2.75rem', height: '2.75rem', scrollSnapAlign: 'start' },
  on: { backgroundColor: c.accentFill, color: c.onFill },
  off: {
    color: { default: c.muted, ':enabled:hover': { default: null, [bp.hover]: c.fg } },
    backgroundColor: { default: null, ':enabled:hover': { default: null, [bp.hover]: c.surface } },
  },
  kbd: { position: 'absolute', right: 3, bottom: 2, fontFamily: 'var(--font-mono)', lineHeight: 1 },
  kbdOn: { color: 'color-mix(in oklab, var(--color-on-fill) 80%, transparent)' },
  kbdOff: { color: c.subtle },
  tri: { position: 'absolute', top: 3, right: 3, borderWidth: 3, borderStyle: 'solid', borderColor: 'transparent', borderTopColor: 'currentColor', borderRightColor: 'currentColor', opacity: 0.55 },
  tip: { display: 'inline-flex', alignItems: 'center', gap: '0.5rem' },
})
