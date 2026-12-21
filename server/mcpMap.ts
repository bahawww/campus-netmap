import { randomBytes } from 'node:crypto'
import type { Doc } from 'yjs'
import { z } from 'zod'
import { KINDS, type Kind } from './kinds.ts'
import { checkEntity } from './validate.ts'
import { idealFootprint, stairLayout, stairNote, type StairLayout, type StairPref } from './stairCalc.ts'
import { assembleStairs } from './stairMerge.ts'

// Logika peta untuk MCP (server/mcp.ts): baca peta dengan satuan eksplisit, dan rencanakan suntingan tanpa menyentuh dokumen.
// Server tidak bisa meng-import src/geo.ts (impor tanpa ekstensi), jadi rumus geometri di sini disalin dari sana dan harus tetap sama:
// koordinat GeoJSON [bujur, lintang] WGS84, meter lokal = pendekatan equirectangular (110574 m per derajat lintang).

export type Pt = [number, number]
export type Obj = Record<string, unknown>

// ---- Geometri (sama dengan src/geo.ts)
const M_PER_DEG_LAT = 110574
const M_PER_DEG_LNG = 111320
export const mPerDeg = (lat: number) => ({ x: M_PER_DEG_LNG * Math.cos((lat * Math.PI) / 180), y: M_PER_DEG_LAT })
export function pointInRing(p: Pt, ring: Pt[]) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j]
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}
function distToRing(p: Pt, ring: Pt[]) {
  let min = Infinity
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length]
    const dx = b[0] - a[0], dy = b[1] - a[1]
    const t = dx || dy ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy))) : 0
    min = Math.min(min, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy))
  }
  return min
}
// Di dalam ring atau menempel di tepinya (toleransi ~2 cm), sama dengan inRing di src/geo.ts
export const inRing = (p: Pt, ring: Pt[]) => pointInRing(p, ring) || distToRing(p, ring) < 2e-7
// Ring GeoJSON ditutup (titik akhir = titik awal); di sini ring terbuka
export const openRing = (ring: Pt[]) => (ring.length > 1 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1] ? ring.slice(0, -1) : ring)
const closeRing = (pts: Pt[]): Pt[] => [...pts, pts[0]]
function bbox(pts: Pt[]) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  for (const [x, y] of pts) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y) }
  return { minX, minY, maxX, maxY }
}
function areaM2(pts: Pt[]) {
  const m = mPerDeg(pts[0][1])
  let a = 0
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * m.x * q[1] * m.y - q[0] * m.x * p[1] * m.y }
  return Math.abs(a) / 2
}
const distM = (a: Pt, b: Pt) => { const m = mPerDeg((a[1] + b[1]) / 2); return Math.hypot((a[0] - b[0]) * m.x, (a[1] - b[1]) * m.y) }
// Titik di dalam poligon (bisa cekung): tengah bbox bila di dalam, kalau tidak titik grid yang paling jauh dari tepi
function interiorPoint(ring: Pt[]): Pt {
  const b = bbox(ring), c: Pt = [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2]
  if (pointInRing(c, ring) && distToRing(c, ring) > 1e-6) return c
  let best: Pt = c, bestD = -1
  for (let i = 1; i < 20; i++) for (let j = 1; j < 20; j++) {
    const p: Pt = [b.minX + ((b.maxX - b.minX) * i) / 20, b.minY + ((b.maxY - b.minY) * j) / 20]
    if (!pointInRing(p, ring)) continue
    const d = distToRing(p, ring)
    if (d > bestD) { bestD = d; best = p }
  }
  return best
}
// polysOverlap, ringInRing, simpleRing: salinan src/geo.ts (aturan sama dengan editor)
const orient = (a: Pt, b: Pt, c: Pt) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
const segCross = (a: Pt, b: Pt, c: Pt, d: Pt) => orient(a, b, c) * orient(a, b, d) < 0 && orient(c, d, a) * orient(c, d, b) < 0
const EPS_SEG = 1e-12
function segProj(p: Pt, a: Pt, b: Pt) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0
  return { t, d: Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) }
}
const centerOf = (pts: Pt[]): Pt => { const b = bbox(pts); return [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2] }
function inwardPts(r: Pt[]): Pt[] {
  let s = 0
  for (let i = 0; i < r.length; i++) { const p = r[i], q = r[(i + 1) % r.length]; s += p[0] * q[1] - q[0] * p[1] }
  const sign = s > 0 ? 1 : -1, d = 5e-7
  return r.flatMap((p, i) => {
    const q = r[(i + 1) % r.length], dx = q[0] - p[0], dy = q[1] - p[1], len = Math.hypot(dx, dy)
    return len ? [[(p[0] + q[0]) / 2 - (sign * dy * d) / len, (p[1] + q[1]) / 2 + (sign * dx * d) / len] as Pt] : []
  }).filter((p) => pointInRing(p, r))
}
/** Dua poligon saling menimpa (menempel di tepi tidak dihitung) */
export function polysOverlap(a: Pt[], b: Pt[]) {
  const strictIn = (p: Pt, r: Pt[]) => pointInRing(p, r) && distToRing(p, r) > 2e-7
  if (a.some((p) => strictIn(p, b)) || b.some((p) => strictIn(p, a))) return true
  for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) if (segCross(a[i], a[(i + 1) % a.length], b[j], b[(j + 1) % b.length])) return true
  const c = centerOf(a), cb = centerOf(b)
  if ((pointInRing(c, a) && strictIn(c, b)) || (pointInRing(cb, b) && strictIn(cb, a))) return true
  return inwardPts(a).some((p) => strictIn(p, b)) || inwardPts(b).some((p) => strictIn(p, a))
}
/** Cincin inner seluruhnya di dalam outer (menempel tepi boleh), juga untuk outer cekung */
export function ringInRing(inner: Pt[], outer: Pt[]): boolean {
  for (let i = 0; i < inner.length; i++) {
    const p = inner[i], q = inner[(i + 1) % inner.length]
    if (!inRing(p, outer)) return false
    const ts = [0, 1]
    for (let j = 0; j < outer.length; j++) {
      const c = outer[j], d = outer[(j + 1) % outer.length]
      // Silangan karena pembulatan koordinat (ujung sisi ~1 mm di luar tepi, atau sisi yang lewat tepat di titik sudut denah) bukan silangan sungguhan;
      // titik sudut denah di atas sisi dicatat di ts, jadi potongan sisi di kedua sisinya tetap dicek di bawah
      if (segCross(p, q, c, d) && segProj(p, c, d).d > 2e-7 && segProj(q, c, d).d > 2e-7 && segProj(c, p, q).d > 2e-7 && segProj(d, p, q).d > 2e-7) return false
      const s = segProj(c, p, q)
      if (s.t > 0 && s.t < 1 && s.d <= 2e-7) ts.push(s.t)
    }
    ts.sort((a, b) => a - b)
    for (let k = 0; k + 1 < ts.length; k++) {
      if (ts[k + 1] - ts[k] <= EPS_SEG) continue
      const m = (ts[k] + ts[k + 1]) / 2
      if (!inRing([p[0] + (q[0] - p[0]) * m, p[1] + (q[1] - p[1]) * m], outer)) return false
    }
  }
  return true
}
/** Ring sederhana: tanpa sisi bersilang, tanpa titik ganda, tanpa lipat balik */
export function simpleRing(r: Pt[]): boolean {
  const n = r.length
  if (n < 3) return false
  for (let i = 0; i < n; i++) {
    const a = r[i], b = r[(i + 1) % n], c = r[(i + 2) % n]
    if (segProj(c, a, b).d <= EPS_SEG || segProj(a, b, c).d <= EPS_SEG) return false
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue
      const u = r[j], v = r[(j + 1) % n]
      if (segCross(a, b, u, v) || segProj(u, a, b).d <= EPS_SEG || segProj(v, a, b).d <= EPS_SEG || segProj(a, u, v).d <= EPS_SEG || segProj(b, u, v).d <= EPS_SEG) return false
    }
  }
  return true
}

const r8 = (n: number) => Math.round(n * 1e8) / 1e8 // ~1 mm
export const r2 = (n: number) => Math.round(n * 100) / 100
export const ll = (p: Pt): Pt => [r8(p[0]), r8(p[1])]

// ---- Bentuk data (lihat src/types.ts)
export const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
export const props = (v: unknown) => (isObj(v) && isObj(v.properties) ? v.properties : {}) as Obj
export const geom = (v: unknown) => (isObj(v) && isObj(v.geometry) ? v.geometry : {}) as Obj
export const S = (v: unknown) => (v === undefined || v === null ? '' : String(v))
export const norm = (s: unknown) => S(s).trim().toLowerCase()
export type Floor = { level: number; name: string; outline?: Pt[]; height?: number }
export type Building = { id: string; name: string; center: Pt; outline: Pt[]; holes?: Pt[][]; floors: Floor[] }
export const roomRing = (r: unknown) => openRing(((geom(r).coordinates as Pt[][] | undefined)?.[0] ?? []) as Pt[])

// ---- Tangga pintar: rumus satu sumber di server/stairCalc.ts (sama dengan editor, src/stairs.ts stairSpec)
const FLOOR_H = 3.5
const floorHOf = (b: Building, level: number) => { const h = Number(b.floors.find((f) => f.level === level)?.height); return h > 0 ? h : FLOOR_H }
// Sama dengan levelZ() di src/links.ts: lantai ≥ 0 = jumlah tinggi lantai 0..level-1; basement (level < 0) = minus jumlah tinggi level..-1
export const elevationOf = (b: Building, level: number) => {
  let z = 0
  if (level >= 0) for (let l = 0; l < level; l++) z += floorHOf(b, l)
  else for (let l = level; l < 0; l++) z -= floorHOf(b, l)
  return z
}
// Kotak terorientasi untuk poligon selain kotak (sama dengan orientedBox di src/geo.ts)
function orientedBox(ring: Pt[]): Pt[] {
  const m = mPerDeg(ring[0][1]), o = ring[0]
  const M = (p: Pt): Pt => [(p[0] - o[0]) * m.x, (p[1] - o[1]) * m.y]
  let th = 0, best = -1
  ring.forEach((p, i) => { const a = M(p), c = M(ring[(i + 1) % ring.length]), l = Math.hypot(c[0] - a[0], c[1] - a[1]); if (l > best) { best = l; th = Math.atan2(c[1] - a[1], c[0] - a[0]) } })
  const c = Math.cos(th), s = Math.sin(th)
  const uv = ring.map((p) => { const q = M(p); return [q[0] * c + q[1] * s, -q[0] * s + q[1] * c] })
  const [u0, u1, v0, v1] = [Math.min(...uv.map((x) => x[0])), Math.max(...uv.map((x) => x[0])), Math.min(...uv.map((x) => x[1])), Math.max(...uv.map((x) => x[1]))]
  const back = (u: number, v: number): Pt => [o[0] + (u * c - v * s) / m.x, o[1] + (u * s + v * c) / m.y]
  return [back(u0, v0), back(u1, v0), back(u1, v1), back(u0, v1)]
}
// Panjang (arah lari) dan lebar jejak, sama dengan stairRails di src/geo.ts: sisi terpanjang = arah lari kecuali axis
function stairDimsOf(ring: Pt[], axis?: unknown): { lenM: number; widthM: number } {
  const r = ring.length === 4 ? ring : orientedBox(ring)
  const m = mPerDeg(r[0][1]), len = (a: Pt, c: Pt) => Math.hypot((c[0] - a[0]) * m.x, (c[1] - a[1]) * m.y)
  const a = len(r[0], r[1]), c = len(r[1], r[2])
  return (a >= c) !== !!axis ? { lenM: a, widthM: c } : { lenM: c, widthM: a }
}
const fmt = (x: number, d = 0) => x.toFixed(d).replace('.', ',')
const prefOf = (shape: unknown): StairPref => (shape === 'straight' || shape === 'landing' || shape === 'u' ? shape : 'auto')
export function stairLayoutOf(b: Building, ring: Pt[], p: { shape?: unknown; ramp?: unknown; axis?: unknown }, level: number, to: number, well?: number): StairLayout | null {
  if (ring.length < 3) return null
  const d = stairDimsOf(ring, p.axis)
  return stairLayout(d.lenM, d.widthM, Math.abs(elevationOf(b, to) - elevationOf(b, level)), prefOf(p.shape), !!p.ramp, well)
}
// Catatan untuk agen: kosong kecuali jejak benar-benar terlalu kecil (sama dengan stairNote(stairSpec(...).layout) di editor)
export function stairWarning(b: Building, ring: Pt[], p: { shape?: unknown; ramp?: unknown; axis?: unknown; rev?: unknown }, level: number, to: number, well?: number): string {
  const l = stairLayoutOf(b, ring, p, level, to, well)
  return l ? stairNote(l) : ''
}
const roomHoles = (r: unknown) => (((geom(r).coordinates as Pt[][] | undefined) ?? []).slice(1) as Pt[][]).map(openRing)
const inRoom = (p: Pt, r: unknown) => inRing(p, roomRing(r)) && !roomHoles(r).some((h) => pointInRing(p, h))
export const pointOf = (d: unknown) => (geom(d).coordinates as Pt | undefined) ?? [0, 0]

