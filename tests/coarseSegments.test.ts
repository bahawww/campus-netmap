// dihapus di Fase 4, pengganti: tests/tailwind/designSystem.test.ts aturan 10
// Layar sentuh: kontrol sm 44 / md 44 / lg 48; segmen SegmentedControl punya kotak 44 (jempol 40, trek 44). Dulu tiap pemanggil memasang kelas nm-coarse-kids; kini satu aturan
// global di tokens.css: --size-element-* = 44px di [data-astryx-theme] (pointer: coarse) dan tinggi segmen = ukuran - 4 px.
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = join(import.meta.dirname, '..')
const css = readFileSync(join(ROOT, 'src/formwork/tokens.css'), 'utf8').replace(/\s+/g, ' ')
const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p] })

describe('coarse-pointer SegmentedControl segments', () => {
  it('tokens.css sets 44/44/48px control sizes on the theme element under pointer: coarse', () => {
    expect(css).toMatch(/@media \(pointer: coarse\) \{ \.astryx-tab-list \.astryx-tab \{ min-height: 44px; \} \[data-astryx-theme\] \{ --size-element-sm: 44px; --size-element-md: 44px; --size-element-lg: 48px; \}/)
  })
  it('coarse: no gradient-band segment hack (trek 44 = kontrol, jempol 40)', () => {
    expect(css).not.toContain('border-block: 4px solid transparent')
  })
  it.each(['sm', 'md', 'lg'])('segment %s fills its track (size - 4px, 2px inset)', (sz) => {
    expect(css).toContain(`.astryx-segmented-control-item[data-size="${sz}"] { height: calc(var(--size-element-${sz}) - 4px); }`)
    expect(css).toContain('.astryx-segmented-control { padding: 2px; --_segmented-control-padding: 2px;')
  })
  it('no per-page coarse hacks remain', () => {
    const src = walk(join(ROOT, 'src')).filter((f) => /\.(tsx?|css)$/.test(f) && !f.includes('/themes/'))
    const bad = src.filter((f) => /nm-coarse-kids|'--size-element-(sm|md|lg)':/.test(readFileSync(f, 'utf8'))).map((f) => f.slice(ROOT.length + 1))
    expect(bad).toEqual([])
  })
})
