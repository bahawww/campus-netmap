import type { Doc, Transaction, YMapEvent, YArrayEvent } from 'yjs'
import { KINDS, RESTORE, SERVER, idOf, type Kind } from './kinds.ts'
import { checkPin, expectedPinAuthor } from './pins.ts'

// Validasi di server: setiap perubahan dari koneksi WebSocket diperiksa per entitas.
// Entitas yang tidak valid dikembalikan ke nilai sebelumnya (atau dihapus bila baru), lalu dicatat di log riwayat.
// Bentuk data mengikuti src/types.ts. Properti tambahan dibiarkan (kompatibel ke depan), tetapi ukurannya dibatasi.

const MAX_ENTITIES: Record<Kind, number> = { buildings: 500, rooms: 50_000, devices: 20_000, links: 40_000, doors: 50_000, pins: 5_000, views: 500 }
const MAX_JSON = 256 * 1024 // satu entitas (outline/denah besar masih muat)
const MAX_PTS = 5000
const MAX_LOG_X = 500 // teks satu entri log dari klien
const MAX_LOG_ENTRY = 1024 // satu entri log dari klien (JSON)

type V = unknown
const isObj = (v: V): v is Record<string, V> => typeof v === 'object' && v !== null && !Array.isArray(v)
const num = (v: V) => typeof v === 'number' && Number.isFinite(v)
const int = (v: V) => Number.isInteger(v) && Math.abs(v as number) <= 1000
const str = (v: V, max = 200) => typeof v === 'string' && v.length <= max
const id = (v: V) => typeof v === 'string' && v.length > 0 && v.length <= 80
const pt = (v: V) => Array.isArray(v) && (v.length === 2 || (v.length === 3 && num(v[2]))) && num(v[0]) && num(v[1]) && Math.abs(v[0] as number) <= 180 && Math.abs(v[1] as number) <= 90 // elemen ke-3 (ketinggian) opsional, wajib angka
const pts = (v: V, min: number) => Array.isArray(v) && v.length >= min && v.length <= MAX_PTS && v.every(pt)
const opt = (v: V, f: (x: V) => boolean) => v === undefined || v === null || f(v)
const oneOf = (...xs: string[]) => (v: V) => typeof v === 'string' && xs.includes(v)
const color = (v: V) => str(v, 32)

type Check = (v: Record<string, V>) => string | null
const need = (ok: boolean, msg: string) => (ok ? null : msg)
const first = (...xs: (string | null)[]) => xs.find((x) => x) ?? null

// Segi empat pin sudut: luas tidak nol dan sisi tidak saling silang (sisi 0-1 vs 2-3, 1-2 vs 3-0)
const cross = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
const segCross = (p: number[], q: number[], r: number[], s: number[]) => cross(p, q, r) * cross(p, q, s) < 0 && cross(r, s, p) * cross(r, s, q) < 0
const quadOk = (c: V) => {
  if (!Array.isArray(c) || c.length !== 4 || !c.every(pt)) return false
  const q = c as number[][]
  const area = Math.abs(q.reduce((a, p, i) => a + p[0] * q[(i + 1) % 4][1] - q[(i + 1) % 4][0] * p[1], 0)) / 2
  return area > 1e-14 && !segCross(q[0], q[1], q[2], q[3]) && !segCross(q[1], q[2], q[3], q[0])
}
const inRange = (lo: number, hi: number) => (x: V) => num(x) && (x as number) >= lo && (x as number) <= hi

const floor = (f: V) => isObj(f) && int(f.level) && str(f.name, 100) && opt(f.color, color) && opt(f.height, (h) => num(h) && (h as number) > 0 && (h as number) < 100) && opt(f.slabDb, inRange(0, 40)) && opt(f.outline, (o) => pts(o, 3)) &&
  opt(f.plan, (p) => isObj(p) && str(p.file, 64) && pt(p.center) && inRange(0.01, 100_000)(p.width) && inRange(1e-3, 1e3)(p.ratio) && inRange(-360, 360)(p.rot) && inRange(0, 1)(p.opacity) &&
    opt(p.locked, (x) => typeof x === 'boolean') && opt(p.hidden, (x) => typeof x === 'boolean') && opt(p.corners, quadOk))