// ---- Sistem koordinat: dikembalikan di setiap jawaban supaya agen tidak menebak satuan
export function frameOf(b: Building) {
  const bb = bbox(openRing(b.outline)), m = mPerDeg((bb.minY + bb.maxY) / 2)
  const origin: Pt = [bb.minX, bb.minY]
  return {
    origin, m,
    toM: (p: Pt): Pt => [r2((p[0] - origin[0]) * m.x), r2((p[1] - origin[1]) * m.y)],
    fromM: (q: Pt): Pt => [origin[0] + q[0] / m.x, origin[1] + q[1] / m.y],
    info: {
      crs: 'EPSG:4326 (WGS84), koordinat GeoJSON',
      order: '[bujur/longitude, lintang/latitude], derajat desimal',
      localM: {
        origin: ll(origin),
        originNote: 'sudut barat daya (kiri bawah) kotak batas denah gedung ini',
        axes: 'x = meter ke timur, y = meter ke utara',
        metersPerDegree: { lng: r2(m.x), lat: M_PER_DEG_LAT },
        note: 'pendekatan lokal (equirectangular), sama dengan editor; galat < 1 cm untuk ukuran gedung',
      },
      units: { length: 'meter', area: 'm²', doorWidth: 'meter', level: 'bilangan bulat 0..n-1 dari bawah (0 = lantai paling bawah), nama lantai di floorName' },
    },
  }
}

// ---- Salinan kerja dokumen: dibaca dari doc, diubah per op, tidak pernah menulis ke doc
export class Work {
  maps: Record<Kind, Map<string, unknown>>
  touched = new Map<string, { kind: Kind; key: string; before: unknown }>()
  constructor(doc: Doc) {
    this.maps = Object.fromEntries(KINDS.map((k) => [k, new Map(doc.getMap(k).entries())])) as Record<Kind, Map<string, unknown>>
  }
  private touch(kind: Kind, key: string) {
    const id = `${kind}/${key}`
    if (!this.touched.has(id)) this.touched.set(id, { kind, key, before: this.maps[kind].get(key) })
  }
  set(kind: Kind, key: string, v: unknown) { this.touch(kind, key); this.maps[kind].set(key, v) }
  del(kind: Kind, key: string) { this.touch(kind, key); this.maps[kind].delete(key) }
  get(kind: Kind, key: string) { return this.maps[kind].get(key) }
  values(kind: Kind) { return [...this.maps[kind].values()] }
  /** Bentuk minimal Y.Doc untuk checkEntity (relation hanya memakai getMap().has/get) */
  asDoc() { return { getMap: (k: string) => this.maps[k as Kind] } as unknown as Doc }
  /** Perubahan bersih: entitas yang akhirnya sama dengan semula dibuang */
  changes() {
    return [...this.touched.values()].map((t) => ({ ...t, after: this.maps[t.kind].get(t.key) }))
      .filter((c) => JSON.stringify(c.before) !== JSON.stringify(c.after))
  }
}

// ---- Resolusi nama → ID. Ambigu = ditolak dengan daftar kandidat (agen memilih ID, bukan menebak).
export interface Candidate { id: string; name: string; building?: string; level?: number; detail?: string }
export class RefError extends Error {
  candidates: Candidate[]
  hint?: string
  constructor(message: string, candidates: Candidate[] = [], hint?: string) { super(message); this.candidates = candidates; this.hint = hint }
}
const pick = <T>(what: string, ref: string, hits: T[], cand: (x: T) => Candidate, near: () => T[]): T => {
  if (hits.length === 1) return hits[0]
  if (hits.length > 1) throw new RefError(`${what} "${ref}" ambigu (${hits.length} cocok). Pakai ID.`, hits.slice(0, 20).map(cand), 'Pilih salah satu ID dari candidates dan ulangi op memakai ID tersebut.')
  throw new RefError(`${what} "${ref}" tidak ditemukan`, near().slice(0, 5).map(cand), 'Periksa daftar candidates atau panggil list_buildings / get_floor / find_devices untuk melihat ID yang valid.')
}

export function resolveBuilding(w: Work, ref: string): Building {
  const all = w.values('buildings') as Building[], n = norm(ref)
  const byId = all.filter((b) => b.id === ref)
  return pick('Gedung', ref, byId.length ? byId : all.filter((b) => norm(b.name) === n), (b) => ({ id: b.id, name: S(b.name).trim() }),
    () => all.filter((b) => norm(b.name).includes(n) || n.includes(norm(b.name))))
}
export function resolveLevel(b: Building, ref: number | string): Floor {
  const f = typeof ref === 'number' ? b.floors.find((x) => x.level === ref) : b.floors.find((x) => norm(x.name) === norm(ref)) ?? (/^\d+$/.test(String(ref).trim()) ? b.floors.find((x) => x.level === Number(ref)) : undefined)
  if (!f) throw new RefError(`Lantai "${ref}" tidak ada di gedung ${S(b.name).trim()}`, b.floors.map((x) => ({ id: String(x.level), name: S(x.name).trim(), detail: 'level' })))
  return f
}
const devCand = (w: Work) => (d: unknown): Candidate => {
  const p = props(d), b = w.get('buildings', S(p.building)) as Building | undefined
  return { id: S(p.id), name: S(p.name), building: b ? S(b.name).trim() : S(p.building), level: Number(p.level), detail: `${S(p.type)} ${S(p.ip)} ruang ${S(p.room)}` }
}
export function resolveDevice(w: Work, ref: string): Obj {
  const all = w.values('devices'), n = norm(ref)
  const byId = all.filter((d) => props(d).id === ref)
  const byName = byId.length ? byId : all.filter((d) => norm(props(d).name) === n)
  const hits = byName.length ? byName : all.filter((d) => S(props(d).ip) === ref.trim())
  return pick('Perangkat', ref, hits, devCand(w), () => all.filter((d) => norm(props(d).name).includes(n))) as Obj
}
const roomCand = (w: Work) => (r: unknown): Candidate => {
  const p = props(r), b = w.get('buildings', S(p.building)) as Building | undefined
  return { id: S(p.id), name: S(p.name).trim(), building: b ? S(b.name).trim() : S(p.building), level: Number(p.level), detail: `${S(p.kind)}${p.code ? ` kode ${S(p.code)}` : ''}` }
}
export function resolveRoom(w: Work, ref: string, bid?: string, level?: number): Obj {
  const all = w.values('rooms').filter((r) => (bid === undefined || props(r).building === bid) && (level === undefined || props(r).level === level))
  const n = norm(ref)
  const byId = all.filter((r) => props(r).id === ref)
  const byCode = byId.length ? byId : all.filter((r) => props(r).code && norm(props(r).code) === n)
  const hits = byCode.length ? byCode : all.filter((r) => norm(props(r).name) === n)
  return pick('Ruangan', ref, hits, roomCand(w), () => all.filter((r) => norm(props(r).name).includes(n) || norm(props(r).code).includes(n))) as Obj
}

// Ruangan yang memuat titik di gedung/lantai itu: ruang diutamakan daripada koridor (seperti roomAt di src/dataUtil.ts)
export function roomsAt(w: Work, bid: string, level: number, p: Pt) {
  const hit = w.values('rooms').filter((r) => props(r).building === bid && props(r).level === level && inRoom(p, r))
  return [...hit.filter((r) => props(r).kind === 'room'), ...hit.filter((r) => props(r).kind !== 'room')]
}

