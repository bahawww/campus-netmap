import { bbox, center, mPerDeg, open, orientStair, rectRing, stairRails, stairRun, type Pt } from './geo'
import { floorH, riseBetween } from './links'
import { stairPlan2d } from './stairPlan2d'
import { stairLayout, stairNote, type Flight, type Landing, type StairLayout, type StairPref } from '../server/stairCalc.ts'
import { assembleStairs, type StairFootprint } from '../server/stairMerge.ts'
import type { Building, Rooms, RoomProps, StairShape } from './types'
import { uid } from './uid'

// Model tangga: satu tangga = satu jejak (kotak) + rentang lantai + bentuk.
// Tiap lantai yang dilalui menyimpan satu salinan (ruangan 'stair' dengan `stair` id sama, jejak & sifat sama), jadi pintu,
// pemeriksaan, dan filter lantai tetap per lantai. Ubah satu salinan = semua ikut (syncStairs, dipanggil di setiap edit).
// Bordes bukan objek sendiri: digambar dari bentuk (landing = bordes di tengah, u = dua lajur + bordes di ujung).

type Room = Rooms['features'][number]

export const newStairId = () => uid('s')

// Semua tangga: id tangga → salinan urut lantai
export function stairIndex(rooms: Room[]): Map<string, Room[]> {
  const m = new Map<string, Room[]>()
  for (const f of rooms) if (f.properties.kind === 'stair' && f.properties.stair) m.set(f.properties.stair, [...(m.get(f.properties.stair) ?? []), f])
  m.forEach((l) => l.sort((a, b) => a.properties.level - b.properties.level || a.properties.id.localeCompare(b.properties.id)))
  return m
}

// Per salinan: semua salinan tangganya, lantai yang dilalui, lantai terdekat di bawah/atas (undefined = ujung tangga).
// fp = jejak semu bila lajur ini dirakit dengan bordes yang digambar terpisah (server/stairMerge.ts);
// absorbed = potongan bordes yang sudah menjadi bagian tangga lain (tidak digambar sendiri di 2D/3D).
export interface StairInfo { segs: Room[]; levels: number[]; below?: number; above?: number; fp?: StairFootprint; absorbed?: string }
export function stairInfo(rooms: Room[]): Map<string, StairInfo> {
  const out = new Map<string, StairInfo>()
  const idx = stairIndex(rooms)
  const asm = assembleStairs([...idx.values()].flat().map((f) => ({ ...f.properties, stair: f.properties.stair!, ring: open(f.geometry.coordinates[0] as Pt[]) })), (bid, a, b) => riseBetween(bid, a, b))
  idx.forEach((segs, sid) => {
    const levels = [...new Set(segs.map((f) => f.properties.level))]
    const fp = asm.fp.get(sid)
    for (const f of segs) {
      const l = f.properties.level, absorbed = asm.absorbed.get(f.properties.id)
      out.set(f.properties.id, { segs, levels, below: asm.below.get(f.properties.id) ?? levels.filter((x) => x < l).pop(), above: levels.find((x) => x > l), ...(fp ? { fp } : {}), ...(absorbed ? { absorbed } : {}) })
    }
  })
  return out
}
// Jejak, sifat arah, dan celah tengah yang dipakai untuk menggambar salinan ini (jejak semu bila dirakit, selain itu jejaknya sendiri)
export function stairFootprint<P extends Pick<RoomProps, 'axis' | 'rev' | 'shape' | 'ramp'>>(f: { geometry: { coordinates: number[][][] }; properties: P }, it: StairInfo | undefined): { ring: Pt[]; p: P; well?: number } {
  return it?.fp
    ? { ring: it.fp.ring, p: { ...f.properties, axis: it.fp.axis, rev: undefined, ...(it.fp.shape ? { shape: it.fp.shape, ramp: undefined } : {}) }, well: it.fp.well }
    : { ring: open(f.geometry.coordinates[0] as Pt[]), p: f.properties }
}

