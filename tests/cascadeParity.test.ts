// dihapus di Fase 4, pengganti: tests/tailwind/designSystem.test.ts aturan 5 dan 10
// Bugs the parity gate caught where a literal Tailwind -> StyleX port picked the class that LOST in Tailwind's cascade.
// Tailwind orders utilities by its own sort, not by className order, so `gap-1.5 ... gap-1` kept gap-1.5. These pin the
// values the baseline actually rendered.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const src = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')
const style = (file: string, key: string) => {
  const m = new RegExp(`\\n  ${key}: (\\{[^\\n]*\\}),`).exec(src(file))
  expect(m, `${key} in ${file}`).not.toBeNull()
  return m![1]
}

// Dulu 6px (paritas Tailwind gap-1.5/p-1.5); kini dibulatkan ke grid 4px (8pt) sesuai sistem desain kanonis
describe('TopBar bar (S8): gap dan padding di grid 4px', () => {
  it('desktop: gap 8px, padding 8px, padding-left 12px', () => {
    const s = style('src/components/editor/TopBar.tsx', 'barDesk')
    expect(s).toContain("gap: '0.5rem'")
    expect(s).toContain("padding: '0.5rem'")
    expect(s).toContain("paddingLeft: '0.75rem'")
  })
  it('mobile: gap 8px, padding 8px, padding-left 4px', () => {
    const s = style('src/components/editor/TopBar.tsx', 'barMobile')
    expect(s).toContain("gap: '0.5rem'")
    expect(s).toContain("padding: '0.5rem'")
    expect(s).toContain("paddingLeft: '0.25rem'")
  })
})

describe('MultiProps arrange buttons (S9): IconButton sm is 28px, the old native buttons were 30px', () => {
  it('xstyle forces 30px (44px on coarse) so rows below do not shift 2px', () => {
    const s = style('src/components/editor/props/MultiProps.tsx', 'touch')
    expect(s).toContain("width: { default: 30, [bp.coarse]: '2.75rem' }")
    expect(s).toContain("height: { default: 30, [bp.coarse]: '2.75rem' }")
    expect(src('src/components/editor/props/MultiProps.tsx')).toMatch(/<IconButton(?:(?!\/>)[\s\S])*xstyle=\{ps\.touch\}/)
  })
})
