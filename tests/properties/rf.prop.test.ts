import { describe, expect, it, vi } from 'vitest'
import fc from 'fast-check'
import { buildCoverageGrid, computeCoverage, DEAD_DBM, DEFAULT_TX, WALL_DB } from '../../src/coverage'
import { mPerDeg, rectRing, type Pt } from '../../src/geo'
import { rfRssiAt, WALL_MAT_DB } from '../../src/rf'
import type { Building, Devices, Rooms, WallMaterial } from '../../src/types'
import { arbHoleyBuilding, closeRing } from './_arb'

vi.stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { planAps } = await import('../../src/apPlanner')

const RUNS = 100

describe('properti RF multi-band, material tembok, & slab antar lantai (src/rf.ts)', () => {
  it('RSSI menurun monoton terhadap jarak (d2 > d1 => rssi2 <= rssi1)', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 1, max: 80, noNaN: true }),
        fc.double({ min: 0.1, max: 80, noNaN: true }),
        fc.integer({ min: 5, max: 30 }),
        fc.constantFrom<'2.4' | '5' | '6'>('2.4', '5', '6'),
        (d1, delta, txPower, band) => {
          const r1 = rfRssiAt({ distM: d1, txPower, band })
          const r2 = rfRssiAt({ distM: d1 + delta, txPower, band })
          expect(r2).toBeLessThanOrEqual(r1)
        },
      ),
      { numRuns: RUNS },
    )
  })

  it('redaman monoton terhadap material tembok: glass < drywall < brick < concrete (RSSI kebalikannya)', () => {
    const order: WallMaterial[] = ['glass', 'drywall', 'brick', 'concrete']
    fc.assert(
      fc.property(
        fc.double({ min: 1, max: 50, noNaN: true }),
        fc.integer({ min: 5, max: 30 }),
        fc.constantFrom<'2.4' | '5' | '6'>('2.4', '5', '6'),
        (distM, txPower, band) => {
          const vals = order.map((m) => rfRssiAt({ distM, txPower, band, wallLosses: [WALL_MAT_DB[m]] }))
          for (let i = 1; i < vals.length; i++) {
            expect(vals[i]).toBeLessThan(vals[i - 1])
          }
        },
      ),
      { numRuns: RUNS },
    )
  })

  it('pada titik yang sama: 6 GHz <= 5 GHz <= 2.4 GHz (baik rfRssiAt maupun computeCoverage)', () => {
    fc.assert(
      fc.property(
        arbHoleyBuilding(),
        fc.integer({ min: 10, max: 25 }),
        (hb, txPower) => {
          const m = mPerDeg(hb.origin[1])
          const P = (x: number, y: number): Pt => [hb.origin[0] + x / m.x, hb.origin[1] + y / m.y]
          const b: Building = {
            id: 'b1', name: 'G', center: hb.origin, outline: hb.outline, holes: hb.holes, zoom: 19,
            floors: [{ level: 0, name: 'L1' }],
          }
          const rooms: Rooms = {
            type: 'FeatureCollection',
            features: [{
              type: 'Feature',
              properties: { id: 'r1', building: 'b1', level: 0, kind: 'room', name: 'R1', wallMat: 'brick' },
              geometry: { type: 'Polygon', coordinates: [closeRing(rectRing(P(-15, -15), P(-5, 15)))] },
            }],
          }
          const mkDevs = (band: '2.4' | '5' | '6'): Devices => ({
            type: 'FeatureCollection',
            features: [{
              type: 'Feature',
              geometry: { type: 'Point', coordinates: P(-12, 0) },
              properties: { id: 'ap1', building: 'b1', level: 0, type: 'ap', name: 'AP1', ip: '10.0.1.10', status: 'up', room: 'R1', txPower, band },
            }],
          })
          const c24 = computeCoverage(b, 0, rooms, mkDevs('2.4'), WALL_DB)!
          const c5 = computeCoverage(b, 0, rooms, mkDevs('5'), WALL_DB)!
          const c6 = computeCoverage(b, 0, rooms, mkDevs('6'), WALL_DB)!
          expect(c6.grid.length).toBe(c5.grid.length)
          expect(c5.grid.length).toBe(c24.grid.length)
          for (let i = 0; i < c24.grid.length; i++) {
            expect(c6.grid[i].rssi).toBeLessThanOrEqual(c5.grid[i].rssi)
            expect(c5.grid[i].rssi).toBeLessThanOrEqual(c24.grid[i].rssi)
          }
        },
      ),
      { numRuns: 40 },
    )
  })

  it('slabDb menurunkan sinyal antar lantai secara monoton (slab2 > slab1 => RSSI lebih rendah)', () => {
    fc.assert(
      fc.property(
        arbHoleyBuilding(),
        fc.integer({ min: 0, max: 20 }),
        fc.integer({ min: 1, max: 20 }),
        (hb, slab1, delta) => {
          const slab2 = slab1 + delta
          const m = mPerDeg(hb.origin[1])
          const P = (x: number, y: number): Pt => [hb.origin[0] + x / m.x, hb.origin[1] + y / m.y]
          const mkBld = (slabDb: number): Building => ({
            id: 'b1', name: 'G', center: hb.origin, outline: hb.outline, holes: hb.holes, zoom: 19,
            floors: [{ level: 0, name: 'L1' }, { level: 1, name: 'L2', slabDb }],
          })
          const emptyRooms: Rooms = { type: 'FeatureCollection', features: [] }
          const devices: Devices = {
            type: 'FeatureCollection',
            features: [{
              type: 'Feature',
              geometry: { type: 'Point', coordinates: P(-12, 0) },
              properties: { id: 'ap-up', building: 'b1', level: 1, type: 'ap', name: 'AP-L2', ip: '10.0.2.10', status: 'up', room: '', txPower: DEFAULT_TX },
            }],
          }
          const cov1 = computeCoverage(mkBld(slab1), 0, emptyRooms, devices)!
          const cov2 = computeCoverage(mkBld(slab2), 0, emptyRooms, devices)!
          expect(cov1.grid.length).toBe(cov2.grid.length)
          for (let i = 0; i < cov1.grid.length; i++) {
            expect(cov2.grid[i].rssi).toBeLessThanOrEqual(cov1.grid[i].rssi)
          }
        },
      ),
      { numRuns: 40 },
    )
  })

  it('tanpa field RF baru, computeCoverage identik dengan rumus lama dan planAps deterministik', () => {
    const ccw = (a: Pt, b: Pt, c: Pt) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    const segHit = (a: Pt, b: Pt, c: Pt, d: Pt) => ccw(a, b, c) * ccw(a, b, d) < 0 && ccw(c, d, a) * ccw(c, d, b) < 0
    fc.assert(
      fc.property(
        arbHoleyBuilding(),
        fc.integer({ min: 10, max: 25 }),
        fc.integer({ min: 2, max: 10 }),
        (hb, txPower, wallDb) => {
          const m = mPerDeg(hb.origin[1])
          const P = (x: number, y: number): Pt => [hb.origin[0] + x / m.x, hb.origin[1] + y / m.y]
          const b: Building = {
            id: 'b1', name: 'G', center: hb.origin, outline: hb.outline, holes: hb.holes, zoom: 19,
            floors: [{ level: 0, name: 'L1' }, { level: 1, name: 'L2' }],
          }
          const rooms: Rooms = {
            type: 'FeatureCollection',
            features: [{
              type: 'Feature',
              properties: { id: 'r1', building: 'b1', level: 0, kind: 'room', name: 'R1' },
              geometry: { type: 'Polygon', coordinates: [closeRing(rectRing(P(-15, -15), P(-5, 15)))] },
            }],
          }
          const devices: Devices = {
            type: 'FeatureCollection',
            features: [
              {
                type: 'Feature',
                geometry: { type: 'Point', coordinates: P(-12, 0) },
                properties: { id: 'ap0', building: 'b1', level: 0, type: 'ap', name: 'AP0', ip: '10.0.1.10', status: 'up', room: 'R1', txPower },
              },
              {
                type: 'Feature',
                geometry: { type: 'Point', coordinates: P(-12, 0) },
                properties: { id: 'ap1', building: 'b1', level: 1, type: 'ap', name: 'AP1', ip: '10.0.2.10', status: 'up', room: '', txPower },
              },
            ],
          }
          const cov = computeCoverage(b, 0, rooms, devices, wallDb)!
          const grid = buildCoverageGrid(b, 0, rooms)
          const apPt = P(-12, 0)
          let dead = 0
          const expectedRssi = grid.cells.map((cell) => {
            const d = Math.max(Math.hypot((cell.c[0] - apPt[0]) * grid.m.x, (cell.c[1] - apPt[1]) * grid.m.y), 1)
            let n = 0
            for (const w of grid.walls) if (segHit(apPt, cell.c, w[0], w[1])) n++
            const r = txPower - 40 - 30 * Math.log10(d) - n * wallDb
            if (r < DEAD_DBM) dead++
            return Math.round(r)
          })
          expect(cov.rfActive).toBe(false)
          expect(cov.apCount).toBe(1)
          expect(cov.deadPct).toBe(grid.cells.length ? (dead / grid.cells.length) * 100 : 0)
          expect(cov.grid.map((c) => c.rssi)).toEqual(expectedRssi)

          const p1 = planAps({ building: b, level: 0, rooms, devices, maxNew: 2, txPower, wallDb })
          const p2 = planAps({ building: b, level: 0, rooms, devices, maxNew: 2, txPower, wallDb })
          expect(p1.points).toEqual(p2.points)
          expect(p1.deadAfter).toBe(p2.deadAfter)
        },
      ),
      { numRuns: 30 },
    )
  })
})