// Sifat yang sama di semua salinan satu tangga
const SHARED = ['shape', 'ramp', 'axis', 'rev', 'name', 'locked', 'color'] as const
const sameShared = (a: Room, b: Room) => a.geometry === b.geometry && SHARED.every((k) => a.properties[k] === b.properties[k])
// Salinan yang berubah di edit ini (prev → next) menular ke salinan lain tangganya: jejak + sifat bersama
export function syncStairs(prev: Room[], next: Room[]): Room[] {
  const before = new Map(prev.map((f) => [f.properties.id, f]))
  const src = new Map<string, Room>()
  for (const f of next) {
    const sid = f.properties.stair, old = before.get(f.properties.id)
    if (f.properties.kind === 'stair' && sid && !src.has(sid) && old !== f && (!old || !sameShared(old, f))) src.set(sid, f)
  }
  if (!src.size) return next
  return next.map((f) => {
    const s = f.properties.stair ? src.get(f.properties.stair) : undefined
    if (!s || s === f || f.properties.kind !== 'stair' || sameShared(s, f)) return f
    return { ...f, geometry: s.geometry, properties: { ...f.properties, ...Object.fromEntries(SHARED.map((k) => [k, s.properties[k]])) } }
  })
}

// Nama bawaan: "Tangga <bawah> – <atas>". Nama buatan pengguna tidak diganti.
export const autoName = (n: string) => !n || /^Tangga( ke .+| .+ – .+)?$/.test(n)
export const stairName = (fname: (l: number) => string, levels: number[]) => (levels.length > 1 ? `Tangga ${fname(levels[0])} – ${fname(levels[levels.length - 1])}` : 'Tangga')

// ---- Tangga pintar (rumus di server/stairCalc.ts, sama dengan server/MCP) ----
// Bentuk tersimpan = pilihan pengguna; kosong = Otomatis (bentuk dipilih dari ukuran jejak dan tinggi lantai).
// Jumlah anak tangga, tanjakan, injakan, dan bordes selalu dihitung, tidak pernah diisi manual.
const lerp = (a: Pt, b: Pt, f: number): Pt => [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]
export const prefOf = (p: Pick<RoomProps, 'shape'>): StairPref => p.shape ?? 'auto'
// Tinggi satu lantai tangga dari salinan ini: ke lantai atas; lantai teratas: dari lantai bawah; satu lantai saja: tinggi lantainya
export function stairRise(p: Pick<RoomProps, 'building' | 'level'>, it: StairInfo | undefined): number {
  const to = it?.above ?? it?.below
  return to === undefined ? floorH(p.building, p.level) : riseBetween(p.building, to, p.level)
}
export interface StairBox { pts: Pt[] } // 4 titik: [awal·w0, akhir·w0, akhir·w1, awal·w1] (sisi pertama searah jalan naik)
export interface StairGeo {
  layout: StairLayout
  P: (t: number, w: number) => Pt // titik pada jejak: t sepanjang lari (0 = ujung bawah), w melintang (0..1)
  flights: (StairBox & { f: Flight })[]
  landings: (StairBox & { l: Landing })[]
}
// Tata letak tangga untuk jejak `ring` (kotak 4 titik; poligon lain = kotak terorientasinya)
export function stairGeo(ring: Pt[], p: Pick<RoomProps, 'shape' | 'ramp' | 'axis' | 'rev'>, rise: number, well?: number): StairGeo {
  const [[l0, l1], [r0, r1]] = stairRails(ring, p.axis, p.rev)
  const m = mPerDeg(l0[1])
  const len = (a: Pt, b: Pt) => Math.hypot((b[0] - a[0]) * m.x, (b[1] - a[1]) * m.y)
  const P = (t: number, w: number) => lerp(lerp(l0, l1, t), lerp(r0, r1, t), w)
  const layout = stairLayout(len(l0, l1), len(l0, r0), rise, prefOf(p), !!p.ramp, well)
  return {
    layout, P,
    flights: layout.flights.map((f) => ({ f, pts: [P(f.tA, f.w0), P(f.tB, f.w0), P(f.tB, f.w1), P(f.tA, f.w1)] })),
    landings: layout.landings.map((l) => ({ l, pts: [P(l.t0, l.w0), P(l.t1, l.w0), P(l.t1, l.w1), P(l.t0, l.w1)] })),
  }
}
// axis untuk stairRails/stairSteps supaya rel mengikuti sisi pertama kotak (searah jalan)
export function alongFirst(pts: Pt[]): boolean {
  const m = mPerDeg(pts[0][1]), len = (a: Pt, b: Pt) => Math.hypot((b[0] - a[0]) * m.x, (b[1] - a[1]) * m.y)
  return len(pts[0], pts[1]) < len(pts[1], pts[2])
}
export const stairGeoOf = (f: Pick<Room, 'geometry' | 'properties'>, it: StairInfo | undefined) => { const { ring, p, well } = stairFootprint(f, it); return stairGeo(ring, p, stairRise(f.properties, it), well) }
// Bentuk yang benar-benar dipakai (Otomatis sudah dipilihkan)
export const shapeOf = (p: Pick<RoomProps, 'shape' | 'ramp' | 'axis' | 'rev' | 'building' | 'level'>, ring?: number[][], it?: StairInfo): StairShape =>
  it?.fp?.shape ?? p.shape ?? (ring ? (({ ring: r, p: q, well }) => stairGeo(r, q, stairRise(p, it), well))(stairFootprint({ geometry: { coordinates: [ring] }, properties: p }, it)).layout.shape : 'straight')
