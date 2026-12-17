// dihapus di Fase 4, pengganti: tests/tailwind/designSystem.test.ts aturan 14 (breakpoint direset di @theme)
// Titik putus StyleX (bp di src/styles/app.stylex.ts) harus sama persis dengan varian Tailwind lama yang digantikannya:
// sm 40rem, md 48rem, lg 64rem, xl 80rem; max-* = kebalikan tepat (tidak ada lebar yang cocok dua-duanya atau tidak sama sekali).
// Mengganti sm: dengan mq.phone (700 px) menggeser tata letak di 640-700 px tanpa error, jadi angkanya dikunci di sini.
import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { bp, mq } from '../../src/styles/app.stylex'

// Evaluator kecil untuk bentuk media yang dipakai bp: (width >= Nrem) / (width < Nrem)
const matches = (q: string, px: number) => {
  const m = /^@media \(width (>=|<) ([0-9.]+)rem\)$/.exec(q)
  if (!m) throw new Error(`bentuk media tak dikenal: ${q}`)
  const edge = Number(m[2]) * 16
  return m[1] === '>=' ? px >= edge : px < edge
}
const TAILWIND = { sm: 640, md: 768, lg: 1024, xl: 1280 } as const

describe('titik putus', () => {
  it('nilai sama dengan Tailwind v4', () => {
    expect(bp.sm).toBe('@media (width >= 40rem)')
    expect(bp.md).toBe('@media (width >= 48rem)')
    expect(bp.lg).toBe('@media (width >= 64rem)')
    expect(bp.xl).toBe('@media (width >= 80rem)')
  })
  it('properti: bp.X cocok tepat saat lebar >= titik Tailwind, bp.maxX tepat kebalikannya', () => {
    fc.assert(fc.property(fc.integer({ min: 0, max: 4000 }), (w) => {
      for (const [k, edge] of Object.entries(TAILWIND)) {
        expect(matches(bp[k as keyof typeof TAILWIND], w)).toBe(w >= edge)
      }
      expect(matches(bp.maxSm, w)).toBe(!matches(bp.sm, w))
      expect(matches(bp.maxMd, w)).toBe(!matches(bp.md, w))
      expect(matches(bp.maxLg, w)).toBe(!matches(bp.lg, w))
    }))
  })
  it('mq ponsel/lebar tetap terpisah dari bp (700 px, bukan 640)', () => {
    expect(mq.phone).toBe('@media (max-width: 699.98px)')
    expect(mq.wide).toBe('@media (min-width: 700px)')
  })
})
