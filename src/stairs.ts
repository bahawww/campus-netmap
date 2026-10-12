import { open, stairRun } from './geo'
import { riseBetween } from './links'
import type { Building, Rooms, RoomProps } from './types'

// Model tangga: satu tangga = semua ruangan 'stair' dengan `stair` (id tangga) yang sama, diurutkan `seq` = jalur jalan dari bawah ke atas.
// Segmen = lajur (anak tangga / landai) atau bordes (flat). Lajur yang sama digambar di dua lantai = dua segmen berurutan di lantai berbeda.
// Lantai tujuan TIDAK disimpan: diturunkan dari urutan (lihat stairDest), jadi tidak bisa tidak cocok.

type Room = Rooms['features'][number]

export const newStairId = () => `s-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`

// Segmen satu tangga, urut bawah → atas
export function stairSegs(rooms: Room[], stair: string | undefined): Room[] {
  if (!stair) return []
  return rooms.filter((f) => f.properties.kind === 'stair' && f.properties.stair === stair).sort((a, b) => (a.properties.seq ?? 0) - (b.properties.seq ?? 0) || a.properties.id.localeCompare(b.properties.id))
}

// Semua tangga sekaligus: id tangga → segmen urut
export function stairIndex(rooms: Room[]): Map<string, Room[]> {
  const m = new Map<string, Room[]>()
  for (const f of rooms) if (f.properties.kind === 'stair' && f.properties.stair) m.set(f.properties.stair, [...(m.get(f.properties.stair) ?? []), f])
  m.forEach((l) => l.sort((a, b) => (a.properties.seq ?? 0) - (b.properties.seq ?? 0) || a.properties.id.localeCompare(b.properties.id)))
  return m
}

// Lantai tujuan sebuah lajur. Lajur yang tepat sesudah perpindahan lantai = lajur datang (tujuan = lantai lajur sebelumnya);
// selain itu lajur pergi (tujuan = lantai lajur berikutnya yang berbeda). Bordes dilewati. undefined = tangga belum punya lantai lain.
export function stairDest(segs: Room[], id: string): number | undefined {
  const flights = segs.filter((f) => !f.properties.flat)
  const i = flights.findIndex((f) => f.properties.id === id)
  if (i < 0) return undefined
  const lv = flights[i].properties.level
  if (i > 0 && flights[i - 1].properties.level !== lv) return flights[i - 1].properties.level
  return flights.slice(i + 1).find((f) => f.properties.level !== lv)?.properties.level
}

export interface StairInfo { segs: Room[]; dest?: number; viaLanding: boolean; levels: number[] }
// Ringkasan per ruangan tangga: segmen tangganya, tujuan, apakah lajur ini bersebelahan dengan bordes, dan lantai-lantai yang dilewati
export function stairInfo(rooms: Room[]): Map<string, StairInfo> {
  const out = new Map<string, StairInfo>()
  stairIndex(rooms).forEach((segs) => {
    const levels = [...new Set(segs.map((f) => f.properties.level))].sort((a, b) => a - b)
    segs.forEach((f, i) => out.set(f.properties.id, { segs, dest: stairDest(segs, f.properties.id), viaLanding: !f.properties.flat && !!(segs[i - 1]?.properties.flat || segs[i + 1]?.properties.flat), levels }))
  })
  return out
}

// Lantai lain tempat bordes ini perlu tampil pudar: lantai lajur di sebelahnya dan tujuan lajur itu
export function landingLevels(segs: Room[], id: string): number[] {
  const i = segs.findIndex((f) => f.properties.id === id)
  const lv = new Set<number>()
  for (const n of [segs[i - 1], segs[i + 1]]) if (n && !n.properties.flat) { lv.add(n.properties.level); const t = stairDest(segs, n.properties.id); if (t !== undefined) lv.add(t) }
  lv.delete(segs[i]?.properties.level)
  return [...lv]
}

// Nama bawaan lajur: "Tangga ke <lantai tujuan>". Nama buatan pengguna tidak diganti.
export const autoName = (n: string) => !n || /^Tangga( ke |$)/.test(n)