// ---- Skema op (zod): dipakai untuk inputSchema MCP dan validasi
const lngLat = z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]).describe('[bujur, lintang] WGS84, derajat desimal')
const localM = z.tuple([z.number(), z.number()]).describe('[x, y] meter dari origin localM gedung (x ke timur, y ke utara)')
const ref = z.string().min(1).max(200)
const levelRef = z.union([z.number().int(), z.string().min(1).max(100)]).describe('level (bilangan bulat 0..n-1) atau nama lantai')
const at = z.object({
  room: ref.optional().describe('ID, kode, atau nama ruangan. Tanpa titik: perangkat ditaruh di titik dalam ruangan itu'),
  lngLat: lngLat.optional(),
  localM: localM.optional(),
}).describe('Posisi perangkat. Isi room, lngLat, atau localM (boleh room + titik). Titik wajib di dalam poligon ruangan.')
const devType = z.enum(['router', 'switch', 'ap', 'server', 'ups', 'patch'])
const rectM = z.object({
  x: z.number().describe('jarak tepi kiri dari origin localM gedung (m, ke timur)'),
  y: z.number().describe('jarak tepi bawah dari origin localM gedung (m, ke utara)'),
  widthM: z.number().min(0.5).max(1000).describe('lebar arah timur-barat (m)'),
  depthM: z.number().min(0.5).max(1000).describe('panjang arah utara-selatan (m)'),
}).describe('persegi panjang dalam meter lokal gedung (paling mudah untuk ruangan/koridor/tangga, tanpa hitung 4 titik sudut)')
const devFields = {
  ip: z.string().max(100).optional(),
  model: z.string().max(200).optional(),
  mac: z.string().max(40).optional(),
  status: z.enum(['up', 'down']).optional(),
  notes: z.string().max(5000).optional(),
  ports: z.number().int().min(0).max(1000).optional(),
  poeBudgetW: z.number().min(0).max(2000).optional().describe('anggaran daya PoE switch (W)'),
  poeDrawW: z.number().min(0).max(100).optional().describe('konsumsi daya PoE perangkat (W)'),
  txPower: z.number().optional(),
  band: z.enum(['2.4', '5', '6']).optional(),
  channel: z.number().int().min(1).max(233).optional(),
  rack: z.string().max(40).optional(),
  uPos: z.number().int().min(1).max(52).optional(),
  uHeight: z.number().int().min(1).max(10).optional(),
  rackFace: z.enum(['front', 'rear']).optional(),
  vendor: z.string().max(60).optional(),
  librenms: z.string().max(200).optional(),
  poweredBy: z.string().max(80).optional(),
  mgmtVlan: z.number().int().min(1).max(4094).optional(),
  capacityVa: z.number().min(0).max(1_000_000).optional(),
  runtimeMin: z.number().min(0).max(10_080).optional(),
}
const linkFields = {
  portA: z.string().max(40).optional(),
  portB: z.string().max(40).optional(),
  label: z.string().max(200).optional(),
  route: z.enum(['straight', 'orth']).optional().describe('lurus (straight) atau siku otomatis (orth)'),
  speedMbps: z.number().min(1).max(1_000_000).optional(),
  mode: z.enum(['access', 'trunk', 'routed']).optional(),
  vlans: z.array(z.number().int().min(1).max(4094)).max(4094).optional(),
}
export const OpSchema = z.discriminatedUnion('op', [
  z.object({ op: z.literal('add_device'), name: z.string().min(1).max(200), type: devType, building: ref, level: levelRef, at, ...devFields }),
  z.object({ op: z.literal('move_device'), device: ref, at, building: ref.optional(), level: levelRef.optional() }),
  z.object({ op: z.literal('update_device'), device: ref, set: z.object({ type: devType.optional(), ...devFields }).strict() }),
  z.object({ op: z.literal('delete_device'), device: ref, withLinks: z.boolean().optional().describe('true = ikut hapus kabelnya. Tanpa ini perangkat berkabel ditolak') }),
  z.object({ op: z.literal('add_link'), a: ref, b: ref, kind: z.enum(['utp', 'fiber', 'wireless']), ...linkFields }),
  z.object({
    op: z.literal('update_link'),
    link: ref.optional().describe('ID kabel'),
    a: ref.optional().describe('perangkat ujung A (bila tanpa ID kabel)'),
    b: ref.optional().describe('perangkat ujung B (bila tanpa ID kabel)'),
    set: z.object({
      kind: z.enum(['utp', 'fiber', 'wireless']).optional(),
      ...linkFields,
    }).strict(),
  }).describe('ubah jenis kabel, port, label, kecepatan, VLAN, atau rute (straight/orth) pada kabel yang ada'),
  z.object({ op: z.literal('delete_link'), link: ref.optional().describe('ID kabel'), a: ref.optional(), b: ref.optional() }),
  z.object({
    op: z.literal('add_room'), building: ref, level: levelRef, name: z.string().min(1).max(200),
    kind: z.enum(['room', 'corridor', 'stair', 'void']).optional(), code: z.string().max(40).optional(), use: z.string().max(100).optional(),
    wallMat: z.enum(['drywall', 'brick', 'concrete', 'glass']).optional().describe('bahan dinding untuk simulasi redaman WiFi'),
    walls3d: z.boolean().optional().describe('tampilkan dinding ruangan di 3D (bawaan true untuk room/corridor)'),
    polygon: z.array(lngLat).min(3).max(500).optional().describe('ring terbuka [bujur, lintang]'),
    polygonM: z.array(localM).min(3).max(500).optional().describe('ring terbuka dalam meter lokal gedung'),
    rectM: rectM.optional(),
  }).describe('tambah ruangan/koridor/void. Isi salah satu: rectM (paling mudah), polygonM, atau polygon'),
  z.object({ op: z.literal('rename'), kind: z.enum(['device', 'room', 'building']), ref, name: z.string().min(1).max(200), building: ref.optional(), level: levelRef.optional() }),
  z.object({
    op: z.literal('add_building'), name: z.string().min(1).max(200),
    outline: z.array(lngLat).min(3).max(500).optional().describe('denah gedung, ring terbuka [bujur, lintang]'),
    rect: z.object({
      center: lngLat.describe('titik tengah denah [bujur, lintang]'),
      widthM: z.number().min(2).max(1000).describe('lebar arah timur-barat (m) sebelum diputar'),
      depthM: z.number().min(2).max(1000).describe('panjang arah utara-selatan (m) sebelum diputar'),
      rotationDeg: z.number().min(-360).max(360).optional().describe('putaran berlawanan arah jarum jam (derajat), bawaan 0'),
    }).optional().describe('denah persegi panjang; isi outline ATAU rect'),
    floors: z.union([z.number().int().min(1).max(60), z.array(z.string().min(1).max(100)).min(1).max(60)]).describe('jumlah lantai (nama otomatis "Lantai 1"..) atau daftar nama lantai dari bawah'),
    floorHeightM: z.number().min(2).max(20).optional().describe('tinggi lantai ke lantai (m), bawaan editor 3,5'),
    color: z.string().max(32).optional(),
  }),
  z.object({ op: z.literal('add_floor'), building: ref, name: z.string().min(1).max(100).optional().describe('bawaan "Lantai <n>"'), heightM: z.number().min(2).max(20).optional() }).describe('tambah satu lantai di atas lantai teratas'),
  z.object({
    op: z.literal('delete_floor'), building: ref, level: levelRef,
    withContents: z.boolean().optional().describe('true = ikut hapus ruangan, pintu, perangkat, dan kabel di lantai ini. Tanpa ini lantai berisi ditolak'),
  }).describe('hapus satu lantai dari gedung (minimal tersisa 1 lantai); lantai di atasnya otomatis turun level agar tetap kontigu 0..n-1'),
  z.object({
    op: z.literal('add_door'), building: ref, level: levelRef, room: ref.describe('ID, kode, atau nama ruangan tempat pintu dipasang'),
    wall: z.enum(['n', 's', 'e', 'w']).optional().describe('sisi tembok ruangan (utara/selatan/timur/barat). Kosong = pilih sisi terdekat ke koridor atau tengah gedung'),
    offsetFrac: z.number().min(0.1).max(0.9).optional().describe('posisi sepanjang sisi tembok (0,1..0,9), bawaan 0,5 (tengah tembok)'),
    widthM: z.number().min(0.4).max(4).optional().describe('lebar pintu dalam meter, bawaan 0,9'),
    open: z.boolean().optional().describe('tampilkan simbol ayunan pintu terbuka'),
  }).describe('pasang pintu otomatis menempel rapi di sisi tembok ruangan'),
  z.object({ op: z.literal('delete_door'), door: ref.describe('ID pintu (lihat get_floor.doors)') }),
  z.object({
    op: z.literal('add_stair'), building: ref, fromLevel: levelRef, toLevel: levelRef, name: z.string().min(1).max(200).optional(),
    shape: z.enum(['auto', 'straight', 'landing', 'u']).optional().describe('bawaan auto: bentuk, jumlah anak tangga, tanjakan, injakan, dan bordes dihitung sendiri dari jejak dan tinggi lantai. Bentuk lain disimpan tetap'),
    polygon: z.array(lngLat).min(3).max(100).optional().describe('jejak tangga, ring terbuka [bujur, lintang]; jejak yang terlalu kecil diperbesar sendiri bila muat'),
    polygonM: z.array(localM).min(3).max(100).optional().describe('jejak tangga dalam meter lokal gedung'),
    rectM: rectM.optional(),
    atM: localM.optional().describe('alternatif polygon: titik [x, y] meter lokal di tengah ujung bawah tangga; jejak ukuran ideal dibuat sendiri'),
    dir: z.enum(['n', 's', 'e', 'w']).optional().describe('dengan atM: arah naik (utara/selatan/timur/barat); bawaan = arah pertama yang muat, menuju tengah denah dulu'),
  }).describe('tangga: satu salinan ruangan "stair" per lantai dari fromLevel sampai toLevel, jejak sama. Isi rectM, polygonM, polygon, ATAU atM'),
  z.object({
    op: z.literal('move_stair'), stair: ref.describe('ID ruangan salah satu salinan tangga'), building: ref.optional(), level: levelRef.optional(),
    polygon: z.array(lngLat).min(3).max(100).optional().describe('jejak baru, ring terbuka [bujur, lintang]'),
    polygonM: z.array(localM).min(3).max(100).optional().describe('jejak baru dalam meter lokal gedung'),
    rectM: rectM.optional(),
  }).describe('ganti jejak satu tangga di semua lantainya (semua salinan dengan id tangga sama). Nama, bentuk, landai, dan arah tetap. Isi rectM, polygonM, ATAU polygon'),
  z.object({
    op: z.literal('update_room'), room: ref, building: ref.optional(), level: levelRef.optional(),
    set: z.object({
      name: z.string().min(1).max(200).optional(),
      code: z.string().max(40).optional(),
      use: z.string().max(100).optional(),
      capacity: z.number().int().min(0).max(100_000).optional(),
      kind: z.enum(['room', 'corridor']).optional(),
      wallMat: z.enum(['drywall', 'brick', 'concrete', 'glass']).optional(),
      walls3d: z.boolean().optional(),
      polygon: z.array(lngLat).min(3).max(500).optional(),
      polygonM: z.array(localM).min(3).max(500).optional(),
      rectM: rectM.optional(),
    }).strict(),
  }),
  z.object({
    op: z.literal('delete_room'), room: ref, building: ref.optional(), level: levelRef.optional(),
    withDevices: z.boolean().optional().describe('true = ikut hapus perangkat di dalamnya (dan kabelnya). Tanpa ini ruangan berperangkat ditolak'),
  }),
  z.object({
    op: z.literal('delete_building'), building: ref,
    withContents: z.boolean().optional().describe('true = ikut hapus semua ruangan, pintu, perangkat, kabel, pin, dan tampilan gedung ini. Tanpa ini gedung berisi ditolak'),
  }),
])
export type Op = z.infer<typeof OpSchema>
export const MAX_OPS = 200

// ID seperti src/uid.ts: awalan terbaca + waktu + acak (antar-klien tidak bertabrakan)
let seq = 0
const uid = (prefix: string) => `${prefix}-${Date.now().toString(36)}${(seq++ % 46656).toString(36).padStart(3, '0')}${randomBytes(6).toString('base64url').toLowerCase().replace(/[^a-z0-9]/g, '0').slice(0, 8)}`
const PREFIX: Record<string, string> = { router: 'RT', switch: 'SW', ap: 'AP', server: 'SRV', ups: 'UPS', patch: 'PP' }
function deviceId(w: Work, type: string) {
  const pre = PREFIX[type], ids = [...w.maps.devices.keys()]
  let n = 1
  while (ids.some((u) => u === `${pre}-${n}` || u.startsWith(`${pre}-${n}-`))) n++
  return uid(`${pre}-${n}`)
}
// IP otomatis seperti freeIp di src/dataUtil.ts: host bebas pertama 10.0.<lantai+1>.10..
export function freeIp(w: Work, level: number) {
  const used = new Set(w.values('devices').map((d) => S(props(d).ip)))
  if (level + 1 > 255) throw new RefError(`IP otomatis tidak bisa untuk lantai level ${level}. Isi ip sendiri.`)
  for (let h = 10; h <= 254; h++) if (!used.has(`10.0.${level + 1}.${h}`)) return `10.0.${level + 1}.${h}`
  throw new RefError(`Semua IP otomatis 10.0.${level + 1}.10-254 sudah dipakai. Isi ip sendiri.`)
}
// Titik dalam ruangan untuk perangkat tanpa titik eksplisit: tengah ruangan bila kosong,
// kalau sudah ada perangkat, titik grid yang paling jauh dari perangkat lain (ikon tidak menumpuk)
function freeSpot(w: Work, r: unknown): Pt {
  const ring = roomRing(r), c = interiorPoint(ring), rp = props(r)
  const others = w.values('devices').filter((d) => props(d).building === rp.building && props(d).level === rp.level && inRoom(pointOf(d), r)).map(pointOf)
  if (!others.some((o) => distM(o, c) < 0.5)) return c
  const b = bbox(ring), m = mPerDeg(c[1]), margin = Math.min(0.4, Math.min((b.maxX - b.minX) * m.x, (b.maxY - b.minY) * m.y) / 6) / m.y
  let best = c, bestD = -1
  for (let i = 1; i < 12; i++) for (let j = 1; j < 12; j++) {
    const p: Pt = [b.minX + ((b.maxX - b.minX) * i) / 12, b.minY + ((b.maxY - b.minY) * j) / 12]
    if (!inRoom(p, r) || distToRing(p, ring) < margin) continue
    const d = Math.min(...others.map((o) => distM(o, p))) - distM(p, c) * 0.01
    if (d > bestD) { bestD = d; best = p }
  }
  return best
}

// ---- Satu op diterapkan ke salinan kerja. Galat = throw RefError.
function place(w: Work, b: Building, level: number, a: z.infer<typeof at>): { p: Pt; room: string } {
  const f = frameOf(b)
  if (a.lngLat && a.localM) throw new RefError('Isi lngLat atau localM, jangan keduanya')
  let p: Pt | null = a.lngLat ? [a.lngLat[0], a.lngLat[1]] : a.localM ? f.fromM(a.localM) : null
  if (a.room) {
    const r = resolveRoom(w, a.room, b.id, level)
    const rp = props(r)
    if (rp.kind === 'stair' || rp.kind === 'void') throw new RefError(`Ruangan ${S(rp.name)} berjenis ${S(rp.kind)}: perangkat tidak boleh di sana`)
    p ??= freeSpot(w, r)
    if (!inRoom(p, r)) throw new RefError(`Titik ${JSON.stringify(ll(p))} (localM ${JSON.stringify(f.toM(p))}) di luar poligon ruangan ${S(rp.name).trim()}`, [], `Hapus localM/lngLat dan cukup pakai at: { room: "${S(rp.id)}" } agar server menaruh otomatis di titik kosong dalam ruangan.`)
    return { p, room: S(rp.name) }
  }
  if (!p) throw new RefError('Posisi kosong: isi at.room, at.lngLat, atau at.localM', [], 'Cara termudah: isi at: { room: "<nama atau ID ruangan>" }.')
  const hit = roomsAt(w, b.id, level, p).filter((r) => props(r).kind === 'room' || props(r).kind === 'corridor')
  if (!hit.length) {
    const near = w.values('rooms').filter((r) => props(r).building === b.id && props(r).level === level && (props(r).kind === 'room' || props(r).kind === 'corridor'))
      .map((r) => ({ r, d: distM(p, interiorPoint(roomRing(r))) })).sort((x, y) => x.d - y.d).slice(0, 3)
    throw new RefError(`Titik ${JSON.stringify(ll(p))} (localM ${JSON.stringify(f.toM(p))}) tidak berada di dalam ruangan mana pun di lantai ini`, near.map(({ r, d }) => ({ ...roomCand(w)(r), detail: `${Math.round(d * 10) / 10} m dari titik` })), 'Gunakan at: { room: "<ID atau nama ruangan terdekat dari candidates>" } tanpa koordinat untuk penempatan otomatis.')
  }
  return { p, room: S(props(hit[0]).name) }
}
const nameTaken = (w: Work, name: string, exceptId?: string) => w.values('devices').find((d) => norm(props(d).name) === norm(name) && props(d).id !== exceptId)
// ---- Aturan perangkat & kabel yang sama dengan tab Cek di editor (src/checks.ts, src/ports.ts, src/links.ts linkMeta)
export const isIPv4 = (x: string) => /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/.test(x.trim())
const isMac = (x: string) => /^[0-9a-f]{2}([:-][0-9a-f]{2}){5}$/i.test(x.trim())
const portKey = (x: unknown) => S(x).trim().toLowerCase().replace(/\s+/g, ' ')
/** Port terpakai kabel (wireless tidak memakan port; label port sama = satu port; kabel tanpa label = satu port per kabel) */
export function portUse(w: Work, d: unknown) {
  const p = props(d), id = S(p.id), keys = new Set<string>()
  let loose = 0
  for (const l of w.values('links') as Obj[]) {
    if (l.kind === 'wireless' || (l.a !== id && l.b !== id)) continue
    const k = portKey(l.a === id ? l.portA : l.portB)
    if (k) keys.add(k); else loose++
  }
  const total = Number(p.ports) > 0 ? Number(p.ports) : null
  return { used: keys.size + loose, total, over: total !== null && keys.size + loose > total }
}
/** Panjang kabel seperti editor: jalur mendatar + naik/turun (antar lantai: selisih ketinggian; antar gedung: turun ke dasar di kedua ujung) */
export function cableM(w: Work, l: Obj): { flat: number; total: number } | null {
  const a = w.get('devices', S(l.a)), b = w.get('devices', S(l.b))
  if (!a || !b) return null
  const via = (Array.isArray(l.via) ? l.via : []) as Pt[], pa = pointOf(a), pb = pointOf(b)
  const path = via.length ? [pa, ...via, pb] : l.route === 'orth' && Math.abs(pa[0] - pb[0]) > 1e-7 && Math.abs(pa[1] - pb[1]) > 1e-7 ? [pa, [(pa[0] + pb[0]) / 2, pa[1]] as Pt, [(pa[0] + pb[0]) / 2, pb[1]] as Pt, pb] : [pa, pb]
  const flat = path.slice(1).reduce((x, q, i) => x + distM(path[i], q), 0)
  const pa_ = props(a), pb_ = props(b), ba = w.get('buildings', S(pa_.building)) as Building | undefined, bb = w.get('buildings', S(pb_.building)) as Building | undefined
  const rise = !ba || !bb ? 0 : pa_.building === pb_.building ? Math.abs(elevationOf(ba, Number(pa_.level)) - elevationOf(ba, Number(pb_.level))) : Math.max(0, elevationOf(ba, Number(pa_.level))) + Math.max(0, elevationOf(bb, Number(pb_.level)))
  return { flat, total: flat + rise }
}
const utpWarning = (m: number) => (m > 100 ? `${fmt(m, 1)} m, lewat batas UTP 100 m (pakai fiber atau tambah switch di tengah)` : m > 90 ? `${fmt(m, 1)} m, mendekati batas UTP 100 m` : '')
/** Peringatan port penuh dan kabel UTP terlalu panjang untuk perangkat/kabel tertentu */
function deviceLinkWarnings(w: Work, devIds: Set<string>, linkIds: Set<string>) {
  const out: { kind: Kind; id: string; name: string; warning: string; type: string }[] = []
  for (const id of devIds) {
    const d = w.get('devices', id)
    if (!d) continue
    const u = portUse(w, d)
    if (u.over) out.push({ kind: 'devices', id, name: S(props(d).name), warning: `${u.used} port terpakai kabel, padahal hanya ${u.total} port`, type: 'ports_over' })
  }
  for (const id of linkIds) {
    const l = w.get('links', id) as Obj | undefined
    if (!l || l.kind !== 'utp') continue
    const m = cableM(w, l), why = m ? utpWarning(m.total) : ''
    if (why) out.push({ kind: 'links', id, name: S(l.label) || `${S(props(w.get('devices', S(l.a))).name)} - ${S(props(w.get('devices', S(l.b))).name)}`, warning: `kabel UTP ${why}`, type: 'utp_length' })
  }
  return out
}
const ipTaken = (w: Work, ip: string, exceptId?: string) => (ip ? w.values('devices').find((d) => S(props(d).ip) === ip && props(d).id !== exceptId) : undefined)
export const clean = (o: Obj) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined))

