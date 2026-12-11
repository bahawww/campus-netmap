import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { open, rectRing, stairRun, stairSteps, type Pt } from '../../src/geo'
import {
  migrateStairs, needsStairMigration, stairIndex, stairInfo, stairLines, stairParts, stairSpec, syncStairs,
} from '../../src/stairs'
import { setFloorHeights } from '../../src/links'
import type { Building, Rooms, StairShape } from '../../src/types'
import { arbAxisRect, arbOrigin, arbRotatedRect, closeRing } from './_arb'

type Room = Rooms['features'][number]
const RUNS = 120

const mkStairBuilding = (nFloors: number, heights: number[]): Building => ({
  id: 'b1',
  name: 'G1',
  center: [110.43, -7.05],
  outline: rectRing([110.429, -7.051], [110.431, -7.049]),
  zoom: 19,
  floors: Array.from({ length: nFloors }, (_, i) => ({
    level: i,
    name: `L${i + 1}`,
    height: heights[i] ?? 3.5,
  })),
})

const mkRoom = (id: string, level: number, ring: Pt[], props: Record<string, unknown> = {}): Room => ({
  type: 'Feature',
  geometry: { type: 'Polygon', coordinates: [closeRing(ring)] },
  properties: {
    id,
    building: 'b1',
    level,
    kind: 'stair',
    name: '',
    ...props,
  } as Room['properties'],
})

const sortById = (rs: Room[]) => [...rs].sort((a, b) => a.properties.id.localeCompare(b.properties.id))

const arbLegacyRooms = (): fc.Arbitrary<{ building: Building; rooms: Room[] }> =>
  fc.tuple(
    fc.integer({ min: 2, max: 6 }),
    arbOrigin,
    fc.boolean(),
  ).chain(([nFloors, o, useV1]) => {
    const b = mkStairBuilding(nFloors, Array(nFloors).fill(3.5))
    const d = 0.00004
    const base = rectRing(o, [o[0] + d, o[1] + d * 2])
    return fc.tuple(
      fc.double({ min: -1e-7, max: 1e-7, noNaN: true }),
      fc.boolean(),
      fc.boolean(),
    ).map(([jit, hasFlat, hasTwoLinks]) => {
      const rooms: Room[] = []
      if (!useV1) {
        // Format v0: links[] dan toLevel
        if (hasTwoLinks && nFloors >= 3) {
          rooms.push(mkRoom('s0', 0, base, { links: ['s1'] }))
          rooms.push(mkRoom('s1', 1, base, { links: ['s0', 's2'] }))
          rooms.push(mkRoom('s2', 2, base, { links: ['s1'] }))
        } else {
          rooms.push(mkRoom('s0', 0, base, { toLevel: 1 }))
        }
      } else {
        // Format v1: stair + seq + flat dengan jitter koordinat kecil antar lantai
        const shifted = base.map(([x, y]): Pt => [x + jit, y + jit])
        rooms.push(mkRoom('v0', 0, base, { stair: 'st-1', seq: 0 }))
        if (hasFlat) {
          const flatRing = rectRing([o[0] + d, o[1]], [o[0] + d * 1.5, o[1] + d * 2])
          rooms.push(mkRoom('vf', 0, flatRing, { stair: 'st-1', seq: 1, flat: true }))
        }
        rooms.push(mkRoom('v1', 1, shifted, { stair: 'st-1', seq: 2 }))
      }
      // Ruangan non-tangga untuk memastikan tidak rusak oleh migrasi
      rooms.push(mkRoom('r0', 0, base, { kind: 'room', name: 'Lab' }))
      return { building: b, rooms }
    })
  })

