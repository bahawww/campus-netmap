// Regresi swarm Tailwind -> StyleX (gate S2, S3, S10): rounded-full Tailwind = calc(infinity * 1px), dihitung Chrome
// 3.35544e7px. Tiga worker menulis tiga pengganti berbeda (9999, 2147483647, 'calc(infinity * 1px)'); 9999 menggeser
// computed style. Satu sumber: token --radius-pill di @theme app/globals.css (kelas rounded-pill). Tes ini menolak angka
// radius "besar" lain di src.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'

const ROOT = join(import.meta.dirname, '../..')
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p] })
// Radius literal >= 999 (angka, '...px', atau calc(infinity ...)) di luar token pil
const BIG = /(?:borderRadius|border-radius)\s*[:=]\s*['"`]?(?:\d{4,}(?:px)?|calc\(infinity[^'"`]*\)|var\(--radius-full)/
const isBig = (line: string) => BIG.test(line)

describe('radius bundar', () => {
  it('pil = token --radius-pill (980px) di @theme', () => {
    expect(readFileSync(join(ROOT, 'app/globals.css'), 'utf8')).toMatch(/^\s*--radius-pill: 980px;/m)
  })

  it('tidak ada radius bundar buatan sendiri di src', () => {
    const bad = walk(join(ROOT, 'src')).filter((f) => /\.tsx?$/.test(f))
      .flatMap((f) => readFileSync(f, 'utf8').split('\n').map((l, i) => [f, i + 1, l] as const).filter(([, , l]) => isBig(l)))
      .map(([f, n, l]) => `${f.slice(ROOT.length + 1)}:${n}: ${l.trim()}`)
    expect(bad).toEqual([])
  })

  it('properti: detektor menangkap setiap angka radius >= 1000 dalam bentuk apa pun', () => {
    fc.assert(fc.property(fc.integer({ min: 1000, max: 2 ** 31 - 1 }), fc.constantFrom('', 'px'), fc.boolean(), (n, unit, quoted) => {
      const v = quoted ? `'${n}${unit}'` : `${n}`
      expect(isBig(`  dot: { borderRadius: ${v} },`)).toBe(true)
    }))
    expect(isBig("  dot: { borderRadius: 'var(--radius-pill)' },")).toBe(false)
  })
})
