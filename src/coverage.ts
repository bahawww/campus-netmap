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

export function computeCoverage(b: Building, level: number, rooms: Rooms, devices: Devices, wallDb = WALL_DB): Coverage | null {
  const aps = devices.features.filter((f) => f.properties.building === b.id && f.properties.level === level && f.properties.type === 'ap')
  const outline = b.outline as Pt[]
  if (!aps.length) return null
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
  const feats: GeoJSON.Feature[] = []
  let dead = 0, total = 0
  for (let y = box.minY; y < box.maxY; y += sy) {
    for (let x = box.minX; x < box.maxX; x += sx) {
      const c: Pt = [x + sx / 2, y + sy / 2]
      if (!inRing(c, outline)) continue
      let best = -Infinity
      for (const ap of aps) {
        const a = ap.geometry.coordinates as Pt
        const d = Math.max(Math.hypot((c[0] - a[0]) * m.x, (c[1] - a[1]) * m.y), 1)
        let n = 0
        for (const [p, q] of walls) if (hit(a, c, p, q)) n++
        const rssi = (ap.properties.txPower ?? DEFAULT_TX) - 40 - 30 * Math.log10(d) - n * wallDb
        if (rssi > best) best = rssi
      }
      total++
      if (best < DEAD_DBM) dead++
      feats.push({ type: 'Feature', properties: { rssi: Math.round(best) }, geometry: { type: 'Polygon', coordinates: [[[x, y], [x + sx, y], [x + sx, y + sy], [x, y + sy], [x, y]]] } })
    }
  }
  return { cells: { type: 'FeatureCollection', features: feats }, deadPct: total ? (dead / total) * 100 : 0, apCount: aps.length, cellM }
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
