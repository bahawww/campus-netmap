import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { SLAB_H, buildStoreys3d, wallQuad } from '../../src/components/storeys3d'
import { CABLE_CEIL_Z, cablePath3d, pickProjectedCable, type ScreenPt } from '../../src/components/cables3d'
import { LABEL_Z_OFFSET, labelZParts, overlaps } from '../../src/components/labels3d'
import { areaM2, distM, mPerDeg, rectAround, rectRing, type Pt } from '../../src/geo'
import {
  EXPLODE_MAX, deviceCube, elevation, explodeFactor, linkMeta, linkScope, renderElevation, riseBetween, setFloorHeights,
} from '../../src/links'
import type { Building, Rooms, StairShape } from '../../src/types'
import { arbOrigin, closeRing } from './_arb'

const RUNS = 100

const topAt = (p: { z0: number; offTop: number; fh: number }, k: number) =>
  p.z0 * explodeFactor(k) + p.offTop + p.fh * explodeFactor(k)

describe('properti storeys3d, elevasi & kabel 3D (src/components/storeys3d.ts, src/links.ts)', () => {
  it('elevation & renderElevation monoton naik ketat untuk tinggi lantai positif (commit 925a45e)', () => {
    fc.assert(
      fc.property(
        fc.array(fc.double({ min: 1.5, max: 8, noNaN: true }), { minLength: 2, maxLength: 10 }),
        fc.double({ min: 0, max: EXPLODE_MAX, noNaN: true }),
        (hs, k) => {
          const b: Building = {
            id: 'b1', name: 'G', center: [110.43, -7.05],
            outline: rectRing([110.429, -7.051], [110.431, -7.049]), zoom: 19,
            floors: hs.map((height, level) => ({ level, name: `L${level + 1}`, height })),
          }
          setFloorHeights([b])
          for (let i = 0; i < hs.length - 1; i++) {
            expect(elevation('b1', i)).toBeLessThan(elevation('b1', i + 1))
            expect(renderElevation('b1', i, k)).toBeLessThan(renderElevation('b1', i + 1, k))
          }
        },
      ),
      { numRuns: RUNS },
    )
  })

  it('puncak bagian tangga tertinggi tepat di (tidak melewati) muka atas pelat lantai tujuan di semua nilai explode k (commit 925a45e, 04f7c8f)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 6 }),
        fc.array(fc.double({ min: 2.6, max: 6, noNaN: true }), { minLength: 6, maxLength: 6 }),
        fc.constantFrom<StairShape>('straight', 'landing', 'u'),
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        fc.double({ min: 0, max: EXPLODE_MAX, noNaN: true }),
        (nFloors, hs, shape, ramp, axis, rev, k) => {
          const outline = rectRing([110.429, -7.051], [110.431, -7.049])
          const b: Building = {
            id: 'b1', name: 'G', center: [110.43, -7.05], outline, zoom: 19,
            floors: Array.from({ length: nFloors }, (_, level) => ({ level, name: `L${level + 1}`, height: hs[level] })),
          }
          setFloorHeights([b])
          const lo = 0, hi = nFloors - 1
          const ring = rectAround([110.43, -7.05], 6, 3)
          const rooms: Rooms = {
            type: 'FeatureCollection',
            features: Array.from({ length: nFloors }, (_, level) => ({
              type: 'Feature' as const,
              properties: { id: `st-${level}`, building: 'b1', level, kind: 'stair' as const, stair: 's1', name: 'Tangga', shape, ramp, axis, rev },
              geometry: { type: 'Polygon' as const, coordinates: [closeRing(ring)] },
            })),
          }

          const feats = buildStoreys3d([b], rooms)
          const f = explodeFactor(k)
          for (let lv = lo; lv < hi; lv++) {
            const steps = feats.filter((x) => x.properties.kind === 'step' && x.properties.level === lv)
            expect(steps.length).toBeGreaterThan(0)
            const maxTop = Math.max(...steps.map((s) => topAt(s.properties, k)))
            const aboveSlabTop = elevation('b1', lv + 1) * f + SLAB_H
            expect(maxTop).toBeLessThanOrEqual(aboveSlabTop + 1e-9)
            // tanjakan terakhir naik tepat ke muka atas pelat tujuan: landai/sisa jejak rata menyentuhnya, anak tangga terakhir satu tanjakan di bawahnya
            expect(aboveSlabTop - maxTop).toBeLessThanOrEqual(0.181 * f + 1e-9)
          }
        },
      ),
      { numRuns: RUNS },
    )
  })

  it('dinding tidak menembus pelat lantai atas untuk tinggi lantai wajar (floorH >= 2.43 m) di semua k', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 2.45, max: 8, noNaN: true }),
        fc.double({ min: 0, max: EXPLODE_MAX, noNaN: true }),
        (h, k) => {
          const outline = rectRing([110.429, -7.051], [110.431, -7.049])
          const b: Building = {
            id: 'b1', name: 'G', center: [110.43, -7.05], outline, zoom: 19,
            floors: [{ level: 0, name: 'L1', height: h }, { level: 1, name: 'L2', height: h }],
          }
          setFloorHeights([b])
          const feats = buildStoreys3d([b], { type: 'FeatureCollection', features: [] })
          const f = explodeFactor(k)
          const nextBase = elevation('b1', 1) * f
          for (const w of feats.filter((x) => x.properties.kind === 'wall' && x.properties.level === 0)) {
            const base = w.properties.z0 * f + w.properties.off
            const top = topAt(w.properties, k)
            expect(base).toBeLessThan(top)
            expect(top).toBeLessThan(nextBase)
          }
        },
      ),
      { numRuns: RUNS },
    )
  })

  // BUG NYATA di src/components/storeys3d.ts:11,78:
  // server/validate.ts:39 mengizinkan floor.height dalam (0, 100), tetapi WALL_MIN_FH = 1.7 memaksa dinding menembus
  // pelat lantai di atasnya bila floorH < 1.7 / 0.7 ≈ 2.429 m.
  // Contoh balasan minimal: floorH = 1.0 m di lantai 0, k = 1 (default explode, f = 2) → top dinding = -0.9 + 1.7*2 = 2.5 m > 2.0 m (alas pelat lantai 1).
  it('REGRESI: dinding tidak menembus pelat lantai atas meski floorH < 2.43 m', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.3, max: 1.5, noNaN: true }),
        fc.double({ min: 1, max: EXPLODE_MAX, noNaN: true }),
        (h, k) => {
          const outline = rectRing([110.429, -7.051], [110.431, -7.049])
          const b: Building = {
            id: 'b1', name: 'G', center: [110.43, -7.05], outline, zoom: 19,
            floors: [{ level: 0, name: 'L1', height: h }, { level: 1, name: 'L2', height: h }],
          }
          setFloorHeights([b])
          const feats = buildStoreys3d([b], { type: 'FeatureCollection', features: [] })
          const nextBase = elevation('b1', 1) * explodeFactor(k)
          for (const w of feats.filter((x) => x.properties.kind === 'wall' && x.properties.level === 0)) {
            expect(topAt(w.properties, k)).toBeLessThan(nextBase)
          }
        },
      ),
      { numRuns: 20 },
    )
  })

  it('pelat lantai 3D mengikuti Floor.outline per lantai (commit 13238b7)', () => {
    fc.assert(
      fc.property(arbOrigin, (o) => {
        const m = mPerDeg(o[1])
        const big = rectRing(o, [o[0] + 20 / m.x, o[1] + 20 / m.y])
        const small = rectRing(o, [o[0] + 10 / m.x, o[1] + 10 / m.y])
        const b: Building = {
          id: 'b1', name: 'G', center: o, outline: big, zoom: 19,
          floors: [{ level: 0, name: 'L1', outline: small }, { level: 1, name: 'L2' }],
        }
        setFloorHeights([b])
        const slabs = buildStoreys3d([b], { type: 'FeatureCollection', features: [] }).filter((f) => f.properties.kind === 'slab')
        const s0 = slabs.find((s) => s.properties.level === 0)!
        const s1 = slabs.find((s) => s.properties.level === 1)!
        expect(areaM2(s0.geometry.coordinates[0].slice(0, -1) as Pt[])).toBeCloseTo(100, 1)
        expect(areaM2(s1.geometry.coordinates[0].slice(0, -1) as Pt[])).toBeCloseTo(400, 1)
      }),
      { numRuns: 40 },
    )
  })

  it('wallQuad menghasilkan quad berluas len * tM bila len >= 0.05 m dan null jika terlalu pendek', () => {
    fc.assert(
      fc.property(
        arbOrigin,
        fc.double({ min: 0.1, max: 30, noNaN: true }),
        fc.double({ min: -Math.PI, max: Math.PI, noNaN: true }),
        fc.double({ min: 0.05, max: 2, noNaN: true }),
        (a, lenM, ang, tM) => {
          const m = mPerDeg(a[1])
          const b: Pt = [a[0] + (Math.cos(ang) * lenM) / m.x, a[1] + (Math.sin(ang) * lenM) / m.y]
          const q = wallQuad(a, b, tM)
          expect(q).not.toBeNull()
          expect(q!).toHaveLength(4)
          expect(areaM2(q!)).toBeCloseTo(distM(a, b) * tM, 1)
          expect(wallQuad(a, a, tM)).toBeNull()
        },
      ),
      { numRuns: RUNS },
    )
  })

  it('sinkronisasi Z pada cablePath3d, deviceCube, labelZParts, linkMeta & simetri overlaps/pickProjectedCable', () => {
    fc.assert(
      fc.property(
        arbOrigin,
        fc.integer({ min: 0, max: 3 }),
        fc.integer({ min: 0, max: 3 }),
        fc.double({ min: 0, max: EXPLODE_MAX, noNaN: true }),
        (o, la, lb, k) => {
          const b: Building = {
            id: 'b1', name: 'G', center: o, outline: rectRing(o, [o[0] + 0.001, o[1] + 0.001]), zoom: 19,
            floors: [0, 1, 2, 3].map((level) => ({ level, name: `L${level + 1}`, height: 3.5 })),
          }
          setFloorHeights([b])
          const devA = { geometry: { coordinates: o }, properties: { building: 'b1', level: la } }
          const devB = { geometry: { coordinates: [o[0] + 0.0002, o[1] + 0.0002] }, properties: { building: 'b1', level: lb } }
          const path = cablePath3d({}, devA, devB, k)!
          expect(path[0][2]).toBeCloseTo(renderElevation('b1', la, k) + CABLE_CEIL_Z, 8)
          expect(path[path.length - 1][2]).toBeCloseTo(renderElevation('b1', lb, k) + CABLE_CEIL_Z, 8)

          const cube = deviceCube(o, 'b1', la, 2.2, k)!
          const lz = labelZParts('b1', la)!
          expect(lz.z0 * explodeFactor(k) + lz.off).toBeCloseTo(cube.top + LABEL_Z_OFFSET, 8)

          const mAB = linkMeta({ route: 'straight' }, devA, devB)
          const mBA = linkMeta({ route: 'straight' }, devB, devA)
          expect(mAB.rise).toBeGreaterThanOrEqual(0)
          expect(mAB.flat).toBeGreaterThanOrEqual(0)
          expect(mAB.meters).toBeCloseTo(mAB.flat + mAB.rise, 8)
          expect(mAB.meters).toBeCloseTo(mBA.meters, 6)
          expect(linkScope(devA, devB)).toBe(la === lb ? 'floor' : 'cross-floor')
          expect(riseBetween('b1', la, lb)).toBeCloseTo(Math.abs(la - lb) * 3.5, 8)
        },
      ),
      { numRuns: RUNS },
    )

    // Simetri overlaps & pickProjectedCable tidak pernah mengembalikan kabel di luar tolerancePx
    fc.assert(
      fc.property(
        fc.tuple(fc.integer({ min: 0, max: 500 }), fc.integer({ min: 0, max: 500 }), fc.integer({ min: 0, max: 500 }), fc.integer({ min: 0, max: 500 })),
        fc.tuple(fc.integer({ min: 0, max: 500 }), fc.integer({ min: 0, max: 500 }), fc.integer({ min: 0, max: 500 }), fc.integer({ min: 0, max: 500 })),
        (b1Raw, b2Raw) => {
          const box1: [number, number, number, number] = [Math.min(b1Raw[0], b1Raw[2]), Math.min(b1Raw[1], b1Raw[3]), Math.max(b1Raw[0], b1Raw[2]), Math.max(b1Raw[1], b1Raw[3])]
          const box2: [number, number, number, number] = [Math.min(b2Raw[0], b2Raw[2]), Math.min(b2Raw[1], b2Raw[3]), Math.max(b2Raw[0], b2Raw[2]), Math.max(b2Raw[1], b2Raw[3])]
          expect(overlaps(box1, box2)).toBe(overlaps(box2, box1))

          const pts: ScreenPt[] = [{ x: box1[0], y: box1[1] }, { x: box1[2], y: box1[3] }]
          const farPt: ScreenPt = { x: 1000, y: 1000 }
          expect(pickProjectedCable([{ id: 'c1', points: pts }], farPt, 8)).toBeNull()
        },
      ),
      { numRuns: RUNS },
    )
  })
})