// Gabung tangga `b` ke tangga `a` → urutan baru (segmen kedua tangga) atau alasan penolakan
export function joinOrder(rooms: Room[], a: string, b: string): Room[] | string {
  const A = stairSegs(rooms, a), B = stairSegs(rooms, b)
  if (!A.length || !B.length || a === b) return 'Pilih tangga lain'
  if (A[0].properties.building !== B[0].properties.building) return 'Tangga harus di gedung yang sama'
  const onlyLanding = (s: Room[]) => s.every((f) => f.properties.flat)
  if (onlyLanding(A) && onlyLanding(B)) return 'Bordes tidak bisa dihubungkan ke bordes'
  if (onlyLanding(A) || onlyLanding(B)) {
    const [T, L] = onlyLanding(B) ? [A, B] : [B, A]
    const lv = L[0].properties.level
    // sisipkan di perpindahan lantai (dua lajur berurutan beda lantai) yang menyentuh lantai bordes
    for (let k = 1; k < T.length; k++) {
      const p = T[k - 1].properties, n = T[k].properties
      if (!p.flat && !n.flat && p.level !== n.level && (p.level === lv || n.level === lv)) return [...T.slice(0, k), ...L, ...T.slice(k)]
    }
    const f = T.filter((x) => !x.properties.flat)
    if (f.length === 1 && f[0].properties.level === lv) return [...T, ...L] // lajur tunggal: bordes di ujung atasnya
    return 'Bordes harus di lantai lajur yang berpindah lantai, dan belum ada bordes di sana'
  }
  const lv = (s: Room[]) => s.filter((f) => !f.properties.flat).map((f) => f.properties.level)
  const [lo, hi] = Math.min(...lv(A)) <= Math.min(...lv(B)) ? [A, B] : [B, A]
  if (Math.max(...lv(lo)) > Math.min(...lv(hi))) return 'Lantai kedua tangga saling tumpang; tangga atas harus mulai di atas tangga bawah'
  return [...lo, ...hi]
}

// Spesifikasi teknis satu lajur: tinggi naik dibagi dua kalau lewat bordes. Aturan nyaman: optrede ≤ 18 cm, antrede ≥ 25 cm, 2R+G 57–66 cm.
export interface StairSpec { rise: number; run: number; risers: number; riser: number; tread: number; warn: string }
export function stairSpec(p: Pick<RoomProps, 'flat' | 'ramp' | 'axis' | 'rev' | 'level' | 'building'>, ring: number[][], dest: number | undefined, viaLanding: boolean): StairSpec | null {
  if (p.flat || dest === undefined) return null
  const rise = riseBetween(p.building, dest, p.level) / (viaLanding ? 2 : 1)
  const run = stairRun(open(ring as [number, number][]), p.axis, p.rev).lenM
  if (p.ramp) {
    const slope = rise / run
    return { rise, run, risers: 0, riser: 0, tread: 0, warn: slope > 1 / 12 ? `Landai ${(slope * 100).toFixed(0)}% (maks. 8%, butuh ${(rise * 12).toFixed(1)} m)` : '' }
  }
  const risers = Math.max(2, Math.ceil(rise / 0.175)), riser = rise / risers, tread = run / (risers - 1)
  const warn = riser > 0.18 ? 'Optrede > 18 cm' : tread < 0.25 ? `Terlalu curam: antrede ${(tread * 100).toFixed(0)} cm (butuh lajur ≥ ${(0.25 * (risers - 1)).toFixed(1)} m)` : 2 * riser + tread > 0.66 ? 'Antrede terlalu lebar (2R+G > 66 cm)' : ''
  return { rise, run, risers, riser, tread, warn }
}

// ---- Migrasi format lama: `links` (tautan logis) + `toLevel` (lantai tujuan) → `stair` + `seq`.
// Deterministik (id tangga & urutan hanya bergantung pada data), jadi dua klien yang memigrasi bersamaan menulis hasil yang sama persis.
interface Legacy { links?: string[]; toLevel?: number }
export const needsStairMigration = (rooms: Room[]) => rooms.some((f) => f.properties.kind === 'stair' ? !f.properties.stair : !!(f.properties as Legacy).links || (f.properties as Legacy).toLevel !== undefined)