type RectM = { x: number; y: number; widthM: number; depthM: number }
const rectToPolyM = (rc: RectM): [number, number][] => [
  [rc.x, rc.y],
  [rc.x + rc.widthM, rc.y],
  [rc.x + rc.widthM, rc.y + rc.depthM],
  [rc.x, rc.y + rc.depthM],
]

// Poligon dari op (bujur/lintang, meter lokal, atau rectM), dibersihkan dan dicek bentuknya
function shapeRing(b: Building, polygon?: [number, number][], polygonM?: [number, number][], rc?: RectM): Pt[] {
  const count = (polygon ? 1 : 0) + (polygonM ? 1 : 0) + (rc ? 1 : 0)
  if (count !== 1) throw new RefError('Isi tepat satu: rectM (paling mudah), polygonM (meter lokal), atau polygon (bujur/lintang)', [], 'Contoh: rectM: { x: 0, y: 0, widthM: 8, depthM: 6 }.')
  const fr = frameOf(b)
  const polyM = rc ? rectToPolyM(rc) : polygonM
  const ring = openRing(polygon ? polygon.map((q) => [q[0], q[1]] as Pt) : polyM!.map((q) => fr.fromM(q))).map(ll)
  if (ring.length < 3) throw new RefError('Poligon butuh minimal 3 titik berbeda')
  if (!simpleRing(ring)) throw new RefError('Poligon tidak valid: sisi saling silang, titik ganda, atau lipat balik', [], 'Pastikan urutan titik berurutan searah/berlawanan jarum jam, atau pakai rectM.')
  const area = areaM2(ring)
  if (area < 0.5) throw new RefError(`Luas poligon ${r2(area)} m² terlalu kecil (min 0,5 m²)`)
  return ring
}
function snapTo(p: Pt, outline: Pt[]): Pt {
  if (pointInRing(p, outline) && distToRing(p, outline) >= 2e-7) return p
  const v = outline.find((c) => Math.hypot(c[0] - p[0], c[1] - p[1]) < 2e-7)
  if (v) return [v[0], v[1]]
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i], b = outline[(i + 1) % outline.length], s = segProj(p, a, b)
    if (s.d < 2e-7) return ll([a[0] + (b[0] - a[0]) * s.t, a[1] + (b[1] - a[1]) * s.t])
  }
  return p
}
// Poligon harus seluruhnya di dalam bentuk lantai (atau denah gedung) dan tidak menimpa halaman dalam
function fitFloor(b: Building, f: Floor, ring: Pt[]) {
  const outline = openRing(f.outline && f.outline.length >= 3 ? f.outline : b.outline), holes = (b.holes ?? []).map(openRing), fr = frameOf(b)
  const where = `denah ${f.outline ? 'lantai' : 'gedung'} ${S(b.name).trim()} (${S(f.name).trim()})`
  // Titik yang menempel tepi (< 2 cm) dirapatkan ke titik sudut atau sisi denah, supaya ruangan yang digambar pas tepi tidak ditolak karena pembulatan
  for (let i = 0; i < ring.length; i++) ring[i] = snapTo(ring[i], outline)
  if (!ringInRing(ring, outline)) {
    const out = ring.filter((q) => !inRing(q, outline))
    const ob = bbox(outline)
    const [bx0, by0] = fr.toM([ob.minX, ob.minY]), [bx1, by1] = fr.toM([ob.maxX, ob.maxY])
    throw new RefError(
      out.length ? `${out.length} titik poligon di luar ${where}: ${JSON.stringify(out.slice(0, 3).map((q) => fr.toM(q)))} (localM)` : `Sisi poligon keluar dari ${where}`,
      [],
      `Batas localM denah: x ${bx0}..${bx1} m, y ${by0}..${by1} m. Panggil get_floor untuk melihat outline.localM.`,
    )
  }
  if (holes.some((h) => polysOverlap(ring, h))) throw new RefError(`Poligon menimpa halaman dalam gedung ${S(b.name).trim()}`)
}
// Pasang pintu pada sisi tembok ruangan (auto pilih sisi menghadap koridor atau tengah gedung bila wall kosong)
function doorOnWall(b: Building, w: Work, r: Obj, wall: 'n' | 's' | 'e' | 'w' | undefined, offsetFrac: number, widthM: number): { coords: [Pt, Pt]; width: number } {
  const fr = frameOf(b), ring = roomRing(r), rp = props(r)
  const edges = ring.map((a, i) => {
    const c = ring[(i + 1) % ring.length], am = fr.toM(a), cm = fr.toM(c)
    const len = Math.hypot(cm[0] - am[0], cm[1] - am[1])
    return { a, c, am, cm, mid: [(am[0] + cm[0]) / 2, (am[1] + cm[1]) / 2] as Pt, midLL: [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2] as Pt, len }
  }).filter((e) => e.len >= 0.45)
  if (!edges.length) throw new RefError(`Ruangan ${S(rp.name).trim()} tidak punya sisi tembok cukup panjang (min 0,45 m) untuk pintu`)
  let best = edges[0]
  if (wall) {
    const score = (e: typeof best) => wall === 'n' ? e.mid[1] : wall === 's' ? -e.mid[1] : wall === 'e' ? e.mid[0] : -e.mid[0]
    best = [...edges].sort((x, y) => score(y) - score(x) || y.len - x.len)[0]
  } else {
    const corridors = w.values('rooms').filter((x) => props(x).building === b.id && props(x).level === rp.level && props(x).kind === 'corridor' && props(x).id !== rp.id)
    if (corridors.length) {
      const dToCorr = (p: Pt) => Math.min(...corridors.map((c) => distToRing(p, roomRing(c))))
      best = [...edges].sort((x, y) => dToCorr(x.midLL) - dToCorr(y.midLL) || y.len - x.len)[0]
    } else {
      const bc = centerOf(openRing(b.outline))
      best = [...edges].sort((x, y) => distM(x.midLL, bc) - distM(y.midLL, bc) || y.len - x.len)[0]
    }
  }
  const actualW = r2(Math.min(widthM, Math.max(0.4, best.len - 0.1)))
  const halfFrac = actualW / (2 * best.len)
  const t = Math.max(halfFrac, Math.min(1 - halfFrac, offsetFrac))
  const t1 = Math.max(0, t - halfFrac), t2 = Math.min(1, t + halfFrac)
  const at = (u: number): Pt => ll([best.a[0] + (best.c[0] - best.a[0]) * u, best.a[1] + (best.c[1] - best.a[1]) * u])
  return { coords: [at(t1), at(t2)], width: actualW }
}
// ---- Jejak tangga pintar untuk add_stair (sama dengan src/dataStairs.ts: stairBox, idealStairAt, comfortSize, growStair)
const STAIR_DIRS: Record<'n' | 's' | 'e' | 'w', Pt> = { n: [0, 1], s: [0, -1], e: [1, 0], w: [-1, 0] }
// Kotak meter lokal → bujur/lintang. Sisi pertama searah jalan naik dari tengah ujung bawah `at`; axis bila panjang < lebar.
function stairBoxM(b: Building, at: Pt, u: Pt, lenM: number, widthM: number, side = 0): { ring: Pt[]; axis?: true } {
  const fr = frameOf(b), v: Pt = [-u[1], u[0]]
  const P = (t: number, s: number): Pt => ll(fr.fromM([at[0] + u[0] * t + v[0] * (s + side), at[1] + u[1] * t + v[1] * (s + side)]))
  return { ring: [P(0, -widthM / 2), P(lenM, -widthM / 2), P(lenM, widthM / 2), P(0, widthM / 2)], ...(lenM < widthM ? { axis: true as const } : {}) }
}
function stairAt(b: Building, at: Pt, dir: 'n' | 's' | 'e' | 'w' | undefined, rise: number, pref: StairPref, fits: (q: Pt[]) => boolean) {
  const fr = frameOf(b), c = fr.toM(centerOf(openRing(b.outline))), toC: Pt = [c[0] - at[0], c[1] - at[1]]
  const dot = (d: keyof typeof STAIR_DIRS) => STAIR_DIRS[d][0] * toC[0] + STAIR_DIRS[d][1] * toC[1]
  const dirs = dir ? [dir] : (Object.keys(STAIR_DIRS) as (keyof typeof STAIR_DIRS)[]).sort((x, y) => dot(y) - dot(x))
  for (const s of pref === 'auto' ? (['u', 'landing', 'straight'] as const) : [pref]) {
    const f = idealFootprint(rise, s)
    for (const side of [0, f.widthM / 2, -f.widthM / 2]) for (const d of dirs) {
      const box = stairBoxM(b, at, STAIR_DIRS[d], f.lenM, f.widthM, side)
      if (fits(box.ring.map((q) => [q[0], q[1]] as Pt))) return box
    }
  }
  return null
}
function comfortSize(d: { lenM: number; widthM: number }, rise: number, pref: StairPref) {
  let L = d.lenM, W = d.widthM
  for (let i = 0; i < 12; i++) {
    const l = stairLayout(L, W, rise, pref)
    if (l.fit === 'ok') break
    const nL = Math.max(L, l.need.lenM), nW = Math.max(W, l.need.widthM)
    if (nL - L < 1e-3 && nW - W < 1e-3) L *= 1.08; else { L = nL; W = nW }
  }
  return { lenM: L, widthM: W }
}
// Perbesar jejak (tanpa axis/rev: sisi terpanjang = arah lari, ujung bawah di sisi titik pertama) dengan sisi ujung bawah tetap;
// dicoba makin kecil bila tidak muat. Hasil: sisi pertama searah lari, axis bila panjang < lebar.
function growRing(ring: Pt[], target: { lenM: number; widthM: number }, fits: (q: Pt[]) => boolean): { ring: Pt[]; axis?: true } | null {
  const r = ring.length === 4 ? ring : orientedBox(ring), m = mPerDeg(r[0][1])
  const len = (a: Pt, c: Pt) => Math.hypot((c[0] - a[0]) * m.x, (c[1] - a[1]) * m.y)
  const [l0, l1, r0] = len(r[0], r[1]) >= len(r[1], r[2]) ? [r[0], r[1], r[3]] : [r[1], r[2], r[0]] // rel kiri bawah→atas, kanan bawah (stairRails)
  const a = [(l1[0] - l0[0]) * m.x, (l1[1] - l0[1]) * m.y], c = [(r0[0] - l0[0]) * m.x, (r0[1] - l0[1]) * m.y]
  const L = Math.hypot(a[0], a[1]), W = Math.hypot(c[0], c[1])
  const tL = Math.max(L, target.lenM), tW = Math.max(W, target.widthM)
  if (!(L > 0) || !(W > 0) || (tL - L < 0.01 && tW - W < 0.01)) return null
  const u = [a[0] / L, a[1] / L], v = [c[0] / W, c[1] / W]
  for (let f = 1; f > 0.05; f -= 0.1) for (const wa of [0.5, 0, 1]) { // melebar ke dua sisi, atau ke satu sisi bila menempel tembok
    const nL = L + (tL - L) * f, nW = W + (tW - W) * f
    const P = (t: number, s: number): Pt => { const y = wa * W + (s - wa) * nW; return ll([l0[0] + (u[0] * t * nL + v[0] * y) / m.x, l0[1] + (u[1] * t * nL + v[1] * y) / m.y]) }
    const q = [P(0, 0), P(1, 0), P(1, 1), P(0, 1)]
    if (fits(q.map((x) => [x[0], x[1]] as Pt))) return { ring: q, ...(nL < nW ? { axis: true as const } : {}) }
  }
  return null
}
function roomByRef(w: Work, ref: string, building?: string, level?: number | string) {
  const b = building ? resolveBuilding(w, building) : undefined
  return resolveRoom(w, ref, b?.id, b && level !== undefined ? resolveLevel(b, level).level : undefined)
}
// Hapus perangkat beserta kabelnya
function dropDevice(w: Work, id: string) {
  for (const l of w.values('links')) if (isObj(l) && (l.a === id || l.b === id)) w.del('links', S(l.id))
  w.del('devices', id)
}

