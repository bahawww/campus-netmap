import type { Building, Rooms } from '../types'
import { close, mPerDeg, open, type Pt } from '../geo'
import { elevation, floorH } from '../links'

// Tampilan 3D per lantai: pelat tipis + dinding ruangan/gedung; antar lantai ada celah supaya tiap lantai terbaca sebagai tingkat
export const SLAB_H = 0.3 // m tebal pelat lantai
export const WALL_GAP = 0.9 // m celah antara atap dinding dan pelat lantai di atasnya
export const WALL_FRAC = 0.7 // dinding lebih rendah dari tinggi lantai supaya isi lantai (perangkat, ruangan) tidak tertutup
// fh minimum supaya tinggi dinding (top−base = fh·f − SLAB_H − WALL_GAP) minimal 0.5 m; lantai pendek tanpa ini top < base
const WALL_MIN_FH = SLAB_H + WALL_GAP + 0.5
const WALL_T = 0.18, OUTER_T = 0.4 // m tebal dinding ruangan / dinding luar

export type StoreyKind = 'slab' | 'wall' | 'rim' | 'mass' | 'cap'
// Untuk animasi slider, style memakai z0/off/offTop/fh:
//   base = z0*f + off,  top = z0*f + offTop + fh*f  (f = explodeFactor(k), lihat twin3d.ts)
export interface StoreyFeature { type: 'Feature'; properties: { id: string; level: number; kind: StoreyKind; z0: number; off: number; offTop: number; fh: number }; geometry: GeoJSON.Polygon }
const RIM_T = 0.7, RIM_H = 0.25 // m: bingkai tepi pelat (tepi tajam + pembawa status kesehatan lantai)
export const CAP_H = 0.9, CAP_UP = 0.3 // m: tutup atap massing (pembawa status kesehatan gedung) menjorok CAP_UP di atas atap supaya tidak z-fight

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
  const wall = (id: string, level: number, ring: Pt[]) => out.push({ type: 'Feature', properties: { id, level, kind: 'wall', z0: elevation(id, level), off: SLAB_H, offTop: -WALL_GAP, fh: Math.max(floorH(id, level) * WALL_FRAC, WALL_MIN_FH) }, geometry: { type: 'Polygon', coordinates: [close(ring)] } })
  for (const b of buildings) {
    const bRooms = rooms.features.filter((r) => r.properties.building === b.id && (r.properties.kind === 'room' || r.properties.kind === 'corridor'))
    const levels = b.floors.filter((f) => f.level >= 0).map((f) => f.level)
    if (levels.length) {
      // LOD jauh: satu balok utuh dari tanah ke atap. Tinggi lewat z0/fh yang sama dengan lantai, jadi ikut slider terurai (top = fh·f).
      const top = Math.max(...levels), h = elevation(b.id, top) + floorH(b.id, top)
      const geometry: GeoJSON.Polygon = { type: 'Polygon', coordinates: [close(b.outline as Pt[]), ...(b.holes ?? []).map((x) => close(x as Pt[]))] }
      out.push({ type: 'Feature', properties: { id: b.id, level: 0, kind: 'mass', z0: 0, off: 0, offTop: 0, fh: h }, geometry })
      // tutup atap = bingkai tipis di tepi atap (bukan seluruh balok), pembawa status kesehatan gedung
      for (const q of ringWalls(b.outline as Pt[], RIM_T)) out.push({ type: 'Feature', properties: { id: b.id, level: 0, kind: 'cap', z0: h, off: -CAP_H, offTop: CAP_UP, fh: 0 }, geometry: { type: 'Polygon', coordinates: [close(q)] } })
    }
    for (const f of b.floors) {
      if (f.level < 0) continue // basement dilewati karena elevation() mulai dari 0
      const z0 = elevation(b.id, f.level)
      out.push({ type: 'Feature', properties: { id: b.id, level: f.level, kind: 'slab', z0, off: 0, offTop: SLAB_H, fh: 0 }, geometry: { type: 'Polygon', coordinates: [close(b.outline as Pt[]), ...(b.holes ?? []).map((h) => close(h as Pt[]))] } })
      for (const q of ringWalls(b.outline as Pt[], RIM_T)) out.push({ type: 'Feature', properties: { id: b.id, level: f.level, kind: 'rim', z0, off: 0, offTop: SLAB_H + RIM_H, fh: 0 }, geometry: { type: 'Polygon', coordinates: [close(q)] } })
      for (const q of ringWalls(b.outline as Pt[], OUTER_T)) wall(b.id, f.level, q)
      for (const h of b.holes ?? []) for (const q of ringWalls(h as Pt[], OUTER_T)) wall(b.id, f.level, q)
      for (const r of bRooms) if (r.properties.level === f.level) for (const q of ringWalls(open(r.geometry.coordinates[0]), WALL_T)) wall(b.id, f.level, q)
    }
  }
  return out
}
