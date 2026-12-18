// dihapus di Fase 4, pengganti: tidak ada, khusus urutan @media StyleX (Tailwind menyusun varian sendiri)
// Regresi swarm Tailwind -> StyleX: StyleX 0.19 menulis ulang beberapa kunci @media pada satu properti menjadi rentang
// saling lepas dengan aturan "kunci terakhir menang". Kunci dengan min-width lebih besar yang ditulis lebih dulu
// ({ [bp.lg]: a, [bp.sm]: b }) membuat yang pertama jadi '@media not all': aturan mati tanpa error, tata letak lebar
// diam-diam hilang. Tes ini mengompilasi setiap properti ber-media di src dengan compiler sungguhan dan menolak 'not all'.
import { createRequire } from 'node:module'
import { readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import ts from 'typescript'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { bp, mq } from '../../src/styles/app.stylex'
import { stylexOptions } from '../../stylex.options'

const ROOT = join(import.meta.dirname, '../..')
const req = createRequire(join(ROOT, 'node_modules/@stylexjs/babel-plugin/package.json'))
const babel = req('@babel/core') as typeof import('@babel/core')
const plugin = req('@stylexjs/babel-plugin')
const CONSTS: Record<string, Record<string, string>> = { bp, mq }

/** CSS hasil compiler untuk satu properti dengan kunci kondisi dalam urutan yang diberikan. */
function compile(keys: string[]): string {
  const body = [`default: '0px'`, ...keys.map((k, i) => `${JSON.stringify(k)}: '${i + 1}px'`)].join(', ')
  const src = `import * as stylex from '@stylexjs/stylex'\nexport const s = stylex.create({ a: { paddingTop: { ${body} } } })`
  const r = babel.transformSync(src, {
    filename: join(ROOT, 'src/__mq_probe.tsx'), babelrc: false, configFile: false,
    plugins: [[req.resolve('@stylexjs/babel-plugin'), { ...stylexOptions, dev: false, runtimeInjection: false, unstable_moduleResolution: { type: 'commonJS' } }]],
  })!
  return plugin.processStylexRules((r.metadata as { stylex: unknown }).stylex, { useLayers: false }) as string
}
const dead = (keys: string[]) => compile(keys).includes('not all')

const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p] })

/** Objek nilai properti di src yang punya >= 2 kunci @media (literal atau [bp.x]/[mq.x]), dalam urutan tulis. */
function mediaGroups(file: string): { line: number; keys: string[] }[] {
  const text = readFileSync(file, 'utf8')
  if (!text.includes('stylex.create')) return []
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const out: { line: number; keys: string[] }[] = []
  const keyOf = (n: ts.PropertyName): string | null => {
    if (ts.isStringLiteral(n) && n.text.startsWith('@media')) return n.text
    if (ts.isComputedPropertyName(n) && ts.isPropertyAccessExpression(n.expression) && ts.isIdentifier(n.expression.expression)) {
      const v = CONSTS[n.expression.expression.text]?.[n.expression.name.text]
      return v?.startsWith('@media') ? v : null
    }
    return null
  }
  const visit = (n: ts.Node) => {
    if (ts.isObjectLiteralExpression(n)) {
      const keys = n.properties.flatMap((p) => (ts.isPropertyAssignment(p) ? [keyOf(p.name)] : [])).filter((k): k is string => !!k)
      if (keys.length >= 2) out.push({ line: sf.getLineAndCharacterOfPosition(n.getStart()).line + 1, keys })
    }
    ts.forEachChild(n, visit)
  }
  visit(sf)
  return out
}

describe('urutan kunci @media StyleX', () => {
  it('kontrol: lg sebelum sm mati di compiler, sm sebelum lg hidup', () => {
    expect(dead([bp.lg, bp.sm])).toBe(true)
    expect(dead([bp.sm, bp.lg])).toBe(false)
  })

  it('tidak ada properti di src yang kunci @media-nya dikompilasi jadi "not all"', () => {
    const groups = walk(join(ROOT, 'src')).filter((f) => /\.tsx?$/.test(f)).flatMap((f) => mediaGroups(f).map((g) => ({ ...g, f: f.slice(ROOT.length + 1) })))
    // Setelah port Fase 3, src hampir bebas StyleX, jadi groups boleh kosong. Pemindai dibuktikan pada berkas probe di bawah.
    const probe = join(tmpdir(), `mq-probe-${process.pid}.tsx`)
    writeFileSync(probe, `import * as stylex from '@stylexjs/stylex'\nconst s = stylex.create({ a: { paddingTop: { default: 0, [bp.sm]: 4, [bp.lg]: 8 } } })\n`)
    try { expect(mediaGroups(probe).map((g) => g.keys)).toEqual([[bp.sm, bp.lg]]) } finally { rmSync(probe) }
    expect(groups.filter((g) => dead(g.keys)).map((g) => `${g.f}:${g.line} ${g.keys.join(' | ')}`)).toEqual([])
  })

  it('properti: min-width naik tidak pernah mati, berapa pun titik putus yang dipilih', () => {
    const mins = [bp.sm, bp.md, bp.lg, bp.xl]
    fc.assert(fc.property(fc.subarray(mins, { minLength: 2 }), (keys) => { expect(dead(keys)).toBe(false) }), { numRuns: 20 })
  })
})
