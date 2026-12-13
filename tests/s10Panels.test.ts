import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// Radius bundar dijaga global di tests/properties/roundedFull.prop.test.ts
describe('editor panels (S10)', () => {
  it('DataPanel: judul Ekspor tidak membuang margin atas h2 (mt-0 lama kalah dari mt-5)', () => {
    expect(readFileSync('src/components/editor/DataPanel.tsx', 'utf8')).not.toMatch(/marginTop: 0/)
  })
})
