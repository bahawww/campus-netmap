import fc from 'fast-check'
import { stubGlobal } from '../helpers/jestCompat'
import { computeCoverage, DEFAULT_TX } from '../../src/coverage'
import { close, mPerDeg, rectRing, type Pt } from '../../src/geo'
import type { Building, Devices, Rooms, WallMaterial, WifiBand } from '../../src/types'

stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { provider } = require('../../src/collab') as typeof import('../../src/collab')
const { NON_OVERLAPPING_CHANNELS, planAps } = require('../../src/apPlanner') as typeof import('../../src/apPlanner')
provider.disconnect()

const LAT0 = -7.05
const LNG0 = 110.43
const M = mPerDeg(LAT0)
const ptM = (x: number, y: number): Pt => [LNG0 + x / M.x, LAT0 + y / M.y]
const rectM = (x0: number, y0: number, x1: number, y1: number): Pt[] => rectRing(ptM(x0, y0), ptM(x1, y1))

function makeRoom(
  id: string,
  name: string,
  kind: 'room' | 'corridor',
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  level = 0,
  wallMat?: WallMaterial,
): Rooms['features'][number] {
  return {
    type: 'Feature',
    geometry: { type: 'Polygon', coordinates: [close(rectM(x0, y0, x1, y1))] },
    properties: { id, building: 'b1', level, kind, name, ...(wallMat ? { wallMat } : {}) },
  }
}

function makeFloorFixture(wallMat?: WallMaterial, slabDb?: number): { building: Building; rooms: Rooms; devices: Devices } {
  const building: Building = {
    id: 'b1',
    name: 'Gedung RF',
    center: ptM(20, 10),
    outline: rectM(0, 0, 40, 20),
    zoom: 19,
    floors: [
      { level: 0, name: 'Lantai 1' },
      { level: 1, name: 'Lantai 2', ...(slabDb !== undefined ? { slabDb } : {}) },
    ],
  }
  const rooms: Rooms = {
    type: 'FeatureCollection',
    features: [
      makeRoom('c1', 'Koridor', 'corridor', 0, 8, 40, 12, 0, wallMat),
      makeRoom('r1', 'R1', 'room', 0, 0, 10, 8, 0, wallMat),
      makeRoom('r2', 'R2', 'room', 10, 0, 20, 8, 0, wallMat),
      makeRoom('r3', 'R3', 'room', 20, 0, 30, 8, 0, wallMat),
      makeRoom('r4', 'R4', 'room', 30, 0, 40, 8, 0, wallMat),
      makeRoom('r5', 'R5', 'room', 0, 12, 10, 20, 0, wallMat),
      makeRoom('r6', 'R6', 'room', 10, 12, 20, 20, 0, wallMat),
      makeRoom('r7', 'R7', 'room', 20, 12, 30, 20, 0, wallMat),
      makeRoom('r8', 'R8', 'room', 30, 12, 40, 20, 0, wallMat),
    ],
  }
  const devices: Devices = { type: 'FeatureCollection', features: [] }
  return { building, rooms, devices }
}

