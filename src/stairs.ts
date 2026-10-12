import { open, stairRun } from './geo'
import { FLOOR_H } from './links'
import type { Rooms, RoomProps } from './types'

// Aturan tangga: satu tangga = komponen terhubung ruangan 'stair' lewat `links` (tangga per lantai + bordes).
// `toLevel` tiap tangga harus cocok dengan lantai pasangannya; fungsi di sini menjaga itu.

type Room = Rooms['features'][number]

// Semua ruangan dalam satu tangga (ikuti links ke dua arah)
export function stairGroup(rooms: Room[], ids: string[]): Set<string> {
  const byId = new Map(rooms.map((f) => [f.properties.id, f]))
  const out = new Set<string>(), stack = ids.filter((id) => byId.get(id)?.properties.kind === 'stair')
  while (stack.length) {
    const id = stack.pop()!
    if (out.has(id)) continue
    out.add(id)
    for (const x of byId.get(id)?.properties.links ?? []) if (byId.has(x) && !out.has(x)) stack.push(x)
  }
  return out
}

// Pasangan tangga (bukan bordes) yang tertaut langsung
export const stairPartners = (rooms: Room[], p: RoomProps) =>
  (p.links ?? []).map((id) => rooms.find((f) => f.properties.id === id)).filter((f): f is Room => !!f && f.properties.kind === 'stair' && !f.properties.flat)

// Boleh menautkan a ke b? null = boleh, selain itu alasan penolakan
export function linkError(rooms: Room[], aId: string, bId: string): string | null {
  const a = rooms.find((f) => f.properties.id === aId)?.properties, b = rooms.find((f) => f.properties.id === bId)?.properties
  if (!a || !b || a.id === b.id || a.kind !== 'stair' || b.kind !== 'stair') return 'Hanya tangga/bordes yang bisa dihubungkan'
  if (a.building !== b.building) return 'Tangga harus di gedung yang sama'
  if (a.flat && b.flat) return 'Bordes tidak bisa dihubungkan ke bordes'
  if (stairGroup(rooms, [a.id]).has(b.id)) return 'Sudah terhubung (langsung atau lewat bordes)'
  if (a.flat || b.flat) {
    const [f, s] = a.flat ? [a, b] : [b, a]
    return f.level === s.level || f.level === s.toLevel ? null : 'Bordes harus di lantai tangga atau lantai tujuannya'
  }
  if (a.level === b.level) return 'Dua tangga di lantai yang sama tidak bisa dipasangkan'
  if (stairPartners(rooms, a).length || stairPartners(rooms, b).length) return 'Tangga sudah punya pasangan; putuskan dulu'
  return null
}

// Spesifikasi teknis satu lajur tangga: tinggi naik dibagi dua kalau lewat bordes. Aturan nyaman: optrede ≤ 18 cm, antrede ≥ 25 cm, 2R+G 57–66 cm.
export interface StairSpec { rise: number; run: number; risers: number; riser: number; tread: number; warn: string }
export function stairSpec(rooms: Room[], p: RoomProps & { ghostOf?: number }, ring: number[][]): StairSpec | null {
  const other = p.ghostOf ?? p.toLevel
  if (p.flat || other === undefined) return null
  const viaLanding = (p.links ?? []).some((id) => rooms.find((f) => f.properties.id === id)?.properties.flat)
  const rise = (FLOOR_H * Math.abs(other - p.level)) / (viaLanding ? 2 : 1)
  const run = stairRun(open(ring as [number, number][]), p.axis, p.rev).lenM
  if (p.ramp) {
    const slope = rise / run
    return { rise, run, risers: 0, riser: 0, tread: 0, warn: slope > 1 / 12 ? `Landai ${(slope * 100).toFixed(0)}% (maks. 8%, butuh ${(rise * 12).toFixed(1)} m)` : '' }
  }
  const risers = Math.max(2, Math.ceil(rise / 0.175)), riser = rise / risers, tread = run / (risers - 1)
  const warn = riser > 0.18 ? 'Optrede > 18 cm' : tread < 0.25 ? `Terlalu curam: antrede ${(tread * 100).toFixed(0)} cm (butuh lajur ≥ ${(0.25 * (risers - 1)).toFixed(1)} m)` : 2 * riser + tread > 0.66 ? 'Antrede terlalu lebar (2R+G > 66 cm)' : ''
  return { rise, run, risers, riser, tread, warn }
}
