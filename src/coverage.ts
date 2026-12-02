import { bbox, floorShape, inBuilding, mPerDeg, open, type Pt } from './geo'
import { SLAB_H } from './components/storeys3d'
import type { Building, Devices, Rooms } from './types'

// Perkiraan sinyal WiFi per lantai: model log-distance + redaman per tembok yang dilewati.
// RSSI = Tx - 40 dB (1 m, 2.4 GHz) - 10·n·log10(jarak) - tembok × redaman. n = 3 (indoor).
export const DEFAULT_TX = 20 // dBm
export const DEAD_DBM = -75 // di bawah ini = tak layak
export const WALL_DB = 5
export const COVERAGE_3D_OFF = SLAB_H + 0.02
export const COVERAGE_3D_TOP = SLAB_H + 0.08

const ccw = (a: Pt, b: Pt, c: Pt) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
const hit = (a: Pt, b: Pt, c: Pt, d: Pt) => ccw(a, b, c) * ccw(a, b, d) < 0 && ccw(c, d, a) * ccw(c, d, b) < 0

// Pita RSSI sama dengan ekspresi step 2D: 0 >= -60, 1 >= -70, 2 >= -75, 3 < -75
export type RssiBand = 0 | 1 | 2 | 3
export const rssiBand = (rssi: number): RssiBand => (rssi >= -60 ? 0 : rssi >= -70 ? 1 : rssi >= -75 ? 2 : 3)

export interface CoverageCell { x: number; y: number; row: number; col: number; rssi: number }
export interface Coverage { cells: GeoJSON.FeatureCollection; deadPct: number; apCount: number; cellM: number; sx: number; sy: number; grid: CoverageCell[] }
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
}

export function buildCoverageGrid(b: Building, level: number, rooms: Rooms): CoverageGrid {
  const shape = floorShape(b, level), outline = shape.outline
  const box = bbox(outline), m = mPerDeg((box.minY + box.maxY) / 2)
  const wM = (box.maxX - box.minX) * m.x, hM = (box.maxY - box.minY) * m.y
  const cellM = Math.max(1, Math.sqrt((wM * hM) / 3000)) // paling banyak ~3000 sel
  // Tembok = sisi ruangan (kecuali void) tanpa duplikat (sisi bersama dua ruangan dihitung sekali)
  const seen = new Set<string>()
  const walls: [Pt, Pt][] = []
  const key = (p: Pt) => `${Math.round(p[0] * 1e7)},${Math.round(p[1] * 1e7)}`
  for (const f of rooms.features) {
    if (f.properties.building !== b.id || f.properties.level !== level || f.properties.kind === 'void') continue
    const r = open(f.geometry.coordinates[0])
    r.forEach((p, i) => {
      const q = r[(i + 1) % r.length], k1 = key(p), k2 = key(q), k = k1 < k2 ? `${k1}|${k2}` : `${k2}|${k1}`
      if (!seen.has(k)) { seen.add(k); walls.push([p, q]) }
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
  return { cells, sx, sy, cellM, m, walls }
}

// Raster sinyal satu AP di seluruh sel grid (urutan sejajar grid.cells)
export function apSignalRaster(grid: CoverageGrid, ap: Pt, tx: number, wallDb: number): Float64Array {
  const { cells, m, walls } = grid
  const out = new Float64Array(cells.length)
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i].c
    const d = Math.max(Math.hypot((c[0] - ap[0]) * m.x, (c[1] - ap[1]) * m.y), 1)
    let n = 0
    for (let j = 0; j < walls.length; j++) if (hit(ap, c, walls[j][0], walls[j][1])) n++
    out[i] = tx - 40 - 30 * Math.log10(d) - n * wallDb
  }
  return out
}

export function computeCoverage(b: Building, level: number, rooms: Rooms, devices: Devices, wallDb = WALL_DB): Coverage | null {
  const aps = devices.features.filter((f) => f.properties.building === b.id && f.properties.level === level && f.properties.type === 'ap')
  if (!aps.length) return null
  const grid = buildCoverageGrid(b, level, rooms)
  const best = new Float64Array(grid.cells.length).fill(-Infinity)
  for (const ap of aps) {
    const r = apSignalRaster(grid, ap.geometry.coordinates as Pt, ap.properties.txPower ?? DEFAULT_TX, wallDb)
    for (let i = 0; i < best.length; i++) if (r[i] > best[i]) best[i] = r[i]
  }
  let dead = 0
  const cells: CoverageCell[] = []
  const feats: GeoJSON.Feature[] = grid.cells.map(({ x, y, row, col }, i) => {
    if (best[i] < DEAD_DBM) dead++
    const rssi = Math.round(best[i])
    cells.push({ x, y, row, col, rssi })
    return { type: 'Feature', properties: { rssi }, geometry: { type: 'Polygon', coordinates: [[[x, y], [x + grid.sx, y], [x + grid.sx, y + grid.sy], [x, y + grid.sy], [x, y]]] } }
  })
  return { cells: { type: 'FeatureCollection', features: feats }, deadPct: grid.cells.length ? (dead / grid.cells.length) * 100 : 0, apCount: aps.length, cellM: grid.cellM, sx: grid.sx, sy: grid.sy, grid: cells }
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
