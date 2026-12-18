// dihapus di Fase 4, pengganti: tests/tailwind/designSystem.test.ts aturan 10
// Layar sentuh: kontrol sm 44 / md 44 / lg 48; segmen SegmentedControl (src/ui) punya trek 44 dan jempol 40. Dulu tiap pemanggil memasang kelas
// nm-coarse-kids; kini satu aturan global di app/globals.css: --size-element-* = 44px di :root (pointer: coarse), dan item segmen = tinggi akar - 4 px.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = join(import.meta.dirname, '..')
const flat = (p: string) => readFileSync(join(ROOT, p), 'utf8').replace(/\s+/g, ' ')
const globals = flat('app/globals.css')
const tokens = flat('src/formwork/tokens.css')
const seg = readFileSync(join(ROOT, 'src/ui/SegmentedControl.tsx'), 'utf8')
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p] })

describe('coarse-pointer SegmentedControl segments', () => {
  it('globals.css sets 44/44/48px control sizes on :root under pointer: coarse', () => {
    expect(globals).toMatch(/@media \(pointer: coarse\) \{ :root \{ --size-element-sm: 44px; --size-element-md: 44px; --size-element-lg: 48px; \} \}/)
  })
  it('coarse: no gradient-band segment hack (trek 44 = kontrol, jempol 40)', () => {
    expect(tokens).not.toContain('border-block: 4px solid transparent')
    expect(globals).not.toContain('border-block: 4px solid transparent')
  })
  it.each(['sm', 'md'])('segment %s fills its track on touch (item coarse:h-10 in a 2px-padded track)', (sz) => {
    expect(seg).toMatch(new RegExp(`${sz}: '[^']*\\bcoarse:h-10\\b`))
    expect(seg).toMatch(/\bp-0\.5\b/)
  })
  it('no per-page coarse hacks remain', () => {
    const src = walk(join(ROOT, 'src')).filter((f) => /\.(tsx?|css)$/.test(f))
    const bad = src.filter((f) => /nm-coarse-kids|'--size-element-(sm|md|lg)':/.test(readFileSync(f, 'utf8'))).map((f) => f.slice(ROOT.length + 1))
    expect(bad).toEqual([])
  })
})
