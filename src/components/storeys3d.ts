import type { Building, Rooms } from '../types'
import { close, floorShape, mPerDeg, open, stairRails, type Pt } from '../geo'
import { elevation, floorH, riseBetween } from '../links'
import { stairInfo, stairParts, stairSpec, type StairInfo } from '../stairs'

// Tampilan 3D per lantai: pelat tipis + dinding ruangan/gedung; antar lantai ada celah supaya tiap lantai terbaca sebagai tingkat
export const SLAB_H = 0.3 // m tebal pelat lantai
export const WALL_GAP = 0.9 // m celah antara atap dinding dan pelat lantai di atasnya
export const WALL_FRAC = 0.7 // dinding lebih rendah dari tinggi lantai supaya isi lantai (perangkat, ruangan) tidak tertutup
// fh minimum supaya tinggi dinding (top−base = fh·f − SLAB_H − WALL_GAP) minimal 0.5 m; lantai pendek tanpa ini top < base
const WALL_MIN_FH = SLAB_H + WALL_GAP + 0.5
const WALL_T = 0.18, OUTER_T = 0.4 // m tebal dinding ruangan / dinding luar

export type StoreyKind = 'slab' | 'wall' | 'rim' | 'mass' | 'cap' | 'step'
// Untuk animasi slider, style memakai z0/off/offTop/fh:
//   base = z0*f + off,  top = z0*f + offTop + fh*f  (f = explodeFactor(k), lihat twin3d.ts)
export interface StoreyFeature { type: 'Feature'; properties: { id: string; level: number; kind: StoreyKind; z0: number; off: number; offTop: number; fh: number; odd?: boolean }; geometry: GeoJSON.Polygon }
const RIM_T = 0.7, RIM_H = 0.25 // m: bingkai tepi pelat (tepi tajam + pembawa status kesehatan lantai)
export const CAP_H = 0.9, CAP_UP = 0.3 // m: tutup atap massing (pembawa status kesehatan gedung) menjorok CAP_UP di atas atap supaya tidak z-fight
export const STEP_CLEAR = 0.04 // m celah anak tangga teratas di bawah muka atas pelat lantai di atasnya
const STEP_MAX = 40 // batas kotak per lajur agar render 3D tetap ringan
const RAMP_SLICES_SINGLE = 8, RAMP_SLICES_SPLIT = 3 // landai dibatasi ≤ 8 irisan per tangga
const lerpPt = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]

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

// Anak tangga 3D dari lantai L ke `above`.
// Derivasi terhadap TOP_EXPR = z0·f + offTop + fh·f: pelat atas berakhir di (z0 + totalRise)·f + SLAB_H.
// Dengan off = SLAB_H, offTop = SLAB_H − STEP_CLEAR, dan fh = tinggi anak tangga (0..totalRise],
// puncak anak tangga terakhir (fh = totalRise) = (z0 + totalRise)·f + SLAB_H − STEP_CLEAR: selalu STEP_CLEAR di bawah atas pelat atas di semua nilai f.
function stairStepFeatures(bid: string, r: Rooms['features'][number], it: StairInfo | undefined): StoreyFeature[] {
  const L = r.properties.level
  if (L < 0 || it?.above === undefined) return []
  const totalRise = riseBetween(bid, it.above, L)
  if (totalRise <= 0) return []
  const ring = open(r.geometry.coordinates[0])
  if (ring.length < 3) return []
  const sp = stairSpec(r.properties, r.geometry.coordinates[0], it)
  if (!sp) return []
  const parts = stairParts(ring, r.properties)
  const flights = parts.filter((q) => !q.flat).length
  const z0 = elevation(bid, L), half = totalRise / 2, offTop = SLAB_H - STEP_CLEAR
  const out: StoreyFeature[] = []
  let fi = 0
  for (const q of parts) {
    if (q.flat) {
      out.push({ type: 'Feature', properties: { id: bid, level: L, kind: 'step', z0, off: SLAB_H, offTop, fh: half, odd: false }, geometry: { type: 'Polygon', coordinates: [close(q.pts)] } })
      continue
    }
    const n = r.properties.ramp ? (flights > 1 ? RAMP_SLICES_SPLIT : RAMP_SLICES_SINGLE) : Math.min(STEP_MAX, sp.risers)
    const zFrom = fi === 0 ? 0 : half
    const zTo = flights === 1 || fi === 1 ? totalRise : half
    fi++
    // stairParts sudah memasukkan arah `rev` ke urutan q.pts; jangan terapkan rev kedua kali
    const [[l0, l1], [r0, r1]] = stairRails(q.pts, q.axis)
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n
      const box: Pt[] = [lerpPt(l0, l1, t0), lerpPt(l0, l1, t1), lerpPt(r0, r1, t1), lerpPt(r0, r1, t0)]
      out.push({ type: 'Feature', properties: { id: bid, level: L, kind: 'step', z0, off: SLAB_H, offTop, fh: zFrom + t1 * (zTo - zFrom), odd: i % 2 === 1 }, geometry: { type: 'Polygon', coordinates: [close(box)] } })
    }
  }
  return out
}

// Geometri saja (tanpa status): dihitung ulang hanya bila gedung/ruangan/tinggi lantai berubah
export function buildStoreys3d(buildings: Building[], rooms: Rooms): StoreyFeature[] {
  const out: StoreyFeature[] = []
  const sInfo = stairInfo(rooms.features)
  const wall = (id: string, level: number, ring: Pt[]) => out.push({ type: 'Feature', properties: { id, level, kind: 'wall', z0: elevation(id, level), off: SLAB_H, offTop: -WALL_GAP, fh: Math.max(floorH(id, level) * WALL_FRAC, WALL_MIN_FH) }, geometry: { type: 'Polygon', coordinates: [close(ring)] } })
  for (const b of buildings) {
    const bRooms = rooms.features.filter((r) => r.properties.building === b.id && (r.properties.kind === 'room' || r.properties.kind === 'corridor'))
    const bStairs = rooms.features.filter((r) => r.properties.building === b.id && r.properties.kind === 'stair')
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
      const z0 = elevation(b.id, f.level), fo = floorShape(b, f.level).outline // bentuk lantai ini (bisa lebih kecil dari denah gedung)
      out.push({ type: 'Feature', properties: { id: b.id, level: f.level, kind: 'slab', z0, off: 0, offTop: SLAB_H, fh: 0 }, geometry: { type: 'Polygon', coordinates: [close(fo), ...(b.holes ?? []).map((h) => close(h as Pt[]))] } })
      for (const q of ringWalls(fo, RIM_T)) out.push({ type: 'Feature', properties: { id: b.id, level: f.level, kind: 'rim', z0, off: 0, offTop: SLAB_H + RIM_H, fh: 0 }, geometry: { type: 'Polygon', coordinates: [close(q)] } })
      for (const q of ringWalls(fo, OUTER_T)) wall(b.id, f.level, q)
      for (const h of b.holes ?? []) for (const q of ringWalls(h as Pt[], OUTER_T)) wall(b.id, f.level, q)
      for (const r of bRooms) if (r.properties.level === f.level) for (const q of ringWalls(open(r.geometry.coordinates[0]), WALL_T)) wall(b.id, f.level, q)
      for (const s of bStairs) if (s.properties.level === f.level) out.push(...stairStepFeatures(b.id, s, sInfo.get(s.properties.id)))
    }
  }
  return out
}
