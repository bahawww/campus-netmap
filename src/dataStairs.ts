import { fitsBuilding, floorShape, open, type Pt } from './geo'
import { autoName, newStairId, stairIndex, stairName } from './stairs'
import { newId, poly } from './dataUtil'
import type { Data, DataState } from './dataStore'
import type { Rooms, StairShape } from './types'

// Operasi tangga di store data (model tangga: lihat src/stairs.ts). Dipasang di useDataStore lewat ...stairOps({ get, edit }).
// Jejak & sifat bersama cukup diubah di satu salinan (updateRoom/setPts): syncStairs di edit() menularkannya ke lantai lain.
type Room = Rooms['features'][number]
interface Ctx { get: () => DataState; edit: (fn: (d: Data) => Data) => void }
export interface NewStair { pts: Pt[]; shape?: StairShape; ramp?: boolean; axis?: boolean; rev?: boolean }

// Lantai gedung dari a sampai b (urut naik), hanya yang ada
const span = (d: Data, bid: string, a: number, b: number) => (d.buildings.find((x) => x.id === bid)?.floors ?? []).map((f) => f.level).filter((l) => l >= Math.min(a, b) && l <= Math.max(a, b)).sort((x, y) => x - y)
const fnameOf = (d: Data, bid: string) => (l: number) => d.buildings.find((b) => b.id === bid)?.floors.find((f) => f.level === l)?.name ?? String(l + 1)

export const stairOps = ({ get, edit }: Ctx) => ({
  // Tangga baru dari lantai `level` sampai `to` (semua lantai di antaranya ikut). Hasil = id salinan di lantai `level`.
  addStair: (bid: string, level: number, to: number, it: NewStair) => {
    const d0 = get().data
    const bd = d0?.buildings.find((b) => b.id === bid) as { outline: Pt[]; holes?: Pt[][]; floors: { level: number; outline?: Pt[] }[] } | undefined
    if (!d0) return null
    const levels = span(d0, bid, level, to)
    if (bd && !levels.every((l) => fitsBuilding(it.pts, floorShape(bd, l)))) return null // jejak tangga harus muat di bentuk setiap lantai yang dilalui
    if (!levels.includes(level)) return null
    const sid = newStairId(), name = stairName(fnameOf(d0, bid), levels)
    const out: Room[] = levels.map((l, i) => ({
      type: 'Feature',
      properties: { id: newId() + i, building: bid, level: l, kind: 'stair', stair: sid, name, ...(it.shape && it.shape !== 'straight' ? { shape: it.shape } : {}), ...(it.ramp ? { ramp: true } : {}), ...(it.axis ? { axis: true } : {}), ...(it.rev ? { rev: true } : {}) },
      geometry: poly(it.pts),
    }))
    edit((d) => ({ ...d, rooms: { ...d.rooms, features: [...d.rooms.features, ...out] } }))
    return out[levels.indexOf(level)].properties.id
  },

  // Ubah rentang lantai: salinan dibuat untuk lantai baru, salinan di luar rentang dihapus (beserta pintunya). Nama bawaan ikut.
  setStairRange: (sid: string, lo: number, hi: number) => {
    const d0 = get().data
    const segs = d0 && stairIndex(d0.rooms.features).get(sid)
    if (!d0 || !segs?.length || segs.some((f) => f.properties.locked)) return // tangga terkunci: salinan tidak boleh dihapus/diganti nama
    const bid = segs[0].properties.building
    const levels = span(d0, bid, lo, hi)
    const keep = segs.filter((f) => levels.includes(f.properties.level))
    const base = keep[0] ?? segs[0]
    if (!levels.length) return
    const name = autoName(base.properties.name) ? stairName(fnameOf(d0, bid), levels) : base.properties.name
    const bd = d0.buildings.find((b) => b.id === bid) as { outline: Pt[]; holes?: Pt[][]; floors: { level: number; outline?: Pt[] }[] } | undefined
    const ring = open(base.geometry.coordinates[0])
    if (bd && !levels.every((l) => fitsBuilding(ring, floorShape(bd, l)))) return // salinan baru harus muat di bentuk lantainya
    const add: Room[] = levels.filter((l) => !keep.some((f) => f.properties.level === l)).map((l, i) => ({ ...base, properties: { ...base.properties, id: newId() + i, level: l } }))
    const gone = new Set(segs.filter((f) => !keep.includes(f)).map((f) => f.properties.id))
    edit((d) => ({
      ...d,
      rooms: { ...d.rooms, features: [...d.rooms.features.filter((f) => !gone.has(f.properties.id)).map((f) => (f.properties.stair === sid && f.properties.name !== name ? { ...f, properties: { ...f.properties, name } } : f)), ...add.map((f) => ({ ...f, properties: { ...f.properties, name } }))] },
      doors: { ...d.doors, features: d.doors.features.filter((f) => !gone.has(f.properties.room)) },
    }))
  },
}) satisfies Pick<DataState, 'addStair' | 'setStairRange'>

