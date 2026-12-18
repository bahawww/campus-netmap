import { readFileSync } from 'node:fs'
import { join } from 'node:path'

// Regresi geser 12 px (alpha a128d0c): SplitPane.css sudah membuang padding bawah pita (.nm-band-tabs:has([role=tablist])),
// jadi pembungkus TabList di dalam SplitBand tidak boleh menariknya lagi dengan margin bawah negatif. Dulu Alarm dan Akses
// memakai -mb-3, sehingga daftar dan detail naik 12 px dan menimpa baris tab.
const root = join(__dirname, '..')
const read = (f: string) => readFileSync(join(root, f), 'utf8')

describe('pita tab SplitBand', () => {
  it('SplitPane.css menghapus padding bawah pita yang memuat tablist', () => {
    expect(read('src/components/SplitPane.css')).toMatch(/\.nm-band-tabs:has\(\[role=tablist\]\)\s*\{\s*padding-bottom:\s*0;?\s*\}/)
  })

  for (const f of ['src/screens/Alarms.tsx', 'src/screens/Access.tsx']) {
    it(`${f}: pembungkus TabList di SplitBand tanpa margin bawah negatif`, () => {
      const src = read(f)
      const band = src.slice(src.indexOf('<SplitBand'), src.indexOf('</SplitBand>'))
      // Alarm (redesign 18 Des) memakai SegmentedControl pil sesuai mockup, bukan TabList; aturan margin tetap berlaku
      if (f.endsWith('Access.tsx')) expect(band).toContain('<TabList')
      expect(band).not.toMatch(/-mb-\d/)
    })
  }
})
