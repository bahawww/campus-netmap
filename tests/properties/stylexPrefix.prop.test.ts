// dihapus di Fase 4, pengganti: tidak ada, tabrakan kelas StyleX-Astryx hilang bersama keduanya
// Regresi swarm Tailwind -> StyleX: Astryx dikirim sudah terkompilasi StyleX dengan awalan kelas 'x'. Dengan awalan yang
// sama, gaya app { maxWidth: 'none' } menghasilkan kelas .x1x1rfll yang juga dipakai Astryx. Salinan app di layer stylex
// (di atas astryx-base) menimpa aturan bersyarat Astryx untuk kelas itu: SegmentedControl kehilangan max-width 100%
// (:has([role=radio]:not([aria-label]))), dan sebelumnya :last-child di toast. Tes ini mengompilasi gaya acak dengan opsi
// compiler app sungguhan dan menolak setiap nama kelas yang juga ada di CSS Astryx.
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { stylexOptions } from '../../stylex.options'

const ROOT = join(import.meta.dirname, '../..')
const req = createRequire(join(ROOT, 'node_modules/@stylexjs/babel-plugin/package.json'))
const babel = req('@babel/core') as typeof import('@babel/core')

const astryxCss = readFileSync(join(ROOT, 'node_modules/@astryxdesign/core/dist/astryx.css'), 'utf8')
const ASTRYX = new Set([...astryxCss.matchAll(/\.([a-zA-Z_][\w-]*)/g)].map((m) => m[1]))

/** Nama kelas yang dihasilkan compiler (opsi app) untuk satu namespace gaya. */
function classesFor(decls: [string, string][], options: object): string[] {
  const body = decls.map(([k, v]) => `${k}: ${JSON.stringify(v)}`).join(', ')
  const src = `import * as stylex from '@stylexjs/stylex'\nexport const s = stylex.create({ a: { ${body} } })`
  const out = babel.transformSync(src, {
    filename: join(ROOT, 'src/__prefix_probe.tsx'), babelrc: false, configFile: false,
    plugins: [[req.resolve('@stylexjs/babel-plugin'), { ...options, dev: false, runtimeInjection: false, unstable_moduleResolution: { type: 'commonJS' } }]],
  })!.code!
  return [...out.matchAll(/:\s*"([^"]+)"/g)].flatMap((m) => m[1].split(' ')).filter((c) => /^[a-z][a-z0-9]{3,}$/.test(c))
}

// Pasangan properti/nilai yang lazim di app maupun di Astryx (termasuk pemicu bug: maxWidth none, display flex)
const PROPS: Record<string, string[]> = {
  maxWidth: ['none', '100%', '20rem'], minWidth: ['0', 'auto'], display: ['flex', 'grid', 'none', 'block', 'inline-flex'],
  width: ['100%', 'auto', 'max-content'], gap: ['0.5rem', 'var(--spacing-2)'], alignItems: ['center', 'stretch'],
  position: ['relative', 'absolute'], overflow: ['hidden', 'auto'], flexShrink: ['0', '1'], cursor: ['pointer', 'default'],
  borderRadius: ['var(--radius-element)', '9999px'], color: ['var(--color-text-primary)', 'inherit'], opacity: ['0', '1'],
}
const decl = fc.constantFrom(...Object.entries(PROPS)).chain(([k, vs]) => fc.constantFrom(...vs).map((v) => [k, v] as [string, string]))

describe('awalan kelas StyleX app', () => {
  it('kontrol: dengan awalan bawaan x, maxWidth none bertabrakan dengan kelas Astryx (deteksi bekerja)', () => {
    expect(classesFor([['maxWidth', 'none']], { classNamePrefix: 'x' }).some((c) => ASTRYX.has(c))).toBe(true)
  })

  it('properti: tidak ada kelas gaya app yang juga dipakai CSS Astryx', () => {
    fc.assert(fc.property(fc.uniqueArray(decl, { minLength: 1, maxLength: 6, selector: ([k]) => k }), (decls) => {
      const clash = classesFor(decls, stylexOptions).filter((c) => ASTRYX.has(c))
      expect(clash).toEqual([])
    }), { numRuns: 60 })
  })
})
