import { stairLayout, type StairShape } from '../../server/stairCalc'
import { assembleStairs, type StairPieceIn } from '../../server/stairMerge'
import { buildStoreys3d } from '../../src/components/storeys3d'
import { close, pointInRing, type Pt } from '../../src/geo'
import { setFloorHeights } from '../../src/links'
import type { Building, Rooms } from '../../src/types'

const mX = (m: number) => 110.43 + m / 110480
const mY = (m: number) => -7.05 + m / 110574
const rect = (x0: number, y0: number, x1: number, y1: number): Pt[] => [
  [mX(x0), mY(y0)],
  [mX(x1), mY(y0)],
  [mX(x1), mY(y1)],
  [mX(x0), mY(y1)],
]

describe('stair degenerate guards and boundary stairwell slab carving', () => {
  beforeEach(() => {
    setFloorHeights([{ id: 'B1', floors: [{ level: 0, height: 3.5 }, { level: 1, height: 3.5 }] }])
  })

  it('produces no NaN or Infinity for zero-length, zero-width, zero-rise, or NaN ramp/stair inputs', () => {
    const shapes: (StairShape | 'auto')[] = ['auto', 'straight', 'landing', 'u']
    const cases: [number, number, number][] = [
      [0, 0, 0],
      [0, 2, 3.5],
      [0.01, 0.01, 3.5],
      [0.5, 0.5, 3.5],
      [NaN, NaN, NaN],
      [5, 2, 0],
    ]
    for (const shape of shapes) {
      for (const ramp of [false, true]) {
        for (const [len, wid, rise] of cases) {
          const lay = stairLayout(len, wid, rise, shape, ramp)
          expect(Number.isFinite(lay.lenM)).toBe(true)
          expect(Number.isFinite(lay.widthM)).toBe(true)
          expect(Number.isFinite(lay.laneM)).toBe(true)
          expect(Number.isFinite(lay.riser)).toBe(true)
          expect(Number.isFinite(lay.tread)).toBe(true)
          expect(Number.isFinite(lay.slope)).toBe(true)
          for (const f of lay.flights) {
            expect(Number.isFinite(f.tA) && Number.isFinite(f.tB)).toBe(true)
            expect(Number.isFinite(f.w0) && Number.isFinite(f.w1)).toBe(true)
            expect(Number.isFinite(f.zA) && Number.isFinite(f.zB)).toBe(true)
          }
          for (const l of lay.landings) {
            expect(Number.isFinite(l.t0) && Number.isFinite(l.t1)).toBe(true)
            expect(Number.isFinite(l.w0) && Number.isFinite(l.w1)).toBe(true)
            expect(Number.isFinite(l.z)).toBe(true)
            expect(l.t1).toBeGreaterThanOrEqual(l.t0)
          }
        }
      }
    }
  })

  it('guards zero-area ramp landing pieces in assembleStairs without emitting NaN', () => {
    const pieces: StairPieceIn[] = [
      { id: 'f1-0', stair: 's1', building: 'B1', level: 0, ring: rect(0, 0, 3, 1.2) },
      { id: 'f1-1', stair: 's1', building: 'B1', level: 1, ring: rect(0, 0, 3, 1.2) },
      { id: 'f2-0', stair: 's2', building: 'B1', level: 0, ring: rect(0, 1.4, 3, 2.6) },
      { id: 'f2-1', stair: 's2', building: 'B1', level: 1, ring: rect(0, 1.4, 3, 2.6) },
      // Zero-area landing ramp touching both flights
      { id: 'ld-0', stair: 's3', building: 'B1', level: 0, ramp: true, ring: rect(3, 0, 3, 2.6) },
      { id: 'ld-1', stair: 's3', building: 'B1', level: 1, ramp: true, ring: rect(3, 0, 3, 2.6) },
    ]
    const asm = assembleStairs(pieces, () => 3.5)
    for (const fp of asm.fp.values()) {
      for (const [x, y] of fp.ring) {
        expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true)
      }
    }
  })

  it('carves an exterior-wall stairwell opening out of the upper floor slab with subtractPolys', () => {
    const building: Building = {
      id: 'B1',
      name: 'Test',
      short: 'B1',
      center: [mX(10), mY(5)],
      zoom: 19,
      outline: rect(0, 0, 20, 10),
      floors: [{ level: 0, label: 'L1', height: 3.5 }, { level: 1, label: 'L2', height: 3.5 }],
    }
    const stairRing = rect(0, 0, 4, 3)
    const rooms: Rooms = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { id: 'st-0', building: 'B1', level: 0, name: 'Stair', kind: 'stair', stair: 'stA', ramp: true },
          geometry: { type: 'Polygon', coordinates: [close(stairRing)] },
        },
        {
          type: 'Feature',
          properties: { id: 'st-1', building: 'B1', level: 1, name: 'Stair', kind: 'stair', stair: 'stA', ramp: true },
          geometry: { type: 'Polygon', coordinates: [close(stairRing)] },
        },
      ],
    }

    const feats = buildStoreys3d([building], rooms)
    const lvl1Slabs = feats.filter((f) => f.properties.kind === 'slab' && f.properties.level === 1)
    expect(lvl1Slabs.length).toBeGreaterThan(0)

    const insideStairwell: Pt = [mX(2), mY(1.5)]
    const outsideStairwell: Pt = [mX(12), mY(5)]
    const coversPoint = (pt: Pt) =>
      lvl1Slabs.some((s) => {
        const [outer, ...holes] = s.geometry.coordinates as Pt[][]
        return pointInRing(pt, outer) && !holes.some((h) => pointInRing(pt, h))
      })

    expect(coversPoint(insideStairwell)).toBe(false)
    expect(coversPoint(outsideStairwell)).toBe(true)

    for (const f of feats) {
      expect(Number.isFinite(f.properties.z0)).toBe(true)
      expect(Number.isFinite(f.properties.fh)).toBe(true)
      for (const ring of f.geometry.coordinates as Pt[][]) {
        for (const [x, y] of ring) {
          expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true)
        }
      }
    }
  })

  it('skips degenerate zero-length stair quads without emitting NaN vertices', () => {
    const building: Building = {
      id: 'B1',
      name: 'Test',
      short: 'B1',
      center: [mX(5), mY(5)],
      zoom: 19,
      outline: rect(0, 0, 10, 10),
      floors: [{ level: 0, label: 'L1', height: 3.5 }, { level: 1, label: 'L2', height: 3.5 }],
    }
    const zeroLen = rect(2, 2, 2, 2)
    const rooms: Rooms = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          properties: { id: 'z-0', building: 'B1', level: 0, name: 'Bad', kind: 'stair', stair: 'stZ', ramp: true },
          geometry: { type: 'Polygon', coordinates: [close(zeroLen)] },
        },
        {
          type: 'Feature',
          properties: { id: 'z-1', building: 'B1', level: 1, name: 'Bad', kind: 'stair', stair: 'stZ', ramp: true },
          geometry: { type: 'Polygon', coordinates: [close(zeroLen)] },
        },
      ],
    }

    const feats = buildStoreys3d([building], rooms)
    const steps = feats.filter((f) => f.properties.kind === 'step' || f.properties.kind === 'rail')
    for (const s of steps) {
      for (const ring of s.geometry.coordinates as Pt[][]) {
        for (const [x, y] of ring) {
          expect(Number.isFinite(x) && Number.isFinite(y)).toBe(true)
        }
      }
    }
  })
})
