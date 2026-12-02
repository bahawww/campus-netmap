import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { buildCoverage3d, buildCoverageGrid, computeCoverage, COVERAGE_3D_OFF, COVERAGE_3D_TOP, rssiBand } from '../src/coverage'
import { open, pointInRing, type Pt } from '../src/geo'
import { SLAB_H } from '../src/components/storeys3d'
import { elevation, setFloorHeights } from '../src/links'
import type { Building, Devices, Rooms } from '../src/types'

const loadJson = <T>(p: string): T => JSON.parse(readFileSync(p, 'utf8')) as T
const rectArea = (ring: number[][]) => Math.abs((ring[2][0] - ring[0][0]) * (ring[2][1] - ring[0][1]))

describe('coverage 3D', () => {
  const buildings = loadJson<Building[]>('public/data/building.json')
  const rooms = loadJson<Rooms>('public/data/rooms.geojson')
  const devices = loadJson<Devices>('public/data/devices.geojson')
  const gedungA = buildings.find((b) => b.id === 'gedung-a')!

  it('kuantisasi pita RSSI cocok dengan batas step 2D (-60, -70, -75)', () => {
    expect(rssiBand(-50)).toBe(0)
    expect(rssiBand(-60)).toBe(0)
    expect(rssiBand(-61)).toBe(1)
    expect(rssiBand(-70)).toBe(1)
    expect(rssiBand(-71)).toBe(2)
    expect(rssiBand(-75)).toBe(2)
    expect(rssiBand(-76)).toBe(3)
    expect(rssiBand(-95)).toBe(3)
  })

  it('gedung-a lantai 0 (5 AP): jumlah poligon gabungan jauh lebih kecil dari jumlah sel dan total luas sama', () => {
    setFloorHeights(buildings)
    const cov = computeCoverage(gedungA, 0, rooms, devices)
    expect(cov).not.toBeNull()
    expect(cov!.apCount).toBe(5)

    const z0 = elevation(gedungA.id, 0)
    const fc = buildCoverage3d(cov!, z0)
    const cellCount = cov!.cells.features.length
    const polyCount = fc.features.length

    expect(cellCount).toBeGreaterThan(0)
    expect(polyCount).toBeGreaterThan(0)
    expect(polyCount).toBeLessThan(cellCount)
    expect(polyCount).toBeLessThanOrEqual(600)

    const cellArea = cov!.cells.features.reduce((s, f) => s + rectArea((f.geometry as GeoJSON.Polygon).coordinates[0]), 0)
    const mergedArea = fc.features.reduce((s, f) => s + rectArea(f.geometry.coordinates[0]), 0)
    expect(mergedArea).toBeCloseTo(cellArea, 12)

    // Luas per pita juga harus utuh tanpa sel hilang atau terduplikasi
    const cellByBand = [0, 0, 0, 0]
    for (const f of cov!.cells.features) cellByBand[rssiBand((f.properties as { rssi: number }).rssi)] += rectArea((f.geometry as GeoJSON.Polygon).coordinates[0])
    const mergedByBand = [0, 0, 0, 0]
    for (const f of fc.features) mergedByBand[f.properties.band] += rectArea(f.geometry.coordinates[0])
    for (let b = 0; b < 4; b++) expect(mergedByBand[b]).toBeCloseTo(cellByBand[b], 12)
  })

  it('off dan offTop berada di atas SLAB_H, fh = 0, dan z0 mengikuti elevasi lantai', () => {
    setFloorHeights(buildings)
    const cov = computeCoverage(gedungA, 0, rooms, devices, 12)!
    const z1 = elevation(gedungA.id, 1)
    const fc = buildCoverage3d(cov, z1)

    expect(COVERAGE_3D_OFF).toBeGreaterThan(SLAB_H)
    expect(COVERAGE_3D_TOP).toBeGreaterThan(COVERAGE_3D_OFF)
    expect(fc.features.length).toBeLessThan(cov.cells.features.length)
    for (const f of fc.features) {
      expect(f.properties.z0).toBe(z1)
      expect(f.properties.off).toBeGreaterThan(SLAB_H)
      expect(f.properties.offTop).toBeGreaterThan(f.properties.off)
      expect(f.properties.fh).toBe(0)
    }
  })

  it('celah di luar denah (bentuk U) tidak ikut digabung melintasi ruang kosong', () => {
    // Outline berbentuk U: dua sayap kiri dan kanan terpisah celah tengah di bagian atas
    const uBuilding: Building = {
      id: 'u',
      name: 'U',
      center: [110.4302, -7.0501],
      zoom: 19,
      floors: [{ level: 0, name: 'L1' }],
      outline: [
        [110.4300, -7.0502], [110.4304, -7.0502], [110.4304, -7.0500],
        [110.4303, -7.0500], [110.4303, -7.0501], [110.4301, -7.0501],
        [110.4301, -7.0500], [110.4300, -7.0500],
      ],
    }
    const emptyRooms: Rooms = { type: 'FeatureCollection', features: [] }
    const oneAp: Devices = {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [110.4302, -7.05015] }, properties: { id: 'ap1', building: 'u', level: 0, type: 'ap', name: 'AP1', ip: '', status: 'up', room: '' } }],
    }
    const cov = computeCoverage(uBuilding, 0, emptyRooms, oneAp)!
    const fc = buildCoverage3d(cov, 0)
    const cellArea = cov.cells.features.reduce((s, f) => s + rectArea((f.geometry as GeoJSON.Polygon).coordinates[0]), 0)
    const mergedArea = fc.features.reduce((s, f) => s + rectArea(f.geometry.coordinates[0]), 0)
    expect(mergedArea).toBeCloseTo(cellArea, 12)
    expect(fc.features.length).toBeLessThan(cov.cells.features.length)
  })

  it('gedung berlubang (halaman dalam): tidak ada sel coverage di dalam lubang', () => {
    const hole: Pt[] = [
      [110.4301, -7.0503], [110.4303, -7.0503], [110.4303, -7.0501], [110.4301, -7.0501],
    ]
    const donut: Building = {
      id: 'donut',
      name: 'Donut',
      center: [110.4302, -7.0502],
      zoom: 19,
      floors: [{ level: 0, name: 'L1' }],
      outline: [
        [110.4300, -7.0504], [110.4304, -7.0504], [110.4304, -7.0500], [110.4300, -7.0500],
      ],
      holes: [hole],
    }
    const emptyRooms: Rooms = { type: 'FeatureCollection', features: [] }
    const oneAp: Devices = {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [110.43005, -7.0502] }, properties: { id: 'ap1', building: 'donut', level: 0, type: 'ap', name: 'AP1', ip: '', status: 'up', room: '' } }],
    }
    const grid = buildCoverageGrid(donut, 0, emptyRooms)
    expect(grid.cells.length).toBeGreaterThan(0)
    expect(grid.cells.every((cell) => !pointInRing(cell.c, hole))).toBe(true)

    const cov = computeCoverage(donut, 0, emptyRooms, oneAp)!
    const fc = buildCoverage3d(cov, 0)
    const holeCenter: Pt = [110.4302, -7.0502]
    expect(fc.features.some((f) => pointInRing(holeCenter, open(f.geometry.coordinates[0])))).toBe(false)
    const cellArea = cov.cells.features.reduce((s, f) => s + rectArea((f.geometry as GeoJSON.Polygon).coordinates[0]), 0)
    const mergedArea = fc.features.reduce((s, f) => s + rectArea(f.geometry.coordinates[0]), 0)
    expect(mergedArea).toBeCloseTo(cellArea, 12)
  })
})