export function migrateStairs(rooms: Room[], buildings: Building[]): Room[] {
  const strip = (f: Room, extra: Partial<RoomProps>): Room => { const { links: _l, toLevel: _t, ...p } = f.properties as RoomProps & Legacy; return { ...f, properties: { ...p, ...extra } } }
  const old = rooms.filter((f) => f.properties.kind === 'stair' && !f.properties.stair)
  const byId = new Map(old.map((f) => [f.properties.id, f]))
  const L = (f: Room) => f.properties as RoomProps & Legacy
  const adj = new Map(old.map((f) => [f.properties.id, [...new Set((L(f).links ?? []).filter((x) => byId.has(x) && x !== f.properties.id))]]))
  adj.forEach((ns, id) => ns.forEach((n) => { if (!adj.get(n)!.includes(id)) adj.get(n)!.push(id) })) // tautan satu arah dianggap dua arah
  const floorName = (bid: string, l: number) => buildings.find((b) => b.id === bid)?.floors.find((x) => x.level === l)?.name ?? String(l + 1)
  // kunci urutan: lantai terendah yang disentuh, lalu lantainya sendiri, lalu id
  const key = (f: Room) => [Math.min(f.properties.level, L(f).toLevel ?? f.properties.level), f.properties.level, f.properties.id] as const
  const cmp = (a: Room, b: Room) => { const x = key(a), y = key(b); return x[0] - y[0] || x[1] - y[1] || x[2].localeCompare(y[2]) }
  const done = new Map<string, Room>(), extra: Room[] = [], seen = new Set<string>()
  for (const start of [...old].sort(cmp)) {
    if (seen.has(start.properties.id)) continue
    const comp: Room[] = [], stack = [start.properties.id]
    seen.add(start.properties.id)
    while (stack.length) { const id = stack.pop()!; comp.push(byId.get(id)!); for (const n of adj.get(id)!) if (!seen.has(n)) { seen.add(n); stack.push(n) } }
    // rantai lurus: telusuri dari ujung terendah; bercabang/melingkar: urutkan menurut lantai
    let order: Room[]
    const ends = comp.filter((f) => adj.get(f.properties.id)!.length <= 1).sort(cmp)
    const isPath = comp.length === 1 || (ends.length === 2 && comp.every((f) => adj.get(f.properties.id)!.length <= 2))
    if (isPath) {
      order = [ends[0]]
      while (order.length < comp.length) { const last = order[order.length - 1].properties.id, prev = order[order.length - 2]?.properties.id; order.push(byId.get(adj.get(last)!.find((x) => x !== prev)!)!) }
    } else order = [...comp].sort(cmp)
    const sid = 's-' + [...comp].map((f) => f.properties.id).sort()[0]
    // lajur tunggal yang dulu tampil sebagai "bayangan" di lantai tujuan: kini jadi segmen nyata di sana
    const lone = order.length === 1 && !order[0].properties.flat && L(order[0]).toLevel !== undefined ? order[0] : null
    if (lone) {
      const p = lone.properties, to = L(lone).toLevel!
      const twin = strip(lone, { id: `${p.id}-t`, level: to, locked: undefined, name: autoName(p.name) ? `Tangga ke ${floorName(p.building, p.level)}` : p.name, stair: sid })
      order = to > p.level ? [lone, twin] : [twin, lone]
      if (rooms.some((f) => f.properties.id === twin.properties.id)) order = [lone] // sudah pernah dibuat (jangan gandakan)
      else extra.push(twin)
    }
    order.forEach((f, i) => { if (byId.has(f.properties.id)) done.set(f.properties.id, strip(f, { stair: sid, seq: i })); else extra[extra.length - 1] = { ...f, properties: { ...f.properties, seq: i } } })
  }
  return [...rooms.map((f) => done.get(f.properties.id) ?? ((L(f).links || L(f).toLevel !== undefined) ? strip(f, {}) : f)), ...extra]
}
