/** @jest-environment @happy-dom/jest-environment */
import fc from 'fast-check'
import { computeMaxBounds } from '../../src/components/MapView'
import type { Pt } from '../../src/geo'

const ptArb = fc.tuple(
  fc.double({ min: -170, max: 170, noNaN: true, noDefaultInfinity: true }),
  fc.double({ min: -70, max: 70, noNaN: true, noDefaultInfinity: true }),
)

const bldArb = fc.record({
  center: ptArb,
  outline: fc.array(ptArb, { minLength: 1, maxLength: 8 }),
})

describe('computeMaxBounds', () => {
  it('mengembalikan fallback valid saat daftar gedung kosong atau koordinat tidak valid', () => {
    const empty = computeMaxBounds([])
    expect(empty[0]).toBeLessThan(empty[2])
    expect(empty[1]).toBeLessThan(empty[3])
    expect(empty[0]).toBeCloseTo(110.426927, 5)
    expect(empty[3]).toBeCloseTo(-7.045575, 5)

    const invalid = computeMaxBounds([{ center: [Number.NaN, Number.POSITIVE_INFINITY] as Pt, outline: [] }])
    expect(invalid).toEqual(empty)
  })

  it('menangani kampus satu gedung dengan margin positif', () => {
    const b = {
      center: [110.43417, -7.05281] as Pt,
      outline: [[110.434, -7.053], [110.4343, -7.053], [110.4343, -7.0526], [110.434, -7.0526]] as Pt[],
    }
    const [w, s, e, n] = computeMaxBounds([b], 500)
    expect(w).toBeLessThan(110.434)
    expect(e).toBeGreaterThan(110.4343)
    expect(s).toBeLessThan(-7.053)
    expect(n).toBeGreaterThan(-7.0526)
  })

  it('properti: membungkus seluruh gedung multi-site dengan urutan min < max dan batas Web Mercator aman', () => {
    fc.assert(
      fc.property(
        fc.array(bldArb, { minLength: 1, maxLength: 10 }),
        fc.double({ min: 0, max: 5000, noNaN: true, noDefaultInfinity: true }),
        (buildings, padM) => {
          const [w, s, e, n] = computeMaxBounds(buildings, padM)
          expect(Number.isFinite(w) && Number.isFinite(s) && Number.isFinite(e) && Number.isFinite(n)).toBe(true)
          expect(w).toBeGreaterThanOrEqual(-180)
          expect(e).toBeLessThanOrEqual(180)
          expect(s).toBeGreaterThanOrEqual(-85)
          expect(n).toBeLessThanOrEqual(85)
          expect(w).toBeLessThan(e)
          expect(s).toBeLessThan(n)
          for (const b of buildings) {
            for (const p of [b.center, ...b.outline]) {
              expect(p[0]).toBeGreaterThanOrEqual(w)
              expect(p[0]).toBeLessThanOrEqual(e)
              expect(p[1]).toBeGreaterThanOrEqual(s)
              expect(p[1]).toBeLessThanOrEqual(n)
            }
          }
        },
      ),
      { numRuns: 150 },
    )
  })

  it('properti: padding negatif atau NaN tetap menghasilkan batas terurut yang membungkus semua titik', () => {
    const b = {
      center: [106.8, -6.2] as Pt,
      outline: [[106.8, -6.2]] as Pt[],
    }
    for (const pad of [-100, Number.NaN, 0]) {
      const [w, s, e, n] = computeMaxBounds([b], pad)
      expect(w).toBeLessThan(e)
      expect(s).toBeLessThan(n)
      expect(b.center[0]).toBeGreaterThanOrEqual(w)
      expect(b.center[0]).toBeLessThanOrEqual(e)
      expect(b.center[1]).toBeGreaterThanOrEqual(s)
      expect(b.center[1]).toBeLessThanOrEqual(n)
    }
  })
})
