// dihapus di Fase 4, pengganti: tidak ada, shorthand yang dibuang hanya masalah kompilator StyleX
// Regresi swarm Tailwind -> StyleX: compiler StyleX (0.19) diam-diam MEMBUANG beberapa shorthand (border, borderTop,
// background, animation, ...): tidak ada kelas, tidak ada error, garis rambut/latar hilang. Tes ini
// (1) menanyakan compiler sungguhan shorthand mana yang dibuang, sehingga daftar ikut benar saat StyleX di-upgrade, dan
// (2) menolak kunci itu di setiap stylex.create / stylex.keyframes di src.
import { createRequire } from 'node:module'
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'

const ROOT = join(import.meta.dirname, '../..')
const req = createRequire(join(ROOT, 'node_modules/@stylexjs/babel-plugin/package.json'))
const babel = req('@babel/core') as typeof import('@babel/core')

// Shorthand CSS yang mungkin ditulis orang; compiler yang menentukan mana yang dibuang
const CANDIDATES = [
  'border', 'borderTop', 'borderRight', 'borderBottom', 'borderLeft', 'borderBlock', 'borderInline', 'borderBlockStart',
  'borderBlockEnd', 'borderInlineStart', 'borderInlineEnd', 'borderWidth', 'borderStyle', 'borderColor', 'borderRadius',
  'background', 'animation', 'transition', 'font', 'flex', 'flexFlow', 'gap', 'grid', 'gridArea', 'gridColumn', 'gridRow',
  'gridTemplate', 'inset', 'insetInline', 'insetBlock', 'margin', 'marginInline', 'marginBlock', 'padding', 'paddingInline',
  'paddingBlock', 'outline', 'overflow', 'listStyle', 'placeItems', 'placeContent', 'placeSelf', 'columns', 'columnRule',
  'textDecoration', 'mask', 'offset', 'containIntrinsicSize', 'scrollMargin', 'scrollPadding',
]

/** Kunci yang compiler ubah jadi namespace kosong ({ $$css: true } saja). */
function droppedByCompiler(keys: string[]): string[] {
  const src = `import * as stylex from '@stylexjs/stylex'\nexport const s = stylex.create({\n${keys.map((k) => `  ${k}: { ${k}: '1px solid red' },`).join('\n')}\n})`
  const out = babel.transformSync(src, {
    filename: join(ROOT, 'src/__probe.tsx'), babelrc: false, configFile: false,
    plugins: [[req.resolve('@stylexjs/babel-plugin'), { dev: false, runtimeInjection: false, unstable_moduleResolution: { type: 'commonJS' } }]],
  })!.code!
  return keys.filter((k) => new RegExp(`\\b${k}: \\{\\s*\\$\\$css: true\\s*\\}`).test(out))
}

const DROPPED = new Set(droppedByCompiler(CANDIDATES))

const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p] })

/** Semua kunci properti (di kedalaman berapa pun) di argumen stylex.create/keyframes dalam satu file. */
function styleKeys(file: string): { key: string; line: number }[] {
  const text = readFileSync(file, 'utf8')
  if (!/stylex\.(create|keyframes)/.test(text)) return []
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const found: { key: string; line: number }[] = []
  const collect = (n: ts.Node) => {
    if (ts.isPropertyAssignment(n) && (ts.isIdentifier(n.name) || ts.isStringLiteral(n.name))) found.push({ key: n.name.text, line: sf.getLineAndCharacterOfPosition(n.getStart()).line + 1 })
    ts.forEachChild(n, collect)
  }
  const visit = (n: ts.Node) => {
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && ['create', 'keyframes'].includes(n.expression.name.text) && n.expression.expression.getText(sf) === 'stylex') {
      n.arguments.forEach(collect)
    }
    ts.forEachChild(n, visit)
  }
  visit(sf)
  return found
}

describe('shorthand StyleX yang dibuang compiler', () => {
  it('compiler memang membuang border*/background/animation (daftar tidak kosong, jadi pemindaian di bawah bermakna)', () => {
    for (const k of ['border', 'borderTop', 'borderBottom', 'background', 'animation']) expect(DROPPED, k).toContain(k)
    // longhand yang dipakai sebagai gantinya tetap menghasilkan kelas
    expect(droppedByCompiler(['borderTopWidth', 'borderTopStyle', 'borderTopColor', 'backgroundColor', 'animationName'])).toEqual([])
  })

  it('tidak ada stylex.create di src yang memakai shorthand yang dibuang', () => {
    const bad = walk(join(ROOT, 'src')).filter((f) => /\.tsx?$/.test(f))
      .flatMap((f) => styleKeys(f).filter((k) => DROPPED.has(k.key)).map((k) => `${f.slice(ROOT.length + 1)}:${k.line} ${k.key}`))
    expect(bad).toEqual([])
  })

  it('properti: pemindai menangkap shorthand terlarang di posisi bersarang mana pun', () => {
    const banned = [...DROPPED]
    fc.assert(fc.property(fc.constantFrom(...banned), fc.constantFrom('', "':hover'", "'::before'", "'@media (width >= 40rem)'"), (key, cond) => {
      const body = cond ? `{ a: { ${cond}: { ${key}: 'x' } } }` : `{ a: { ${key}: 'x' } }`
      const tmp = join(ROOT, 'node_modules/.vitest-shorthand-probe.ts')
      writeFileSync(tmp, `import * as stylex from '@stylexjs/stylex'\nconst s = stylex.create(${body})\n`)
      return styleKeys(tmp).some((k) => k.key === key)
    }), { numRuns: 40 })
  })
})
