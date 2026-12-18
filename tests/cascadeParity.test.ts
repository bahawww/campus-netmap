// Pins the spacing and heights these bars render. Tailwind orders utilities by its own sort, not by className order,
// so two competing utilities in one className (`gap-1.5 ... gap-1`) resolve by cascade, not by position: each test
// pins the single class string the component uses.
import { readFileSync } from 'node:fs'
const src = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')

// Dulu 6px (paritas Tailwind gap-1.5/p-1.5); kini dibulatkan ke grid 4px (8pt) sesuai sistem desain kanonis
describe('TopBar bar (S8): tinggi, gap dan padding di grid 4px', () => {
  it('desktop: tinggi 48px, gap 4px, padding 8px', () => {
    expect(src('src/components/editor/TopBar.tsx')).toContain("'relative z-2 h-12 w-max min-w-full gap-1 rounded-card border border-border bg-surface p-2 shadow-2'")
  })
  it('mobile: tinggi 52px, gap 4px, padding kanan 8px', () => {
    expect(src('src/components/editor/TopBar.tsx')).toContain("'h-13 gap-1 pr-2'")
  })
})

describe('MultiProps arrange buttons (S9): IconButton sm is 28px, the old native buttons were 30px', () => {
  it('className memaksa 30px (44px di coarse) supaya baris di bawahnya tidak bergeser 2px', () => {
    expect(src('src/components/editor/props/MultiProps.tsx')).toMatch(/<IconButton(?:(?!\/>)[\s\S])*className="h-7\.5 w-7\.5 coarse:h-11 coarse:w-11"/)
  })
})
