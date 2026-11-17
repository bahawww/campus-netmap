import type { Doc, YMapEvent, YArrayEvent } from 'yjs'
import { KINDS, RESTORE, SERVER, idOf, type Kind } from './kinds.ts'

// Validasi di server: setiap perubahan dari koneksi WebSocket diperiksa per entitas.
// Entitas yang tidak valid dikembalikan ke nilai sebelumnya (atau dihapus bila baru), lalu dicatat di log riwayat.
// Bentuk data mengikuti src/types.ts. Properti tambahan dibiarkan (kompatibel ke depan), tetapi ukurannya dibatasi.

const MAX_ENTITIES: Record<Kind, number> = { buildings: 500, rooms: 50_000, devices: 20_000, links: 40_000, doors: 50_000 }
const MAX_JSON = 256 * 1024 // satu entitas (outline/denah besar masih muat)
const MAX_PTS = 5000

type V = unknown
const isObj = (v: V): v is Record<string, V> => typeof v === 'object' && v !== null && !Array.isArray(v)
const num = (v: V) => typeof v === 'number' && Number.isFinite(v)
const int = (v: V) => Number.isInteger(v) && Math.abs(v as number) <= 1000
const str = (v: V, max = 200) => typeof v === 'string' && v.length <= max
const id = (v: V) => typeof v === 'string' && v.length > 0 && v.length <= 80
const pt = (v: V) => Array.isArray(v) && v.length >= 2 && v.length <= 3 && num(v[0]) && num(v[1]) && Math.abs(v[0] as number) <= 180 && Math.abs(v[1] as number) <= 90
const pts = (v: V, min: number) => Array.isArray(v) && v.length >= min && v.length <= MAX_PTS && v.every(pt)
const opt = (v: V, f: (x: V) => boolean) => v === undefined || v === null || f(v)
const oneOf = (...xs: string[]) => (v: V) => typeof v === 'string' && xs.includes(v)
const color = (v: V) => str(v, 32)

type Check = (v: Record<string, V>) => string | null
const need = (ok: boolean, msg: string) => (ok ? null : msg)
const first = (...xs: (string | null)[]) => xs.find((x) => x) ?? null

const floor = (f: V) => isObj(f) && int(f.level) && str(f.name, 100) && opt(f.color, color) && opt(f.height, (h) => num(h) && (h as number) > 0 && (h as number) < 100) &&
  opt(f.plan, (p) => isObj(p) && str(p.file, 64) && pt(p.center) && num(p.width) && num(p.ratio) && num(p.rot) && num(p.opacity))

const props = (v: Record<string, V>) => (isObj(v.properties) ? v.properties : {}) as Record<string, V>
const feature = (v: Record<string, V>, geom: string) => need(v.type === 'Feature' && isObj(v.geometry) && v.geometry.type === geom && isObj(v.properties), `bukan Feature ${geom}`)
const placed = (p: Record<string, V>) => need(id(p.id) && id(p.building) && int(p.level), 'id/gedung/lantai tidak valid')

const CHECKS: Record<Kind, Check> = {
  buildings: (v) => need(id(v.id) && str(v.name) && pt(v.center) && num(v.zoom) && pts(v.outline, 3) && opt(v.holes, (h) => Array.isArray(h) && h.length <= 100 && h.every((r) => pts(r, 3))) &&
    Array.isArray(v.floors) && v.floors.length >= 1 && v.floors.length <= 200 && v.floors.every(floor) && opt(v.color, color), 'gedung tidak valid'),
  rooms: (v) => {
    const p = props(v), g = v.geometry as Record<string, V> | undefined
    return first(feature(v, 'Polygon'), placed(p),
      need(Array.isArray(g?.coordinates) && (g.coordinates as V[]).length >= 1 && (g.coordinates as V[]).length <= 100 && (g.coordinates as V[]).every((r) => pts(r, 4)), 'poligon tidak valid'),
      need(oneOf('room', 'corridor', 'stair', 'void')(p.kind) && str(p.name) && opt(p.stair, id) && opt(p.seq, int) && opt(p.code, (x) => str(x, 40)) && opt(p.use, (x) => str(x, 100)) && opt(p.capacity, num) && opt(p.color, color), 'properti ruangan tidak valid'))
  },
  devices: (v) => {
    const p = props(v), g = v.geometry as Record<string, V> | undefined
    return first(feature(v, 'Point'), placed(p), need(pt(g?.coordinates), 'titik tidak valid'),
      need(oneOf('router', 'switch', 'ap', 'server')(p.type) && str(p.name) && str(p.ip, 100) && oneOf('up', 'down')(p.status) && str(p.room) &&
        opt(p.model, str) && opt(p.mac, (x) => str(x, 40)) && opt(p.ports, (x) => int(x) && (x as number) >= 0) && opt(p.txPower, num) && opt(p.notes, (x) => str(x, 5000)) && opt(p.librenms, (x) => str(x, 200)) &&
        opt(p.portInfo, (x) => isObj(x) && Object.keys(x).length <= 1000), 'properti perangkat tidak valid'))
  },
  links: (v) => need(id(v.id) && id(v.a) && id(v.b) && oneOf('utp', 'fiber', 'wireless')(v.kind) && opt(v.via, (x) => pts(x, 0)) && opt(v.route, oneOf('straight', 'orth')) &&
    opt(v.portA, (x) => str(x, 40)) && opt(v.portB, (x) => str(x, 40)) && opt(v.label, str), 'kabel tidak valid'),
  doors: (v) => {
    const p = props(v), g = v.geometry as Record<string, V> | undefined
    return first(feature(v, 'LineString'), placed(p), need(pts(g?.coordinates, 2), 'garis pintu tidak valid'), need(id(p.room) && num(p.width) && (p.width as number) > 0 && (p.width as number) < 50, 'properti pintu tidak valid'))
  },
}

