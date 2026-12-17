// Slice F3-S4 (DeviceDetail halaman + panel peta): Tailwind tanpa StyleX/Astryx, dan pengganti space-y-* tetap margin
// (bukan flex gap: gate visual mencatat inline-flex di blok punya garis teks sendiri, +20 px tinggi panel)
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const files = ['src/screens/DeviceDetail.tsx', 'src/components/DeviceDetail.tsx']

describe.each(files)('%s', (f) => {
  const src = readFileSync(f, 'utf8')
  it('tidak memakai StyleX atau Astryx', () => {
    expect(src).not.toMatch(/@stylexjs|@astryxdesign/)
  })
})

describe('panel peta DeviceDetail', () => {
  it('akar bertumpuk dengan margin anak, bukan display:flex + gap', () => {
    const src = readFileSync('src/components/DeviceDetail.tsx', 'utf8')
    expect(src).toMatch(/<div className="text-body">/)
    expect(src).toContain('not-last:mb-3')
  })
})
