import type { Building, Rooms } from '../types'
import { close, mPerDeg, open, type Pt } from '../geo'
import { elevation3d, floorH3d } from '../links'

// Tampilan 3D per lantai: pelat tipis + dinding ruangan/gedung; antar lantai ada celah supaya tiap lantai terbaca sebagai tingkat
export const SLAB_H = 0.3 // m tebal pelat lantai
export const WALL_GAP = 0.9 // m celah antara atap dinding dan pelat lantai di atasnya
const WALL_T = 0.18, OUTER_T = 0.4 // m tebal dinding ruangan / dinding luar

export type StoreyKind = 'slab' | 'wall'
export interface StoreyFeature { type: 'Feature'; properties: { id: string; level: number; kind: StoreyKind; base: number; top: number }; geometry: GeoJSON.Polygon }

// Segmen a→b jadi persegi panjang tipis (tebal t meter) supaya dinding bisa di-extrude tanpa lubang poligon
export function wallQuad(a: Pt, b: Pt, tM: number): Pt[] | null {
  const k = mPerDeg((a[1] + b[1]) / 2)
  const dx = (b[0] - a[0]) * k.x, dy = (b[1] - a[1]) * k.y
  const len = Math.hypot(dx, dy)
  if (len < 0.05) return null
  const nx = (-dy / len) * (tM / 2) / k.x, ny = (dx / len) * (tM / 2) / k.y
  return [[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny]]
}
const ringWalls = (ring: Pt[], tM: number) => ring.flatMap((p, i) => { const q = wallQuad(p, ring[(i + 1) % ring.length], tM); return q ? [q] : [] })

// Geometri saja (tanpa status): dihitung ulang hanya bila gedung/ruangan/tinggi lantai berubah
export function buildStoreys3d(buildings: Building[], rooms: Rooms): StoreyFeature[] {
  const out: StoreyFeature[] = []
  const wall = (id: string, level: number, ring: Pt[], base: number, top: number) => out.push({ type: 'Feature', properties: { id, level, kind: 'wall', base, top }, geometry: { type: 'Polygon', coordinates: [close(ring)] } })
  for (const b of buildings) {
    const bRooms = rooms.features.filter((r) => r.properties.building === b.id && (r.properties.kind === 'room' || r.properties.kind === 'corridor'))
    for (const f of b.floors) {
      if (f.level < 0) continue // basement dilewati karena elevation() mulai dari 0
      const e = elevation3d(b.id, f.level)
      const wallTop = Math.max(e + SLAB_H + 0.5, e + floorH3d(b.id, f.level) - WALL_GAP)
      out.push({ type: 'Feature', properties: { id: b.id, level: f.level, kind: 'slab', base: e, top: e + SLAB_H }, geometry: { type: 'Polygon', coordinates: [close(b.outline as Pt[]), ...(b.holes ?? []).map((h) => close(h as Pt[]))] } })
      for (const q of ringWalls(b.outline as Pt[], OUTER_T)) wall(b.id, f.level, q, e + SLAB_H, wallTop)
      for (const h of b.holes ?? []) for (const q of ringWalls(h as Pt[], OUTER_T)) wall(b.id, f.level, q, e + SLAB_H, wallTop)
      for (const r of bRooms) if (r.properties.level === f.level) for (const q of ringWalls(open(r.geometry.coordinates[0]), WALL_T)) wall(b.id, f.level, q, e + SLAB_H, wallTop)
    }
  }
  return out
}