function applyOp(w: Work, op: Op, warn: (s: string) => void) {
  switch (op.op) {
    case 'add_device': {
      const b = resolveBuilding(w, op.building), f = resolveLevel(b, op.level)
      if (nameTaken(w, op.name)) throw new RefError(`Nama perangkat "${op.name}" sudah dipakai. Nama harus unik supaya bisa dirujuk.`, [devCand(w)(nameTaken(w, op.name))])
      if (op.ip?.trim() && !isIPv4(op.ip)) throw new RefError(`IP "${op.ip.trim()}" tidak valid. Pakai IPv4 seperti 10.0.1.20, atau kosongkan supaya diisi otomatis.`)
      if (op.ip?.trim() && ipTaken(w, op.ip.trim())) throw new RefError(`IP ${op.ip.trim()} sudah dipakai`, [devCand(w)(ipTaken(w, op.ip.trim()))])
      if (op.mac && !isMac(op.mac)) warn(`MAC "${op.mac}" untuk ${op.name} tidak valid (contoh benar: 00:1a:2b:3c:4d:5e)`)
      const { p, room } = place(w, b, f.level, op.at)
      const id = deviceId(w, op.type)
      const { op: _o, name, type, building: _b, level: _l, at: _a, ip, status, ...rest } = op
      w.set('devices', id, { type: 'Feature', properties: clean({ id, building: b.id, level: f.level, type, name, ip: ip?.trim() ? ip.trim() : freeIp(w, f.level), status: status ?? 'up', room, ...rest }), geometry: { type: 'Point', coordinates: p } })
      return
    }
    case 'move_device': {
      const d = resolveDevice(w, op.device), p = props(d)
      const b = op.building ? resolveBuilding(w, op.building) : (w.get('buildings', S(p.building)) as Building | undefined)
      if (!b) throw new RefError(`Gedung perangkat ${S(p.name)} tidak ada`)
      const f = resolveLevel(b, op.level ?? Number(p.level))
      const pos = place(w, b, f.level, op.at)
      w.set('devices', S(p.id), { ...d, properties: { ...p, building: b.id, level: f.level, room: pos.room }, geometry: { type: 'Point', coordinates: pos.p } })
      return
    }
    case 'update_device': {
      const d = resolveDevice(w, op.device), p = props(d)
      const set = op.set.ip === undefined ? op.set : { ...op.set, ip: op.set.ip.trim() }
      if (set.ip && !isIPv4(set.ip)) throw new RefError(`IP "${set.ip}" tidak valid. Pakai IPv4 seperti 10.0.1.20.`)
      if (set.ip && ipTaken(w, set.ip, S(p.id))) throw new RefError(`IP ${set.ip} sudah dipakai`, [devCand(w)(ipTaken(w, set.ip, S(p.id)))])
      if (set.mac && !isMac(set.mac)) warn(`MAC "${set.mac}" untuk ${S(p.name)} tidak valid (contoh benar: 00:1a:2b:3c:4d:5e)`)
      if (!Object.keys(clean(set)).length) throw new RefError('set kosong')
      w.set('devices', S(p.id), { ...d, properties: { ...p, ...clean(set) } })
      return
    }
    case 'delete_device': {
      const d = resolveDevice(w, op.device), id = S(props(d).id)
      const links = w.values('links').filter((l) => isObj(l) && (l.a === id || l.b === id)) as Obj[]
      if (links.length && !op.withLinks) throw new RefError(`Perangkat ${S(props(d).name)} masih punya ${links.length} kabel. Hapus kabelnya dulu atau isi withLinks: true.`, links.map((l) => ({ id: S(l.id), name: `${S(l.a)} - ${S(l.b)}`, detail: S(l.kind) })))
      for (const l of links) w.del('links', S(l.id))
      w.del('devices', id)
      return
    }
    case 'add_link': {
      const a = props(resolveDevice(w, op.a)), b = props(resolveDevice(w, op.b))
      if (a.id === b.id) throw new RefError('Kabel ke perangkat itu sendiri')
      if (w.values('links').some((l) => isObj(l) && ((l.a === a.id && l.b === b.id) || (l.a === b.id && l.b === a.id)))) warn(`Sudah ada kabel antara ${S(a.name)} dan ${S(b.name)}; kabel kedua tetap ditambahkan`)
      const id = uid('l')
      w.set('links', id, clean({ id, a: a.id, b: b.id, kind: op.kind, route: op.route ?? 'straight', portA: op.portA, portB: op.portB, label: op.label, speedMbps: op.speedMbps, mode: op.mode, vlans: op.vlans }))
      return
    }
    case 'update_link': {
      if (!Object.keys(clean(op.set)).length) throw new RefError('set kosong')
      let l: Obj | undefined
      if (op.link) {
        l = w.get('links', op.link) as Obj | undefined
        if (!l) throw new RefError(`Kabel ${op.link} tidak ada`)
      } else {
        if (!op.a || !op.b) throw new RefError('Isi link (ID kabel), atau a dan b')
        const a = S(props(resolveDevice(w, op.a)).id), b = S(props(resolveDevice(w, op.b)).id)
        const hits = w.values('links').filter((x) => isObj(x) && ((x.a === a && x.b === b) || (x.a === b && x.b === a))) as Obj[]
        l = pick('Kabel', `${op.a} - ${op.b}`, hits, (x) => ({ id: S(x.id), name: `${S(x.a)} - ${S(x.b)}`, detail: `${S(x.kind)} ${S(x.portA)}/${S(x.portB)}` }), () => [])
      }
      w.set('links', S(l.id), clean({ ...l, ...clean(op.set) }))
      return
    }
    case 'delete_link': {
      if (op.link) {
        if (!w.get('links', op.link)) throw new RefError(`Kabel ${op.link} tidak ada`)
        w.del('links', op.link)
        return
      }
      if (!op.a || !op.b) throw new RefError('Isi link (ID kabel), atau a dan b')
      const a = S(props(resolveDevice(w, op.a)).id), b = S(props(resolveDevice(w, op.b)).id)
      const hits = w.values('links').filter((l) => isObj(l) && ((l.a === a && l.b === b) || (l.a === b && l.b === a))) as Obj[]
      const l = pick('Kabel', `${op.a} - ${op.b}`, hits, (x) => ({ id: S(x.id), name: `${S(x.a)} - ${S(x.b)}`, detail: `${S(x.kind)} ${S(x.portA)}/${S(x.portB)}` }), () => [])
      w.del('links', S(l.id))
      return
    }
    case 'add_room': {
      const b = resolveBuilding(w, op.building), f = resolveLevel(b, op.level)
      const ring = shapeRing(b, op.polygon, op.polygonM, op.rectM)
      fitFloor(b, f, ring)
      const kind = op.kind ?? 'room'
      if (kind === 'stair') throw new RefError('Tangga dibuat dengan op add_stair (satu salinan per lantai), bukan add_room')
      if (kind === 'room') {
        const clash = w.values('rooms').filter((r) => props(r).building === b.id && props(r).level === f.level && props(r).kind !== 'void' && polysOverlap(ring, roomRing(r)))
        if (clash.length) warn(`Ruangan baru ${op.name} tumpang tindih dengan ${clash.map((r) => S(props(r).name).trim()).slice(0, 5).join(', ')}`)
      }
      if (w.values('rooms').some((r) => props(r).building === b.id && props(r).level === f.level && norm(props(r).name) === norm(op.name))) warn(`Nama ruangan ${op.name} sudah ada di lantai ini`)
      const id = uid('r')
      w.set('rooms', id, { type: 'Feature', properties: clean({ id, building: b.id, level: f.level, kind, name: op.name, code: op.code, use: op.use, wallMat: op.wallMat, walls3d: op.walls3d }), geometry: { type: 'Polygon', coordinates: [closeRing(ring.map(ll))] } })
      return
    }
    case 'add_building': {
      if (!!op.outline === !!op.rect) throw new RefError('Isi tepat satu: outline (bujur/lintang) atau rect')
      let ring: Pt[]
      if (op.outline) ring = openRing(op.outline.map((q) => [q[0], q[1]] as Pt))
      else {
        const { center, widthM, depthM, rotationDeg = 0 } = op.rect!, m = mPerDeg(center[1]), t = (rotationDeg * Math.PI) / 180
        ring = ([[-1, -1], [1, -1], [1, 1], [-1, 1]] as Pt[]).map(([sx, sy]) => {
          const x = (sx * widthM) / 2, y = (sy * depthM) / 2
          return [center[0] + (x * Math.cos(t) - y * Math.sin(t)) / m.x, center[1] + (x * Math.sin(t) + y * Math.cos(t)) / m.y] as Pt
        })
      }
      ring = ring.map(ll)
      if (!simpleRing(ring)) throw new RefError('Denah gedung tidak valid: sisi saling silang atau titik ganda')
      const area = areaM2(ring)
      if (area < 4) throw new RefError(`Luas denah ${r2(area)} m² terlalu kecil (min 4 m²)`)
      const same = (w.values('buildings') as Building[]).find((x) => norm(x.name) === norm(op.name))
      if (same) throw new RefError(`Nama gedung "${op.name}" sudah dipakai. Nama gedung harus unik.`, [{ id: same.id, name: S(same.name).trim() }])
      const hit = (w.values('buildings') as Building[]).filter((x) => polysOverlap(ring, openRing(x.outline)))
      if (hit.length) throw new RefError(`Denah gedung ${op.name} menimpa gedung lain`, hit.slice(0, 5).map((x) => ({ id: x.id, name: S(x.name).trim() })))
      const names = typeof op.floors === 'number' ? Array.from({ length: op.floors }, (_, i) => `Lantai ${i + 1}`) : op.floors
      if (new Set(names.map(norm)).size !== names.length) throw new RefError('Nama lantai harus unik')
      const id = uid('r')
      w.set('buildings', id, clean({ id, name: op.name, center: ll(centerOf(ring)), outline: ring, zoom: 19, color: op.color, floors: names.map((name, level) => clean({ level, name, height: op.floorHeightM })) }))
      return
    }
    case 'add_floor': {
      const b = resolveBuilding(w, op.building)
      if (b.floors.length >= 200) throw new RefError('Gedung sudah 200 lantai')
      const level = b.floors.reduce((m, x) => Math.max(m, x.level), -1) + 1
      const name = op.name ?? `Lantai ${b.floors.length + 1}`
      if (b.floors.some((x) => norm(x.name) === norm(name))) throw new RefError(`Lantai "${name}" sudah ada di gedung ${S(b.name).trim()}`)
      w.set('buildings', b.id, { ...b, floors: [...b.floors, clean({ level, name, height: op.heightM })] })
      return
    }
    case 'delete_floor': {
      const b = resolveBuilding(w, op.building), f = resolveLevel(b, op.level)
      if (b.floors.length <= 1) throw new RefError(`Gedung ${S(b.name).trim()} hanya punya 1 lantai; hapus gedung dengan delete_building bila ingin menghapus semuanya`)
      const onFloor = (k: 'rooms' | 'devices' | 'doors') => w.values(k).filter((v) => props(v).building === b.id && props(v).level === f.level)
      const rooms = onFloor('rooms'), devs = onFloor('devices'), doors = onFloor('doors')
      const views = w.values('views').filter((v) => isObj(v) && v.bid === b.id && v.level === f.level) as Obj[]
      if ((rooms.length || devs.length || doors.length || views.length) && !op.withContents) {
        throw new RefError(`Lantai ${S(f.name).trim()} masih berisi ${rooms.length} ruangan, ${devs.length} perangkat, ${doors.length} pintu. Isi withContents: true untuk ikut menghapus.`, [], 'Tambahkan withContents: true pada op delete_floor.')
      }
      for (const d of devs) dropDevice(w, S(props(d).id))
      for (const x of doors) w.del('doors', S(props(x).id))
      for (const r of rooms) w.del('rooms', S(props(r).id))
      for (const v of views) w.del('views', S(v.id))
      // Turunkan level lantai di atasnya agar tetap kontigu 0..n-1
      const nextFloors = [...b.floors].filter((x) => x.level !== f.level).sort((x, y) => x.level - y.level).map((x, i) => ({ ...x, level: i }))
      w.set('buildings', b.id, { ...b, floors: nextFloors })
      for (const k of ['rooms', 'devices', 'doors'] as const) {
        for (const v of w.values(k)) {
          const p = props(v)
          if (p.building === b.id && Number(p.level) > f.level) w.set(k, S(p.id), { ...(v as Obj), properties: { ...p, level: Number(p.level) - 1 } })
        }
      }
      for (const v of w.values('views') as Obj[]) {
        if (isObj(v) && v.bid === b.id && Number(v.level) > f.level) w.set('views', S(v.id), { ...v, level: Number(v.level) - 1 })
      }
      return
    }
    case 'add_door': {
      const b = resolveBuilding(w, op.building), f = resolveLevel(b, op.level)
      const r = resolveRoom(w, op.room, b.id, f.level), rp = props(r)
      const { coords, width } = doorOnWall(b, w, r, op.wall, op.offsetFrac ?? 0.5, op.widthM ?? 0.9)
      const id = uid('dr')
      w.set('doors', id, { type: 'Feature', properties: clean({ id, building: b.id, level: f.level, room: S(rp.id), width, open: op.open ? true : undefined }), geometry: { type: 'LineString', coordinates: coords } })
      return
    }
    case 'delete_door': {
      if (!w.get('doors', op.door)) throw new RefError(`Pintu ${op.door} tidak ditemukan`, [], 'Panggil get_floor untuk melihat daftar ID pintu di doors[].')
      w.del('doors', op.door)
      return
    }
    case 'add_stair': {
      const b = resolveBuilding(w, op.building), lo = resolveLevel(b, op.fromLevel), hi = resolveLevel(b, op.toLevel)
      if (lo.level >= hi.level) throw new RefError('fromLevel harus di bawah toLevel (tangga minimal 2 lantai)')
      const floors = [...b.floors].filter((x) => x.level >= lo.level && x.level <= hi.level).sort((x, y) => x.level - y.level)
      const pref = prefOf(op.shape), name = op.name ?? `Tangga ${S(lo.name).trim()} – ${S(hi.name).trim()}`
      const rise = Math.max(0, ...floors.slice(1).map((f, i) => Math.abs(elevationOf(b, f.level) - elevationOf(b, floors[i].level))))
      const fits = (q: Pt[]) => { try { for (const f of floors) fitFloor(b, f, q); return true } catch { return false } }
      let ring: Pt[], axis: true | undefined
      if (op.atM) {
        if (op.polygon || op.polygonM || op.rectM) throw new RefError('Isi polygon/polygonM/rectM ATAU atM, bukan keduanya')
        const found = stairAt(b, op.atM, op.dir, rise, pref, fits)
        if (!found) throw new RefError(`Tangga ukuran ideal di ${JSON.stringify(op.atM)} (localM) tidak muat ke arah ${op.dir ?? 'mana pun'} di semua lantai ${S(lo.name).trim()}–${S(hi.name).trim()}; pilih titik lain atau isi polygonM`)
        ring = found.ring; axis = found.axis
      } else {
        if (op.dir) throw new RefError('dir hanya dipakai bersama atM')
        ring = shapeRing(b, op.polygon, op.polygonM, op.rectM)
        for (const f of floors) fitFloor(b, f, ring)
        const d = stairDimsOf(ring), l = stairLayout(d.lenM, d.widthM, rise, pref)
        if (l.fit === 'tight') {
          const big = growRing(ring, comfortSize(d, rise, pref), fits)
          if (big) { ring = big.ring; axis = big.axis }
        }
      }
      for (const f of floors) fitFloor(b, f, ring) // rapatkan titik ke tepi denah
      const dims = stairDimsOf(ring, axis), lf = stairLayout(dims.lenM, dims.widthM, rise, pref)
      if (lf.fit === 'tight') warn(`Tangga ${name}: ${stairNote(lf)}; ruang di denah tidak cukup untuk memperbesarnya`)
      const sid = uid('s')
      for (const f of floors) {
        const clash = w.values('rooms').filter((r) => props(r).building === b.id && props(r).level === f.level && props(r).kind === 'stair' && polysOverlap(ring, roomRing(r)))
        if (clash.length) throw new RefError(`Tangga menimpa tangga lain di lantai ${S(f.name).trim()}`, clash.slice(0, 5).map(roomCand(w)))
        const id = uid('r')
        w.set('rooms', id, { type: 'Feature', properties: clean({ id, building: b.id, level: f.level, kind: 'stair', name, stair: sid, shape: pref === 'auto' ? undefined : pref, axis }), geometry: { type: 'Polygon', coordinates: [closeRing(ring.map(ll))] } })
      }
      return
    }
    case 'move_stair': {
      const r = roomByRef(w, op.stair, op.building, op.level), rp = props(r)
      if (rp.kind !== 'stair') throw new RefError(`${S(rp.name).trim()} bukan tangga`)
      const b = resolveBuilding(w, S(rp.building)), ring = shapeRing(b, op.polygon, op.polygonM, op.rectM)
      const copies = rp.stair ? w.values('rooms').filter((x) => props(x).kind === 'stair' && props(x).stair === rp.stair) : [r]
      for (const c of copies) fitFloor(b, resolveLevel(b, Number(props(c).level)), ring)
      for (const c of copies) w.set('rooms', S(props(c).id), { ...(c as Obj), geometry: { type: 'Polygon', coordinates: [closeRing(ring.map(ll))] } })
      const doors = w.values('doors').filter((d) => copies.some((c) => props(c).id === props(d).room))
      if (doors.length) warn(`Tangga ${S(rp.name).trim()}: ${doors.length} pintu menempel tidak ikut dipindah`)
      return
    }
    case 'update_room': {
      const r = roomByRef(w, op.room, op.building, op.level), rp = props(r)
      const { polygon, polygonM, rectM: rc, ...propSet } = op.set
      const hasGeom = !!(polygon || polygonM || rc)
      if (!Object.keys(clean(propSet)).length && !hasGeom) throw new RefError('set kosong')
      if (propSet.kind && (rp.kind === 'stair' || rp.kind === 'void')) throw new RefError(`Jenis ruangan ${S(rp.name).trim()} (${S(rp.kind)}) tidak bisa diubah lewat MCP`)
      let nextGeom = r.geometry
      if (hasGeom) {
        if (rp.kind === 'stair') throw new RefError('Gunakan op move_stair untuk mengubah bentuk tangga agar semua lantainya ikut bergeser')
        const b = resolveBuilding(w, S(rp.building)), f = resolveLevel(b, Number(rp.level))
        const ring = shapeRing(b, polygon, polygonM, rc)
        fitFloor(b, f, ring)
        nextGeom = { type: 'Polygon', coordinates: [closeRing(ring.map(ll))] }
      }
      w.set('rooms', S(rp.id), { ...r, properties: { ...rp, ...clean(propSet) }, geometry: nextGeom })
      if (propSet.name && propSet.name !== rp.name) {
        for (const d of w.values('devices')) {
          const dp = props(d)
          if (dp.building === rp.building && dp.level === rp.level && dp.room === rp.name && inRoom(pointOf(d), r)) {
            w.set('devices', S(dp.id), { ...(d as Obj), properties: { ...dp, room: propSet.name } })
          }
        }
      }
      return
    }
    case 'delete_room': {
      const r = roomByRef(w, op.room, op.building, op.level), rp = props(r)
      const copies = rp.kind === 'stair' && rp.stair ? w.values('rooms').filter((x) => props(x).kind === 'stair' && props(x).stair === rp.stair) : [r]
      for (const c of copies) {
        const cp = props(c)
        w.del('rooms', S(cp.id))
        for (const d of w.values('doors')) if (props(d).room === cp.id) w.del('doors', S(props(d).id))
      }
      // perangkat yang setelah ruangan dihapus tidak lagi berada di ruangan/koridor mana pun
      const orphans = w.values('devices').filter((d) => props(d).building === rp.building && props(d).level === rp.level && inRoom(pointOf(d), r) &&
        !roomsAt(w, S(rp.building), Number(rp.level), pointOf(d)).some((x) => props(x).kind === 'room' || props(x).kind === 'corridor'))
      if (orphans.length && !op.withDevices) throw new RefError(`Ruangan ${S(rp.name).trim()} masih berisi ${orphans.length} perangkat. Pindahkan dulu atau isi withDevices: true.`, orphans.slice(0, 20).map(devCand(w)))
      for (const d of orphans) dropDevice(w, S(props(d).id))
      return
    }
    case 'delete_building': {
      const b = resolveBuilding(w, op.building)
      const mine = (k: 'rooms' | 'devices' | 'doors') => w.values(k).filter((v) => props(v).building === b.id)
      const views = w.values('views').filter((v) => isObj(v) && v.bid === b.id) as Obj[]
      const n = { ruangan: mine('rooms').length, perangkat: mine('devices').length, pintu: mine('doors').length, tampilan: views.length }
      const total = Object.values(n).reduce((a, x) => a + x, 0)
      if (total && !op.withContents) throw new RefError(`Gedung ${S(b.name).trim()} masih berisi ${Object.entries(n).filter(([, x]) => x).map(([k, x]) => `${x} ${k}`).join(', ')}. Isi withContents: true untuk ikut menghapus.`)
      for (const d of mine('devices')) dropDevice(w, S(props(d).id))
      for (const k of ['doors', 'rooms'] as const) for (const v of mine(k)) w.del(k, S(props(v).id))
      for (const v of views) w.del('views', S(v.id))
      w.del('buildings', b.id)
      return
    }
    case 'rename': {
      if (op.kind === 'building') {
        const b = resolveBuilding(w, op.ref)
        const same = (w.values('buildings') as Building[]).find((x) => x.id !== b.id && norm(x.name) === norm(op.name))
        if (same) throw new RefError(`Nama gedung "${op.name}" sudah dipakai`, [{ id: same.id, name: S(same.name).trim() }])
        w.set('buildings', b.id, { ...b, name: op.name })
        return
      }
      if (op.kind === 'device') {
        const d = resolveDevice(w, op.ref), p = props(d)
        if (nameTaken(w, op.name, S(p.id))) throw new RefError(`Nama perangkat "${op.name}" sudah dipakai`, [devCand(w)(nameTaken(w, op.name, S(p.id)))])
        w.set('devices', S(p.id), { ...d, properties: { ...p, name: op.name } })
        return
      }
      const b = op.building ? resolveBuilding(w, op.building) : undefined
      const r = resolveRoom(w, op.ref, b?.id, b && op.level !== undefined ? resolveLevel(b, op.level).level : undefined), rp = props(r)
      // tangga: nama sama di semua salinan lantainya
      const copies = rp.kind === 'stair' && rp.stair ? w.values('rooms').filter((x) => props(x).kind === 'stair' && props(x).stair === rp.stair) : [r]
      for (const c of copies) w.set('rooms', S(props(c).id), { ...(c as Obj), properties: { ...props(c), name: op.name } })
      // perangkat menyimpan NAMA ruangannya: ikut diganti untuk perangkat yang memang berada di dalam ruangan ini
      for (const d of w.values('devices')) {
        const p = props(d)
        if (p.building === rp.building && p.level === rp.level && p.room === rp.name && inRoom(pointOf(d), r)) w.set('devices', S(p.id), { ...(d as Obj), properties: { ...p, room: op.name } })
      }
      return
    }
  }
}