export const SHAPES: [StairPref, string][] = [['auto', 'Otomatis'], ['straight', 'Lurus'], ['landing', 'Bordes tengah'], ['u', 'U']]

// Kompatibel dengan pemanggil lama: bagian isi jejak (lajur + bordes). Sisi pertama tiap bagian searah jalan naik.
export interface StairPart { pts: Pt[]; axis?: boolean; flat?: boolean }
export function stairParts(ring: Pt[], p: Pick<RoomProps, 'shape' | 'ramp' | 'axis' | 'rev'>, rise = 3.5): StairPart[] {
  const g = stairGeo(ring, p, rise)
  return [...g.flights.map((q) => ({ pts: q.pts, axis: alongFirst(q.pts) })), ...g.landings.map((q) => ({ pts: q.pts, flat: true }))]
}

// Ringkasan satu lantai tangga (panel editor, PDF). warn tidak lagi dipakai di editor: tangga menyesuaikan sendiri.
export interface StairSpec { rise: number; run: number; risers: number; riser: number; tread: number; warn: string; layout: StairLayout }
export function stairSpec(p: Pick<RoomProps, 'shape' | 'ramp' | 'axis' | 'rev' | 'level' | 'building'>, ring: number[][], it: StairInfo | undefined): StairSpec | null {
  const to = it?.above ?? it?.below
  if (to === undefined) return null
  const fp = stairFootprint({ geometry: { coordinates: [ring] }, properties: p }, it)
  const g = stairGeo(fp.ring, fp.p, riseBetween(p.building, to, p.level), fp.well), l = g.layout
  return { rise: l.rise, run: Math.max(...l.flights.map((f) => Math.abs(f.tB - f.tA))) * l.lenM, risers: l.risers, riser: l.riser, tread: l.tread, warn: stairNote(l), layout: l }
}

// Arah dari lantai ini: naik kalau masih ada lantai di atas, turun kalau ini ujung atas
export const stairDir = (it: StairInfo | undefined) => (it?.above !== undefined ? 'up' as const : it?.below !== undefined ? 'down' as const : 'none' as const)
// Garis denah tangga salinan ini yang tampak (garis penuh): injakan, tepi, celah, garis potong, garis jalan + panah (PDF, pemanggil lama).
// Simbol lengkap (termasuk bagian putus-putus di atas bidang potong dan teks NAIK/TURUN): stairPlan2d di src/stairPlan2d.ts.
export function stairLines(f: Room, it: StairInfo | undefined): Pt[][] {
  return stairPlan2d(f, it).lines.filter((l) => l.role !== 'hidden').map((l) => l.coords)
}

