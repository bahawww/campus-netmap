import { bbox, floorShape, inBuilding, mPerDeg, open, type Pt } from './geo'
import { SLAB_H } from './components/storeys3d'
import {
  computeRfMetrics, DEFAULT_BAND, floorDeltaZ, hasRfOverrides, rfSignalRaster, slabLossBetween, wallLossDb,
  type RfRasterInput,
} from './rf'
import type { Building, Devices, Rooms, WallMaterial, WifiBand } from './types'

// Perkiraan sinyal WiFi per lantai: model log-distance + redaman per tembok yang dilewati.
// RSSI = Tx - FSPL(1m, band) - 10·n·log10(jarak) - Σ redaman tembok - redaman pelat antar lantai. n = 3 (indoor).
export const DEFAULT_TX = 20 // dBm
export const DEAD_DBM = -75 // di bawah ini = tak layak
export const WALL_DB = 5
export const COVERAGE_3D_OFF = SLAB_H + 0.02
export const COVERAGE_3D_TOP = SLAB_H + 0.08

// Pita RSSI sama dengan ekspresi step 2D: 0 >= -60, 1 >= -70, 2 >= -75, 3 < -75
export type RssiBand = 0 | 1 | 2 | 3
export const rssiBand = (rssi: number): RssiBand => (rssi >= -60 ? 0 : rssi >= -70 ? 1 : rssi >= -75 ? 2 : 3)

export interface CoverageCell { x: number; y: number; row: number; col: number; rssi: number }
export interface Coverage {
  cells: GeoJSON.FeatureCollection
  deadPct: number
  secondaryPct?: number
  cciPct?: number
  rfActive?: boolean
  apCount: number
  cellM: number
  sx: number
  sy: number
  grid: CoverageCell[]
}
export interface Coverage3dFeature {
  type: 'Feature'
  properties: { band: RssiBand; z0: number; off: number; offTop: number; fh: number }
  geometry: GeoJSON.Polygon
}

export interface CoverageGrid {
  cells: { x: number; y: number; c: Pt; row: number; col: number }[]
  sx: number
  sy: number
  cellM: number
  m: { x: number; y: number }
  walls: [Pt, Pt][]
  wallMats?: (WallMaterial | undefined)[]
}

export function buildCoverageGrid(b: Building, level: number, rooms: Rooms): CoverageGrid {
  const shape = floorShape(b, level), outline = shape.outline
  const box = bbox(outline), m = mPerDeg((box.minY + box.maxY) / 2)
  const wM = (box.maxX - box.minX) * m.x, hM = (box.maxY - box.minY) * m.y
  const cellM = Math.max(1, Math.sqrt((wM * hM) / 3000)) // paling banyak ~3000 sel
  // Tembok = sisi ruangan (kecuali void) tanpa duplikat (sisi bersama dua ruangan dihitung sekali, ambil material terberat)
  const seen = new Map<string, number>()
  const walls: [Pt, Pt][] = []
  const wallMats: (WallMaterial | undefined)[] = []
  const key = (p: Pt) => `${Math.round(p[0] * 1e7)},${Math.round(p[1] * 1e7)}`
  for (const f of rooms.features) {
    if (f.properties.building !== b.id || f.properties.level !== level || f.properties.kind === 'void') continue
    const mat = f.properties.wallMat
    const r = open(f.geometry.coordinates[0])
    r.forEach((p, i) => {
      const q = r[(i + 1) % r.length], k1 = key(p), k2 = key(q), k = k1 < k2 ? `${k1}|${k2}` : `${k2}|${k1}`
      const idx = seen.get(k)
      if (idx === undefined) {
        seen.set(k, walls.length)
        walls.push([p, q])
        wallMats.push(mat)
      } else if (mat && (!wallMats[idx] || wallLossDb(mat, 0) > wallLossDb(wallMats[idx], 0))) {
        wallMats[idx] = mat
      }
    })
  }
  const sx = cellM / m.x, sy = cellM / m.y
  const cells: { x: number; y: number; c: Pt; row: number; col: number }[] = []
  for (let row = 0, y = box.minY; y < box.maxY; row++, y += sy) {
    for (let col = 0, x = box.minX; x < box.maxX; col++, x += sx) {
      const c: Pt = [x + sx / 2, y + sy / 2]
      if (!inBuilding(c, shape)) continue
      cells.push({ x, y, c, row, col })
    }
  }
  return { cells, sx, sy, cellM, m, walls, wallMats }
}

