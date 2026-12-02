import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { measureRuler3d, rulerOffset, rulerRealZ, rulerRenderZ, type RulerPt3d } from '../../src/components/twin3dRuler'
import { EXPLODE_MAX, elevation, explodeFactor, setFloorHeights } from '../../src/links'

const RUNS = 120

const ptArb = fc.tuple(
  fc.double({ min: 110.39, max: 110.41, noNaN: true }),
  fc.double({ min: -7.06, max: -7.04, noNaN: true }),
)

const rulerPtArb = (maxLv: number) =>
  fc.record({
    pt: ptArb,
    level: fc.integer({ min: 0, max: maxLv }),
    offset: fc.double({ min: 0, max: 4, noNaN: true }),
  })

describe('properti twin3dRuler (src/components/twin3dRuler.ts)', () => {
  it('simetris, >= 0, ketaksamaan segitiga, dan Δz = 0 di lantai & offset sama', () => {
    setFloorHeights([
      { id: 'B1', floors: [{ level: 0, height: 4.2 }, { level: 1, height: 3.5 }, { level: 2, height: 3.8 }, { level: 3, height: 3.5 }] },
    ])
    const arb = rulerPtArb(3)
    fc.assert(
      fc.property(arb, arb, arb, (a, b, c) => {
        const ab = measureRuler3d(a, b, 'B1')
        const ba = measureRuler3d(b, a, 'B1')
        const bc = measureRuler3d(b, c, 'B1')
        const ac = measureRuler3d(a, c, 'B1')

        // Simetris
        expect(ab.dxy).toBe(ba.dxy)
        expect(ab.dz).toBe(ba.dz)
        expect(ab.total).toBe(ba.total)

        // Non-negatif & total >= max(dxy, dz)
        expect(ab.dxy).toBeGreaterThanOrEqual(0)
        expect(ab.dz).toBeGreaterThanOrEqual(0)
        expect(ab.total).toBeGreaterThanOrEqual(0)
        expect(ab.total).toBeGreaterThanOrEqual(ab.dxy - 1e-12)
        expect(ab.total).toBeGreaterThanOrEqual(ab.dz - 1e-12)

        // Ketaksamaan segitiga (toleransi kecil karena mPerDeg memakai rata-rata lintang)
        expect(ac.dxy).toBeLessThanOrEqual(ab.dxy + bc.dxy + 1e-3)
        expect(ac.dz).toBeLessThanOrEqual(ab.dz + bc.dz + 1e-9)
        expect(ac.total).toBeLessThanOrEqual(ab.total + bc.total + 1e-3)

        // Δz = 0 di lantai sama dengan offset sama
        const same = { pt: b.pt, level: a.level, offset: a.offset }
        const sm = measureRuler3d(a, same, 'B1')
        expect(sm.dz).toBe(0)
        expect(sm.total).toBe(sm.dxy)
      }),
      { numRuns: RUNS },
    )
  })

  it('jarak vertikal nyata tidak terpengaruh faktor terurai k, sedangkan rulerRenderZ mengikuti explodeFactor(k)', () => {
    setFloorHeights([
      { id: 'B1', floors: [{ level: 0, height: 4.0 }, { level: 1, height: 3.2 }, { level: 2, height: 3.6 }] },
    ])
    fc.assert(
      fc.property(
        ptArb,
        fc.integer({ min: 0, max: 2 }),
        fc.double({ min: 0, max: 2, noNaN: true }),
        fc.double({ min: 0, max: 2, noNaN: true }),
        fc.double({ min: 0, max: EXPLODE_MAX, noNaN: true }),
        (pt, lv, off, fh, k) => {
          const z0 = elevation('B1', lv)
          const p: RulerPt3d = { pt, level: lv, z0, off, fh }
          const real = rulerRealZ('B1', { level: lv, offset: rulerOffset(p) })
          expect(rulerRenderZ(p, 0)).toBeCloseTo(real, 9)
          expect(rulerRenderZ(p, k)).toBeCloseTo((z0 + fh) * explodeFactor(k) + off, 9)
        },
      ),
      { numRuns: RUNS },
    )
  })
})
