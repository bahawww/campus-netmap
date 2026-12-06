import type { Building, DeviceProps, Rooms } from '../types'
import { close, floorShape, mPerDeg, open, stairRails, type Pt } from '../geo'
import { elevation, floorH, riseBetween } from '../links'
import { stairInfo, stairParts, stairSpec, type StairInfo } from '../stairs'

// Tampilan 3D per lantai (kopong): pelat kaca berlubang (void + halaman dalam) + dinding ruangan rendah; tanpa dinding luar gedung
export const SLAB_H = 0.3 // m tebal pelat lantai
// Puncak dinding = pecahan tinggi lantai (offTop 0, fh = WALL_FRAC·H): selalu di bawah alas pelat berikut untuk semua H > 0 dan faktor terurai f > 0
export const WALL_FRAC = 0.4
const WALL_T = 0.18 // m tebal dinding ruangan

export type StoreyKind = 'slab' | 'wall' | 'mass' | 'cap' | 'step'
// Untuk animasi slider, style memakai z0/off/offTop/fh:
//   base = z0*f + off,  top = z0*f + offTop + fh*f  (f = explodeFactor(k), lihat twin3d.ts)
export interface StoreyFeature { type: 'Feature'; properties: { id: string; level: number; kind: StoreyKind; z0: number; off: number; offTop: number; fh: number; odd?: boolean }; geometry: GeoJSON.Polygon }
const RIM_T = 0.7 // m: lebar bingkai tutup atap massing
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

export type RoomHealth = 'up' | 'warn' | 'down' | 'unknown'
export interface TwinRoomFloor { level: number; z0: number; ring: Pt[]; health: RoomHealth }

// Lantai ruangan non-void yang berisi perangkat, diwarnai menurut status perangkat di dalamnya (via DeviceProps.room)
export function buildTwinRoomFloors(
  rooms: Rooms['features'],
  devices: readonly DeviceProps[],
  buildingId: string,
  healthOf: (devs: readonly DeviceProps[]) => RoomHealth | 'empty',
): TwinRoomFloor[] {
  const byKey = new Map<string, DeviceProps[]>()
  for (const d of devices) {
    if (d.building !== buildingId || d.level < 0 || !d.room) continue
    const k = `${d.level}\0${d.room}`
    const arr = byKey.get(k)
    if (arr) arr.push(d)
    else byKey.set(k, [d])
  }
  const out: TwinRoomFloor[] = []
  for (const r of rooms) {
    const p = r.properties
    if (p.building !== buildingId || p.level < 0 || (p.kind !== 'room' && p.kind !== 'corridor') || !p.name) continue
    const ds = byKey.get(`${p.level}\0${p.name}`)
    if (!ds?.length) continue
    const health = healthOf(ds)
    if (health === 'empty') continue
    const ring = open(r.geometry.coordinates[0] as Pt[])
    if (ring.length < 3) continue
    out.push({ level: p.level, z0: elevation(buildingId, p.level), ring, health })
  }
  return out
}

// Geometri saja (tanpa status): dihitung ulang hanya bila gedung/ruangan/tinggi lantai berubah
export function buildStoreys3d(buildings: Building[], rooms: Rooms): StoreyFeature[] {
  const out: StoreyFeature[] = []
  const sInfo = stairInfo(rooms.features)
  // Dinding setinggi c·H·f − SLAB_H; lantai sangat pendek (c·H ≤ SLAB_H) tidak berdinding agar prisma tidak terbalik
  const wall = (id: string, level: number, ring: Pt[]) => { const fh = floorH(id, level) * WALL_FRAC; if (fh > SLAB_H) out.push({ type: 'Feature', properties: { id, level, kind: 'wall', z0: elevation(id, level), off: SLAB_H, offTop: 0, fh }, geometry: { type: 'Polygon', coordinates: [close(ring)] } }) }
  for (const b of buildings) {
    const bRooms = rooms.features.filter((r) => r.properties.building === b.id && (r.properties.kind === 'room' || r.properties.kind === 'corridor'))
    const bStairs = rooms.features.filter((r) => r.properties.building === b.id && r.properties.kind === 'stair')
    const bVoids = rooms.features.filter((r) => r.properties.building === b.id && r.properties.kind === 'void')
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
      const z0 = elevation(b.id, f.level), fs = floorShape(b, f.level) // bentuk lantai ini (bisa lebih kecil dari denah gedung)
      // Lubang pelat: halaman dalam gedung + void lantai ini (tembus, tanpa dinding)
      const holes = [...(fs.holes ?? []), ...bVoids.filter((v) => v.properties.level === f.level).map((v) => open(v.geometry.coordinates[0]))]
      out.push({ type: 'Feature', properties: { id: b.id, level: f.level, kind: 'slab', z0, off: 0, offTop: SLAB_H, fh: 0 }, geometry: { type: 'Polygon', coordinates: [close(fs.outline), ...holes.map((h) => close(h as Pt[]))] } })
      for (const r of bRooms) if (r.properties.level === f.level) for (const q of ringWalls(open(r.geometry.coordinates[0]), WALL_T)) wall(b.id, f.level, q)
      for (const s of bStairs) if (s.properties.level === f.level) out.push(...stairStepFeatures(b.id, s, sInfo.get(s.properties.id)))
    }
  }
  return out
}