// Raster sinyal satu AP di seluruh sel grid (urutan sejajar grid.cells)
export function apSignalRaster(
  grid: CoverageGrid,
  ap: Pt,
  tx: number,
  wallDb: number,
  opts?: { band?: WifiBand; slabDb?: number; dzM?: number },
): Float64Array {
  return rfSignalRaster(grid.cells, grid.m, grid.walls, grid.wallMats, ap, {
    txPower: tx,
    band: opts?.band,
    defaultWallDb: wallDb,
    slabDb: opts?.slabDb,
    dzM: opts?.dzM,
  })
}

export function computeCoverage(b: Building, level: number, rooms: Rooms, devices: Devices, wallDb = WALL_DB): Coverage | null {
  const rfActive = hasRfOverrides(b, level, rooms, devices)
  const sameFloorAps = devices.features.filter((f) => f.properties.building === b.id && f.properties.level === level && f.properties.type === 'ap')
  const aps = rfActive
    ? devices.features.filter((f) => f.properties.building === b.id && Math.abs(f.properties.level - level) <= 1 && f.properties.type === 'ap')
    : sameFloorAps
  if (!aps.length) return null
  const grid = buildCoverageGrid(b, level, rooms)
  const rasters: RfRasterInput[] = aps.map((ap) => {
    const apLevel = ap.properties.level
    const band = rfActive ? (ap.properties.band ?? DEFAULT_BAND) : DEFAULT_BAND
    const slabDb = rfActive ? slabLossBetween(b, level, apLevel) : 0
    const dzM = rfActive ? floorDeltaZ(b, level, apLevel) : 0
    return {
      rssi: apSignalRaster(grid, ap.geometry.coordinates as Pt, ap.properties.txPower ?? DEFAULT_TX, wallDb, { band, slabDb, dzM }),
      band,
      channel: ap.properties.channel,
    }
  })
  const { best, secondaryPct, cciPct } = computeRfMetrics(rasters, grid.cells.length, DEAD_DBM)
  let dead = 0
  const cells: CoverageCell[] = []
  const feats: GeoJSON.Feature[] = grid.cells.map(({ x, y, row, col }, i) => {
    if (best[i] < DEAD_DBM) dead++
    const rssi = Math.round(best[i])
    cells.push({ x, y, row, col, rssi })
    return { type: 'Feature', properties: { rssi }, geometry: { type: 'Polygon', coordinates: [[[x, y], [x + grid.sx, y], [x + grid.sx, y + grid.sy], [x, y + grid.sy], [x, y]]] } }
  })
  return {
    cells: { type: 'FeatureCollection', features: feats },
    deadPct: grid.cells.length ? (dead / grid.cells.length) * 100 : 0,
    secondaryPct,
    cciPct,
    rfActive,
    apCount: sameFloorAps.length,
    cellM: grid.cellM,
    sx: grid.sx,
    sy: grid.sy,
    grid: cells,
  }
}

// Lembar coverage 3D: gabung sel sebaris yang bersebelahan dan sepita (run-length) agar jumlah poligon ekstrusi jauh lebih sedikit
export function buildCoverage3d(cov: Coverage, z0: number): GeoJSON.FeatureCollection<GeoJSON.Polygon, Coverage3dFeature['properties']> {
  const { grid, sx, sy } = cov
  const features: Coverage3dFeature[] = []
  let i = 0
  while (i < grid.length) {
    const start = grid[i]
    const band = rssiBand(start.rssi)
    let end = start
    while (i + 1 < grid.length && grid[i + 1].row === start.row && grid[i + 1].col === end.col + 1 && rssiBand(grid[i + 1].rssi) === band) {
      i++
      end = grid[i]
    }
    const x0 = start.x, x1 = end.x + sx, y0 = start.y, y1 = start.y + sy
    features.push({
      type: 'Feature',
      properties: { band, z0, off: COVERAGE_3D_OFF, offTop: COVERAGE_3D_TOP, fh: 0 },
      geometry: { type: 'Polygon', coordinates: [[[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]] },
    })
    i++
  }
  return { type: 'FeatureCollection', features }
}

// Hasil terakhir disimpan: panel dan peta memakai hasil yang sama tanpa hitung ulang
let memo: { k: unknown[]; v: Coverage | null } | null = null
export function coverageCached(b: Building, level: number, rooms: Rooms, devices: Devices, wallDb = WALL_DB): Coverage | null {
  const k = [b, level, rooms, devices, wallDb]
  if (memo && memo.k.every((x, i) => x === k[i])) return memo.v
  const v = computeCoverage(b, level, rooms, devices, wallDb)
  memo = { k, v }
  return v
}