describe('apPlanner RF multi-band, wallMat, slabDb bleed, and channel assignment', () => {
  it('assigns non-overlapping channels from band pools for 2.4 GHz and 5 GHz', () => {
    const fx24 = makeFloorFixture('concrete')
    const r24 = planAps({
      building: fx24.building,
      level: 0,
      rooms: fx24.rooms,
      devices: fx24.devices,
      band: '2.4',
      maxNew: 3,
      targetDeadPct: 0,
      txPower: DEFAULT_TX,
    })
    expect(r24.band).toBe('2.4')
    expect(r24.points.length).toBe(3)
    expect(r24.channels.length).toBe(r24.points.length)
    for (const ch of r24.channels) {
      expect(NON_OVERLAPPING_CHANNELS['2.4']).toContain(ch)
    }
    expect(new Set(r24.channels).size).toBe(3)

    const fx5 = makeFloorFixture('concrete')
    const r5 = planAps({
      building: fx5.building,
      level: 0,
      rooms: fx5.rooms,
      devices: fx5.devices,
      band: '5',
      maxNew: 5,
      targetDeadPct: 0,
      txPower: DEFAULT_TX,
    })
    expect(r5.band).toBe('5')
    expect(r5.points.length).toBe(5)
    for (const ch of r5.channels) {
      expect(NON_OVERLAPPING_CHANNELS['5']).toContain(ch)
    }
    expect(new Set(r5.channels).size).toBe(Math.min(r5.points.length, NON_OVERLAPPING_CHANNELS['5'].length))
  })

  it('respects per-room wallMat attenuation (concrete worse than glass)', () => {
    const glass = makeFloorFixture('glass')
    const concrete = makeFloorFixture('concrete')
    const ap: Devices['features'][number] = {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: ptM(20, 10) },
      properties: { id: 'ap1', building: 'b1', level: 0, type: 'ap', name: 'AP-1-01', ip: '10.0.1.10', status: 'up', room: 'Koridor', txPower: 20, band: '2.4', channel: 1 },
    }
    const rGlass = planAps({ building: glass.building, level: 0, rooms: glass.rooms, devices: { type: 'FeatureCollection', features: [ap] }, maxNew: 0, band: '2.4' })
    const rConcrete = planAps({ building: concrete.building, level: 0, rooms: concrete.rooms, devices: { type: 'FeatureCollection', features: [ap] }, maxNew: 0, band: '2.4' })
    expect(rConcrete.deadBefore).toBeGreaterThan(rGlass.deadBefore)
  })

  it('accounts for adjacent-floor slabDb bleed matching computeCoverage', () => {
    const lowSlab = makeFloorFixture('drywall', 4)
    const highSlab = makeFloorFixture('drywall', 30)
    const upstairsAp: Devices = {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: ptM(20, 10) },
          properties: { id: 'ap-up', building: 'b1', level: 1, type: 'ap', name: 'AP-2-01', ip: '10.0.2.10', status: 'up', room: 'R201', txPower: 24, band: '2.4', channel: 6 },
        },
      ],
    }
    const pLow = planAps({ building: lowSlab.building, level: 0, rooms: lowSlab.rooms, devices: upstairsAp, maxNew: 0, band: '2.4' })
    const pHigh = planAps({ building: highSlab.building, level: 0, rooms: highSlab.rooms, devices: upstairsAp, maxNew: 0, band: '2.4' })
    expect(pLow.deadBefore).toBeLessThan(pHigh.deadBefore)

    const covLow = computeCoverage(lowSlab.building, 0, lowSlab.rooms, upstairsAp)
    expect(covLow).not.toBeNull()
    expect(Math.abs(pLow.deadBefore - covLow!.deadPct)).toBeLessThanOrEqual(0.5)
  })

  it('higher frequency bands attenuate more over the same geometry', () => {
    fc.assert(
      fc.property(
        fc.constantFrom<WifiBand>('2.4', '5', '6'),
        (band) => {
          const fx = makeFloorFixture('drywall')
          const ap: Devices = {
            type: 'FeatureCollection',
            features: [
              {
                type: 'Feature',
                geometry: { type: 'Point', coordinates: ptM(20, 10) },
                properties: { id: 'ap1', building: 'b1', level: 0, type: 'ap', name: 'AP-1-01', ip: '10.0.1.10', status: 'up', room: 'Koridor', txPower: 20, band, channel: NON_OVERLAPPING_CHANNELS[band][0] },
              },
            ],
          }
          const res = planAps({ building: fx.building, level: 0, rooms: fx.rooms, devices: ap, maxNew: 0, band })
          const base24 = planAps({
            building: fx.building,
            level: 0,
            rooms: fx.rooms,
            devices: {
              type: 'FeatureCollection',
              features: [{ ...ap.features[0], properties: { ...ap.features[0].properties, band: '2.4', channel: 1 } }],
            },
            maxNew: 0,
            band: '2.4',
          })
          expect(res.deadBefore).toBeGreaterThanOrEqual(base24.deadBefore)
        },
      ),
      { numRuns: 10 },
    )
  })
})
