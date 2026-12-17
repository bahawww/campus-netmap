// dihapus di Fase 4, pengganti: tidak ada, ikon di primitif src/ui memakai shrink-0 di komponennya (tests/ui/)
// Bug (gate S8): `className="size-4 shrink-0"` on Lucide icons became `size={16}`, dropping shrink-0, so icons in tight
// flex rows (Hud hints, HelpPanel back, TopBar) squeezed. An icon sized with `size=` outside an Astryx icon slot must say
// how it flexes: carry a StyleX style (e.g. noShrink { flexShrink: 0 }) or `shrink-0` in its className. Astryx slots (icon=, startIcon=, ...) wrap icons
// in their own non-shrinking box.
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const ROOT = join(import.meta.dirname, '../..')
const walk = (d: string): string[] =>
  readdirSync(join(ROOT, d), { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(join(d, e.name)) : e.name.endsWith('.tsx') ? [join(d, e.name)] : [])

// Icons that had no shrink-0 in the Tailwind baseline either (size-4 only): flexing is their original behavior.
const BASELINE_NO_SHRINK = new Set(['src/components/editor/Lapisan.tsx:ArrowLeft', 'src/components/twin3dControls.tsx:X', 'src/screens/Account.tsx:Lock'])

export function bareSizedIcons(file: string, src: string): string[] {
  const out: string[] = []
  for (const m of src.matchAll(/<([A-Z][A-Za-z0-9]*) aria-hidden(?:="true")?[^>]*?size=\{\d+\}[^>]*\/>/g)) {
    if (m[0].includes('stylex.props') || /className=(?:"[^"]*|\{[^}]*)\bshrink-0/.test(m[0])) continue
    const before = src.slice(Math.max(0, m.index! - 40), m.index)
    if (/(?:icon|Icon|Content)=\{\s*$|[?:]\s*$/.test(before)) continue // Astryx slot or a conditional inside one
    if (BASELINE_NO_SHRINK.has(`${file}:${m[1]}`)) continue
    out.push(`${file}:${src.slice(0, m.index).split('\n').length} <${m[1]}>`)
  }
  return out
}

describe('sized icons declare how they flex', () => {
  it('scanner flags the original S8 bug and skips Astryx slots', () => {
    expect(bareSizedIcons('x.tsx', '<span><Keyboard aria-hidden="true" size={16} /> Esc</span>')).toEqual(['x.tsx:1 <Keyboard>'])
    expect(bareSizedIcons('x.tsx', '<span><Keyboard aria-hidden="true" size={16} {...stylex.props(s.noShrink)} /></span>')).toEqual([])
    expect(bareSizedIcons('x.tsx', '<Keyboard aria-hidden="true" size={16} className="text-muted shrink-0" />')).toEqual([])
    expect(bareSizedIcons('x.tsx', '<IconButton icon={<Plus aria-hidden="true" size={16} />} />')).toEqual([])
  })
  it('no bare sized icon in src', () => {
    expect(walk('src').flatMap((f) => bareSizedIcons(f, readFileSync(join(ROOT, f), 'utf8')))).toEqual([])
  })
})
