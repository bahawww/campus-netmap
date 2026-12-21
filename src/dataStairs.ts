import { center, fitsBuilding, floorShape, mPerDeg, open, stairRails, type Pt } from './geo'
import { riseBetween } from './links'
import { autoName, newStairId, stairIndex, stairName } from './stairs'
import { STAIR, idealFootprint, stairLayout, type StairPref } from '../server/stairCalc.ts'
import { newId, poly, syncDeviceRooms } from './dataUtil'
import type { Data, DataState } from './dataStore'
import type { Rooms } from './types'

// Operasi tangga di store data (model tangga: lihat src/stairs.ts). Dipasang di useDataStore lewat ...stairOps({ get, edit }).
// Jejak & sifat bersama cukup diubah di satu salinan (updateRoom/setPts): syncStairs di edit() menularkannya ke lantai lain.
type Room = Rooms['features'][number]
interface Ctx { get: () => DataState; edit: (fn: (d: Data) => Data) => void }
export interface NewStair { pts: Pt[]; shape?: StairPref; ramp?: boolean; axis?: boolean; rev?: boolean } // shape 'auto'/kosong = Otomatis (tidak disimpan)

// Lantai gedung dari a sampai b (urut naik), hanya yang ada
const span = (d: Data, bid: string, a: number, b: number) => (d.buildings.find((x) => x.id === bid)?.floors ?? []).map((f) => f.level).filter((l) => l >= Math.min(a, b) && l <= Math.max(a, b)).sort((x, y) => x - y)
const fnameOf = (d: Data, bid: string) => (l: number) => d.buildings.find((b) => b.id === bid)?.floors.find((f) => f.level === l)?.name ?? String(l + 1)

// ---- Tangga pintar di editor: jejak ukuran nyaman dibuat/diperbesar sendiri (rumus di server/stairCalc.ts) ----
type Shaped = { outline: Pt[]; holes?: Pt[][]; floors: { level: number; outline?: Pt[] }[] }
type Orient = { axis?: boolean; rev?: boolean }
export type StairDir = 'n' | 's' | 'e' | 'w'
const DIRS: Record<StairDir, Pt> = { n: [0, 1], s: [0, -1], e: [1, 0], w: [-1, 0] }
const fitsAll = (bd: Shaped | undefined, levels: number[], pts: Pt[]) => !bd || levels.every((l) => fitsBuilding(pts, floorShape(bd, l)))

// Tinggi terbesar antara dua lantai berurutan yang dilalui (jejak harus nyaman untuk lantai tertinggi)
export function stairRiseMax(bid: string, levels: number[]): number {
  let r = 0
  for (let i = 1; i < levels.length; i++) r = Math.max(r, riseBetween(bid, levels[i - 1], levels[i]))
  return r
}

// Kotak tangga: tengah ujung bawah di `at`, naik searah `u` (vektor satuan meter, timur/utara), panjang × lebar (m).
// Sisi pertama searah jalan naik, jadi stairRails(pts, axis) langsung memberi arah ini (axis hanya bila panjang < lebar).
export function stairBox(at: Pt, u: Pt, lenM: number, widthM: number, side = 0): { pts: Pt[]; axis?: true } {
  const m = mPerDeg(at[1]), v: Pt = [-u[1], u[0]]
  const P = (t: number, s: number): Pt => [at[0] + (u[0] * t + v[0] * (s + side)) / m.x, at[1] + (u[1] * t + v[1] * (s + side)) / m.y]
  return { pts: [P(0, -widthM / 2), P(lenM, -widthM / 2), P(lenM, widthM / 2), P(0, widthM / 2)], ...(lenM < widthM ? { axis: true as const } : {}) }
}

// Satu klik: jejak ukuran ideal dengan ujung bawah di `at`. Dicoba 4 arah (yang menuju tengah denah dulu) dan bentuk yang lebih
// ramping bila U tidak muat (Otomatis). null = tidak ada yang muat di semua lantai yang dilalui.
export function idealStairAt(bd: Shaped | undefined, levels: number[], at: Pt, rise: number, pref: StairPref = 'auto', ramp = false): { pts: Pt[]; axis?: true; dir: StairDir } | null {
  const c = bd ? center(bd.outline) : at, m = mPerDeg(at[1])
  const toC: Pt = [(c[0] - at[0]) * m.x, (c[1] - at[1]) * m.y]
  const dirs = (Object.keys(DIRS) as StairDir[]).sort((a, b) => (DIRS[b][0] * toC[0] + DIRS[b][1] * toC[1]) - (DIRS[a][0] * toC[0] + DIRS[a][1] * toC[1]))
  const shapes: StairPref[] = pref === 'auto' ? ['u', 'landing', 'straight'] : [pref]
  for (const s of shapes) {
    const f = idealFootprint(rise, s, ramp)
    for (const side of [0, f.widthM / 2, -f.widthM / 2]) for (const d of dirs) {
      const box = stairBox(at, DIRS[d], f.lenM, f.widthM, side)
      if (fitsAll(bd, levels, box.pts)) return { ...box, dir: d }
    }
  }
  return null
}