// ---- Ringkasan diff untuk manusia dan agen
const label = (kind: Kind, v: unknown) => (kind === 'links' ? `${S((v as Obj).a)} - ${S((v as Obj).b)}` : kind === 'buildings' ? S((v as Obj).name) : S(props(v).name))
const KIND_ID: Record<Kind, string> = { buildings: 'gedung', rooms: 'ruangan', devices: 'perangkat', links: 'kabel', doors: 'pintu', views: 'tampilan' }
function fieldsDiff(a: unknown, b: unknown) {
  const out: Record<string, [unknown, unknown]> = {}
  const flat = (v: unknown) => (isObj(v) && isObj(v.properties) ? { ...v.properties, ...(isObj(v.geometry) ? { coordinates: v.geometry.coordinates } : {}) } : (v as Obj))
  const x = flat(a), y = flat(b)
  for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) if (JSON.stringify(x[k]) !== JSON.stringify(y[k])) out[k] = [x[k], y[k]]
  return out
}
export type Change = { kind: Kind; key: string; before: unknown; after: unknown }
export function describe(changes: Change[]) {
  return changes.map((c) => ({
    action: c.before === undefined ? 'tambah' : c.after === undefined ? 'hapus' : 'ubah',
    kind: c.kind, id: c.key, name: label(c.kind, c.after ?? c.before),
    ...(c.before !== undefined && c.after !== undefined ? { fields: fieldsDiff(c.before, c.after) } : {}),
    ...(c.before === undefined ? { value: c.after } : {}),
  }))
}
export function summarize(changes: Change[]) {
  const n = new Map<string, number>()
  for (const d of describe(changes)) n.set(`${d.action} ${KIND_ID[d.kind]}`, (n.get(`${d.action} ${KIND_ID[d.kind]}`) ?? 0) + 1)
  return [...n].map(([k, v]) => `${k} ${v}`).join(', ') || 'tanpa perubahan'
}