// ---- Migrasi v2: rantai segmen (`seq`, bordes `flat` terpisah) → jejak + rentang + bentuk. Deterministik (hanya dari data).
// - Tangga yang isinya bordes saja → koridor biasa bernama sama.
// - Jejak = kotak pembungkus semua segmen. Ada bordes di tengah → landing; bordes di ujung atau lajur bersebelahan → u.
// - Tangga satu gedung yang jejaknya bertumpuk (≥ 50% yang lebih kecil) dan lantainya bersinggungan digabung (tangga dobel, U yang dibuat dua kali).
// - Per lantai disimpan satu salinan; id salinan pertama di lantai itu dipakai (pintu tetap menempel), salinan lebih dipangkas.
interface V1 { seq?: number; flat?: boolean }
const needsV2 = (rooms: Room[]) => rooms.some((f) => f.properties.kind === 'stair' && ((f.properties as V1).seq !== undefined || (f.properties as V1).flat !== undefined))
const bboxArea = (b: ReturnType<typeof bbox>) => Math.max(0, b.maxX - b.minX) * Math.max(0, b.maxY - b.minY)
const RANK: Record<StairShape, number> = { straight: 0, landing: 1, u: 2 }
// irisan ≥ 50% dari kotak yang lebih kecil
const overlap = (a: ReturnType<typeof bbox>, b: ReturnType<typeof bbox>) =>
  bboxArea({ minX: Math.max(a.minX, b.minX), minY: Math.max(a.minY, b.minY), maxX: Math.min(a.maxX, b.maxX), maxY: Math.min(a.maxY, b.maxY) }) >= 0.5 * Math.min(bboxArea(a), bboxArea(b))

function migrateV2(rooms: Room[], buildings: Building[]): Room[] {
  const P = (f: Room) => f.properties as RoomProps & V1
  const ringOf = (f: Room) => open(f.geometry.coordinates[0])
  const corridors = new Map<string, Room>()
  type S = { sid: string; bid: string; levels: Set<number>; fp: Pt[]; box: ReturnType<typeof bbox>; shape: StairShape; base: Room; members: Room[] }
  const stairs: S[] = []
  for (const [sid, segs] of [...stairIndex(rooms)].sort((a, b) => a[0].localeCompare(b[0]))) {
    const flights = segs.filter((f) => !P(f).flat), flats = segs.filter((f) => P(f).flat)
    if (!flights.length) { for (const f of segs) { const { stair: _s, seq: _q, flat: _f, ramp: _r, axis: _a, rev: _v, ...p } = P(f); corridors.set(f.properties.id, { ...f, properties: { ...p, kind: 'corridor' } }) } continue }
    const low = [...flights].sort((a, b) => a.properties.level - b.properties.level || (P(a).seq ?? 0) - (P(b).seq ?? 0))[0]
    const box = bbox(segs.flatMap(ringOf))
    // lajur bertumpuk (selisih kecil antar lantai) = tangga lurus yang sama; lajur berdampingan = U
    const lb = bbox(ringOf(low)), same = flights.every((f) => overlap(bbox(ringOf(f)), lb))
    let shape: StairShape = 'straight', fp = ringOf(low), orient: { axis?: boolean; rev?: boolean } = { axis: low.properties.axis, rev: low.properties.rev }
    if (!same || flats.length) {
      fp = rectRing([box.minX, box.minY], [box.maxX, box.maxY])
      const c = center(fp), m = mPerDeg(c[1])
      if (flats.length) {
        const lc = center(ringOf(flats[0])), dx = (lc[0] - c[0]) * m.x, dy = (lc[1] - c[1]) * m.y
        const alongX = Math.abs(dx) >= Math.abs(dy), half = (alongX ? (box.maxX - box.minX) * m.x : (box.maxY - box.minY) * m.y) / 2
        const mid = Math.abs(alongX ? dx : dy) < 0.3 * half
        shape = mid ? 'landing' : 'u'
        orient = orientStair(fp, alongX ? 'x' : 'y', mid ? center(ringOf(low)) : [2 * c[0] - lc[0], 2 * c[1] - lc[1]])
      } else {
        shape = 'u'
        orient = orientStair(fp, null, stairRun(ringOf(low), low.properties.axis, low.properties.rev).bottom)
      }
    }
    stairs.push({ sid, bid: low.properties.building, levels: new Set(flights.map((f) => f.properties.level)), fp, box: bbox(fp), shape, base: { ...low, properties: { ...low.properties, axis: orient.axis || undefined, rev: orient.rev || undefined } }, members: segs })
  }
  // gabung yang bertumpuk: urut id, yang lebih awal menyerap yang kemudian
  for (let i = 0; i < stairs.length; i++) for (let j = stairs.length - 1; j > i; j--) {
    const a = stairs[i], b = stairs[j]
    if (a.bid !== b.bid || ![...a.levels].some((l) => b.levels.has(l)) || !overlap(a.box, b.box)) continue
    const win = RANK[b.shape] > RANK[a.shape] || (RANK[b.shape] === RANK[a.shape] && bboxArea(b.box) > bboxArea(a.box)) ? b : a
    stairs[i] = { ...a, levels: new Set([...a.levels, ...b.levels]), fp: win.fp, box: win.box, shape: win.shape, base: win.base, members: [...a.members, ...b.members] }
    stairs.splice(j, 1)
  }
  const fname = (bid: string, l: number) => buildings.find((b) => b.id === bid)?.floors.find((x) => x.level === l)?.name ?? String(l + 1)
  const done = new Map<string, Room>()
  for (const s of stairs) {
    const levels = [...s.levels].sort((a, b) => a - b)
    const bp = P(s.base)
    const name = autoName(bp.name) || /^Tangga( ke |$)/.test(bp.name) ? stairName((l) => fname(s.bid, l), levels) : bp.name
    const locked = s.members.some((f) => f.properties.locked) || undefined
    for (const l of levels) {
      const keep = s.members.filter((f) => f.properties.level === l && !P(f).flat).sort((a, b) => a.properties.id.localeCompare(b.properties.id))[0]
      const { seq: _q, flat: _f, ...rest } = P(keep)
      done.set(keep.properties.id, { ...keep, geometry: { type: 'Polygon', coordinates: [[...s.fp, s.fp[0]]] }, properties: { ...rest, stair: s.sid, name, locked, ramp: bp.ramp, axis: bp.axis, rev: bp.rev, shape: s.shape === 'straight' ? undefined : s.shape } })
    }
  }
  return rooms.flatMap((f) => (f.properties.kind !== 'stair' || !f.properties.stair ? [f] : corridors.has(f.properties.id) ? [corridors.get(f.properties.id)!] : done.has(f.properties.id) ? [done.get(f.properties.id)!] : []))
}

