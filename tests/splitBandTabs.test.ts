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

  it('src/screens/Alarms.tsx: pembungkus tab di SplitBand tanpa margin bawah negatif', () => {
    const src = read('src/screens/Alarms.tsx')
    const band = src.slice(src.indexOf('<SplitBand'), src.indexOf('</SplitBand>'))
    // Alarm (redesign 18 Des) memakai SegmentedControl pil sesuai mockup, bukan TabList; aturan margin tetap berlaku
    expect(band).not.toMatch(/-mb-\d/)
  })
  it('src/screens/Access.tsx: baris TabList tanpa margin/padding bawah, kolom daftar mulai tepat di bawahnya', () => {
    const src = read('src/screens/Access.tsx')
    // Akses (redesign putaran 2) tidak lagi memakai SplitBand: kop + tab di blok sendiri, jarak ke kartu = padding atas kolom
    const row = src.slice(src.indexOf('{!bothDenied && (\n            <div'), src.indexOf('</TabList>'))
    expect(row).toContain('<TabList')
    expect(row).not.toMatch(/-?mb-\d|pb-\d/)
    expect(src).toMatch(/<section aria-label="Daftar pengguna" className=\{cn\('[^']*\bpt-4\b/)
  })
})
