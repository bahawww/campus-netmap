import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Gate S10: Tailwind rounded-full = 2147483647px (computed 3.35544e7px); 9999 beda di computed style
describe('editor panels (S10)', () => {
  it.each(['SelectionBar', 'MobileNav'])('%s: pil bundar memakai radius rounded-full Tailwind', (f) => {
    const src = readFileSync(`src/components/editor/${f}.tsx`, 'utf8')
    expect(src).toContain('borderRadius: 2147483647')
    expect(src).not.toMatch(/borderRadius: 9999/)
  })
  it('DataPanel: judul Ekspor tidak membuang margin atas h2 (mt-0 lama kalah dari mt-5)', () => {
    expect(readFileSync('src/components/editor/DataPanel.tsx', 'utf8')).not.toMatch(/marginTop: 0/)
  })
})