// Relasi: entitas harus menunjuk ke gedung/perangkat/ruangan yang ada (dicek terhadap isi dokumen setelah transaksi)
function relation(doc: Doc, kind: Kind, v: Record<string, V>): string | null {
  const has = (k: Kind, key: V) => doc.getMap(k).has(String(key))
  if (kind === 'links') return need(has('devices', v.a) && has('devices', v.b), 'ujung kabel tidak ada')
  if (kind === 'buildings') return null
  const p = props(v)
  return first(need(has('buildings', p.building), 'gedung tidak ada'), kind === 'doors' ? need(has('rooms', p.room), 'ruangan pintu tidak ada') : null)
}

export function checkEntity(doc: Doc, kind: Kind, key: string, v: V): string | null {
  if (!isObj(v)) return 'bukan objek'
  if (idOf(kind, v) !== key) return 'kunci tidak sama dengan id'
  let size = 0
  try { size = JSON.stringify(v).length } catch { return 'tidak bisa diserialisasi' }
  if (size > MAX_JSON) return 'terlalu besar'
  return CHECKS[kind](v) ?? relation(doc, kind, v)
}

export interface Who { name: string; role: string }

// Pengirim sebuah transaksi. y-websocket memakai objek koneksi sebagai origin; server sendiri memakai SERVER / RESTORE.
// Gagal tertutup: origin lain (mis. y-websocket versi baru yang berganti origin) = pengirim tak dikenal berperan viewer,
// jadi perubahannya dikembalikan dan tercatat, bukan lolos tanpa validasi. null = transaksi server yang dipercaya.
export const UNKNOWN: Who = { name: 'koneksi tak dikenal', role: 'viewer' }
export const makeWhoOf = (conns: WeakMap<object, Who>) => (origin: unknown): Who | null =>
  origin === SERVER || origin === RESTORE ? null : typeof origin === 'object' && origin !== null ? conns.get(origin) ?? UNKNOWN : UNKNOWN

// Pasang validator. whoOf(origin) = pengguna di balik transaksi (null = server sendiri).
export function attachValidator(doc: Doc, whoOf: (origin: unknown) => Who | null, log: (s: string) => void) {
  const g = globalThis as { netmapValidator?: boolean }
  if (g.netmapValidator) return
  g.netmapValidator = true
  type Fix = { kind: Kind; key: string; old: V; why: string; who: string }
  let fixes: Fix[] = []
  const logArr = doc.getArray<{ t: number; u: string; x: string }>('log')
  let logFix: { idx: number; who: string }[] = []
  const flush = () => {
    const fx = fixes, lf = logFix
    fixes = []; logFix = []
    if (!fx.length && !lf.length) return
    doc.transact(() => {
      // log: nama pengguna diambil dari sesi, bukan dari klien (indeks dari belakang supaya tidak bergeser)
      for (const { idx, who } of lf.sort((a, b) => b.idx - a.idx)) {
        const e = logArr.get(idx)
        if (e && e.u !== who) { logArr.delete(idx, 1); logArr.insert(idx, [{ ...e, u: who }]) }
      }
      for (const f of fx) {
        const m = doc.getMap(f.kind)
        if (f.old === undefined) m.delete(f.key); else m.set(f.key, f.old)
      }
      const t = Date.now()
      const byWho = new Map<string, Fix[]>()
      fx.forEach((f) => byWho.set(f.who, [...(byWho.get(f.who) ?? []), f]))
      byWho.forEach((list, who) => logArr.push([{ t, u: 'server', x: `menolak ${list.length} perubahan dari ${who}: ${[...new Set(list.map((f) => `${f.kind} (${f.why})`))].slice(0, 3).join(', ')}` }]))
    }, SERVER)
    fx.forEach((f) => log(`netmap: tolak ${f.kind}/${f.key} dari ${f.who}: ${f.why}`))
  }
  for (const kind of KINDS) {
    const m = doc.getMap(kind)
    m.observe((ev: YMapEvent<unknown>) => {
      const who = whoOf(ev.transaction.origin)
      if (!who) return // transaksi server sendiri (seed, impor, restore, validator)
      ev.changes.keys.forEach((ch, key) => {
        if (ch.action === 'delete' && who.role !== 'viewer') return
        const why = who.role === 'viewer' ? 'peran viewer' : m.size > MAX_ENTITIES[kind] && ch.action === 'add' ? 'jumlah maksimum' : checkEntity(doc, kind, key, m.get(key))
        if (why) fixes.push({ kind, key, old: ch.oldValue, why, who: who.name })
      })
      if (fixes.length) queueMicrotask(flush)
    })
  }
  logArr.observe((ev: YArrayEvent<{ t: number; u: string; x: string }>) => {
    const who = whoOf(ev.transaction.origin)
    if (!who) return
    let i = 0
    for (const d of ev.changes.delta) {
      if (d.retain) i += d.retain
      else if (d.insert) for (const e of d.insert as { u: string }[]) { if (e?.u !== who.name) logFix.push({ idx: i, who: who.name }); i++ }
    }
    if (logFix.length) queueMicrotask(flush)
  })
}
