// Pagar font: label peta memakai glyph Plus Jakarta Sans yang di-host sendiri (public/fonts/glyphs).
// Fontstack tanpa folder glyph = label hilang diam-diam di peta.
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')
const glyphDir = (stack: string) => new URL(`../public/fonts/glyphs/${stack}/`, import.meta.url)

describe('font Plus Jakarta Sans di mana-mana', () => {
  it('setiap text-font peta punya glyph di public/fonts/glyphs (min. range 0-255)', () => {
    const src = read('src/components/MapView.tsx')
    const stacks = [...src.matchAll(/'text-font': \[([^\]]+)\]/g)].flatMap((m) => [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]))
    expect(stacks.length).toBeGreaterThan(0)
    for (const s of new Set(stacks)) {
      expect(s, 'hanya Plus Jakarta Sans').toMatch(/^PlusJakartaSans-/)
      expect(existsSync(new URL('0-255.pbf', glyphDir(s))), `${s}/0-255.pbf`).toBe(true)
      expect(readdirSync(glyphDir(s)).length, `${s}: 256 range`).toBe(256)
    }
  })
  it('glyph diambil dari server sendiri, bukan CDN', () => {
    expect(read('src/components/MapView.tsx')).not.toMatch(/glyphs:\s*'https?:/)
  })
  it('PDF memuat TTF Plus Jakarta Sans yang ada di public/fonts', () => {
    const report = read('src/report.ts')
    expect(report).toContain("/fonts/PlusJakartaSans-${file}.ttf")
    for (const f of ['Regular', 'Bold']) expect(existsSync(new URL(`../public/fonts/PlusJakartaSans-${f}.ttf`, import.meta.url))).toBe(true)
  })
})