// Ukuran jejak terkecil (tidak pernah mengecil) supaya tangga nyaman (fit 'ok')
export function comfortSize(lenM: number, widthM: number, rise: number, pref: StairPref = 'auto', ramp = false): { lenM: number; widthM: number } {
  let L = lenM, W = widthM
  for (let i = 0; i < 12; i++) {
    const l = stairLayout(L, W, rise, pref, ramp)
    // nyaman = fit 'ok', atau injakan dan lajur sudah lega (tangga lurus > 16 tanjakan tetap 'compact' karena tanpa bordes; memperpanjang tidak menolong)
    if (l.fit === 'ok' || (!ramp && l.tread >= STAIR.G_OK - 1e-9 && l.laneM >= STAIR.LANE_MIN - 1e-9)) break
    const nL = Math.max(L, l.need.lenM), nW = Math.max(W, l.need.widthM)
    if (nL - L < 1e-3 && nW - W < 1e-3) L *= 1.08 // need sudah terpenuhi tetapi bordes lebih dalam: tambah sedikit
    else { L = nL; W = nW }
  }
  return { lenM: L, widthM: W }
}

const near = (a: Pt, b: Pt) => Math.abs(a[0] - b[0]) < 1e-12 && Math.abs(a[1] - b[1]) < 1e-12
// Urutan titik supaya stairRails(ring, axis, rev) memberi rel [l0→l1] dan [r0→r1] (sifat axis/rev tangga tidak perlu diubah)
function ringFor(l0: Pt, l1: Pt, r1: Pt, r0: Pt, o: Orient): Pt[] {
  const base = [l0, l1, r1, r0], cands: Pt[][] = []
  for (let k = 0; k < 4; k++) { const c = [...base.slice(k), ...base.slice(0, k)]; cands.push(c, [...c].reverse()) }
  return cands.find((c) => { const [[a0, a1], [b0, b1]] = stairRails(c, o.axis, o.rev); return near(a0, l0) && near(a1, l1) && near(b0, r0) && near(b1, r1) }) ?? base
}

// Perbesar jejak ke `target` (m) dengan satu titik jangkar tetap: ta = 0 ujung bawah / 1 ujung atas; was = jangkar melintang yang dicoba
// berurutan (0 rel kiri, 0,5 tengah, 1 rel kanan), jadi tangga yang menempel tembok melebar ke sisi lain.
// Kalau ukuran penuh tidak muat (fits), dicoba lebih kecil bertahap. null = tidak ada yang lebih besar dan muat.
export function growStair(ring: Pt[], o: Orient, target: { lenM: number; widthM: number }, fits: (pts: Pt[]) => boolean, ta = 0, was: number[] = [0.5, 0, 1]): Pt[] | null {
  const [[l0, l1], [r0]] = stairRails(ring, o.axis, o.rev)
  const m = mPerDeg(l0[1]), M = (p: Pt): Pt => [(p[0] - l0[0]) * m.x, (p[1] - l0[1]) * m.y]
  const a = M(l1), b = M(r0), L = Math.hypot(...a), W = Math.hypot(...b)
  if (!(L > 0) || !(W > 0)) return null
  const u: Pt = [a[0] / L, a[1] / L], v: Pt = [b[0] / W, b[1] / W]
  const tL = Math.max(L, target.lenM), tW = Math.max(W, target.widthM)
  if (tL - L < 0.01 && tW - W < 0.01) return null
  for (let f = 1; f > 0.05; f -= 0.1) for (const wa of was) {
    const nL = L + (tL - L) * f, nW = W + (tW - W) * f
    const P = (t: number, s: number): Pt => { const x = ta * L + (t - ta) * nL, y = wa * W + (s - wa) * nW; return [l0[0] + (u[0] * x + v[0] * y) / m.x, l0[1] + (u[1] * x + v[1] * y) / m.y] }
    const pts = ringFor(P(0, 0), P(1, 0), P(1, 1), P(0, 1), o)
    if (fits(pts)) return pts
  }
  return null
}

// Ukuran jejak sekarang sepanjang/melintang arah lari (sama dengan stairGeo)
export function stairDims(ring: Pt[], o: Orient): { lenM: number; widthM: number } {
  const [[l0, l1], [r0]] = stairRails(ring, o.axis, o.rev), m = mPerDeg(l0[1])
  const len = (p: Pt, q: Pt) => Math.hypot((q[0] - p[0]) * m.x, (q[1] - p[1]) * m.y)
  return { lenM: len(l0, l1), widthM: len(l0, r0) }
}

