// Fixture: yang TIDAK boleh diubah diam-diam (fungsi dinamis, off-grid, token tak dikenal, pseudo-elemen, xstyle, komponen, keyframes, tabrakan, className ada)
import type { ReactNode } from 'react'
import * as stylex from '@stylexjs/stylex'
import { c, r } from '../../../src/styles/app.stylex'
import { colorVars } from '@astryxdesign/core/theme/tokens.stylex'

// TODO(tw): keyframes -> @keyframes + --animate-* di app/globals.css
const spin = stylex.keyframes({ to: { transform: 'rotate(360deg)' } })

function Panel({ xstyle, children }: { xstyle?: stylex.StyleXStyles; children: ReactNode }) {
  return <section {...stylex.props(xstyle)}>{children}</section>
}

const s = stylex.create({
  // TODO(tw): call:entry:off-grid:paddingBlock:0.375rem
  ok: { display: 'flex', gap: 8, color: c.fg },
  // TODO(tw): dynamic-fn
  dyn: (w: number) => ({ width: w }),
  // TODO(tw): off-grid:paddingBlock:0.375rem
  odd: { paddingBlock: '0.375rem', color: c.muted },
  // TODO(tw): token-missing:--color-background-muted
  muted: { backgroundColor: colorVars['--color-background-muted'], borderRadius: r.card },
  // TODO(tw): pseudo-element:::after
  mark: { position: 'relative', '::after': { content: '""', position: 'absolute', inset: 0 } },
  // TODO(tw): dynamic-value:animationName
  spinner: { animationName: spin, animationDuration: '1s' },
  // TODO(tw): call:conflict:padding/paddingTop
  pad: { padding: 8 },
  // TODO(tw): call:conflict:padding/paddingTop
  padTop: { paddingTop: 12 },
  // TODO(tw): xstyle
  forX: { color: c.fg },
  // TODO(tw): call:spread-on-component
  shared: { margin: 0 },
  // TODO(tw): call:className-conflict
  clash: { color: c.accent },
})

export function Left({ n, children }: { n: number; children: ReactNode }) {
  return (
    <div>
      <div className="flex gap-2 text-fg" />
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
