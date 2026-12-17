// @vitest-environment happy-dom
// dihapus di Fase 4, pengganti: tidak ada, khusus ToggleButton Astryx; ToggleButton baru dijaga tests/ui/
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { cleanup, render, screen } from '@testing-library/react'
import { ToggleButton } from '@astryxdesign/core/ToggleButton'
import { afterEach, expect, test } from 'vitest'
import { Tree } from '../../src/components/editor/lapisan/Tree'
import type { TNode } from '../../src/components/editor/lapisan/model'
import { stylexOptions } from '../../stylex.options'

afterEach(cleanup)

const ROOT = join(import.meta.dirname, '../..')
const req = createRequire(join(ROOT, 'node_modules/@stylexjs/babel-plugin/package.json'))
const babel = req('@babel/core') as typeof import('@babel/core')
const astryxCss = readFileSync(join(ROOT, 'node_modules/@astryxdesign/core/dist/astryx.css'), 'utf8')

/** class -> CSS rule text, for every StyleX rule the compiler emits for one app source file. */
function appRules(file: string): Map<string, string> {
  const out = babel.transformSync(readFileSync(join(ROOT, file), 'utf8'), {
    filename: join(ROOT, file), babelrc: false, configFile: false,
    plugins: [req.resolve('@babel/plugin-syntax-jsx'), [req.resolve('@babel/plugin-syntax-typescript'), { isTSX: true }],
      [req.resolve('@stylexjs/babel-plugin'), { ...stylexOptions, dev: false, runtimeInjection: false, unstable_moduleResolution: { type: 'commonJS', rootDir: ROOT } }]],
  })!
  const rules = (out.metadata as { stylex: [string, { ltr: string }, number][] }).stylex
  return new Map(rules.map(([cls, { ltr }]) => [cls, ltr]))
}

/** CSS properties an Astryx class sets outside any @media / pseudo condition. */
const astryxProps = (cls: string) =>
  [...astryxCss.matchAll(new RegExp(`(?<![\\w-])\\.${cls}(?::not\\(#\\\\#\\))*\\{([^}]*)\\}`, 'g'))].flatMap((m) => m[1].split(';').map((d) => d.split(':')[0]))

// Gate S9: xstyle `minWidth: { default: null, ... }` on the Lapisan eye/lock ToggleButtons made StyleX drop Astryx's
// min-width class (0px -> auto) without an unconditional replacement. StyleX may swap an Astryx class for an app class
// (different prefix), but every property the dropped class set must still be set unconditionally by an app class.
test('Lapisan eye button: every Astryx ToggleButton base property still set unconditionally', () => {
  const node: TNode = { key: 'k', level: 1, kind: 'cat', label: 'Dinding', cat: 'walls' as never }
  render(<>
    <ToggleButton size="sm" isIconOnly isPressed label="Polos" icon={<i />} onPressedChange={() => {}} />
    <Tree label="t" nodes={[node]} selected={new Set()} onActivate={() => {}} onToggle={() => {}} onEye={() => {}} onLock={() => {}} />
  </>)
  const classes = (name: string) => new Set(screen.getByRole('button', { name }).className.split(/\s+/).filter(Boolean))
  const bare = classes('Polos'), inTree = classes('Tampilkan Dinding')
  const app = appRules('src/components/editor/lapisan/Tree.tsx')
  const unconditional = [...inTree].map((c) => app.get(c)).filter((r): r is string => !!r && r.startsWith('.'))
    .filter((r) => /^\.[\w-]+\{/.test(r)).map((r) => r.slice(r.indexOf('{') + 1).split(':')[0])
  const lost = [...bare].filter((c) => !inTree.has(c))
  const uncovered = lost.flatMap((c) => astryxProps(c).filter((p) => !unconditional.includes(p)).map((p) => `${c}:${p}`))
  expect(uncovered).toEqual([])
})
