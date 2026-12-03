import { describe, expect, it, vi } from 'vitest'
import fc from 'fast-check'
import {
  apSignalRaster, buildCoverage3d, buildCoverageGrid, computeCoverage, rssiBand, WALL_DB,
} from '../../src/coverage'
import { areaM2, distToRing, inBuilding, mPerDeg, open, pointInRing, polysOverlap, rectRing, type Pt } from '../../src/geo'
import type { Building, Devices, Rooms } from '../../src/types'
import { arbHoleyBuilding, closeRing } from './_arb'

vi.stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { planAps } = await import('../../src/apPlanner')

const RUNS = 80

const rectArea = (ring: number[][]) => Math.abs((ring[2][0] - ring[0][0]) * (ring[2][1] - ring[0][1]))

describe('properti coverage & perencana AP (src/coverage.ts, src/apPlanner.ts)', () => {
  it('pemeriksaan exhaustif batas rssiBand (-100..-20 dBm)', () => {
    for (let r = -100; r <= -20; r++) {
      const expected = r >= -60 ? 0 : r >= -70 ? 1 : r >= -75 ? 2 : 3
      expect(rssiBand(r)).toBe(expected)
    }
  })

  it('sel grid menghormati lubang gedung (commit 04f7c8f) & Floor.outline (commit 13238b7)', () => {
    fc.assert(
      fc.property(arbHoleyBuilding(), (hb) => {
        const m = mPerDeg(hb.origin[1])
        const floorOutline = rectRing(
          [hb.origin[0] - 18 / m.x, hb.origin[1] - 18 / m.y],
          [hb.origin[0] + 18 / m.x, hb.origin[1] + 18 / m.y],
        )
        const b: Building = {
          id: 'b1',
          name: 'G',
          center: hb.origin,
          outline: hb.outline,
          holes: hb.holes,
          zoom: 19,
          floors: [{ level: 0, name: 'L1', outline: floorOutline }],
        }
        const emptyRooms: Rooms = { type: 'FeatureCollection', features: [] }
        const grid = buildCoverageGrid(b, 0, emptyRooms)
        expect(grid.cells.length).toBeGreaterThan(0)
        for (const cell of grid.cells) {
          expect(pointInRing(cell.c, floorOutline) || distToRing(cell.c, floorOutline) < 2e-7).toBe(true)
          for (const h of hb.holes) {
            expect(pointInRing(cell.c, h) && distToRing(cell.c, h) > 2e-7).toBe(false)
          }
        }
      }),
      { numRuns: RUNS },
    )
  })

  it('buildCoverage3d mengonservasi total luas, luas per pita, dan tidak saling tumpang-tindih', () => {
    fc.assert(
      fc.property(
        arbHoleyBuilding(),
        fc.integer({ min: 1, max: 3 }),
        fc.array(fc.tuple(fc.double({ min: -19, max: -11, noNaN: true }), fc.double({ min: -19, max: 19, noNaN: true })), { minLength: 1, maxLength: 3 }),
        (hb, _n, apOffsets) => {
          const m = mPerDeg(hb.origin[1])
          const b: Building = {
            id: 'b1', name: 'G', center: hb.origin, outline: hb.outline, holes: hb.holes, zoom: 19,
            floors: [{ level: 0, name: 'L1' }],
          }
          const emptyRooms: Rooms = { type: 'FeatureCollection', features: [] }
          const devices: Devices = {
            type: 'FeatureCollection',
            features: apOffsets.map(([dx, dy], i) => ({
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [hb.origin[0] + dx / m.x, hb.origin[1] + dy / m.y] },
              properties: { id: `ap-${i}`, building: 'b1', level: 0, type: 'ap', name: `AP-${i}`, ip: '', status: 'up', room: '' },
            })),
          }

          const cov = computeCoverage(b, 0, emptyRooms, devices)!
          expect(cov).not.toBeNull()
          const fc3d = buildCoverage3d(cov, 0)
          expect(fc3d.features.length).toBeLessThanOrEqual(cov.cells.features.length)

          const cellArea = cov.cells.features.reduce((s, f) => s + rectArea((f.geometry as GeoJSON.Polygon).coordinates[0]), 0)
          const mergedArea = fc3d.features.reduce((s, f) => s + rectArea(f.geometry.coordinates[0]), 0)
          expect(mergedArea).toBeCloseTo(cellArea, 11)

          // Cek tidak ada pasangan poligon yang saling tumpang-tindih interior (sample pada band)
          for (let i = 0; i < Math.min(fc3d.features.length, 30); i++) {
            const ri = open(fc3d.features[i].geometry.coordinates[0])
            for (let j = i + 1; j < Math.min(fc3d.features.length, 30); j++) {
              expect(polysOverlap(ri, open(fc3d.features[j].geometry.coordinates[0]))).toBe(false)
            }
          }
        },
      ),
      { numRuns: 40 },
    )
  })

  it('apSignalRaster menurun monoton tepat Δn * wallDb saat tembok bertambah; tanpa AP = null', () => {
    fc.assert(
      fc.property(
        arbHoleyBuilding(),
        fc.integer({ min: 0, max: 3 }),
        fc.integer({ min: 1, max: 3 }),
        (hb, n1, extra) => {
          const m = mPerDeg(hb.origin[1])
          const b: Building = {
            id: 'b1', name: 'G', center: hb.origin, outline: hb.outline, zoom: 19,
            floors: [{ level: 0, name: 'L1' }],
          }
          const emptyRooms: Rooms = { type: 'FeatureCollection', features: [] }
          const emptyDevs: Devices = { type: 'FeatureCollection', features: [] }
          expect(computeCoverage(b, 0, emptyRooms, emptyDevs)).toBeNull()

          const grid0 = buildCoverageGrid(b, 0, emptyRooms)
          const apPt: Pt = [hb.origin[0] - 15 / m.x, hb.origin[1]]
          const targetIdx = grid0.cells.findIndex((c) => c.c[0] > hb.origin[0] + 10 / m.x)
          if (targetIdx < 0) return

          // Pasang n1 dan n1+extra dinding vertikal antara AP dan targetIdx
          const mkWalls = (k: number): [Pt, Pt][] =>
            Array.from({ length: k }, (_, i) => {
              const x = hb.origin[0] + (i - 5) / m.x
              return [[x, hb.origin[1] - 19 / m.y], [x, hb.origin[1] + 19 / m.y]]
            })

          const r1 = apSignalRaster({ ...grid0, walls: mkWalls(n1) }, apPt, 20, WALL_DB)
          const r2 = apSignalRaster({ ...grid0, walls: mkWalls(n1 + extra) }, apPt, 20, WALL_DB)
          expect(r1[targetIdx] - r2[targetIdx]).toBeCloseTo(extra * WALL_DB, 6)
        },
      ),
      { numRuns: RUNS },
    )
  })

  it('planAps monoton turun deadPct dan semua kandidat berada dalam floorShape & di luar stair/void (commit 13238b7)', () => {
    fc.assert(
      fc.property(
        arbHoleyBuilding(),
        fc.integer({ min: 1, max: 4 }),
        (hb, maxNew) => {
          const m = mPerDeg(hb.origin[1])
          const P = (x: number, y: number): Pt => [hb.origin[0] + x / m.x, hb.origin[1] + y / m.y]
          const b: Building = {
            id: 'b1', name: 'G', center: hb.origin, outline: hb.outline, holes: hb.holes, zoom: 19,
            floors: [{ level: 0, name: 'L1', outline: rectRing(P(-18, -18), P(18, 18)) }],
          }
          const roomRing = rectRing(P(-17, -17), P(-6, 17))
          const voidRing = rectRing(P(-15, 8), P(-8, 15))
          const rooms: Rooms = {
            type: 'FeatureCollection',
            features: [
              { type: 'Feature', properties: { id: 'r1', building: 'b1', level: 0, kind: 'room', name: 'Aula' }, geometry: { type: 'Polygon', coordinates: [closeRing(roomRing)] } },
              { type: 'Feature', properties: { id: 'v1', building: 'b1', level: 0, kind: 'void', name: 'Void' }, geometry: { type: 'Polygon', coordinates: [closeRing(voidRing)] } },
            ],
          }
          const devices: Devices = { type: 'FeatureCollection', features: [] }
          const res = planAps({ building: b, level: 0, rooms, devices, maxNew, wallDb: 5 })
          expect(res.points.length).toBeLessThanOrEqual(maxNew)
          expect(res.deadAfter).toBeLessThanOrEqual(res.deadBefore)
          expect(res.deadBefore).toBeGreaterThanOrEqual(0)
          expect(res.deadBefore).toBeLessThanOrEqual(100)
          expect(res.deadAfter).toBeGreaterThanOrEqual(0)
          expect(res.deadAfter).toBeLessThanOrEqual(100)
          for (let i = 1; i < res.steps.length; i++) {
            expect(res.steps[i].deadPct).toBeLessThan(res.steps[i - 1].deadPct)
          }
          const shape = { outline: b.floors[0].outline!, holes: b.holes }
          for (const pt of res.points) {
            expect(inBuilding(pt, shape)).toBe(true)
            expect(pointInRing(pt, voidRing)).toBe(false)
            expect(areaM2(roomRing)).toBeGreaterThan(0)
          }
        },
      ),
      { numRuns: 30 },
    )
  })
})