describe('properti tangga & migrasi (src/stairs.ts)', () => {
  it('migrateStairs bersifat idempoten dan deterministik terhadap permutasi input (commit 8c4829e, 081475f, f848afc)', () => {
    fc.assert(
      fc.property(
        arbLegacyRooms(),
        fc.infiniteStream(fc.integer({ min: 0, max: 1000 })),
        ({ building, rooms }, randStream) => {
          const m1 = migrateStairs(rooms, [building])
          expect(needsStairMigration(m1)).toBe(false)
          expect(migrateStairs(m1, [building])).toEqual(m1)

          const perm = [...rooms]
          for (let i = perm.length - 1; i > 0; i--) {
            const j = randStream.next().value % (i + 1)
            ;[perm[i], perm[j]] = [perm[j], perm[i]]
          }
          const mPerm = migrateStairs(perm, [building])
          expect(sortById(mPerm)).toEqual(sortById(m1))
        },
      ),
      { numRuns: RUNS },
    )
  })

  it('pemeriksaan exhaustif (shape × axis × rev): rev membalik arah stairRun & stairParts & stairLines (commit 267f202)', () => {
    // Domain diskret kecil: 3 bentuk × 2 axis = 6 konfigurasi per poligon
    const shapes: StairShape[] = ['straight', 'landing', 'u']
    fc.assert(
      fc.property(arbRotatedRect(3, 12), (ring) => {
        for (const axis of [false, true]) {
          const r0 = stairRun(ring, axis, false)
          const r1 = stairRun(ring, axis, true)
          expect(r1.bottom[0]).toBeCloseTo(r0.top[0], 10)
          expect(r1.bottom[1]).toBeCloseTo(r0.top[1], 10)
          expect(r1.top[0]).toBeCloseTo(r0.bottom[0], 10)
          expect(r1.top[1]).toBeCloseTo(r0.bottom[1], 10)

          for (const shape of shapes) {
            const p0 = stairParts(ring, { shape, axis, rev: false })
            const p1 = stairParts(ring, { shape, axis, rev: true })
            expect(p1).not.toEqual(p0)
            // stairParts: lajur dulu, lalu bidang datar (bordes antara / sisa jejak setinggi lantai atas)
            const lanes = (ps: typeof p0) => ps.filter((p) => !p.flat).length
            const flatAfter = (ps: typeof p0) => ps.findIndex((p) => p.flat) === -1 || ps.slice(ps.findIndex((p) => p.flat)).every((p) => p.flat)
            expect(flatAfter(p0) && flatAfter(p1)).toBe(true)
            if (shape === 'straight') {
              expect(lanes(p0)).toBe(1)
              expect(p0[0].flat).toBeFalsy()
              const s0 = stairSteps(p0[0].pts, { axis: p0[0].axis, dir: 'up', n: 6 })
              const s1 = stairSteps(p1[0].pts, { axis: p1[0].axis, dir: 'up', n: 6 })
              // Ujung panah naik berbalik
              expect(s0[s0.length - 2][1]).not.toEqual(s1[s1.length - 2][1])
            } else {
              expect([lanes(p0), lanes(p1)]).toEqual([2, 2])
              expect(p0.some((p) => p.flat && p.pts.length === 4)).toBe(true) // ada bordes
            }
          }
        }
      }),
      { numRuns: RUNS },
    )
  })

  it('syncStairs menularkan jejak & properti SHARED ke semua salinan tangga yang sama (commit f848afc, c181f41)', () => {
    fc.assert(
      fc.property(
        arbAxisRect(3, 10),
        arbAxisRect(3, 10),
        fc.constantFrom<StairShape>('straight', 'landing', 'u'),
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        fc.integer({ min: 0, max: 2 }),
        (rBefore, rAfter, shape, ramp, axis, rev, editedIdx) => {
          const prev = [
            mkRoom('s0', 0, rBefore, { stair: 'st1', name: 'Tangga 1' }),
            mkRoom('s1', 1, rBefore, { stair: 'st1', name: 'Tangga 1' }),
            mkRoom('s2', 2, rBefore, { stair: 'st1', name: 'Tangga 1' }),
          ]
          const next = prev.map((f, i) =>
            i === editedIdx
              ? {
                  ...f,
                  geometry: { type: 'Polygon' as const, coordinates: [closeRing(rAfter)] },
                  properties: { ...f.properties, shape, ramp, axis, rev, name: 'Tangga Baru' },
                }
              : f,
          )
          const synced = syncStairs(prev, next)
          for (let i = 0; i < synced.length; i++) {
            expect(synced[i].properties.id).toBe(prev[i].properties.id)
            expect(synced[i].properties.level).toBe(i)
            expect(open(synced[i].geometry.coordinates[0])).toEqual(rAfter)
            expect(synced[i].properties.shape).toBe(shape)
            expect(synced[i].properties.ramp).toBe(ramp)
            expect(synced[i].properties.axis).toBe(axis)
            expect(synced[i].properties.rev).toBe(rev)
            expect(synced[i].properties.name).toBe('Tangga Baru')
          }
        },
      ),
      { numRuns: RUNS },
    )
  })

  it('stairInfo menghasilkan levels unik terurut naik serta below < L < above; stairSpec valid', () => {
    fc.assert(
      fc.property(
        arbAxisRect(4, 12),
        fc.subarray([0, 1, 2, 3, 4], { minLength: 2, maxLength: 5 }),
        fc.constantFrom<StairShape>('straight', 'landing', 'u'),
        (ring, levelsRaw, shape) => {
          const levels = [...new Set(levelsRaw)].sort((a, b) => a - b)
          const b = mkStairBuilding(5, [3.5, 3.5, 3.5, 3.5, 3.5])
          setFloorHeights([b])
          const rooms = levels.map((lv, i) => mkRoom(`st-${i}`, lv, ring, { stair: 'sid', shape }))
          const info = stairInfo(rooms)
          const idx = stairIndex(rooms)
          expect(idx.get('sid')).toHaveLength(levels.length)

          for (const f of rooms) {
            const it = info.get(f.properties.id)!
            const L = f.properties.level
            expect(it.levels).toEqual(levels)
            if (it.below !== undefined) expect(it.below).toBeLessThan(L)
            if (it.above !== undefined) expect(it.above).toBeGreaterThan(L)
            const sp = stairSpec(f.properties, f.geometry.coordinates[0], it)!
            expect(sp.rise).toBeGreaterThan(0)
            expect(sp.run).toBeGreaterThan(0)
            expect(sp.risers).toBeGreaterThanOrEqual(2)
            expect(sp.risers * sp.riser).toBeCloseTo(sp.rise, 8)
            // run = lajur terpanjang: (tanjakan lajur itu − 1) × injakan
            expect((Math.max(...sp.layout.flights.map((q) => q.risers)) - 1) * sp.tread).toBeCloseTo(sp.run, 8)
            expect(sp.layout.flights.reduce((n, q) => n + q.risers, 0)).toBe(sp.risers)
            expect(stairLines(f, it).length).toBeGreaterThan(0)
          }
        },
      ),
      { numRuns: RUNS },
    )
  })
})
