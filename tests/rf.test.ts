import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { buildCoverageGrid, computeCoverage, DEAD_DBM, DEFAULT_TX, WALL_DB } from '../src/coverage'
import { buildCoverageTextureData } from '../src/components/coverage3d'
import { open, type Pt } from '../src/geo'
import { MAP } from '../src/mapPalette'
import type { Building, Devices, Rooms } from '../src/types'

vi.stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { planAps } = await import('../src/apPlanner')

const loadJson = <T>(p: string): T => JSON.parse(readFileSync(p, 'utf8')) as T

const ccw = (a: Pt, b: Pt, c: Pt) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
const hit = (a: Pt, b: Pt, c: Pt, d: Pt) => ccw(a, b, c) * ccw(a, b, d) < 0 && ccw(c, d, a) * ccw(c, d, b) < 0

// Rumus coverage lama persis seperti sebelum celah #2 (untuk uji regresi bit-identik pada data seed)
function legacyComputeCoverage(b: Building, level: number, rooms: Rooms, devices: Devices, wallDb = WALL_DB) {
  const aps = devices.features.filter((f) => f.properties.building === b.id && f.properties.level === level && f.properties.type === 'ap')
  if (!aps.length) return null
  const grid = buildCoverageGrid(b, level, rooms)
  const best = new Float64Array(grid.cells.length).fill(-Infinity)
  for (const ap of aps) {
    const apPt = ap.geometry.coordinates as Pt
    const tx = ap.properties.txPower ?? DEFAULT_TX
    for (let i = 0; i < grid.cells.length; i++) {
      const c = grid.cells[i].c
      const d = Math.max(Math.hypot((c[0] - apPt[0]) * grid.m.x, (c[1] - apPt[1]) * grid.m.y), 1)
      let n = 0
      for (let j = 0; j < grid.walls.length; j++) if (hit(apPt, c, grid.walls[j][0], grid.walls[j][1])) n++
      const r = tx - 40 - 30 * Math.log10(d) - n * wallDb
      if (r > best[i]) best[i] = r
    }
  }
  let dead = 0
  const rssi = grid.cells.map((_, i) => {
    if (best[i] < DEAD_DBM) dead++
    return Math.round(best[i])
  })
  return { deadPct: grid.cells.length ? (dead / grid.cells.length) * 100 : 0, apCount: aps.length, rssi }
}

describe('RF multi-band, regresi data lama, CCI, & DataTexture', () => {
  const buildings = loadJson<Building[]>('public/data/building.json')
  const rooms = loadJson<Rooms>('public/data/rooms.geojson')
  const devices = loadJson<Devices>('public/data/devices.geojson')
  const gedungA = buildings.find((b) => b.id === 'gedung-a')!

  it('REGRESI: tanpa field RF baru, computeCoverage pada data seed identik dengan model lama', () => {
    for (const fl of gedungA.floors) {
      const oldCov = legacyComputeCoverage(gedungA, fl.level, rooms, devices)
      const newCov = computeCoverage(gedungA, fl.level, rooms, devices)
      if (!oldCov) {
        expect(newCov).toBeNull()
        continue
      }
      expect(newCov).not.toBeNull()
      expect(newCov!.apCount).toBe(oldCov.apCount)
      expect(newCov!.deadPct).toBe(oldCov.deadPct)
      expect(newCov!.grid.map((c) => c.rssi)).toEqual(oldCov.rssi)
    }
  })

  it('REGRESI: planAps pada data seed tetap deterministik dan menurunkan deadPct secara ketat', () => {
    const emptyDevs: Devices = { type: 'FeatureCollection', features: [] }
    const res1 = planAps({ building: gedungA, level: 0, rooms, devices: emptyDevs, maxNew: 3, wallDb: WALL_DB })
    const res2 = planAps({ building: gedungA, level: 0, rooms, devices: emptyDevs, maxNew: 3, wallDb: WALL_DB })
    expect(res1.points).toEqual(res2.points)
    expect(res1.deadAfter).toBe(res2.deadAfter)
    expect(res1.deadAfter).toBeLessThan(res1.deadBefore)
  })

  it('metrik secondary & CCI: dua AP kanal sama memicu CCI > 0, kanal berbeda -> CCI = 0', () => {
    const center = gedungA.center
    const mkTwoAps = (ch2: number): Devices => ({
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', geometry: { type: 'Point', coordinates: center }, properties: { id: 'ap1', building: gedungA.id, level: 0, type: 'ap', name: 'AP1', ip: '10.0.1.10', status: 'up', room: '', band: '5', channel: 36 } },
        { type: 'Feature', geometry: { type: 'Point', coordinates: [center[0] + 0.00003, center[1]] }, properties: { id: 'ap2', building: gedungA.id, level: 0, type: 'ap', name: 'AP2', ip: '10.0.1.11', status: 'up', room: '', band: '5', channel: ch2 } },
      ],
    })
    const emptyRooms: Rooms = { type: 'FeatureCollection', features: [] }
    const sameCh = computeCoverage(gedungA, 0, emptyRooms, mkTwoAps(36))!
    const diffCh = computeCoverage(gedungA, 0, emptyRooms, mkTwoAps(44))!
    expect(sameCh.secondaryPct).toBeGreaterThan(0)
    expect(sameCh.cciPct).toBeGreaterThan(0)
    expect(diffCh.cciPct).toBe(0)
  })

  it('buildCoverageTextureData menghasilkan dimensi valid, alpha > 0 di dalam gedung, & alpha = 0 di luar', () => {
    const cov = computeCoverage(gedungA, 0, rooms, devices)!
    const tex = buildCoverageTextureData(cov, MAP.light.rssi)
    expect(tex).not.toBeNull()
    expect(tex!.data.length).toBe(tex!.width * tex!.height * 4)
    let inside = 0
    for (let i = 3; i < tex!.data.length; i += 4) if (tex!.data[i] > 0) inside++
    expect(inside).toBe(cov.grid.length)
    const ring = open(gedungA.outline)
    expect(tex!.lng1).toBeGreaterThan(tex!.lng0)
    expect(tex!.lat1).toBeGreaterThan(tex!.lat0)
    expect(ring.length).toBeGreaterThan(2)
  })
})