// Kotak yang digambar pengguna terlalu kecil (fit 'tight') → perbesar sejauh muat, titik `anchor` (klik pertama) tetap
export function comfortBox(bd: Shaped | undefined, levels: number[], pts: Pt[], o: Orient, rise: number, pref: StairPref, ramp: boolean, anchor: Pt): Pt[] {
  const d = stairDims(pts, o)
  if (stairLayout(d.lenM, d.widthM, rise, pref, ramp).fit !== 'tight') return pts
  const [[l0, l1], [r0, r1]] = stairRails(pts, o.axis, o.rev)
  const m = mPerDeg(anchor[1]), dist = (p: Pt) => Math.hypot((p[0] - anchor[0]) * m.x, (p[1] - anchor[1]) * m.y)
  const corners: [Pt, number, number][] = [[l0, 0, 0], [l1, 1, 0], [r0, 0, 1], [r1, 1, 1]]
  const [, ta, wa] = corners.reduce((best, c) => (dist(c[0]) < dist(best[0]) ? c : best))
  return growStair(pts, o, comfortSize(d.lenM, d.widthM, rise, pref, ramp), (q) => fitsAll(bd, levels, q), ta, wa === 0.5 ? [0.5, 0, 1] : [wa]) ?? pts
}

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
      properties: { id: newId() + i, building: bid, level: l, kind: 'stair', stair: sid, name, ...(it.shape && it.shape !== 'auto' ? { shape: it.shape } : {}), ...(it.ramp ? { ramp: true } : {}), ...(it.axis ? { axis: true } : {}), ...(it.rev ? { rev: true } : {}) },
      geometry: poly(it.pts),
    }))
    edit((d) => ({ ...d, rooms: { ...d.rooms, features: [...d.rooms.features, ...out] } }))
    return out[levels.indexOf(level)].properties.id
  },

  // Ubah rentang lantai: salinan dibuat untuk lantai baru, salinan di luar rentang dihapus (beserta pintunya). Nama bawaan ikut.
  // Mengembalikan false bila ditolak (terkunci, rentang kosong, atau jejak tidak muat di bentuk lantai) tanpa mutasi sebagian.
  setStairRange: (sid: string, lo: number, hi: number): boolean => {
    const d0 = get().data
    const segs = d0 && stairIndex(d0.rooms.features).get(sid)
    if (!d0 || !segs?.length || segs.some((f) => f.properties.locked)) return false // tangga terkunci: salinan tidak boleh dihapus/diganti nama
    const bid = segs[0].properties.building
    const levels = span(d0, bid, lo, hi)
    const keep = segs.filter((f) => levels.includes(f.properties.level))
    const base = keep[0] ?? segs[0]
    if (!levels.length) return false
    const bd = d0.buildings.find((b) => b.id === bid) as { outline: Pt[]; holes?: Pt[][]; floors: { level: number; outline?: Pt[] }[] } | undefined
    const ring = open(base.geometry.coordinates[0])
    if (bd && !levels.every((l) => fitsBuilding(ring, floorShape(bd, l)))) return false // salinan baru harus muat di bentuk lantainya
    let ok = false
    edit((d) => {
      const curSegs = stairIndex(d.rooms.features).get(sid)
      if (!curSegs?.length || curSegs.some((f) => f.properties.locked)) return d
      const curLevels = span(d, bid, lo, hi)
      if (!curLevels.length) return d
      const curKeep = curSegs.filter((f) => curLevels.includes(f.properties.level))
      const curBase = curKeep[0] ?? curSegs[0]
      const curBd = d.buildings.find((b) => b.id === bid) as { outline: Pt[]; holes?: Pt[][]; floors: { level: number; outline?: Pt[] }[] } | undefined
      const curRing = open(curBase.geometry.coordinates[0])
      if (curBd && !curLevels.every((l) => fitsBuilding(curRing, floorShape(curBd, l)))) return d
      const name = autoName(curBase.properties.name) ? stairName(fnameOf(d, bid), curLevels) : curBase.properties.name
      const add: Room[] = curLevels.filter((l) => !curKeep.some((f) => f.properties.level === l)).map((l, i) => ({ ...curBase, properties: { ...curBase.properties, id: newId() + i, level: l, name } }))
      const gone = new Set(curSegs.filter((f) => !curKeep.includes(f)).map((f) => f.properties.id))
      const renamed = curKeep.some((f) => f.properties.name !== name)
      ok = true
      if (!gone.size && !add.length && !renamed) return d
      const nextRooms = [...d.rooms.features.filter((f) => !gone.has(f.properties.id)).map((f) => (f.properties.stair === sid && f.properties.name !== name ? { ...f, properties: { ...f.properties, name } } : f)), ...add]
      const affected = new Set([...curLevels, ...curSegs.map((f) => f.properties.level)].map((l) => `${bid}:${l}`))
      return {
        ...d,
        rooms: { ...d.rooms, features: nextRooms },
        doors: { ...d.doors, features: d.doors.features.filter((f) => !gone.has(f.properties.room)) },
        devices: syncDeviceRooms(d.devices, nextRooms, affected),
      }
    })
    return ok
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
