import { bbox, fitsBuilding, mPerDeg, orientStair, rectRing, type Pt } from './geo'
import { autoName, joinOrder, newStairId, stairDest, stairSegs } from './stairs'
import { newId, poly } from './dataUtil'
import type { Data, DataState } from './dataStore'
import type { Rooms } from './types'

// Operasi tangga di store data (model tangga: lihat src/stairs.ts). Dipasang di useDataStore lewat ...stairOps({ get, edit }).
type Room = Rooms['features'][number]
interface Ctx { get: () => DataState; edit: (fn: (d: Data) => Data) => void }

export const stairOps = ({ get, edit }: Ctx) => ({
    addStairPair: (bid, level, to, item) => {
      const d0 = get().data
      const bd = d0?.buildings.find((b) => b.id === bid) as { outline: Pt[]; holes?: Pt[][] } | undefined
      if (!d0 || (bd && !fitsBuilding(item.pts, bd))) return null
      const toName = (l: number) => d0.buildings.find((b) => b.id === bid)?.floors.find((f) => f.level === l)?.name
      const sid = newStairId(), a = newId(), b = newId()
      // lajur yang sama di dua lantai: segmen lantai bawah dulu
      const mk = (id: string, lv: number, dest: number): Room => ({
        type: 'Feature',
        properties: { id, building: bid, level: lv, kind: 'stair', stair: sid, seq: lv < dest ? 0 : 1, name: `Tangga ke ${toName(dest)}`, ...(item.ramp ? { ramp: true } : {}), ...(item.axis ? { axis: true } : {}), ...(item.rev ? { rev: true } : {}) },
        geometry: poly(item.pts),
      })
      edit((d) => ({ ...d, rooms: { ...d.rooms, features: [...d.rooms.features, mk(a, level, to), mk(b, to, level)] } }))
      return a
    },

    addStairWithLanding: (bid, level, to, a, b, ramp) => {
      const d0 = get().data
      const bd = d0?.buildings.find((x) => x.id === bid) as { outline: Pt[]; holes?: Pt[][] } | undefined
      const bb = bbox([a, b])
      const m = mPerDeg((a[1] + b[1]) / 2)
      const alongX = (bb.maxX - bb.minX) * m.x >= (bb.maxY - bb.minY) * m.y
      const [lo, hi] = alongX ? [bb.minX, bb.maxX] : [bb.minY, bb.maxY]
      const fwd = alongX ? b[0] >= a[0] : b[1] >= a[1] // arah dari klik pertama
      const at = (f: number) => (fwd ? lo + (hi - lo) * f : hi - (hi - lo) * f)
      const seg = (f0: number, f1: number): Pt[] => (alongX ? rectRing([at(f0), bb.minY], [at(f1), bb.maxY]) : rectRing([bb.minX, at(f0)], [bb.maxX, at(f1)]))
      const parts = [seg(0, 0.4), seg(0.4, 0.6), seg(0.6, 1)]
      if (!d0 || (bd && !parts.every((r) => fitsBuilding(r, bd)))) return null
      const toName = (l: number) => d0.buildings.find((x) => x.id === bid)?.floors.find((f) => f.level === l)?.name
      const sid = newStairId()
      const up = to > level
      const orient = (pts: Pt[]) => orientStair(pts, alongX ? 'x' : 'y', up ? a : b)
      const mk = (lv: number, pts: Pt[], seq: number, extra: Partial<Room['properties']>): Room => ({ type: 'Feature', properties: { id: newId() + seq, building: bid, level: lv, kind: 'stair', stair: sid, seq, ...extra, name: extra.name ?? '' }, geometry: poly(pts) })
      // urutan jalan bawah → atas: naik = lajur lantai ini, bordes, lajur lantai tujuan; turun = kebalikannya
      const out = [
        mk(level, parts[0], up ? 0 : 2, { name: `Tangga ke ${toName(to)}`, ...(ramp ? { ramp: true } : {}), ...orient(parts[0]) }),
        mk(level, parts[1], 1, { flat: true, name: 'Bordes' }),
        mk(to, parts[2], up ? 2 : 0, { name: `Tangga ke ${toName(level)}`, ...(ramp ? { ramp: true } : {}), ...orient(parts[2]) }),
      ]
      edit((d) => ({ ...d, rooms: { ...d.rooms, features: [...d.rooms.features, ...out] } }))
      return out[0].properties.id
    },

    addStairShaft: (bid, level, to, a, b, ramp) => {
      const d0 = get().data
      const bd = d0?.buildings.find((x) => x.id === bid) as { outline: Pt[]; holes?: Pt[][] } | undefined
      const floors = d0?.buildings.find((x) => x.id === bid)?.floors ?? []
      const step = to > level ? 1 : -1, up = step > 0
      const lv: number[] = []
      for (let l = level; l !== to + step; l += step) { if (!floors.some((f) => f.level === l)) return null; lv.push(l) } // lantai antara harus ada semua
      const bb = bbox([a, b])
      const m = mPerDeg((a[1] + b[1]) / 2)
      const alongX = (bb.maxX - bb.minX) * m.x >= (bb.maxY - bb.minY) * m.y
      const fwd = alongX ? b[0] >= a[0] : b[1] >= a[1]
      const [lo, hi] = alongX ? [bb.minX, bb.maxX] : [bb.minY, bb.maxY]
      const [clo, chi] = alongX ? [bb.minY, bb.maxY] : [bb.minX, bb.maxX]
      const at = (f: number) => (fwd ? lo + (hi - lo) * f : hi - (hi - lo) * f) // f = 0 di klik pertama
      const box = (f0: number, f1: number, c0: number, c1: number): Pt[] =>
        alongX ? rectRing([at(f0), clo + (chi - clo) * c0], [at(f1), clo + (chi - clo) * c1]) : rectRing([clo + (chi - clo) * c0, at(f0)], [clo + (chi - clo) * c1, at(f1)])
      const end = (f: number): Pt => (alongX ? [at(f), (clo + chi) / 2] : [(clo + chi) / 2, at(f)])
      const [near, far] = [end(0), end(1)]
      const laneA = box(0, 0.8, 0, 0.5), laneB = box(0, 0.8, 0.5, 1), land = box(0.8, 1, 0, 1)
      if (!d0 || (bd && ![laneA, laneB, land].every((r) => fitsBuilding(r, bd)))) return null
      const toName = (l: number) => floors.find((f) => f.level === l)?.name
      const run = alongX ? 'x' : 'y'
      const sid = newStairId()
      let n = 0
      const mk = (lvl: number, pts: Pt[], extra: Partial<Room['properties']>): Room => ({ type: 'Feature', properties: { id: newId() + n++, building: bid, level: lvl, kind: 'stair', stair: sid, ...extra, name: extra.name ?? '' }, geometry: poly(pts) })
      // urutan jalan dari lantai ini ke tujuan: tiap tingkat = lajur pergi, bordes, lajur datang
      const path: Room[] = []
      for (let i = 0; i + 1 < lv.length; i++) {
        const [from, dest] = [lv[i], lv[i + 1]]
        path.push(
          mk(from, laneA, { name: `Tangga ke ${toName(dest)}`, ...(ramp ? { ramp: true } : {}), ...orientStair(laneA, run, up ? near : far) }),
          mk(from, land, { flat: true, name: 'Bordes' }),
          mk(dest, laneB, { name: `Tangga ke ${toName(from)}`, ...(ramp ? { ramp: true } : {}), ...orientStair(laneB, run, up ? far : near) }),
        )
      }
      const ordered = up ? path : [...path].reverse() // seq selalu bawah → atas
      const out = ordered.map((f, i) => ({ ...f, properties: { ...f.properties, seq: i } }))
      edit((d) => ({ ...d, rooms: { ...d.rooms, features: [...d.rooms.features, ...out] } }))
      return path[0].properties.id
    },

    joinStairs: (a, b) => {
      const d0 = get().data
      const ra = d0?.rooms.features.find((f) => f.properties.id === a)?.properties, rb = d0?.rooms.features.find((f) => f.properties.id === b)?.properties
      if (!d0 || !ra?.stair || !rb?.stair) return 'Hanya tangga/bordes yang bisa dihubungkan'
      const order = joinOrder(d0.rooms.features, ra.stair, rb.stair)
      if (typeof order === 'string') return order
      const seq = new Map(order.map((f, i) => [f.properties.id, i]))
      edit((d) => ({ ...d, rooms: { ...d.rooms, features: d.rooms.features.map((f) => (seq.has(f.properties.id) ? { ...f, properties: { ...f.properties, stair: ra.stair, seq: seq.get(f.properties.id) } } : f)) } }))
      get().renameStair(ra.stair)
      return null
    },

    detachStair: (id) =>
      edit((d) => ({ ...d, rooms: { ...d.rooms, features: d.rooms.features.map((f) => (f.properties.id === id ? { ...f, properties: { ...f.properties, stair: newStairId(), seq: 0 } } : f)) } })),

    setStairTo: (id, to) => {
      const d0 = get().data
      const s = d0?.rooms.features.find((f) => f.properties.id === id)
      if (!d0 || !s || s.properties.kind !== 'stair' || s.properties.flat || to === s.properties.level) return
      const p = s.properties
      const segs = stairSegs(d0.rooms.features, p.stair)
      const levels = new Set(segs.filter((f) => !f.properties.flat).map((f) => f.properties.level))
      const from = stairDest(segs, id)
      if (from === to || levels.size > 2) return // tangga menerus banyak lantai: ubah lewat gambar ulang
      if (from === undefined) {
        // lajur tunggal: buat pasangannya (bentuk & arah sama) di lantai tujuan
        const twin: Room = { ...s, properties: { ...p, id: newId(), level: to, locked: undefined, name: '' } }
        const order = to > p.level ? [...segs, twin] : [twin, ...segs]
        const seq = new Map(order.map((f, i) => [f.properties.id, i]))
        edit((d) => ({ ...d, rooms: { ...d.rooms, features: [...d.rooms.features, twin].map((f) => (seq.has(f.properties.id) ? { ...f, properties: { ...f.properties, seq: seq.get(f.properties.id) } } : f)) } }))
      } else {
        // dua lantai: segmen di lantai seberang pindah ke `to`; kalau arah naik/turun berbalik, urutan dibalik
        const moved = new Set(segs.filter((f) => f.properties.level === from).map((f) => f.properties.id))
        const flip = from > p.level !== to > p.level
        const seq = new Map(segs.map((f, i) => [f.properties.id, flip ? segs.length - 1 - i : i]))
        edit((d) => ({
          ...d,
          rooms: { ...d.rooms, features: d.rooms.features.map((f) => (seq.has(f.properties.id) ? { ...f, properties: { ...f.properties, seq: seq.get(f.properties.id), ...(moved.has(f.properties.id) ? { level: to } : {}) } } : f)) },
          doors: { ...d.doors, features: d.doors.features.map((f) => (moved.has(f.properties.room) ? { ...f, properties: { ...f.properties, level: to } } : f)) },
        }))
      }
      get().renameStair(p.stair!)
    },

    // Nama bawaan lajur ("Tangga ke …") mengikuti tujuan terbaru; nama buatan pengguna tidak disentuh
    renameStair: (sid) => {
      const d0 = get().data
      if (!d0) return
      const segs = stairSegs(d0.rooms.features, sid)
      const fname = (bid: string, l: number) => d0.buildings.find((b) => b.id === bid)?.floors.find((f) => f.level === l)?.name
      const names = new Map(segs.filter((f) => !f.properties.flat && autoName(f.properties.name)).map((f) => { const t = stairDest(segs, f.properties.id); return [f.properties.id, t === undefined ? 'Tangga' : `Tangga ke ${fname(f.properties.building, t)}`] }))
      if ([...names].every(([id, n]) => segs.find((f) => f.properties.id === id)?.properties.name === n)) return
      edit((d) => ({ ...d, rooms: { ...d.rooms, features: d.rooms.features.map((f) => (names.has(f.properties.id) && names.get(f.properties.id) !== f.properties.name ? { ...f, properties: { ...f.properties, name: names.get(f.properties.id)! } } : f)) } }))
    },

    flipStair: (id) => {
      const d0 = get().data
      const sid = d0?.rooms.features.find((f) => f.properties.id === id)?.properties.stair
      if (!d0 || !sid) return
      edit((d) => ({ ...d, rooms: { ...d.rooms, features: d.rooms.features.map((f) => (f.properties.stair === sid && f.properties.kind === 'stair' && !f.properties.flat ? { ...f, properties: { ...f.properties, rev: f.properties.rev ? undefined : true } } : f)) } }))
    },
}) satisfies Pick<DataState, 'addStairPair' | 'addStairWithLanding' | 'addStairShaft' | 'joinStairs' | 'detachStair' | 'setStairTo' | 'renameStair' | 'flipStair'>