/** Validasi akhir semua perubahan terhadap salinan kerja: aturan validator server (checkEntity) + titik perangkat di dalam ruangan + rujukan. */
export function checkChanges(w: Work, changes: Change[]) {
  const errors: { kind: Kind; id: string; name: string; error: string }[] = []
  const d = w.asDoc()
  for (const c of changes) {
    if (c.after !== undefined) {
      const e = checkEntity(d, c.kind, c.key, c.after, c.before)
      if (e) errors.push({ kind: c.kind, id: c.key, name: label(c.kind, c.after), error: e })
      if (c.kind === 'devices') {
        const p = props(c.after)
        const moved = c.before === undefined || JSON.stringify(geom(c.before).coordinates) !== JSON.stringify(geom(c.after).coordinates) || props(c.before).level !== p.level || props(c.before).building !== p.building
        if (moved && !roomsAt(w, S(p.building), Number(p.level), pointOf(c.after)).some((r) => props(r).kind === 'room' || props(r).kind === 'corridor')) errors.push({ kind: c.kind, id: c.key, name: S(p.name), error: 'titik perangkat di luar poligon ruangan' })
        // unik juga dicek di sini: dua rencana yang dibuat bersamaan bisa memakai nama/IP yang sama
        const named = c.before === undefined || norm(props(c.before).name) !== norm(p.name)
        if (named && nameTaken(w, S(p.name), c.key)) errors.push({ kind: c.kind, id: c.key, name: S(p.name), error: `nama perangkat "${S(p.name)}" sudah dipakai perangkat lain` })
        const ipNew = c.before === undefined || S(props(c.before).ip) !== S(p.ip)
        if (ipNew && ipTaken(w, S(p.ip), c.key)) errors.push({ kind: c.kind, id: c.key, name: S(p.name), error: `IP ${S(p.ip)} sudah dipakai perangkat lain` })
      }
      if (c.kind === 'buildings') {
        const b = c.after as Building
        if ((c.before === undefined || norm((c.before as Building).name) !== norm(b.name)) && (w.values('buildings') as Building[]).some((x) => x.id !== c.key && norm(x.name) === norm(b.name))) errors.push({ kind: c.kind, id: c.key, name: S(b.name), error: `nama gedung "${S(b.name)}" sudah dipakai` })
        if (c.before === undefined && (w.values('buildings') as Building[]).some((x) => x.id !== c.key && polysOverlap(openRing(b.outline), openRing(x.outline)))) errors.push({ kind: c.kind, id: c.key, name: S(b.name), error: 'denah gedung menimpa gedung lain' })
      }
    } else {
      if (c.kind === 'devices' && w.values('links').some((l) => isObj(l) && (l.a === c.key || l.b === c.key))) errors.push({ kind: c.kind, id: c.key, name: label(c.kind, c.before), error: 'masih dirujuk kabel' })
      if (c.kind === 'rooms' && w.values('doors').some((x) => props(x).room === c.key)) errors.push({ kind: c.kind, id: c.key, name: label(c.kind, c.before), error: 'masih dirujuk pintu' })
      if (c.kind === 'buildings' && (['rooms', 'devices', 'doors'] as const).some((k) => w.values(k).some((x) => props(x).building === c.key))) errors.push({ kind: c.kind, id: c.key, name: label(c.kind, c.before), error: 'gedung masih berisi ruangan/perangkat/pintu' })
    }
  }
  return errors
}

export interface PlanResult {
  ok: boolean
  errors: { index?: number; op?: string; error: string; hint?: string; candidates?: Candidate[]; kind?: Kind; id?: string; name?: string }[]
  warnings: string[]
  changes: Change[]
}
/** Dry run: semua op diterapkan ke salinan kerja secara berurutan (op berikutnya melihat hasil op sebelumnya). Doc tidak disentuh. */
export function plan(doc: Doc, ops: Op[]): PlanResult {
  const w = new Work(doc), errors: PlanResult['errors'] = [], warnings: string[] = []
  ops.forEach((op, index) => {
    try { applyOp(w, op, (s) => warnings.push(`op ${index}: ${s}`)) } catch (e) {
      if (e instanceof RefError) errors.push({ index, op: op.op, error: e.message, ...(e.hint ? { hint: e.hint } : {}), ...(e.candidates.length ? { candidates: e.candidates } : {}) })
      else throw e
    }
  })
  const changes = w.changes()
  if (!errors.length) errors.push(...checkChanges(w, changes))
  if (!errors.length) {
    // kabel dan perangkat yang disentuh: port penuh, kabel UTP terlalu panjang (perangkat dipindah ikut memeriksa kabelnya)
    const devIds = new Set<string>(), linkIds = new Set<string>()
    for (const c of changes) {
      if (c.kind === 'devices' && c.after !== undefined) { devIds.add(c.key); for (const l of w.values('links') as Obj[]) if (l.a === c.key || l.b === c.key) linkIds.add(S(l.id)) }
      if (c.kind === 'links' && c.after !== undefined) { linkIds.add(c.key); devIds.add(S((c.after as Obj).a)); devIds.add(S((c.after as Obj).b)) }
    }
    for (const x of deviceLinkWarnings(w, devIds, linkIds)) warnings.push(`${x.name}: ${x.warning}`)
  }
  if (!errors.length && !changes.length) errors.push({ error: 'Rencana tidak mengubah apa pun' })
  return { ok: !errors.length, errors, warnings, changes }
}

/** Saat apply: pastikan entitas yang disentuh belum berubah sejak rencana dibuat, lalu validasi ulang terhadap isi dokumen sekarang. */
export function recheck(doc: Doc, changes: Change[]) {
  const conflicts = changes.filter((c) => JSON.stringify(doc.getMap(c.kind).get(c.key)) !== JSON.stringify(c.before)).map((c) => ({ kind: c.kind, id: c.key, name: label(c.kind, c.before ?? c.after) }))
  if (conflicts.length) return { conflicts, errors: [] }
  const w = new Work(doc)
  for (const c of changes) { if (c.after === undefined) w.del(c.kind, c.key); else w.set(c.kind, c.key, c.after) }
  return { conflicts, errors: checkChanges(w, changes) }
}

// ---- Tool baca
export const floorName = (b: Building, level: number) => S(b.floors.find((f) => f.level === level)?.name).trim() || String(level + 1)
export const bname = (w: Work, id: unknown) => S((w.get('buildings', S(id)) as Building | undefined)?.name).trim()

// Peta ASCII ringkas untuk model ringan agar bisa melihat langsung tata letak ruangan & area kosong di lantai
function renderFloorAscii(outline: Pt[], rooms: unknown[], devices: unknown[], fr: ReturnType<typeof frameOf>) {
  const ob = bbox(outline), W = 36, H = 14
  const [minX, minY] = fr.toM([ob.minX, ob.minY]), [maxX, maxY] = fr.toM([ob.maxX, ob.maxY])
  const dx = Math.max(0.1, maxX - minX), dy = Math.max(0.1, maxY - minY)
  const roomTags = new Map<unknown, string>()
  const legend: Record<string, string> = { '.': 'koridor', S: 'tangga', X: 'void', '*': 'perangkat', ' ': 'ruang kosong dalam denah', '#': 'luar denah' }
  let code = 0
  const alpha = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'
  for (const r of rooms) {
    const k = S(props(r).kind)
    if (k === 'corridor') roomTags.set(r, '.')
    else if (k === 'stair') roomTags.set(r, 'S')
    else if (k === 'void') roomTags.set(r, 'X')
    else {
      const ch = alpha[code++ % alpha.length]
      roomTags.set(r, ch)
      legend[ch] = S(props(r).name).trim()
    }
  }
  const devCells = new Set<string>()
  for (const d of devices) {
    const [mx, my] = fr.toM(pointOf(d))
    const cx = Math.min(W - 1, Math.max(0, Math.floor(((mx - minX) / dx) * W)))
    const cy = Math.min(H - 1, Math.max(0, Math.floor(((maxY - my) / dy) * H)))
    devCells.add(`${cx},${cy}`)
  }
  const grid: string[] = []
  for (let row = 0; row < H; row++) {
    let line = ''
    for (let col = 0; col < W; col++) {
      if (devCells.has(`${col},${row}`)) { line += '*'; continue }
      const p = fr.fromM([minX + ((col + 0.5) / W) * dx, maxY - ((row + 0.5) / H) * dy])
      if (!inRing(p, outline)) { line += '#'; continue }
      const hit = rooms.find((r) => inRoom(p, r))
      line += hit ? (roomTags.get(hit) ?? 'R') : ' '
    }
    grid.push(line)
  }
  return { scaleM: { x: [r2(minX), r2(maxX)], y: [r2(minY), r2(maxY)], north: 'atas' }, grid, legend }
}

export function listBuildings(doc: Doc) {
  const w = new Work(doc)
  return {
    coords: { crs: 'EPSG:4326 (WGS84)', order: '[bujur, lintang]', note: 'get_floor memberi poligon dalam bujur/lintang dan meter lokal per gedung (localM)' },
    buildings: (w.values('buildings') as Building[]).map((b) => {
      const fr = frameOf(b), ring = openRing(b.outline), bb = bbox(ring)
      const count = (k: Kind, level: number) => w.values(k).filter((v) => props(v).building === b.id && props(v).level === level).length
      return {
        id: b.id, name: S(b.name).trim(), center: ll(b.center),
        bboxLngLat: [r8(bb.minX), r8(bb.minY), r8(bb.maxX), r8(bb.maxY)], sizeM: fr.toM([bb.maxX, bb.maxY]), localMOrigin: ll(fr.origin),
        floors: [...b.floors].sort((x, y) => x.level - y.level).map((f) => ({ level: f.level, name: S(f.name).trim(), rooms: count('rooms', f.level), devices: count('devices', f.level), doors: count('doors', f.level) })),
      }
    }),
  }
}

export function getFloor(doc: Doc, building: string, level: number | string, opts: { asciiMap?: boolean } = {}) {
  const w = new Work(doc), b = resolveBuilding(w, building), f = resolveLevel(b, level), fr = frameOf(b)
  const on = (v: unknown) => props(v).building === b.id && props(v).level === f.level
  const rooms = w.values('rooms').filter(on)
  const devices = w.values('devices').filter(on)
  const doors = w.values('doors').filter(on)
  const devIds = new Set(devices.map((d) => S(props(d).id)))
  const links = (w.values('links') as Obj[]).filter((l) => devIds.has(S(l.a)) || devIds.has(S(l.b)))
  const outline = openRing(f.outline ?? b.outline), bb = bbox(outline)
  const bMin = fr.toM([bb.minX, bb.minY]), bMax = fr.toM([bb.maxX, bb.maxY])
  return clean({
    building: { id: b.id, name: S(b.name).trim() }, level: f.level, floorName: S(f.name).trim(),
    floorSizeM: [r2(bMax[0] - bMin[0]), r2(bMax[1] - bMin[1])],
    summary: {
      rooms: rooms.filter((r) => props(r).kind === 'room').length,
      corridors: rooms.filter((r) => props(r).kind === 'corridor').length,
      stairs: rooms.filter((r) => props(r).kind === 'stair').length,
      devices: devices.length, doors: doors.length, links: links.length,
    },
    coords: fr.info,
    outline: { lngLat: outline.map(ll), localM: outline.map(fr.toM), source: f.outline ? 'lantai' : 'gedung' },
    bbox: { lngLat: [r8(bb.minX), r8(bb.minY), r8(bb.maxX), r8(bb.maxY)], localM: [...bMin, ...bMax] },
    ...(opts.asciiMap ? { asciiMap: renderFloorAscii(outline, rooms, devices, fr) } : {}),
    rooms: rooms.map((r) => {
      const p = props(r), ring = roomRing(r), rb = bbox(ring)
      const rMin = fr.toM([rb.minX, rb.minY]), rMax = fr.toM([rb.maxX, rb.maxY])
      return clean({
        id: S(p.id), name: S(p.name).trim(), code: p.code, kind: p.kind,
        ...(p.kind === 'stair' ? { shape: p.shape ?? 'auto', stair: p.stair, ramp: p.ramp ? true : undefined } : {}),
        use: p.use, areaM2: r2(areaM2(ring)),
        boundsM: { x: rMin[0], y: rMin[1], widthM: r2(rMax[0] - rMin[0]), depthM: r2(rMax[1] - rMin[1]) },
        polygon: ring.map(ll), polygonM: ring.map(fr.toM), insidePoint: ll(interiorPoint(ring)),
      })
    }),
    devices: devices.map((d) => {
      const p = props(d), pt = pointOf(d), inside = roomsAt(w, b.id, f.level, pt)[0]
      return clean({ id: S(p.id), name: S(p.name), type: p.type, ip: p.ip, status: p.status, model: p.model, room: p.room, roomId: inside ? S(props(inside).id) : null, lngLat: ll(pt), localM: fr.toM(pt) })
    }),
    doors: doors.map((x) => {
      const p = props(x), line = ((geom(x).coordinates as Pt[] | undefined) ?? [])
      return { id: S(p.id), roomId: S(p.room), roomName: S(props(w.get('rooms', S(p.room))).name).trim(), widthM: p.width, line: line.map(ll), lineM: line.map(fr.toM) }
    }),
    links: links.map((l) => linkInfo(w, l)),
  })
}

