import { bbox, inRing, mPerDeg, open, type Pt } from './geo'
import type { Building, Devices, Rooms } from './types'

// Perkiraan sinyal WiFi per lantai: model log-distance + redaman per tembok yang dilewati.
// RSSI = Tx - 40 dB (1 m, 2.4 GHz) - 10·n·log10(jarak) - tembok × redaman. n = 3 (indoor).
export const DEFAULT_TX = 20 // dBm
export const DEAD_DBM = -75 // di bawah ini = tak layak
export const WALL_DB = 5

const ccw = (a: Pt, b: Pt, c: Pt) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
const hit = (a: Pt, b: Pt, c: Pt, d: Pt) => ccw(a, b, c) * ccw(a, b, d) < 0 && ccw(c, d, a) * ccw(c, d, b) < 0

export interface Coverage { cells: GeoJSON.FeatureCollection; deadPct: number; apCount: number; cellM: number }

export interface CoverageGrid {
  cells: { x: number; y: number; c: Pt }[]
  sx: number
  sy: number
  cellM: number
  m: { x: number; y: number }
  walls: [Pt, Pt][]
}

export function buildCoverageGrid(b: Building, level: number, rooms: Rooms): CoverageGrid {
  const outline = b.outline as Pt[]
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
  const cells: { x: number; y: number; c: Pt }[] = []
  for (let y = box.minY; y < box.maxY; y += sy) {
    for (let x = box.minX; x < box.maxX; x += sx) {
      const c: Pt = [x + sx / 2, y + sy / 2]
      if (!inRing(c, outline)) continue
      cells.push({ x, y, c })
    }
  }
  return { cells, sx, sy, cellM, m, walls }
}

// Raster sinyal satu AP di seluruh sel grid (urutan sejajar grid.cells)
export function apSignalRaster(grid: CoverageGrid, ap: Pt, tx = DEFAULT_TX, wallDb = WALL_DB): Float64Array {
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
  const feats: GeoJSON.Feature[] = grid.cells.map(({ x, y }, i) => {
    if (best[i] < DEAD_DBM) dead++
    return { type: 'Feature', properties: { rssi: Math.round(best[i]) }, geometry: { type: 'Polygon', coordinates: [[[x, y], [x + grid.sx, y], [x + grid.sx, y + grid.sy], [x, y + grid.sy], [x, y]]] } }
  })
  return { cells: { type: 'FeatureCollection', features: feats }, deadPct: grid.cells.length ? (dead / grid.cells.length) * 100 : 0, apCount: aps.length, cellM: grid.cellM }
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
