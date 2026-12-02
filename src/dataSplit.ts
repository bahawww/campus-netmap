import { distToRing, fitsBuilding, pointInRing, type Pt } from './geo'
import { newId, poly } from './dataUtil'
import { splitPolygon } from './split'
import type { Data, DataState } from './dataStore'
import type { Rooms } from './types'

type Room = Rooms['features'][number]
interface Ctx { get: () => DataState; edit: (fn: (d: Data) => Data) => void }
export type SplitCut = { id: string; a: Pt; b: Pt }
export type SplitResult = { id: string; ok: true; ids: string[] } | { id: string; ok: false; reason: string }

const openRing = (r: number[][]) => r.slice(0, -1) as Pt[]

// Alasan penolakan, atau potongan {rings} bila ruangan boleh dibelah
function plan(f: Room | undefined, c: SplitCut, bd: { outline: Pt[]; holes?: Pt[][] } | undefined) {
  if (!f) return { reason: 'Ruangan tidak ditemukan' }
  const p = f.properties
  if (p.locked) return { reason: `${p.name} terkunci` }
  if (p.kind === 'stair') return { reason: `${p.name}: tangga tidak bisa dipotong` }
  if (p.kind === 'void') return { reason: `${p.name}: void tidak bisa dipotong` }
  const rings = splitPolygon(openRing(f.geometry.coordinates[0]), c.a, c.b)
  if (!rings) return { reason: `${p.name}: garis potong tidak menembus ruangan` }
  if (bd && !rings.every((r) => fitsBuilding(r, bd))) return { reason: `${p.name}: hasil potongan keluar denah gedung` }
  return { rings }
}

// Potong ruangan (semua dalam SATU edit = satu undo). Bagian pertama mempertahankan id & semua sifat; bagian lain id baru,
// nama "X (2)", kode dikosongkan (hindari kode ganda). Pintu → bagian yang tepinya terdekat; perangkat bernama-ruang itu → bagian yang memuat titiknya.
export const splitOps = ({ get, edit }: Ctx) => ({
  splitRooms: (cuts: SplitCut[]): SplitResult[] => {
    const d0 = get().data
    if (!d0) return cuts.map((c) => ({ id: c.id, ok: false, reason: 'Data belum dimuat' }))
    const out: SplitResult[] = []
    const done = new Map<string, { f: Room; pieces: Room[] }>()
    for (const c of cuts) {
      const f = d0.rooms.features.find((x) => x.properties.id === c.id)
      const bd = f && (d0.buildings.find((b) => b.id === f.properties.building) as { outline: Pt[]; holes?: Pt[][] } | undefined)
      const r = plan(f, c, bd)
      if (!f || !r.rings) { out.push({ id: c.id, ok: false, reason: r.reason ?? '' }); continue }
      const names = new Set(d0.rooms.features.map((x) => x.properties.name))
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
    edit((d) => ({
      ...d,
      rooms: { ...d.rooms, features: d.rooms.features.flatMap((f) => done.get(f.properties.id)?.pieces ?? [f]) },
      doors: { ...d.doors, features: d.doors.features.map((dr) => {
        const s = done.get(dr.properties.room)
        if (!s) return dr
        const [a, b] = dr.geometry.coordinates as Pt[]
        const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
        const best = s.pieces.reduce((m, p) => (distToRing(mid, openRing(p.geometry.coordinates[0])) < distToRing(mid, openRing(m.geometry.coordinates[0])) ? p : m))
        return best.properties.id === dr.properties.room ? dr : { ...dr, properties: { ...dr.properties, room: best.properties.id } }
      }) },
      devices: { ...d.devices, features: d.devices.features.map((dv) => {
        const s = [...done.values()].find((x) => x.f.properties.building === dv.properties.building && x.f.properties.level === dv.properties.level && x.f.properties.name === dv.properties.room)
        const hit = s?.pieces.find((p) => pointInRing(dv.geometry.coordinates as Pt, openRing(p.geometry.coordinates[0])))
        return hit && hit.properties.name !== dv.properties.room ? { ...dv, properties: { ...dv.properties, room: hit.properties.name } } : dv
      }) },
    }))
    return out
  },

  splitRoom: (id: string, a: Pt, b: Pt): { ok: true; ids: string[] } | { ok: false; reason: string } => {
    const r = get().splitRooms([{ id, a, b }])[0]
    return r.ok ? { ok: true, ids: r.ids } : { ok: false, reason: r.reason }
  },
})
