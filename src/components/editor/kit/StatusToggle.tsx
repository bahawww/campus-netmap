import * as stylex from '@stylexjs/stylex'
import { bp, c, r } from '../../../styles/app.stylex'
import { fw, t } from '../../../styles/ui'
import { k } from './base'

export interface StatusToggleProps {
  label: string
  on: boolean
  onChange: (on: boolean) => void
  /** nilai di samping label, mis. "0,5 m" */
  detail?: string
  title?: string
}

// Sakelar teks bilah status: titik 6 px terisi aksen bila aktif, cincin bila mati
export function StatusToggle({ label, on, onChange, detail, title }: StatusToggleProps) {
  return (
    <button
      type="button"
      aria-pressed={on}
      title={title}
      onClick={() => onChange(!on)}
      {...stylex.props(s.btn, t.caption, fw.title, k.colors, k.ring, on ? s.fg : s.muted)}
    >
      <span aria-hidden {...stylex.props(s.dot, on ? s.dotOn : s.dotOff)} />
      {label}{detail && <span {...stylex.props(s.detail)}>{detail}</span>}
    </button>
  )
}

const s = stylex.create({
  btn: {
    display: 'flex', height: { default: '1.75rem', [bp.coarse]: '2.75rem' }, cursor: 'pointer', alignItems: 'center', gap: '0.5rem',
    borderRadius: r.pill, paddingInline: '0.5rem', whiteSpace: 'nowrap',
    backgroundColor: { default: null, ':hover': { default: null, [bp.hover]: c.surface } },
  },
  fg: { color: c.fg },
  muted: { color: c.muted },
  dot: { width: '0.375rem', height: '0.375rem', flexShrink: 0, borderRadius: r.pill },
  dotOn: { backgroundColor: c.accent },
  dotOff: { borderWidth: 1, borderStyle: 'solid', borderColor: c.muted },
  detail: { fontWeight: 'var(--font-weight-body)', fontVariantNumeric: 'tabular-nums' },
})
