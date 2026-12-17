// Slice S6 (DeviceDetail halaman + panel peta, HistoryPanel): tanpa kelas Tailwind, dan pengganti space-y-* tetap margin
// (bukan flex gap: gate visual mencatat inline-flex di blok punya garis teks sendiri, +20 px tinggi panel)
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const files = ['src/screens/DeviceDetail.tsx', 'src/components/DeviceDetail.tsx', 'src/components/HistoryPanel.tsx']

describe.each(files)('%s', (f) => {
  const src = readFileSync(f, 'utf8')
  it('tidak lagi memakai className string (Tailwind)', () => {
    expect(src).not.toMatch(/className=(\{?['"`])/)
  })
})

describe('panel peta DeviceDetail', () => {
  it('akar bertumpuk dengan margin anak, bukan display:flex + gap', () => {
    const src = readFileSync('src/components/DeviceDetail.tsx', 'utf8')
    expect(src).toMatch(/gap3: \{ marginBlockEnd:/)
    expect(src).not.toMatch(/root: \{ display: 'flex'/)
  })
})