const props = (v: Record<string, V>) => (isObj(v.properties) ? v.properties : {}) as Record<string, V>
const feature = (v: Record<string, V>, geom: string) => need(v.type === 'Feature' && isObj(v.geometry) && v.geometry.type === geom && isObj(v.properties), `bukan Feature ${geom}`)
const placed = (p: Record<string, V>) => need(id(p.id) && id(p.building) && int(p.level), 'id/gedung/lantai tidak valid')

const sectionRange = (r: V) =>
  isObj(r) && typeof r.on === 'boolean' && inRange(0, 1)(r.min) && inRange(0, 1)(r.max) && (r.min as number) <= (r.max as number)
const sectionState = (s: V) =>
  isObj(s) && typeof s.active === 'boolean' && typeof s.box === 'boolean' && sectionRange(s.x) && sectionRange(s.y) && sectionRange(s.z)

const CHECKS: Record<Kind, Check> = {
  buildings: (v) => first(
    need(id(v.id) && str(v.name) && pt(v.center) && inRange(1, 22)(v.zoom) && pts(v.outline, 3) && opt(v.holes, (h) => Array.isArray(h) && h.length <= 100 && h.every((r) => pts(r, 3))) &&
      Array.isArray(v.floors) && v.floors.length >= 1 && v.floors.length <= 200 && v.floors.every(floor) && opt(v.color, color) &&
      opt(v.facade, oneOf('auto', 'glass', 'none')) && opt(v.columns, oneOf('auto', 'corners', 'none')), 'gedung tidak valid'),
    need(!Array.isArray(v.floors) || new Set(v.floors.map((f) => (isObj(f) ? f.level : f))).size === v.floors.length, 'level lantai ganda')),
  rooms: (v) => {
    const p = props(v), g = v.geometry as Record<string, V> | undefined
    return first(feature(v, 'Polygon'), placed(p),
      need(Array.isArray(g?.coordinates) && (g.coordinates as V[]).length >= 1 && (g.coordinates as V[]).length <= 100 && (g.coordinates as V[]).every((r) => pts(r, 4)), 'poligon tidak valid'),
      need(oneOf('room', 'corridor', 'stair', 'void')(p.kind) && str(p.name) && opt(p.stair, id) && opt(p.seq, int) && opt(p.shape, oneOf('straight', 'landing', 'u')) && opt(p.code, (x) => str(x, 40)) && opt(p.use, (x) => str(x, 100)) && opt(p.capacity, inRange(0, 100_000)) && opt(p.color, color) && opt(p.wallMat, oneOf('drywall', 'brick', 'concrete', 'glass')) && opt(p.walls3d, (x) => typeof x === 'boolean'), 'properti ruangan tidak valid'))
  },
  devices: (v) => {
    const p = props(v), g = v.geometry as Record<string, V> | undefined
    return first(feature(v, 'Point'), placed(p), need(pt(g?.coordinates), 'titik tidak valid'),
      need(oneOf('router', 'switch', 'ap', 'server')(p.type) && str(p.name) && str(p.ip, 100) && oneOf('up', 'down')(p.status) && str(p.room) &&
        opt(p.model, str) && opt(p.mac, (x) => str(x, 40)) && opt(p.ports, (x) => int(x) && (x as number) >= 0) && opt(p.txPower, num) && opt(p.poeBudgetW, inRange(0, 2000)) && opt(p.poeDrawW, inRange(0, 100)) && opt(p.band, oneOf('2.4', '5', '6')) && opt(p.channel, (x) => int(x) && (x as number) >= 1 && (x as number) <= 233) && opt(p.notes, (x) => str(x, 5000)) && opt(p.librenms, (x) => str(x, 200)) &&
        opt(p.rack, (x) => str(x, 40)) && opt(p.uPos, (x) => int(x) && (x as number) >= 1 && (x as number) <= 52) && opt(p.uHeight, (x) => int(x) && (x as number) >= 1 && (x as number) <= 10) && opt(p.rackFace, oneOf('front', 'rear')) &&
        opt(p.portInfo, (x) => isObj(x) && Object.keys(x).length <= 1000), 'properti perangkat tidak valid'))
  },
  links: (v) => need(id(v.id) && id(v.a) && id(v.b) && oneOf('utp', 'fiber', 'wireless')(v.kind) && opt(v.via, (x) => pts(x, 0)) && opt(v.route, oneOf('straight', 'orth')) &&
    opt(v.portA, (x) => str(x, 40)) && opt(v.portB, (x) => str(x, 40)) && opt(v.label, str), 'kabel tidak valid'),
  doors: (v) => {
    const p = props(v), g = v.geometry as Record<string, V> | undefined
    return first(feature(v, 'LineString'), placed(p), need(pts(g?.coordinates, 2), 'garis pintu tidak valid'), need(id(p.room) && num(p.width) && (p.width as number) > 0 && (p.width as number) < 50, 'properti pintu tidak valid'))
  },
  pins: checkPin,
  views: (v) => need(
    id(v.id) && str(v.name, 80) && (v.name as string).trim().length > 0 && str(v.bid, 80) &&
    int(v.level) && (v.level as number) >= 0 && (v.level as number) <= 200 &&
    typeof v.is3d === 'boolean' && oneOf('terurai', 'tembus', 'potong')(v.mode) && inRange(0, 3)(v.explode) &&
    typeof v.showCoverage === 'boolean' && typeof v.showLinks === 'boolean' &&
    (v.traceSel === null || (isObj(v.traceSel) && oneOf('dev', 'cable')(v.traceSel.kind) && id(v.traceSel.id))) &&
    Array.isArray(v.center) && v.center.length === 2 && pt(v.center) &&
    inRange(1, 22)(v.zoom) && inRange(0, 85)(v.pitch) && inRange(-180, 180)(v.bearing) &&
    opt(v.colorMode, oneOf('status', 'util', 'latency', 'kind')) &&
    opt(v.section, sectionState),
    'tampilan tidak valid',
  ),
}