export const needsStairMigration = (rooms: Room[]) => needsLegacy(rooms) || needsV2(rooms)
export const migrateStairs = (rooms: Room[], buildings: Building[]): Room[] => {
  const v1 = needsLegacy(rooms) ? migrateLegacy(rooms, buildings) : rooms
  return needsV2(v1) ? migrateV2(v1, buildings) : v1
}

// ---- Migrasi format lama: `links` (tautan logis) + `toLevel` (lantai tujuan) → `stair` + `seq`.
// Deterministik (id tangga & urutan hanya bergantung pada data), jadi dua klien yang memigrasi bersamaan menulis hasil yang sama persis.
interface Legacy { links?: string[]; toLevel?: number }
const needsLegacy = (rooms: Room[]) => rooms.some((f) => f.properties.kind === 'stair' ? !f.properties.stair : !!(f.properties as Legacy).links || (f.properties as Legacy).toLevel !== undefined)

function migrateLegacy(rooms: Room[], buildings: Building[]): Room[] {
  const strip = (f: Room, extra: Partial<RoomProps & V1>): Room => { const { links: _l, toLevel: _t, ...p } = f.properties as RoomProps & Legacy; return { ...f, properties: { ...p, ...extra } } }
  const old = rooms.filter((f) => f.properties.kind === 'stair' && !f.properties.stair)
  const byId = new Map(old.map((f) => [f.properties.id, f]))
  const L = (f: Room) => f.properties as RoomProps & Legacy & V1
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
    const lone = order.length === 1 && !L(order[0]).flat && L(order[0]).toLevel !== undefined ? order[0] : null
    if (lone) {
      const p = lone.properties, to = L(lone).toLevel!
      const twin = strip(lone, { id: `${p.id}-t`, level: to, locked: undefined, name: !p.name || /^Tangga( ke |$)/.test(p.name) ? `Tangga ke ${floorName(p.building, p.level)}` : p.name, stair: sid })
      order = to > p.level ? [lone, twin] : [twin, lone]
      if (rooms.some((f) => f.properties.id === twin.properties.id)) order = [lone] // sudah pernah dibuat (jangan gandakan)
      else extra.push(twin)
    }
    order.forEach((f, i) => { if (byId.has(f.properties.id)) done.set(f.properties.id, strip(f, { stair: sid, seq: i })); else extra[extra.length - 1] = { ...f, properties: { ...f.properties, seq: i } as RoomProps } })
  }
  return [...rooms.map((f) => done.get(f.properties.id) ?? ((L(f).links || L(f).toLevel !== undefined) ? strip(f, {}) : f)), ...extra]
}
