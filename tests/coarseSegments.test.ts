// Bug: Tailwind `pointer-coarse:[&_button]:min-h-11` on SegmentedControl was ported as xstyle on the root,
// so on touch the root grew to 44px but the segments stayed short (gate s10-multi.m). Segments must carry it.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (p: string) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')

// Every SegmentedControl that had the coarse 44px segment rule in the Tailwind baseline.
const COARSE: Array<[file: string, label: string]> = [
  ['src/components/editor/CablingSection.tsx', 'Jenis semua kabel terpilih'],
  ['src/components/editor/BulkDevice.tsx', 'Status semua perangkat terpilih (simulasi)'],
  ['src/components/editor/AutoNumber.tsx', 'Target'],
  ['src/components/editor/AutoNumber.tsx', 'Urutan'],
]

describe('coarse-pointer SegmentedControl segments', () => {
  it('tokens.css gives segments of .nm-coarse-kids 44px under pointer: coarse', () => {
    const css = read('src/formwork/tokens.css').replace(/\s+/g, ' ')
    expect(css).toMatch(/@media \(pointer: coarse\) \{ \.nm-coarse-kids button, \.nm-coarse-kids \[role=radio\] \{ min-height: 2\.75rem; \}/)
  })
  it.each(COARSE)('%s "%s" uses nm-coarse-kids', (file, label) => {
    const src = read(file)
    const tag = src.split('<SegmentedControl ').find((t) => t.includes(`label="${label}"`))
    expect(tag, `SegmentedControl "${label}" in ${file}`).toBeDefined()
    const open = tag!.split(/<SegmentedControlItem|\{[A-Z_]+\.map/)[0]
    expect(open).toContain('className="nm-coarse-kids"')
  })
})