// Relasi: entitas harus menunjuk ke gedung/perangkat/ruangan yang ada (dicek terhadap isi dokumen setelah transaksi)
function relation(doc: Doc, kind: Kind, v: Record<string, V>, old?: V): string | null {
  const has = (k: Kind, key: V) => doc.getMap(k).has(String(key))
  if (kind === 'views') {
    if (!v.bid) return null
    const vb = doc.getMap('buildings').get(String(v.bid))
    // lantai preset harus ada di gedungnya (audit S7); preset lama yang levelnya tidak berubah tetap boleh diedit (ganti nama)
    const vo = isObj(old) && old.bid === v.bid && old.level === v.level
    const lvOk = vo || !isObj(vb) || !Array.isArray(vb.floors) || vb.floors.some((f) => isObj(f) && f.level === v.level)
    return first(need(has('buildings', v.bid), 'gedung tampilan tidak ada'), need(lvOk, 'lantai tampilan tidak ada di gedung'))
  }
  if (kind === 'links') return first(need(has('devices', v.a) && has('devices', v.b), 'ujung kabel tidak ada'), need(String(v.a) !== String(v.b), 'kabel ke perangkat itu sendiri'))
  if (kind === 'buildings') {
    // unik + semuanya di [0, n) = tepat 0..n-1 (pigeonhole). Gedung lama yang belum kontigu (data/restore lama) tetap boleh diedit:
    // menolaknya justru merusak, karena operasi lantai menggeser ruangan di transaksi yang sama dan revert hanya per entitas
    const ok = (x: V) => isObj(x) && Array.isArray(x.floors) && x.floors.every((f) => isObj(f) && Number.isInteger(f.level) && (f.level as number) >= 0 && (f.level as number) < (x.floors as V[]).length) && new Set(x.floors.map((f) => (f as Record<string, V>).level)).size === x.floors.length
    return need(ok(v) || (isObj(old) && !ok(old)), 'level lantai harus 0..n-1')
  }
  const p = kind === 'pins' ? v : props(v)
  const b = doc.getMap('buildings').get(String(p.building))
  const op = isObj(old) ? (kind === 'pins' ? old : props(old)) : null
  const same = !!op && op.building === p.building && op.level === p.level // data lama berlevel yatim tetap boleh diedit (geser/ganti nama); hanya pindah ke lantai yang tak ada yang ditolak
  const levelOk = same || !isObj(b) || !Array.isArray(b.floors) || b.floors.some((f) => isObj(f) && f.level === p.level) // lantai harus ada di gedungnya
  return first(need(has('buildings', p.building), 'gedung tidak ada'), need(levelOk, 'lantai tidak ada di gedung'), kind === 'doors' ? need(has('rooms', p.room), 'ruangan pintu tidak ada') : null)
}

