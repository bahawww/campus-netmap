import { fitsBuilding, type Pt } from './geo'
import type { NewRoom } from './dataStore'

export const MAX_GEOJSON_BYTES = 2 * 1024 * 1024 // 2 MB
export const MAX_GEOJSON_FEATURES = 500
const MAX_RING_PTS = 4999 // ring tertutup <= 5000 (batas validator server)
const MAX_NAME_LEN = 200

export interface ImportRoomsResult {
  rooms: NewRoom[]
  skipped: number
}

export interface ParseRoomsOptions {
  maxBytes?: number
  maxFeatures?: number
  building?: { outline: Pt[]; holes?: Pt[][] }
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

function parseRing(ring: unknown): Pt[] | null {
  if (!Array.isArray(ring) || ring.length < 3 || ring.length > MAX_RING_PTS + 1) return null
  const pts: Pt[] = []
  for (const c of ring) {
    if (!Array.isArray(c) || c.length < 2) return null
    const lng = c[0], lat = c[1]
    if (typeof lng !== 'number' || typeof lat !== 'number' || !Number.isFinite(lng) || !Number.isFinite(lat)) return null
    if (Math.abs(lng) > 180 || Math.abs(lat) > 90) return null
    pts.push([lng, lat])
  }
  const last = pts[pts.length - 1]
  if (pts[0][0] === last[0] && pts[0][1] === last[1]) pts.pop()
  return pts.length >= 3 && pts.length <= MAX_RING_PTS ? pts : null
}

// Parsing GeoJSON FeatureCollection (Polygon / MultiPolygon, lng/lat) menjadi daftar ruangan siap tambah.
// Fitur non-poligon, ring tak valid, atau di luar denah gedung (bila building diberikan) dilewati dan dihitung.
export function parseRoomsGeoJSON(text: string, opts?: ParseRoomsOptions): ImportRoomsResult {
  const maxBytes = opts?.maxBytes ?? MAX_GEOJSON_BYTES
  if (new TextEncoder().encode(text).byteLength > maxBytes) {
    throw new Error(`File terlalu besar (maks. ${Math.round(maxBytes / (1024 * 1024))} MB)`)
  }
  let raw: unknown
  try { raw = JSON.parse(text) } catch { throw new Error('JSON tidak valid') }
  if (!isObj(raw) || raw.type !== 'FeatureCollection' || !Array.isArray(raw.features)) {
    throw new Error('Harus GeoJSON FeatureCollection')
  }
  const maxFeatures = opts?.maxFeatures ?? MAX_GEOJSON_FEATURES
  if (raw.features.length > maxFeatures) {
    throw new Error(`Terlalu banyak fitur (maks. ${maxFeatures})`)
  }

  const rooms: NewRoom[] = []
  let skipped = 0
  let polyCount = 0

  const addRing = (ring: unknown, name: string | undefined) => {
    const pts = parseRing(ring)
    if (!pts || (opts?.building && !fitsBuilding(pts, opts.building))) { skipped++; return }
    rooms.push(name ? { pts, name } : { pts })
  }

  for (const f of raw.features) {
    if (!isObj(f) || f.type !== 'Feature' || !isObj(f.geometry)) { skipped++; continue }
    const rawName = isObj(f.properties) && typeof f.properties.name === 'string' ? f.properties.name.trim() : ''
    const name = rawName ? rawName.slice(0, MAX_NAME_LEN) : undefined
    const g = f.geometry
    if (g.type === 'Polygon') {
      if (!Array.isArray(g.coordinates) || !g.coordinates.length) { skipped++; continue }
      if (++polyCount > maxFeatures) throw new Error(`Terlalu banyak fitur (maks. ${maxFeatures})`)
      addRing(g.coordinates[0], name)
    } else if (g.type === 'MultiPolygon') {
      if (!Array.isArray(g.coordinates) || !g.coordinates.length) { skipped++; continue }
      polyCount += g.coordinates.length
      if (polyCount > maxFeatures) throw new Error(`Terlalu banyak fitur (maks. ${maxFeatures})`)
      for (const poly of g.coordinates) {
        if (!Array.isArray(poly) || !poly.length) { skipped++; continue }
        addRing(poly[0], name)
      }
    } else {
      skipped++
    }
  }

  return { rooms, skipped }
}