// Rapikan tangga satu gedung setelah lantai bergeser (sisip, tukar, gabung, hapus): satu salinan per lantai (pintu salinan lebih
// dipindah ke salinan yang dipertahankan), tidak ada lantai yang dilompati di antara salinan (salinan baru memakai geometri yang sama
// kalau muat di bentuk lantainya), dan nama bawaan mengikuti urutan lantai. Mengembalikan `null` jika ada lantai antara yang tidak
// memuat jejak tangga (pemanggil harus menolak perubahan); tidak ada yang berubah = Data yang sama dikembalikan.
export function fixStairs(d: Data, bid: string): Data | null {
  const b = d.buildings.find((x) => x.id === bid)
  if (!b) return d
  const fl = b.floors.map((f) => f.level)
  const fname = fnameOf(d, bid)
  const drop = new Map<string, string>() // id salinan ganda → id salinan yang dipertahankan
  const add: Room[] = []
  let n = 0 // penambah supaya id salinan baru unik walau dibuat di milidetik yang sama
  const rename = new Map<string, string>() // id salinan → nama baru
  for (const segs of stairIndex(d.rooms.features.filter((f) => f.properties.building === bid)).values()) {
    const kept: Room[] = []
    for (const f of segs) {
      const k = kept.find((x) => x.properties.level === f.properties.level)
      if (k) drop.set(f.properties.id, k.properties.id); else kept.push(f)
    }
    const base = kept[0]
    const have = new Set(kept.map((f) => f.properties.level))
    const ring = open(base.geometry.coordinates[0])
    const copies = [...kept]
    for (const l of fl.filter((x) => x > kept[0].properties.level && x < kept[kept.length - 1].properties.level && !have.has(x)).sort((x, y) => x - y)) {
      if (!fitsBuilding(ring, floorShape(b, l))) return null // tangga melintasi lantai ini tetapi jejaknya tidak muat di bentuknya
      const c: Room = { ...base, properties: { ...base.properties, id: newId() + n++, level: l } }
      copies.push(c); add.push(c)
    }
    const levels = copies.map((f) => f.properties.level).sort((x, y) => x - y)
    const name = autoName(base.properties.name) ? stairName(fname, levels) : base.properties.name
    for (const f of copies) if (f.properties.name !== name) rename.set(f.properties.id, name)
  }
  if (!drop.size && !add.length && !rename.size) return d
  const rooms = d.rooms.features.filter((f) => !drop.has(f.properties.id)).map((f) => (rename.has(f.properties.id) ? { ...f, properties: { ...f.properties, name: rename.get(f.properties.id)! } } : f))
  return {
    ...d,
    rooms: { ...d.rooms, features: [...rooms, ...add.map((f) => ({ ...f, properties: { ...f.properties, name: rename.get(f.properties.id) ?? f.properties.name } }))] },
    doors: drop.size ? { ...d.doors, features: d.doors.features.map((f) => (drop.has(f.properties.room) ? { ...f, properties: { ...f.properties, room: drop.get(f.properties.room)! } } : f)) } : d.doors,
  }
}