// Kunci `gone` (sudah terhapus dari kind) yang masih dirujuk entitas lain di isi dokumen sekarang.
// Dipanggil setelah transaksi selesai, jadi hapus berantai yang sah (gedung + ruangan + perangkat + kabelnya dalam satu transaksi) tidak ditolak.
function stillReferenced(doc: Doc, kind: Kind, gone: Set<string>): Set<string> {
  const hit = new Set<string>()
  const scan = (k: Kind, refs: (v: Record<string, V>) => V[]) => doc.getMap(k).forEach((v) => { if (isObj(v)) for (const r of refs(v)) if (gone.has(String(r))) hit.add(String(r)) })
  if (kind === 'buildings') { for (const k of ['rooms', 'devices', 'doors'] as const) scan(k, (v) => [props(v).building]); scan('pins', (v) => [v.building]); scan('views', (v) => (v.bid ? [v.bid] : [])) }
  if (kind === 'rooms') scan('doors', (v) => [props(v).room])
  if (kind === 'devices') scan('links', (v) => [v.a, v.b])
  return hit
}

// Lantai yang dihapus dari floors[] gedung namun masih dipakai ruangan/perangkat/pintu/pin di level tersebut.
function removedFloorInUse(doc: Doc, bid: string, oldVal: V, curVal: V): boolean {
  if (!isObj(oldVal) || !Array.isArray(oldVal.floors) || !isObj(curVal) || !Array.isArray(curVal.floors)) return false
  const cur = new Set(curVal.floors.filter(isObj).map((f) => f.level))
  const gone = new Set(oldVal.floors.filter(isObj).map((f) => f.level).filter((l) => !cur.has(l)))
  if (!gone.size) return false
  for (const k of ['rooms', 'devices', 'doors', 'pins'] as const) {
    let hit = false
    doc.getMap(k).forEach((v) => {
      if (!hit && isObj(v)) {
        const p = k === 'pins' ? v : props(v)
        if (String(p.building) === bid && gone.has(p.level)) hit = true
      }
    })
    if (hit) return true
  }
  return false
}

export function checkEntity(doc: Doc, kind: Kind, key: string, v: V, old?: V): string | null {
  if (!isObj(v)) return 'bukan objek'
  if (idOf(kind, v) !== key) return 'kunci tidak sama dengan id'
  let size = 0
  try { size = JSON.stringify(v).length } catch { return 'tidak bisa diserialisasi' }
  if (size > MAX_JSON) return 'terlalu besar'
  return CHECKS[kind](v) ?? relation(doc, kind, v, old)
}

export interface Who { name: string; role: string; username?: string }

// Pengirim sebuah transaksi. y-websocket memakai objek koneksi sebagai origin; server sendiri memakai SERVER / RESTORE.
// Gagal tertutup: origin lain (mis. y-websocket versi baru yang berganti origin) = pengirim tak dikenal berperan viewer,
// jadi perubahannya dikembalikan dan tercatat, bukan lolos tanpa validasi. null = transaksi server yang dipercaya.
export const UNKNOWN: Who = { name: 'koneksi tak dikenal', role: 'viewer', username: '' }
export const makeWhoOf = (conns: WeakMap<object, Who>) => (origin: unknown): Who | null =>
  origin === SERVER || origin === RESTORE ? null : typeof origin === 'object' && origin !== null ? conns.get(origin) ?? UNKNOWN : UNKNOWN

