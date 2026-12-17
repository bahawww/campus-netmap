import { describe, expect, it } from 'vitest'
import { textOn } from '../src/textOn'

// Kontras WCAG antara dua warna hex 6 digit
const lum = (h: string) => [0, 2, 4].map((i) => { const c = parseInt(h.slice(1 + i, 3 + i), 16) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }).reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0)
const contrast = (a: string, b: string) => { b = b === '#000' ? '#000000' : b === '#fff' ? '#ffffff' : b; const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }

describe('textOn', () => {
  it('oranye terang (#f08c00) memakai teks hitam, bukan putih 2.6:1', () => {
    expect(textOn('#f08c00')).toBe('#000')
  })
  it('warna gelap memakai teks putih', () => {
    expect(textOn('#5f3dc4')).toBe('#fff')
    expect(textOn('#1c7ed6')).toBe('#000') // biru sedang: hitam justru lebih kontras
  })
  it('semua warna pengguna mencapai kontras >= 4.5', () => {
    for (const c of ['#e8590c', '#1c7ed6', '#2f9e44', '#ae3ec9', '#d6336c', '#0c8599', '#f08c00', '#5f3dc4']) {
      expect(contrast(c, textOn(c)), c).toBeGreaterThanOrEqual(4.5)
    }
  })
  it('format tak dikenal jatuh ke putih', () => {
    expect(textOn('red')).toBe('#fff')
  })
})
