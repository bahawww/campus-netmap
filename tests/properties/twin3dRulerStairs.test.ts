import { measureRuler3d, rulerLabelAnchor, rulerOffset, rulerRealZ, rulerRenderZ, type RulerPt3d } from '../../src/components/twin3dRuler'
import { formatRuler3d } from '../../src/components/twin3dRuler'
import { elevation, setFloorHeights } from '../../src/links'
import type { Pt } from '../../src/geo'

describe('twin3dRuler stair steps & top landings (p.z0)', () => {
  const B = 'STAIR_B'
  const ptA: Pt = [110.4, -7.05]
  const ptB: Pt = [110.4, -7.05]

  beforeAll(() => {
    setFloorHeights([
      {
        id: B,
        floors: [
          { level: 0, height: 4.0 },
          { level: 1, height: 3.6 },
          { level: 2, height: 3.8 },
        ],
      },
    ])
  })

  it('rulerRealZ uses p.z0 + p.off + (p.fh ?? 0) instead of falling back to elevation(level)', () => {
    // Stair step on level 0 whose z0 was lifted to mid-flight (e.g. 2.0m above ground instead of elevation(B, 0) = 0)
    const step: RulerPt3d = { pt: ptA, level: 0, z0: 2.0, off: 0.0, fh: 0.2 }
    expect(elevation(B, 0)).toBe(0)
    expect(rulerRealZ(B, step)).toBeCloseTo(2.2, 6)

    // Top landing on level 0 (z0 = 3.8, off = 0.12, fh omitted)
    const landing: RulerPt3d = { pt: ptB, level: 0, z0: 3.8, off: 0.12 }
    expect(rulerRealZ(B, landing)).toBeCloseTo(3.92, 6)

    // Legacy caller without z0 still uses elevation(building, level) + offset
    expect(rulerRealZ(B, { level: 1, offset: 0.12 })).toBeCloseTo(4.12, 6)
    // Caller with z0 + offset (no off/fh) uses z0 + offset
    expect(rulerRealZ(B, { level: 0, z0: 1.5, offset: 0.25 })).toBeCloseTo(1.75, 6)
  })

  it('measureRuler3d and rulerLabelAnchor compute exact Δz for stair step to top landing', () => {
    const floorBase: RulerPt3d = { pt: ptA, level: 0, z0: 0, off: 0.12, fh: 0 }
    const midStep: RulerPt3d = { pt: ptA, level: 0, z0: 1.85, off: 0.0, fh: 0.2 }
    const topLanding: RulerPt3d = { pt: ptB, level: 0, z0: 3.88, off: 0.12, fh: 0 }

    const m1 = measureRuler3d(floorBase, midStep, B)
    expect(m1.dxy).toBeCloseTo(0, 6)
    expect(m1.dz).toBeCloseTo(1.93, 6)
    expect(m1.total).toBeCloseTo(1.93, 6)

    const m2 = measureRuler3d(midStep, topLanding, B)
    expect(m2.dz).toBeCloseTo(1.95, 6)
    expect(m2.total).toBeCloseTo(1.95, 6)

    // Explode factor does not affect reported Δz or label text
    expect(rulerRenderZ(topLanding, 2) - rulerRenderZ(floorBase, 2)).toBeCloseTo(3.88 * 3, 6)
    const anchor = rulerLabelAnchor(floorBase, topLanding, B)
    expect(anchor.text).toBe(formatRuler3d(measureRuler3d(floorBase, topLanding, B)))
    expect(anchor.text).toMatch(/3,88\s*m/)
  })

  it('matches rulerRealZ(z0, off, fh) against explicit offset when z0 equals elevation', () => {
    const p: RulerPt3d = { pt: ptA, level: 1, z0: elevation(B, 1), off: 0.12, fh: 0.5 }
    expect(rulerRealZ(B, p)).toBeCloseTo(rulerRealZ(B, { level: 1, offset: rulerOffset(p) }), 9)
  })
})