// Pasang validator. whoOf(origin) = pengguna di balik transaksi (null = server sendiri).
export function attachValidator(doc: Doc, whoOf: (origin: unknown) => Who | null, log: (s: string) => void) {
  const g = globalThis as { netmapValidator?: boolean }
  if (g.netmapValidator) return
  g.netmapValidator = true
  type Fix = { kind: Kind; key: string; old: V; why: string; who: string; by: string }
  let fixes: Fix[] = []
  type Entry = { t: number; u: string; x: string; by?: string; k?: [string, string][] }
  const logArr = doc.getArray<Entry>('log')
  let logFix: { idx: number; who: string }[] = []
  let pinFix: { key: string; author: string }[] = []
  // Log hanya boleh ditambah di ujung. shadow = isi log sebelum transaksi klien yang sedang diperiksa; dipakai untuk memulihkan.
  let shadow: Entry[] = logArr.toArray()
  let logBad: string | null = null // pengirim yang menghapus / menyisipkan di tengah log
  let logTrim = false
  const MAX_LOG = 500, KEEP_LOG = 400 // dipangkas di sini (bukan oleh klien) supaya penghapusan dari klien bisa ditolak
  // Entri log dari klien: objek kecil { t, u, x }. Teks klien terpanjang ("hapus perangkat "<nama 200>") jauh di bawah batas ini.
  // Entri lain (bukan objek, x bukan teks, atau besar) ditolak seperti sisipan di tengah: log dipulihkan dari shadow.
  const logEntryOk = (e: unknown) => {
    if (!isObj(e) || !num(e.t) || typeof e.x !== 'string' || e.x.length > MAX_LOG_X) return false
    try { return JSON.stringify(e).length <= MAX_LOG_ENTRY } catch { return false }
  }
  const flush = () => {
    const fx = fixes, lf = logFix, pf = pinFix, bad = logBad, trim = logTrim
    fixes = []; logFix = []; pinFix = []; logBad = null; logTrim = false
    if (!fx.length && !lf.length && !pf.length && !bad && !trim) return
    doc.transact(() => {
      if (bad) { logArr.delete(0, logArr.length); logArr.insert(0, shadow); logArr.push([{ t: Date.now(), u: 'server', x: `menolak perubahan log (hanya boleh ditambah) dari ${bad}` }]) }
      else if (trim && logArr.length > MAX_LOG) logArr.delete(0, logArr.length - KEEP_LOG)
      // log: nama pengguna diambil dari sesi, bukan dari klien (indeks dari belakang supaya tidak bergeser)
      for (const { idx, who } of bad ? [] : lf.sort((a, b) => b.idx - a.idx)) {
        const e = logArr.get(idx)
        if (e && e.u !== who) { logArr.delete(idx, 1); logArr.insert(idx, [{ ...e, u: who }]) }
      }
      // pin: penulis diambil dari sesi server, bukan dari klien
      const pm = doc.getMap('pins')
      for (const { key, author } of pf) {
        const cur = pm.get(key)
        if (isObj(cur) && cur.author !== author) pm.set(key, { ...cur, author })
      }
      for (const f of fx) {
        const m = doc.getMap(f.kind)
        if (f.old === undefined) m.delete(f.key); else m.set(f.key, f.old)
      }
      // Revert per entitas: entitas baru yang ditolak bisa sudah dirujuk entitas sah di transaksi yang sama (ruangan → gedung baru,
      // kabel → perangkat baru). Kunci itu tidak ada sebelum transaksi, jadi perujuknya pasti juga baru: buang berantai sampai tetap (invarian 2)
      let gone = fx.filter((f) => f.old === undefined).map((f) => [f.kind, f.key] as const)
      while (gone.length) {
        const hit = (k: Kind) => new Set(gone.filter(([gk]) => gk === k).map(([, key]) => key))
        const bs = hit('buildings'), rs = hit('rooms'), ds = hit('devices')
        const next: (readonly [Kind, string])[] = []
        const sweep = (k: Kind, refs: (v: Record<string, V>) => V[], set: Set<string>) => {
          if (!set.size) return
          const m = doc.getMap(k)
          m.forEach((v, key) => { if (isObj(v) && refs(v).some((r) => set.has(String(r)))) { m.delete(key); next.push([k, key]); fx.push({ kind: k, key, old: undefined, why: 'merujuk entitas yang ditolak', who: fx[0].who, by: fx[0].by }) } })
        }
        for (const k of ['rooms', 'devices', 'doors'] as const) sweep(k, (v) => [props(v).building], bs)
        sweep('pins', (v) => [v.building], bs)
        sweep('views', (v) => (v.bid ? [v.bid] : []), bs)
        sweep('doors', (v) => [props(v).room], rs)
        sweep('links', (v) => [v.a, v.b], ds)
        gone = next
      }
      const t = Date.now()
      const byWho = new Map<string, Fix[]>()
      // dikelompokkan per username (nama tampilan bisa sama); by + k dibaca klien untuk toast dan kedipan peta
      fx.forEach((f) => byWho.set(f.by, [...(byWho.get(f.by) ?? []), f]))
      byWho.forEach((list, by) => logArr.push([{ t, u: 'server', x: `menolak ${list.length} perubahan dari ${list[0].who}: ${[...new Set(list.map((f) => `${f.kind} (${f.why})`))].slice(0, 3).join(', ')}`, by, k: list.slice(0, 50).map((f) => [f.kind, f.key]) }]))
    }, SERVER)
    fx.forEach((f) => log(`netmap: tolak ${f.kind}/${f.key} dari ${f.who}: ${f.why}`))
  }
  for (const kind of KINDS) {
    const m = doc.getMap(kind)
    m.observe((ev: YMapEvent<unknown>) => {
      const who = whoOf(ev.transaction.origin)
      if (!who) return // transaksi server sendiri (seed, impor, restore, validator)
      const gone = new Map<string, unknown>()
      ev.changes.keys.forEach((ch, key) => {
        if (ch.action === 'delete' && who.role !== 'viewer') { gone.set(key, ch.oldValue); return } // diperiksa di bawah terhadap isi akhir transaksi
        const cur = m.get(key)
        const why = who.role === 'viewer'
          ? 'peran viewer'
          : m.size > MAX_ENTITIES[kind] && ch.action === 'add'
            ? 'jumlah maksimum'
            : checkEntity(doc, kind, key, cur, ch.oldValue)
              ?? (kind === 'buildings' && ch.action === 'update' && removedFloorInUse(doc, key, ch.oldValue, cur) ? 'lantai masih dirujuk entitas lain' : null)
        if (why) fixes.push({ kind, key, old: ch.oldValue, why, who: who.name, by: who.username ?? '' })
        else if (kind === 'pins' && isObj(cur)) {
          const author = expectedPinAuthor(ch.action, ch.oldValue, who.name)
          if (cur.author !== author) pinFix.push({ key, author })
        }
      })
      // Hapus yang meninggalkan rujukan menggantung (klien sah menghapus berantai dalam satu transaksi) dikembalikan
      if (gone.size) stillReferenced(doc, kind, new Set(gone.keys())).forEach((key) => fixes.push({ kind, key, old: gone.get(key), why: 'masih dirujuk entitas lain', who: who.name, by: who.username ?? '' }))
      if (fixes.length || pinFix.length) queueMicrotask(flush)
    })
  }
  logArr.observe((ev: YArrayEvent<Entry>) => {
    const who = whoOf(ev.transaction.origin)
    if (!who) { if (!logBad) shadow = logArr.toArray(); return }
    const delta = ev.changes.delta
    let i = 0
    for (const d of delta) {
      if (d.retain) i += d.retain
      else if (d.insert) for (const e of d.insert as { u: string }[]) { if (!logEntryOk(e)) logBad ??= who.name; else if (e.u !== who.name) logFix.push({ idx: i, who: who.name }); i++ }
    }
    // sah = satu sisipan yang berakhir di ujung log, tanpa penghapusan (delta tidak memuat retain penutup, jadi bandingkan dengan panjang log)
    if (delta.some((d) => d.delete) || delta.filter((d) => d.insert).length > 1 || (delta.length && i !== logArr.length)) logBad ??= who.name
    if (!logBad) { shadow = logArr.toArray(); if (logArr.length > MAX_LOG) logTrim = true }
    if (logFix.length || logBad || logTrim) queueMicrotask(flush)
  })
  // Root Yjs di luar KINDS + log tidak dikenal aplikasi tapi tetap tersimpan dan disebar: dikosongkan dan dicatat
  doc.on('afterTransaction', (tr: Transaction) => {
    const who = whoOf(tr.origin)
    if (!who) return
    const stray = [...tr.changed.keys()].map((t) => [...doc.share].find(([, v]) => v === t)?.[0]).filter((n): n is string => n !== undefined && n !== 'log' && !(KINDS as readonly string[]).includes(n))
    if (!stray.length) return
    queueMicrotask(() => doc.transact((t) => {
      // tipe root tidak punya bentuk (Map/Array) yang pasti, jadi hapus item-nya langsung (_map = kunci, _start = daftar)
      type It = { deleted: boolean; right: It | null; delete: (t: Transaction) => void }
      for (const n of stray) {
        const r = doc.share.get(n) as unknown as { _start: It | null; _map: Map<string, It> }
        for (let it = r._start; it; it = it.right) if (!it.deleted) it.delete(t)
        r._map.forEach((it) => { if (!it.deleted) it.delete(t) })
      }
      logArr.push([{ t: Date.now(), u: 'server', x: `menolak tipe tak dikenal ${stray.join(', ')} dari ${who.name}` }])
    }, SERVER))
    log(`netmap: tolak tipe tak dikenal ${stray.join(', ')} dari ${who.name}`)
  })
}