export function linkInfo(w: Work, l: Obj, from?: string) {
  const end = (id: unknown) => {
    const d = w.get('devices', S(id)), p = props(d)
    return d ? { id: S(p.id), name: S(p.name), type: p.type, building: bname(w, p.building), level: p.level, room: p.room } : { id: S(id), missing: true }
  }
  const a = w.get('devices', S(l.a)), b = w.get('devices', S(l.b))
  const m = cableM(w, l)
  const crossFloor = !!a && !!b && (props(a).building !== props(b).building || props(a).level !== props(b).level)
  // lengthM = jalur mendatar di peta; cableM = panjang kabel seperti editor (ditambah naik/turun lantai), dipakai batas UTP 100 m
  const base = clean({ id: S(l.id), kind: l.kind, portA: l.portA, portB: l.portB, label: l.label, speedMbps: l.speedMbps, mode: l.mode, vlans: l.vlans, lengthM: m ? r2(m.flat) : null, cableM: m ? r2(m.total) : null, lengthNote: crossFloor ? 'lengthM = jalur mendatar di peta; cableM = ditambah naik/turun lantai (antar gedung: turun ke lantai dasar di kedua ujung)' : undefined, crossFloor })
  if (from) {
    const mine = l.a === from ? 'a' : 'b'
    return { ...base, localPort: mine === 'a' ? l.portA : l.portB, peer: end(mine === 'a' ? l.b : l.a), peerPort: mine === 'a' ? l.portB : l.portA }
  }
  return { ...base, a: end(l.a), b: end(l.b) }
}

export function findDevices(doc: Doc, query: string, opts: { building?: string; type?: string; limit?: number } = {}) {
  const w = new Work(doc), q = norm(query)
  const bid = opts.building ? resolveBuilding(w, opts.building).id : undefined
  const scored = w.values('devices').filter((d) => (!bid || props(d).building === bid) && (!opts.type || props(d).type === opts.type)).map((d) => {
    const p = props(d), fields = [p.id, p.name, p.ip, p.mac, p.model, p.room].map(norm)
    const s = !q ? 1 : fields.some((x) => x === q) ? 3 : fields.some((x) => x.startsWith(q)) ? 2 : fields.some((x) => x.includes(q)) ? 1 : 0
    return { d, s }
  }).filter((x) => x.s > 0).sort((x, y) => y.s - x.s || S(props(x.d).name).localeCompare(S(props(y.d).name)))
  const limit = Math.min(Math.max(opts.limit ?? 20, 1), 100)
  return {
    total: scored.length,
    devices: scored.slice(0, limit).map(({ d }) => {
      const p = props(d), b = w.get('buildings', S(p.building)) as Building | undefined
      return clean({ id: S(p.id), name: S(p.name), type: p.type, ip: p.ip, mac: p.mac, model: p.model, status: p.status, building: { id: S(p.building), name: b ? S(b.name).trim() : '' }, level: p.level, floorName: b ? floorName(b, Number(p.level)) : undefined, room: p.room, lngLat: ll(pointOf(d)), localM: b ? frameOf(b).toM(pointOf(d)) : undefined })
    }),
  }
}

export function getLinks(doc: Doc, device: string) {
  const w = new Work(doc), d = resolveDevice(w, device), id = S(props(d).id)
  return { device: { id, name: S(props(d).name), type: props(d).type }, links: (w.values('links') as Obj[]).filter((l) => l.a === id || l.b === id).map((l) => linkInfo(w, l, id)) }
}

/** Periksa seluruh peta: aturan validator server, perangkat di luar ruangan, nama ruangan perangkat tidak cocok, IP/nama ganda. */
// Entitas milik gedung `bid`: gedung itu sendiri, ruangan/perangkat/pintu/pin/tampilan dengan building = bid, kabel bila salah satu ujungnya di gedung itu
function inBuilding(w: Work, k: Kind, key: string, v: unknown, bid: string) {
  if (k === 'buildings') return key === bid
  if (k === 'links') { const l = v as Obj; return [l?.a, l?.b].some((id) => props(w.get('devices', S(id))).building === bid) }
  const o = v as Obj
  return props(v).building === bid || o?.building === bid
}
export function validateMap(doc: Doc, opts: { building?: string } = {}) {
  const w = new Work(doc), errors: Obj[] = [], warnings: Obj[] = [], CAP = 200
  const only = opts.building ? S(resolveBuilding(w, opts.building).id) : undefined
  for (const k of KINDS) for (const [key, v] of w.maps[k]) {
    const e = checkEntity(doc, k, key, v, v)
    if (e && (!only || inBuilding(w, k, key, v, only)) && errors.length < CAP) errors.push({ kind: k, id: key, name: label(k, v), error: e })
  }
  const flights = new Map<string, Obj[]>()
  for (const r of w.values('rooms')) { const p = props(r); if (p.kind === 'stair' && p.stair) flights.set(S(p.stair), [...(flights.get(S(p.stair)) ?? []), r as Obj]) }
  // lajur + bordes yang digambar terpisah dirakit jadi satu tangga (sama dengan editor, server/stairMerge.ts)
  const bOf = (id: string) => w.get('buildings', id) as Building | undefined
  const asm = assembleStairs([...flights.values()].flat().map((r) => { const p = props(r); return { ...p, id: S(p.id), stair: S(p.stair), building: S(p.building), level: Number(p.level), ring: roomRing(r) } }),
    (bid, a, z) => { const b = bOf(bid); return b ? Math.abs(elevationOf(b, z) - elevationOf(b, a)) : 0 })
  for (const [sid, copies] of flights) {
    copies.sort((a, z) => Number(props(a).level) - Number(props(z).level))
    const fp = asm.fp.get(sid)
    copies.forEach((r, i) => {
      // satu peringatan per pasangan lantai: salinan teratas tidak dihitung lagi
      const p = props(r), b = bOf(S(p.building)), to = copies[i + 1]
      const sw = b && to && !asm.absorbed.has(S(p.id)) ? stairWarning(b, fp ? fp.ring : roomRing(r), fp ? { ...p, axis: fp.axis, rev: undefined, ...(fp.shape ? { shape: fp.shape, ramp: undefined } : {}) } : p, Number(p.level), Number(props(to).level), fp?.well) : ''
      if (sw) warnings.push({ kind: 'rooms', id: S(p.id), name: S(p.name), warning: `tangga: ${sw}`, type: 'stair_size' })
    })
  }
  const seenIp = new Map<string, string>(), seenName = new Map<string, string>()
  for (const d of w.values('devices')) {
    const p = props(d), id = S(p.id)
    const hit = roomsAt(w, S(p.building), Number(p.level), pointOf(d))
    if (!hit.length) warnings.push({ kind: 'devices', id, name: S(p.name), warning: 'perangkat di luar poligon ruangan mana pun', type: 'outside_room' })
    else if (!hit.some((r) => S(props(r).name) === S(p.room))) warnings.push({ kind: 'devices', id, name: S(p.name), warning: `room "${S(p.room)}" tidak cocok dengan ruangan di titiknya ("${S(props(hit[0]).name).trim()}")`, type: 'room_mismatch' })
    const ip = S(p.ip)
    if (ip && seenIp.has(ip)) warnings.push({ kind: 'devices', id, name: S(p.name), warning: `IP ${ip} sama dengan ${seenIp.get(ip)}`, type: 'duplicate_ip' }); else seenIp.set(ip, S(p.name))
    if (ip && !isIPv4(ip)) warnings.push({ kind: 'devices', id, name: S(p.name), warning: `IP "${ip}" tidak valid (bukan IPv4)`, type: 'invalid_ip' })
    if (p.mac && !isMac(S(p.mac))) warnings.push({ kind: 'devices', id, name: S(p.name), warning: `MAC "${S(p.mac)}" tidak valid`, type: 'invalid_mac' })
    const n = norm(p.name)
    if (seenName.has(n)) warnings.push({ kind: 'devices', id, name: S(p.name), warning: `nama sama dengan perangkat ${seenName.get(n)} (rujuk dengan ID)`, type: 'duplicate_name' }); else seenName.set(n, id)
  }
  warnings.push(...deviceLinkWarnings(w, new Set(w.maps.devices.keys()), new Set(w.maps.links.keys())))
  // Pemeriksaan anggaran PoE (selaras dengan src/poe.ts: AP bawaan 15 W, hanya kabel UTP yang memberi daya)
  const DEFAULT_AP_POE_W = 15
  const poeDrawOf = (p: Obj) => (p.poeDrawW !== undefined && p.poeDrawW !== null ? Number(p.poeDrawW) : p.type === 'ap' ? DEFAULT_AP_POE_W : 0)
  for (const d of w.values('devices')) {
    const p = props(d), id = S(p.id)
    if (p.poeBudgetW === undefined || p.poeBudgetW === null) continue
    const budget = Number(p.poeBudgetW)
    const peerIds = new Set<string>()
    for (const l of w.values('links') as Obj[]) {
      if (l.kind !== 'utp') continue
      if (l.a === id && l.b !== id) peerIds.add(S(l.b))
      else if (l.b === id && l.a !== id) peerIds.add(S(l.a))
    }
    let used = 0
    for (const pid of peerIds) {
      const peer = w.get('devices', pid)
      if (peer) used += poeDrawOf(props(peer))
    }
    if (used > budget) warnings.push({ kind: 'devices', id, name: S(p.name), warning: `anggaran PoE terlampaui: ${used} W terpakai dari ${budget} W`, type: 'poe_overflow' })
  }
  // Pemeriksaan tumpang-tindih U dan kelebihan tinggi rak (selaras dengan src/rack.ts: bawaan 42U)
  const DEFAULT_RACK_U = 42
  const rackBuckets = new Map<string, { rack: string; items: { id: string; name: string; start: number; end: number; height: number; face: 'front' | 'rear' }[] }>()
  for (const d of w.values('devices')) {
    const p = props(d), rack = S(p.rack).trim()
    if (!rack || !Number.isInteger(p.uPos) || Number(p.uPos) < 1) continue
    const start = Number(p.uPos)
    const height = Number.isInteger(p.uHeight) && Number(p.uHeight) >= 1 ? Number(p.uHeight) : 1
    const end = start + height - 1
    const face = p.rackFace === 'rear' ? 'rear' : 'front'
    const rk = `${S(p.building)}|${rack.toLowerCase()}`
    const bucket = rackBuckets.get(rk) ?? { rack, items: [] }
    bucket.items.push({ id: S(p.id), name: S(p.name), start, end, height, face })
    rackBuckets.set(rk, bucket)
  }
  for (const bkt of rackBuckets.values()) {
    bkt.items.sort((a, c) => a.start - c.start || a.id.localeCompare(c.id))
    for (const item of bkt.items) {
      if (item.end > DEFAULT_RACK_U) warnings.push({ kind: 'devices', id: item.id, name: item.name, warning: `rak "${bkt.rack}": ${item.name} (${item.start}U, tinggi ${item.height}U sampai ${item.end}U) melebihi tinggi rak ${DEFAULT_RACK_U}U`, type: 'rack_overflow' })
    }
    for (let i = 0; i < bkt.items.length; i++) for (let j = i + 1; j < bkt.items.length; j++) {
      const a = bkt.items[i], c = bkt.items[j]
      if (a.face !== c.face) continue
      const fromU = Math.max(a.start, c.start), toU = Math.min(a.end, c.end)
      if (fromU <= toU) {
        const [first, second] = a.id.localeCompare(c.id) <= 0 ? [a, c] : [c, a]
        const span = fromU === toU ? `${fromU}U` : `${fromU}U-${toU}U`
        const side = a.face === 'rear' ? 'belakang' : 'depan'
        warnings.push({ kind: 'devices', id: first.id, name: first.name, warning: `rak "${bkt.rack}" (${side}): ${first.name} dan ${second.name} tumpang-tindih di ${span}`, type: 'rack_overlap' })
      }
    }
  }
  const shown = only ? warnings.filter((x) => inBuilding(w, x.kind as Kind, S(x.id), w.get(x.kind as Kind, S(x.id)), only)) : warnings
  // ringkasan per jenis dihitung sebelum dipotong, supaya agen tahu apa saja yang ada walau daftar dipotong 200
  const summary: Record<string, number> = {}
  for (const x of shown) summary[S(x.type)] = (summary[S(x.type)] ?? 0) + 1
  return { ok: !errors.length, ...(only ? { building: only } : {}), counts: Object.fromEntries(KINDS.map((k) => [k, w.maps[k].size])), errors, warningCount: shown.length, summary, warnings: shown.slice(0, CAP), truncated: shown.length > CAP }
}
