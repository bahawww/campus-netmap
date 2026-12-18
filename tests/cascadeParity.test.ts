// dihapus di Fase 4, pengganti: tests/tailwind/designSystem.test.ts aturan 5 dan 10
// Bugs the parity gate caught where a literal Tailwind -> StyleX port picked the class that LOST in Tailwind's cascade.
// Tailwind orders utilities by its own sort, not by className order, so `gap-1.5 ... gap-1` kept gap-1.5. These pin the
// values the baseline actually rendered.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const src = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')

// Dulu 6px (paritas Tailwind gap-1.5/p-1.5); kini dibulatkan ke grid 4px (8pt) sesuai sistem desain kanonis
describe('TopBar bar (S8): gap dan padding di grid 4px', () => {
  it('desktop: gap 8px, padding 8px, padding-left 12px', () => {
    expect(src('src/components/editor/TopBar.tsx')).toContain("'relative z-2 w-max min-w-full gap-2 p-2 pl-3'")
  })
  it('mobile: gap 8px, padding 8px, padding-left 4px', () => {
    expect(src('src/components/editor/TopBar.tsx')).toContain("'gap-2 p-2 pl-1'")
  })
})

describe('MultiProps arrange buttons (S9): IconButton sm is 28px, the old native buttons were 30px', () => {
  it('className memaksa 30px (44px di coarse) supaya baris di bawahnya tidak bergeser 2px', () => {
    expect(src('src/components/editor/props/MultiProps.tsx')).toMatch(/<IconButton(?:(?!\/>)[\s\S])*className="h-7\.5 w-7\.5 coarse:h-11 coarse:w-11"/)
  })
})
