// dihapus di Fase 4, pengganti: tidak ada, khusus aturan @container StyleX (Tailwind menyusun varian sendiri)
// Regresi swarm Tailwind -> StyleX (Access): beberapa kondisi @container pada SATU properti punya prioritas StyleX yang sama,
// jadi urutan rule di CSS akhir tidak mengikuti urutan kunci. Dua rentang tumpang tindih (>= 32rem dan >= 56rem) membuat
// yang salah menang: grid filter log tetap 2 kolom di wadah lebar. Rentang harus saling lepas: '(32rem <= width < 56rem)'.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import ts from 'typescript'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'

const ROOT = join(import.meta.dirname, '../..')
type Range = { min: number; max: number }

/** '@container (width >= 56rem)' atau '@container (32rem <= width < 56rem)' -> rentang rem; selain itu null. */
export function parseRange(q: string): Range | null {
  let m = /^@container \(width >= ([\d.]+)rem\)$/.exec(q)
  if (m) return { min: +m[1], max: Infinity }
  m = /^@container \(([\d.]+)rem <= width < ([\d.]+)rem\)$/.exec(q)
  return m ? { min: +m[1], max: +m[2] } : null
}
export const overlap = (a: Range, b: Range) => a.min < b.max && b.min < a.max

const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p] })

/** Properti yang punya >= 2 kunci @container yang rentangnya tumpang tindih (kunci dari literal atau konstanta string di file yang sama). */
function overlapping(file: string): string[] {
  const text = readFileSync(file, 'utf8')
  if (!text.includes('@container')) return []
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const consts = new Map<string, string>()
  const bad: string[] = []
  const visit = (n: ts.Node) => {
    if (ts.isVariableDeclaration(n) && ts.isIdentifier(n.name) && n.initializer && ts.isStringLiteralLike(n.initializer)) consts.set(n.name.text, n.initializer.text)
    if (ts.isPropertyAssignment(n) && ts.isObjectLiteralExpression(n.initializer)) {
      const ranges = n.initializer.properties.flatMap((p) => {
        if (!ts.isPropertyAssignment(p)) return []
        const k = ts.isComputedPropertyName(p.name) ? (ts.isIdentifier(p.name.expression) ? consts.get(p.name.expression.text) : undefined) : ts.isStringLiteral(p.name) ? p.name.text : undefined
        const r = k ? parseRange(k) : null
        return r ? [r] : []
      })
      for (let i = 0; i < ranges.length; i++) for (let j = i + 1; j < ranges.length; j++) if (overlap(ranges[i], ranges[j])) bad.push(`${file}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1}`)
    }
    ts.forEachChild(n, visit)
  }
  visit(sf)
  return bad
}

describe('rentang @container pada satu properti', () => {
  it('overlap: simetris, dan rentang >= bertingkat selalu tumpang tindih', () => {
    fc.assert(fc.property(fc.integer({ min: 1, max: 80 }), fc.integer({ min: 1, max: 80 }), (a, b) => {
      const x = { min: a, max: Infinity }, y = { min: b, max: Infinity }
      expect(overlap(x, y)).toBe(true)
      expect(overlap(x, y)).toBe(overlap(y, x))
    }))
    expect(overlap({ min: 32, max: 56 }, { min: 56, max: Infinity })).toBe(false)
  })
  it('tidak ada kondisi @container yang saling tumpang di src', () => {
    expect(walk(join(ROOT, 'src')).filter((f) => /\.tsx?$/.test(f)).flatMap(overlapping)).toEqual([])
  })
  it('mendeteksi pola lama (Access: >= 32rem + >= 56rem)', () => {
    expect(overlap(parseRange('@container (width >= 32rem)')!, parseRange('@container (width >= 56rem)')!)).toBe(true)
  })
})
