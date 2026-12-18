// Pins the spacing and heights these bars render. Tailwind orders utilities by its own sort, not by className order,
// so two competing utilities in one className (`gap-1.5 ... gap-1`) resolve by cascade, not by position: each test
// pins the single class string the component uses.
import { readFileSync } from 'node:fs'
const src = (f: string) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8')

// Dulu 6px (paritas Tailwind gap-1.5/p-1.5); kini dibulatkan ke grid 4px (8pt) sesuai sistem desain kanonis
describe('TopBar bar (S8): tinggi, gap dan padding di grid 4px', () => {
  it('desktop: tinggi 56px, gap 8px, padding 20/24px (topbar desain)', () => {
    expect(src('src/components/editor/TopBar.tsx')).toContain("'pointer-events-auto relative flex h-14 min-w-0 items-center gap-2 pr-6 pl-5'")
  })
  it('mobile: tinggi 60px, gap 4px, padding 4/12px', () => {
    expect(src('src/components/editor/TopBar.tsx')).toContain("'pointer-events-auto relative flex h-15 min-w-0 items-center gap-1 pr-3 pl-1'")
  })
})

describe('MultiProps arrange buttons (S9): IconButton sm is 28px, the old native buttons were 30px', () => {
  it('className memaksa 30px (44px di coarse) supaya baris di bawahnya tidak bergeser 2px', () => {
    expect(src('src/components/editor/props/MultiProps.tsx')).toMatch(/<IconButton(?:(?!\/>)[\s\S])*className="h-7\.5 w-7\.5 coarse:h-11 coarse:w-11"/)
  })
})
