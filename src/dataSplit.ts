import { distToRing, fitsBuilding, floorShape, open, pointInRing, type Pt } from './geo'
import { newId, poly } from './dataUtil'
import { splitPolygon } from './split'
import type { Data, DataState } from './dataStore'
import type { Rooms } from './types'

type Room = Rooms['features'][number]
interface Ctx { get: () => DataState; edit: (fn: (d: Data) => Data) => void }
export type SplitCut = { id: string; a: Pt; b: Pt }
export type SplitResult = { id: string; ok: true; ids: string[] } | { id: string; ok: false; reason: string }

// Alasan penolakan, atau potongan {rings} bila ruangan boleh dibelah
function plan(f: Room | undefined, c: SplitCut, bd: { outline: Pt[]; holes?: Pt[][] } | undefined) {
  if (!f) return { reason: 'Ruangan tidak ditemukan' }
  const p = f.properties
  if (p.locked) return { reason: `${p.name} terkunci` }
  if (p.kind === 'stair') return { reason: `${p.name}: tangga tidak bisa dipotong` }
  if (p.kind === 'void') return { reason: `${p.name}: void tidak bisa dipotong` }
  const rings = splitPolygon(open(f.geometry.coordinates[0]), c.a, c.b)
  if (!rings) return { reason: `${p.name}: garis potong tidak menembus ruangan` }
  if (bd && !rings.every((r) => fitsBuilding(r, bd))) return { reason: `${p.name}: hasil potongan keluar denah gedung` }
  return { rings }
}

// Belah ruangan (semua dalam SATU edit = satu undo). Bagian pertama mempertahankan id & semua sifat; bagian lain id baru,
// nama "X (2)", kode dikosongkan (hindari kode ganda). Pintu → bagian yang tepinya terdekat; perangkat bernama-ruang itu → bagian yang memuat titiknya.
export const splitOps = ({ get, edit }: Ctx) => ({
  splitRooms: (cuts: SplitCut[]): SplitResult[] => {
    const d0 = get().data
    if (!d0) return cuts.map((c) => ({ id: c.id, ok: false, reason: 'Data belum dimuat' }))
    const out: SplitResult[] = []
    const done = new Map<string, { f: Room; pieces: Room[] }>()
    const names = new Set(d0.rooms.features.map((x) => x.properties.name)) // satu himpunan untuk seluruh batch: dua ruangan senama tidak sama-sama jadi "X (2)"
    for (const c of cuts) {
      const f = d0.rooms.features.find((x) => x.properties.id === c.id)
      const b0 = f && (d0.buildings.find((b) => b.id === f.properties.building) as { outline: Pt[]; holes?: Pt[][]; floors: { level: number; outline?: Pt[] }[] } | undefined), bd = f && b0 ? floorShape(b0, f.properties.level) : undefined
      const r = plan(f, c, bd)
      if (!f || !r.rings) { out.push({ id: c.id, ok: false, reason: r.reason ?? '' }); continue }
      const pieces = r.rings.map((ring, i): Room => {
        if (!i) return { ...f, geometry: poly(ring) }
        let n = i + 1
        while (names.has(`${f.properties.name} (${n})`)) n++
        const name = `${f.properties.name} (${n})`
        names.add(name)
        const { code: _code, ...rest } = f.properties
        return { ...f, properties: { ...rest, id: newId() + i, name }, geometry: poly(ring) }
      })
      done.set(f.properties.id, { f, pieces })
      out.push({ id: c.id, ok: true, ids: pieces.map((p) => p.properties.id) })
    }
    if (!done.size) return out
    edit((d) => {
      const nextRooms = d.rooms.features.flatMap((f) => done.get(f.properties.id)?.pieces ?? [f])
      const byName = new Map([...done.values()].map((x) => [x.f.properties.name, x]))
      return {
        ...d,
        rooms: { ...d.rooms, features: nextRooms },
        doors: { ...d.doors, features: d.doors.features.map((dr) => {
          const s = done.get(dr.properties.room)
          if (!s) return dr
          const [a, b] = dr.geometry.coordinates as Pt[]
          const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
          const best = s.pieces.reduce((m, p) => (distToRing(mid, open(p.geometry.coordinates[0])) < distToRing(mid, open(m.geometry.coordinates[0])) ? p : m))
          return best.properties.id === dr.properties.room ? dr : { ...dr, properties: { ...dr.properties, room: best.properties.id } }
        }) },
        devices: { ...d.devices, features: d.devices.features.map((dv) => {
          const s = byName.get(dv.properties.room)
          if (!s || dv.properties.building !== s.f.properties.building || dv.properties.level !== s.f.properties.level) return dv
          const pt = dv.geometry.coordinates as Pt
          const hit = s.pieces.find((p) => pointInRing(pt, open(p.geometry.coordinates[0])))
          return hit && hit.properties.name !== dv.properties.room ? { ...dv, properties: { ...dv.properties, room: hit.properties.name } } : dv
        }) },
      }
    })
    return out
  },

})
