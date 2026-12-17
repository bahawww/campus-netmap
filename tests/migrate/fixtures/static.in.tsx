// Fixture: entri statis yang dipetakan 1:1 (token, pseudo, media, ternary, && , override terurut, shared t/fw/u/kit)
import type { ReactNode } from 'react'
import * as stylex from '@stylexjs/stylex'
import { bp, c, motion, mq, r } from '../../../src/styles/app.stylex'
import { fw, t, u, withClass } from '../../../src/styles/ui'
import { kit } from '../../../src/styles/kit'

const s = stylex.create({
  card: { display: 'flex', flexDirection: 'column', gap: '0.75rem', padding: 16, borderRadius: r.card, backgroundColor: c.surface, color: c.fg, boxShadow: r.float },
  row: {
    display: 'flex', alignItems: 'center', height: r.ctlH, paddingInline: '0.75rem', color: c.muted,
    backgroundColor: { default: null, ':hover': { default: null, [bp.hover]: c.surface2 } },
    outlineStyle: { default: null, ':focus-visible': 'solid' }, outlineWidth: { default: null, ':focus-visible': 2 }, outlineOffset: { default: null, ':focus-visible': 2 }, outlineColor: { default: null, ':focus-visible': c.accent },
    transitionProperty: { default: 'color, background-color, border-color, outline-color, text-decoration-color, fill, stroke', [bp.reduce]: 'none' }, transitionDuration: motion.fast, transitionTimingFunction: motion.ease,
    opacity: { default: null, ':disabled': 0.7 }, cursor: { default: 'pointer', ':disabled': 'not-allowed' },
  },
  on: { color: c.accent, backgroundColor: c.surfaceAccent },
  off: { color: c.fg },
  grid: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', padding: { default: '1rem', [mq.phone]: '0.75rem' }, minHeight: { default: null, [bp.coarse]: '2.75rem' } },
  tint: { backgroundColor: 'color-mix(in oklab, var(--color-accent) 30%, transparent)', borderWidth: 1, borderStyle: 'solid', borderColor: c.border },
})

export function Static({ active, wide, children }: { active: boolean; wide?: boolean; children: ReactNode }) {
  return (
    <div {...stylex.props(s.card, t.caption, wide && s.grid)}>
      <button type="button" {...stylex.props(s.row, fw.title, active ? s.on : s.off)}>{children}</button>
      <span {...stylex.props(s.row, active && s.on)} />
      <p {...stylex.props(kit.hint, u.truncate)}>teks</p>
      <i {...stylex.props(s.tint)} />
      <b {...withClass('nm-material', stylex.props(s.off))} />
      <em {...stylex.props()} />
    </div>
  )
}
