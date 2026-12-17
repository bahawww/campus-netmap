// Fixture: yang TIDAK boleh diubah diam-diam (fungsi dinamis, off-grid, token tak dikenal, pseudo-elemen, xstyle, komponen, keyframes, tabrakan, className ada)
import type { ReactNode } from 'react'
import * as stylex from '@stylexjs/stylex'
import { c, r } from '../../../src/styles/app.stylex'
import { colorVars } from '@astryxdesign/core/theme/tokens.stylex'

const spin = stylex.keyframes({ to: { transform: 'rotate(360deg)' } })

function Panel({ xstyle, children }: { xstyle?: stylex.StyleXStyles; children: ReactNode }) {
  return <section {...stylex.props(xstyle)}>{children}</section>
}

const s = stylex.create({
  ok: { display: 'flex', gap: 8, color: c.fg },
  dyn: (w: number) => ({ width: w }),
  odd: { paddingBlock: '0.375rem', color: c.muted },
  muted: { backgroundColor: colorVars['--color-background-muted'], borderRadius: r.card },
  mark: { position: 'relative', '::after': { content: '""', position: 'absolute', inset: 0 } },
  spinner: { animationName: spin, animationDuration: '1s' },
  pad: { padding: 8 },
  padTop: { paddingTop: 12 },
  forX: { color: c.fg },
  shared: { margin: 0 },
  clash: { color: c.accent },
})

export function Left({ n, children }: { n: number; children: ReactNode }) {
  return (
    <div>
      <div {...stylex.props(s.ok)} />
      <div {...stylex.props(s.ok, s.odd)} />
      <div {...stylex.props(s.dyn(n))} />
      <div {...stylex.props(s.muted)} />
      <div {...stylex.props(s.mark)} />
      <i {...stylex.props(s.spinner)} />
      <div {...stylex.props(s.pad, s.padTop)} />
      <div {...stylex.props(s.ok, s.clash)} className="x" />
      <Panel xstyle={s.forX}>{children}</Panel>
      <Panel {...stylex.props(s.shared)}>{children}</Panel>
    </div>
  )
}
