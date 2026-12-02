import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import {
  areaM2, boxSizeM, center, close, distM, distToRing, fitsBuilding, flipPt, floorShape,
  inBuilding, mPerDeg, open, pointInBuilding, pointInRing, polysOverlap, rectRing,
  resizeToM, rotatePt, sizeM, translate, unionPolys, type Pt,
} from '../../src/geo'
import { dragCorner, planCorners, shiftPlan, unpin } from '../../src/plan'
import type { FloorPlan } from '../../src/types'
import { arbAxisRect, arbHoleyBuilding, arbOrigin, arbRotatedRect, arbStarPoly } from './_arb'

const RUNS = 150

describe('properti geo & denah', () => {
  it('open(close(r)) mengembalikan elemen identik dengan r', () => {
    fc.assert(
      fc.property(arbStarPoly(), (r) => {
        expect(open(close(r))).toEqual(r)
      }),
      { numRuns: RUNS },
    )
  })

  it('areaM2 invarian terhadap translasi lokal; distM simetris & memenuhi ketaksamaan segitiga', () => {
    // Referensi bug translasi/jarak dan ketepatan lokal: c0a3c53, 764b055
    fc.assert(
      fc.property(
        arbStarPoly(),
        fc.double({ min: -0.005, max: 0.005, noNaN: true }),
        fc.double({ min: -0.005, max: 0.005, noNaN: true }),
        (poly, dx, dy) => {
          const a0 = areaM2(poly)
          const a1 = areaM2(translate(poly, dx, dy))
          expect(Math.abs(a1 - a0)).toBeLessThan(Math.max(0.05, a0 * 5e-4))
        },
      ),
      { numRuns: RUNS },
    )

    fc.assert(
      fc.property(arbOrigin, arbOrigin, arbOrigin, (a, b, c) => {
        expect(distM(a, b)).toBe(distM(b, a))
        expect(distM(a, c)).toBeLessThanOrEqual(distM(a, b) + distM(b, c) + 1e-3)
      }),
      { numRuns: RUNS },
    )
  })

  it('resizeToM menghasilkan sizeM(r) ≈ {w, h} dengan center tetap', () => {
    fc.assert(
      fc.property(
        arbAxisRect(2, 30),
        fc.double({ min: 1, max: 50, noNaN: true }),
        fc.double({ min: 1, max: 50, noNaN: true }),
        (r, w, h) => {
          const out = resizeToM(r, w, h)
          const sz = sizeM(out)
          const c0 = center(r), c1 = center(out)
          expect(sz.w).toBeCloseTo(w, 4)
          expect(sz.h).toBeCloseTo(h, 4)
          expect(c1[0]).toBeCloseTo(c0[0], 9)
          expect(c1[1]).toBeCloseTo(c0[1], 9)
        },
      ),
      { numRuns: RUNS },
    )
  })

  it('flipPt bersifat involutif dan rotatePt(θ) lalu rotatePt(-θ) kembali ke titik asal', () => {
    fc.assert(
      fc.property(
        arbOrigin,
        arbOrigin,
        fc.constantFrom('h' as const, 'v' as const),
        fc.double({ min: -360, max: 360, noNaN: true }),
        (p, c, axis, deg) => {
          const f2 = flipPt(flipPt(p, c, axis), c, axis)
          expect(f2[0]).toBeCloseTo(p[0], 10)
          expect(f2[1]).toBeCloseTo(p[1], 10)
          const r2 = rotatePt(rotatePt(p, c, deg), c, -deg)
          expect(r2[0]).toBeCloseTo(p[0], 8)
          expect(r2[1]).toBeCloseTo(p[1], 8)
        },
      ),
      { numRuns: RUNS },
    )
  })

  it('boxSizeM mempertahankan ukuran persegi panjang yang diputar (commit c181f41)', () => {
    // Commit c181f41: orientedBox menjaga ukuran ikut sudut putar
    fc.assert(
      fc.property(
        arbOrigin,
        fc.double({ min: 2, max: 30, noNaN: true }),
        fc.double({ min: 2, max: 30, noNaN: true }),
        fc.double({ min: -180, max: 180, noNaN: true }),
        (c, w, h, deg) => {
          const m = mPerDeg(c[1])
          const rect = rectRing([c[0] - w / 2 / m.x, c[1] - h / 2 / m.y], [c[0] + w / 2 / m.x, c[1] + h / 2 / m.y])
          const rot = rect.map((p) => rotatePt(p, c, deg))
          const sz = boxSizeM(rot)
          expect(sz.w).toBeCloseTo(w, 2)
          expect(sz.h).toBeCloseTo(h, 2)
        },
      ),
      { numRuns: RUNS },
    )
  })

  it('polysOverlap simetris; dinding bersama bersebelahan persis & terpisah jauh = false; identik konveks = true', () => {
    // Commit 764b055, 2d65216
    fc.assert(
      fc.property(arbStarPoly(), arbStarPoly(), (a, b) => {
        expect(polysOverlap(a, b)).toBe(polysOverlap(b, a))
      }),
      { numRuns: RUNS },
    )

    fc.assert(
      fc.property(
        arbOrigin,
        fc.double({ min: 2, max: 20, noNaN: true }),
        fc.double({ min: 2, max: 20, noNaN: true }),
        fc.double({ min: 2, max: 20, noNaN: true }),
        (o, w1, w2, h) => {
          const m = mPerDeg(o[1])
          const a = rectRing(o, [o[0] + w1 / m.x, o[1] + h / m.y])
          const bAdj = rectRing([o[0] + w1 / m.x, o[1]], [o[0] + (w1 + w2) / m.x, o[1] + h / m.y])
          const bFar = rectRing([o[0] + (w1 + 5) / m.x, o[1]], [o[0] + (w1 + 5 + w2) / m.x, o[1] + h / m.y])
          expect(polysOverlap(a, bAdj)).toBe(false)
          expect(polysOverlap(a, bFar)).toBe(false)
          expect(polysOverlap(a, a)).toBe(true)
        },
      ),
      { numRuns: RUNS },
    )
  })

  // BUG NYATA di src/geo.ts:121-127: polysOverlap hanya mengecek strictIn sudut, cross sisi, dan strictIn(center(bbox)).
  // Contoh balasan minimal: poligon huruf-U konkaf identik (U, U) dengan pusat bbox jatuh di cekungan luar:
  // U = [[0,0],[10,0],[10,10],[7,10],[7,3],[3,3],[3,10],[0,10]] (dalam skala derajat/meter kampus).
  // Semua sudut di tepi (distToRing = 0), tak ada sisi saling silang ketat, dan center = [5, 5] di luar poligon -> polysOverlap(U, U) === false!
  it.fails('BUG: polysOverlap(U, U) harus true untuk poligon huruf-U konkaf identik', () => {
    fc.assert(
      fc.property(
        arbOrigin,
        fc.double({ min: 6, max: 20, noNaN: true }),
        fc.double({ min: 6, max: 20, noNaN: true }),
        (o, w, h) => {
          const m = mPerDeg(o[1])
          const P = (x: number, y: number): Pt => [o[0] + x / m.x, o[1] + y / m.y]
          const u: Pt[] = [
            P(0, 0), P(w, 0), P(w, h), P(w * 0.75, h),
            P(w * 0.75, h * 0.3), P(w * 0.25, h * 0.3), P(w * 0.25, h), P(0, h),
          ]
          expect(polysOverlap(u, u)).toBe(true)
        },
      ),
      { numRuns: 20 },
    )
  })

  it('unionPolys konservasi luas untuk dua kotak bersebelahan dan batas atas untuk kotak beririsan (commit 2d65216)', () => {
    fc.assert(
      fc.property(
        arbOrigin,
        fc.double({ min: 2, max: 15, noNaN: true }),
        fc.double({ min: 2, max: 15, noNaN: true }),
        fc.double({ min: 2, max: 15, noNaN: true }),
        (o, w1, w2, h) => {
          const m = mPerDeg(o[1])
          const a = rectRing(o, [o[0] + w1 / m.x, o[1] + h / m.y])
          const bAdj = rectRing([o[0] + w1 / m.x, o[1]], [o[0] + (w1 + w2) / m.x, o[1] + h / m.y])
          const uAdj = unionPolys([a, bAdj])
          expect(uAdj).not.toBeNull()
          expect(areaM2(uAdj!)).toBeCloseTo(areaM2(a) + areaM2(bAdj), 2)

          const bOv = rectRing([o[0] + (w1 * 0.5) / m.x, o[1]], [o[0] + (w1 * 0.5 + w2) / m.x, o[1] + h / m.y])
          const uOv = unionPolys([a, bOv])
          expect(uOv).not.toBeNull()
          expect(areaM2(uOv!)).toBeLessThanOrEqual(areaM2(a) + areaM2(bOv) + 0.05)
          expect(areaM2(uOv!)).toBeGreaterThanOrEqual(Math.max(areaM2(a), areaM2(bOv)) - 0.05)
        },
      ),
      { numRuns: RUNS },
    )
  })

  it('gedung berlubang: pointInBuilding & inBuilding & fitsBuilding konsisten (commit 764b055, eaae6b8)', () => {
    fc.assert(
      fc.property(arbHoleyBuilding(), (b) => {
        const p = pointInBuilding(b)
        expect(p).not.toBeNull()
        expect(inBuilding(p!, b)).toBe(true)

        const hc = center(b.holes[0])
        expect(pointInRing(hc, b.holes[0])).toBe(true)
        expect(distToRing(hc, b.holes[0])).toBeGreaterThan(2e-7)
        expect(inBuilding(hc, b)).toBe(false)

        // Ruangan yang melintasi lubang ditolak fitsBuilding
        const m = mPerDeg(b.origin[1])
        const crossHole = rectRing(
          [b.origin[0] - 12 / m.x, b.origin[1] - 2 / m.y],
          [b.origin[0] + 12 / m.x, b.origin[1] + 2 / m.y],
        )
        expect(fitsBuilding(crossHole, b)).toBe(false)
      }),
      { numRuns: RUNS },
    )
  })

  it('floorShape memakai Floor.outline jika tersedia dan mempertahankan holes (commit 13238b7)', () => {
    fc.assert(
      fc.property(arbHoleyBuilding(), arbRotatedRect(4, 15), (b, floorOutline) => {
        const noOverride = floorShape({ ...b, floors: [{ level: 0 }] }, 0)
        expect(noOverride.outline).toBe(b.outline)
        expect(noOverride.holes).toBe(b.holes)

        const withOverride = floorShape({ ...b, floors: [{ level: 0, outline: floorOutline }] }, 0)
        expect(withOverride.outline).toBe(floorOutline)
        expect(withOverride.holes).toBe(b.holes)
      }),
      { numRuns: RUNS },
    )
  })

  it('planCorners, shiftPlan, dragCorner, dan unpin konsisten (commit c8a3c6d)', () => {
    fc.assert(
      fc.property(
        arbOrigin,
        fc.double({ min: 5, max: 100, noNaN: true }),
        fc.double({ min: 0.2, max: 3, noNaN: true }),
        fc.double({ min: -180, max: 180, noNaN: true }),
        fc.double({ min: -0.001, max: 0.001, noNaN: true }),
        fc.double({ min: -0.001, max: 0.001, noNaN: true }),
        fc.integer({ min: 0, max: 3 }),
        (c, width, ratio, rot, dx, dy, cornerIdx) => {
          const p: FloorPlan = { file: 'plan.png', center: c, width, ratio, rot, opacity: 0.6 }
          const c0 = planCorners(p)
          const shifted = shiftPlan(p, dx, dy)
          const c1 = planCorners(shifted)
          for (let i = 0; i < 4; i++) {
            expect(c1[i][0]).toBeCloseTo(c0[i][0] + dx, 8)
            expect(c1[i][1]).toBeCloseTo(c0[i][1] + dy, 8)
          }

          const dragged = dragCorner(p, cornerIdx, [c0[cornerIdx][0] + dx, c0[cornerIdx][1] + dy])
          expect(dragged.corners).toHaveLength(4)
          expect(unpin(dragged).corners).toBeUndefined()
        },
      ),
      { numRuns: RUNS },
    )
  })
})
