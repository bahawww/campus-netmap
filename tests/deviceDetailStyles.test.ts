// Slice F3-S4 (DeviceDetail halaman + panel peta): pengganti space-y-* tetap margin
// (bukan flex gap: gate visual mencatat inline-flex di blok punya garis teks sendiri, +20 px tinggi panel)
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

describe('panel peta DeviceDetail', () => {
  it('akar bertumpuk dengan margin anak, bukan display:flex + gap', () => {
    const src = readFileSync('src/components/DeviceDetail.tsx', 'utf8')
    expect(src).toMatch(/<div className="text-body">/)
    expect(src).toContain('not-last:mb-3')
  })
})
