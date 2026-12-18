// Titik putus di @theme app/globals.css harus sama persis dengan Tailwind v4 bawaan yang dipakai sejak awal:
// sm 40rem, md 48rem, lg 64rem, xl 80rem. Varian phone/wide (700 px) terpisah dari sm dan saling melengkapi
// (tidak ada lebar yang cocok dua-duanya atau tidak sama sekali). Mengganti sm: dengan phone menggeser tata letak di
// 640-700 px tanpa error, jadi angkanya dikunci di sini.
import { readFileSync } from 'node:fs'
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'

const css = readFileSync('app/globals.css', 'utf8')
const bp = Object.fromEntries([...css.matchAll(/^\s*--breakpoint-([a-z0-9]+):\s*([^;]+);/gm)].map((m) => [m[1], m[2].trim()]))
const variant = (name: string) => new RegExp(`@custom-variant ${name} \\(@media \\(([^)]*)\\)\\);`).exec(css)?.[1]

// Evaluator kecil untuk bentuk media varian: (max-width: Npx) / (min-width: Npx)
const matches = (q: string, px: number) => {
  const m = /^(max|min)-width: ([0-9.]+)px$/.exec(q)
  if (!m) throw new Error(`bentuk media tak dikenal: ${q}`)
  return m[1] === 'max' ? px <= Number(m[2]) : px >= Number(m[2])
}

describe('titik putus', () => {
  it('nilai sama dengan Tailwind v4', () => {
    expect(bp).toMatchObject({ sm: '40rem', md: '48rem', lg: '64rem', xl: '80rem' })
  })
  it('varian phone/wide tetap terpisah dari sm (700 px, bukan 640)', () => {
    expect(variant('phone')).toBe('max-width: 699.98px')
    expect(variant('wide')).toBe('min-width: 700px')
  })
  it('properti: phone dan wide saling melengkapi di setiap lebar piksel', () => {
    const phone = variant('phone')!, wide = variant('wide')!
    fc.assert(fc.property(fc.integer({ min: 0, max: 4000 }), (w) => {
      expect(matches(phone, w)).toBe(!matches(wide, w))
    }))
  })
})
