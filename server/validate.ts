import type { Doc, Transaction, YMapEvent, YArrayEvent } from 'yjs'
import { KINDS, RESTORE, SERVER, idOf, type Kind } from './kinds.ts'

type V = unknown
const isObj = (v: V): v is Record<string, V> => typeof v === 'object' && v !== null && !Array.isArray(v)
const num = (v: V) => typeof v === 'number' && Number.isFinite(v)
const int = (v: V) => Number.isInteger(v) && Math.abs(v as number) <= 1000
const id = (v: V) => typeof v === 'string' && v.length > 0 && v.length <= 80
const pt = (v: V) => Array.isArray(v) && (v.length === 2 || (v.length === 3 && num(v[2]))) && num(v[0]) && num(v[1]) && Math.abs(v[0] as number) <= 180 && Math.abs(v[1] as number) <= 90
const opt = (v: V, f: (x: V) => boolean) => v === undefined || v === null || f(v)
const inRange = (lo: number, hi: number) => (x: V) => num(x) && (x as number) >= lo && (x as number) <= hi

// Validasi di server: setiap perubahan dari koneksi WebSocket diperiksa per entitas.
// Entitas yang tidak valid dikembalikan ke nilai sebelumnya (atau dihapus bila baru), lalu dicatat di log riwayat.
// Bentuk data mengikuti src/types.ts. Properti tambahan dibiarkan (kompatibel ke depan), tetapi ukurannya dibatasi.

const MAX_ENTITIES: Record<Kind, number> = { buildings: 500, rooms: 50_000, devices: 20_000, links: 40_000, doors: 50_000, views: 500 }
const MAX_VLANS = 4094
const MAX_SITE_KEYS = 100
const META_MAPS = new Set(['vlans', 'site'])
const MAX_JSON = 256 * 1024 // satu entitas (outline/denah besar masih muat)
const MAX_PTS = 5000
const MAX_LOG_X = 500 // teks satu entri log dari klien
const MAX_LOG_ENTRY = 1024 // satu entri log dari klien (JSON)

const str = (v: V, max = 200) => typeof v === 'string' && v.length <= max
const pts = (v: V, min: number) => Array.isArray(v) && v.length >= min && v.length <= MAX_PTS && v.every(pt)
const oneOf = (...xs: string[]) => (v: V) => typeof v === 'string' && xs.includes(v)
const color = (v: V) => str(v, 32)
const vlanId = (v: V) => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 4094

type Check = (v: Record<string, V>) => string | null
const need = (ok: boolean, msg: string) => (ok ? null : msg)
const first = (...xs: (string | null)[]) => xs.find((x) => x) ?? null

// Geometri poligon (selaras dengan shared/geo.ts dan server/mcpMap.ts; tidak mengimpor src/ atau mcpMap.ts)
type Pt2 = [number, number]
const EPS_SEG = 1e-12
const cross = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
const segCross = (p: number[], q: number[], r: number[], s: number[]) => cross(p, q, r) * cross(p, q, s) < 0 && cross(r, s, p) * cross(r, s, q) < 0
const segProj = (p: Pt2, a: Pt2, b: Pt2) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0
  return { t, d: Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) }
}
const openRing = (raw: unknown[]): Pt2[] => {
  const r = raw.map((p) => [(p as number[])[0], (p as number[])[1]] as Pt2)
  return r.length > 1 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1] ? r.slice(0, -1) : r
}
// Buang simpul berurutan yang identik (data lama GeoJSON kadang menggandakan titik penutup)
const dedupRing = (r: Pt2[]): Pt2[] => r.filter((p, i) => {
  const q = r[(i + 1) % r.length]
  return Math.abs(p[0] - q[0]) > EPS_SEG || Math.abs(p[1] - q[1]) > EPS_SEG
})
const pointInRing = (p: Pt2, ring: Pt2[]) => {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j]
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}
const distToRing = (p: Pt2, ring: Pt2[]) => {
  let min = Infinity
  for (let i = 0; i < ring.length; i++) min = Math.min(min, segProj(p, ring[i], ring[(i + 1) % ring.length]).d)
  return min
}
const inRing = (p: Pt2, ring: Pt2[]) => pointInRing(p, ring) || distToRing(p, ring) < 2e-7
const simpleRing = (r: Pt2[]): boolean => {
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
const ringInRing = (inner: Pt2[], outer: Pt2[]): boolean => {
  for (let i = 0; i < inner.length; i++) {
    const p = inner[i], q = inner[(i + 1) % inner.length]
    if (!inRing(p, outer)) return false
    const ts = [0, 1]
    for (let j = 0; j < outer.length; j++) {
      const c = outer[j], d = outer[(j + 1) % outer.length]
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
const simplePts = (v: V, min: number) => pts(v, min) && simpleRing(dedupRing(openRing(v as unknown[])))

// Segi empat pin sudut: luas tidak nol dan sisi tidak saling silang (sisi 0-1 vs 2-3, 1-2 vs 3-0)
const quadOk = (c: V) => {
  if (!Array.isArray(c) || c.length !== 4 || !c.every(pt)) return false
  const q = c as number[][]
  const area = Math.abs(q.reduce((a, p, i) => a + p[0] * q[(i + 1) % 4][1] - q[(i + 1) % 4][0] * p[1], 0)) / 2
  return area > 1e-14 && !segCross(q[0], q[1], q[2], q[3]) && !segCross(q[1], q[2], q[3], q[0])
}

const floor = (f: V) => isObj(f) && int(f.level) && str(f.name, 100) && opt(f.color, color) && opt(f.height, (h) => num(h) && (h as number) > 0 && (h as number) < 100) && opt(f.slabDb, inRange(0, 40)) && opt(f.outline, (o) => simplePts(o, 3)) &&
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
    need(id(v.id) && str(v.name) && pt(v.center) && inRange(1, 22)(v.zoom) && simplePts(v.outline, 3) && opt(v.holes, (h) => Array.isArray(h) && h.length <= 100 && h.every((r) => simplePts(r, 3))) &&
      Array.isArray(v.floors) && v.floors.length >= 1 && v.floors.length <= 200 && v.floors.every(floor) && opt(v.color, color) && opt(v.site, (x) => str(x, 100)) &&
      opt(v.facade, oneOf('auto', 'glass', 'none')) && opt(v.columns, oneOf('auto', 'corners', 'none')), 'gedung tidak valid'),
    need(!Array.isArray(v.floors) || new Set(v.floors.map((f) => (isObj(f) ? f.level : f))).size === v.floors.length, 'level lantai ganda')),
  rooms: (v) => {
    const p = props(v), g = v.geometry as Record<string, V> | undefined
    return first(feature(v, 'Polygon'), placed(p),
      need(Array.isArray(g?.coordinates) && (g.coordinates as V[]).length >= 1 && (g.coordinates as V[]).length <= 100 && (g.coordinates as V[]).every((r) => simplePts(r, 4)), 'poligon tidak valid'),
      need(oneOf('room', 'corridor', 'stair', 'void')(p.kind) && str(p.name) && opt(p.stair, id) && opt(p.seq, int) && opt(p.shape, oneOf('straight', 'landing', 'u')) && opt(p.code, (x) => str(x, 40)) && opt(p.use, (x) => str(x, 100)) && opt(p.capacity, inRange(0, 100_000)) && opt(p.color, color) && opt(p.wallMat, oneOf('drywall', 'brick', 'concrete', 'glass')) && opt(p.walls3d, (x) => typeof x === 'boolean'), 'properti ruangan tidak valid'))
  },
  devices: (v) => {
    const p = props(v), g = v.geometry as Record<string, V> | undefined
    return first(feature(v, 'Point'), placed(p), need(pt(g?.coordinates), 'titik tidak valid'),
      need(oneOf('router', 'switch', 'ap', 'server', 'ups', 'patch')(p.type) && str(p.name) && str(p.ip, 100) && oneOf('up', 'down')(p.status) && str(p.room) &&
        opt(p.model, str) && opt(p.mac, (x) => str(x, 40)) && opt(p.ports, (x) => int(x) && (x as number) >= 0) && opt(p.txPower, num) && opt(p.poeBudgetW, inRange(0, 2000)) && opt(p.poeDrawW, inRange(0, 100)) && opt(p.band, oneOf('2.4', '5', '6')) && opt(p.channel, (x) => int(x) && (x as number) >= 1 && (x as number) <= 233) && opt(p.notes, (x) => str(x, 5000)) && opt(p.librenms, (x) => str(x, 200)) &&
        opt(p.vendor, (x) => str(x, 60)) && opt(p.poweredBy, (x) => x === '' || id(x)) && opt(p.mgmtVlan, vlanId) && opt(p.capacityVa, inRange(0, 1_000_000)) && opt(p.runtimeMin, inRange(0, 10_080)) &&
        opt(p.rack, (x) => str(x, 40)) && opt(p.uPos, (x) => int(x) && (x as number) >= 1 && (x as number) <= 52) && opt(p.uHeight, (x) => int(x) && (x as number) >= 1 && (x as number) <= 10) && opt(p.rackFace, oneOf('front', 'rear')) &&
        opt(p.portInfo, (x) => isObj(x) && Object.keys(x).length <= 1000), 'properti perangkat tidak valid'))
  },
  links: (v) => need(id(v.id) && id(v.a) && id(v.b) && oneOf('utp', 'fiber', 'wireless')(v.kind) && opt(v.via, (x) => pts(x, 0)) && opt(v.route, oneOf('straight', 'orth')) &&
    opt(v.portA, (x) => str(x, 40)) && opt(v.portB, (x) => str(x, 40)) && opt(v.label, str) &&
    opt(v.speedMbps, inRange(1, 1_000_000)) && opt(v.mode, oneOf('access', 'trunk', 'routed')) &&
    opt(v.vlans, (x) => Array.isArray(x) && x.length <= MAX_VLANS && x.every(vlanId)), 'kabel tidak valid'),
  doors: (v) => {
    const p = props(v), g = v.geometry as Record<string, V> | undefined
    return first(feature(v, 'LineString'), placed(p), need(pts(g?.coordinates, 2), 'garis pintu tidak valid'), need(id(p.room) && num(p.width) && (p.width as number) > 0 && (p.width as number) < 50, 'properti pintu tidak valid'))
  },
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

export function checkMetaEntity(kind: 'vlans' | 'site', key: string, v: V): string | null {
  if (!id(key)) return 'kunci tidak valid'
  let size = 0
  try { size = JSON.stringify(v).length } catch { return 'tidak bisa diserialisasi' }
  if (size > MAX_JSON) return 'terlalu besar'
  if (kind === 'vlans') {
    if (!isObj(v)) return 'bukan objek'
    if (!vlanId(v.id) || String(v.id) !== key) return 'id VLAN harus 1..4094 dan sama dengan kunci'
    if (!str(v.name, 80) || !(v.name as string).trim().length) return 'nama VLAN tidak valid'
    if (!opt(v.color, color) || !opt(v.subnet, (x) => str(x, 64)) || !opt(v.gateway, (x) => str(x, 64)) || !opt(v.notes, (x) => str(x, 500))) return 'properti VLAN tidak valid'
    return null
  }
  if (key === 'name') return str(v, 120) && (v as string).trim().length > 0 ? null : 'nama situs tidak valid'
  if (key === 'center') return pt(v) ? null : 'titik tengah situs tidak valid'
  if (key === 'zoom') return inRange(1, 22)(v) ? null : 'zoom situs tidak valid'
  if (key === 'slaTarget') return inRange(0.01, 100)(v) ? null : 'target SLA tidak valid'
  if (v === undefined) return 'nilai kosong'
  return null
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
    const outlineOk = Array.isArray(v.outline) && pts(v.outline, 3) && Array.isArray(v.floors)
      ? v.floors.every((f) => !isObj(f) || !Array.isArray(f.outline) || !pts(f.outline, 3) || ringInRing(dedupRing(openRing(f.outline)), dedupRing(openRing(v.outline as unknown[]))))
      : true
    return first(need(ok(v) || (isObj(old) && !ok(old)), 'level lantai harus 0..n-1'), need(outlineOk, 'denah lantai di luar denah gedung'))
  }
  const p = props(v)
  const b = doc.getMap('buildings').get(String(p.building))
  const op = isObj(old) ? props(old) : null
  const same = !!op && op.building === p.building && op.level === p.level // data lama berlevel yatim tetap boleh diedit (geser/ganti nama); hanya pindah ke lantai yang tak ada yang ditolak
  const levelOk = same || !isObj(b) || !Array.isArray(b.floors) || b.floors.some((f) => isObj(f) && f.level === p.level) // lantai harus ada di gedungnya
  let roomInFloor: string | null = null
  if (kind === 'rooms' && isObj(b) && Array.isArray(b.outline) && pts(b.outline, 3)) {
    const sameGeom = same && isObj(old) && JSON.stringify(old.geometry) === JSON.stringify(v.geometry)
    if (!sameGeom) {
      const fl = Array.isArray(b.floors) ? b.floors.find((f) => isObj(f) && f.level === p.level) : undefined
      const outerRaw = isObj(fl) && Array.isArray(fl.outline) && (fl.outline as V[]).length >= 3 ? fl.outline : b.outline
      const coords = isObj(v.geometry) && Array.isArray(v.geometry.coordinates) ? v.geometry.coordinates[0] : undefined
      if (Array.isArray(outerRaw) && pts(outerRaw, 3) && Array.isArray(coords) && pts(coords, 4)) {
        if (!ringInRing(dedupRing(openRing(coords)), dedupRing(openRing(outerRaw)))) roomInFloor = 'ruangan di luar denah lantai/gedung'
      }
    }
  }
  let powerErr: string | null = null
  if (kind === 'devices' && typeof p.poweredBy === 'string' && p.poweredBy.length > 0) {
    const samePow = !!op && op.poweredBy === p.poweredBy
    if (p.poweredBy === String(p.id)) powerErr = 'perangkat tidak bisa ditenagai dirinya sendiri'
    else if (!samePow && !has('devices', p.poweredBy)) powerErr = 'sumber daya poweredBy tidak ada'
  }
  return first(need(has('buildings', p.building), 'gedung tidak ada'), need(levelOk, 'lantai tidak ada di gedung'), roomInFloor, powerErr, kind === 'doors' ? need(has('rooms', p.room), 'ruangan pintu tidak ada') : null)
}

// Kunci `gone` (sudah terhapus dari kind) yang masih dirujuk entitas lain di isi dokumen sekarang.
// Dipanggil setelah transaksi selesai, jadi hapus berantai yang sah (gedung + ruangan + perangkat + kabelnya dalam satu transaksi) tidak ditolak.
function stillReferenced(doc: Doc, kind: Kind, gone: Set<string>): Set<string> {
  const hit = new Set<string>()
  const scan = (k: Kind, refs: (v: Record<string, V>) => V[]) => doc.getMap(k).forEach((v) => { if (isObj(v)) for (const r of refs(v)) if (gone.has(String(r))) hit.add(String(r)) })
  if (kind === 'buildings') { for (const k of ['rooms', 'devices', 'doors'] as const) scan(k, (v) => [props(v).building]); scan('views', (v) => (v.bid ? [v.bid] : [])) }
  if (kind === 'rooms') scan('doors', (v) => [props(v).room])
  if (kind === 'devices') { scan('links', (v) => [v.a, v.b]); scan('devices', (v) => (props(v).poweredBy ? [props(v).poweredBy] : [])) }
  return hit
}

// Lantai yang dihapus dari floors[] gedung namun masih dipakai ruangan/perangkat/pintu/tampilan di level tersebut.
function removedFloorInUse(doc: Doc, bid: string, oldVal: V, curVal: V): boolean {
  if (!isObj(oldVal) || !Array.isArray(oldVal.floors) || !isObj(curVal) || !Array.isArray(curVal.floors)) return false
  const cur = new Set(curVal.floors.filter(isObj).map((f) => f.level))
  const gone = new Set(oldVal.floors.filter(isObj).map((f) => f.level).filter((l) => !cur.has(l)))
  if (!gone.size) return false
  for (const k of ['rooms', 'devices', 'doors'] as const) {
    let hit = false
    doc.getMap(k).forEach((v) => {
      if (!hit && isObj(v)) {
        const p = props(v)
        if (String(p.building) === bid && gone.has(p.level)) hit = true
      }
    })
    if (hit) return true
  }
  let viewHit = false
  doc.getMap('views').forEach((v) => {
    if (!viewHit && isObj(v) && String(v.bid) === bid && gone.has(v.level)) viewHit = true
  })
  return viewHit
}

export function checkEntity(doc: Doc, kind: Kind, key: string, v: V, old?: V): string | null {
  if (!isObj(v)) return 'bukan objek'
  if (idOf(kind, v) !== key) return 'kunci tidak sama dengan id'
  let size = 0
  try { size = JSON.stringify(v).length } catch { return 'tidak bisa diserialisasi' }
  if (size > MAX_JSON) return 'terlalu besar'
  return CHECKS[kind](v) ?? relation(doc, kind, v, old)
}

export interface Who { name: string; role: string; username?: string; allowedBuildings?: string[] | null }
export interface ValidatorOptions { allowedBuildingsOf?: (who: Who) => string[] | null | undefined }

function buildingsOfEntity(doc: Doc, kind: Kind, key: string, v: V): string[] | null {
  if (!isObj(v)) return []
  if (kind === 'buildings') return [key]
  if (kind === 'views') return typeof v.bid === 'string' && v.bid ? [v.bid] : null
  if (kind === 'links') {
    const out: string[] = []
    for (const refId of [v.a, v.b]) {
      const d = doc.getMap('devices').get(String(refId))
      if (isObj(d) && props(d).building !== undefined) out.push(String(props(d).building))
    }
    return out
  }
  const p = props(v)
  return p.building !== undefined ? [String(p.building)] : []
}

function allowedFor(who: Who, allowed: string[] | null | undefined, doc: Doc, kind: Kind, key: string, cur: V, old: V): boolean {
  if (who.role === 'admin' || allowed === null || allowed === undefined) return true
  const allow = new Set(allowed)
  for (const val of [old, cur]) {
    if (val === undefined) continue
    const bs = buildingsOfEntity(doc, kind, key, val)
    if (bs === null) return false
    if (bs.some((b) => !allow.has(b))) return false
  }
  return true
}

// Pengirim sebuah transaksi. y-websocket memakai objek koneksi sebagai origin; server sendiri memakai SERVER / RESTORE.
// Gagal tertutup: origin lain (mis. y-websocket versi baru yang berganti origin) = pengirim tak dikenal berperan viewer,
// jadi perubahannya dikembalikan dan tercatat, bukan lolos tanpa validasi. null = transaksi server yang dipercaya.
export const UNKNOWN: Who = { name: 'koneksi tak dikenal', role: 'viewer', username: '' }
export const makeWhoOf = (conns: WeakMap<object, Who>) => (origin: unknown): Who | null =>
  origin === SERVER || origin === RESTORE ? null : typeof origin === 'object' && origin !== null ? conns.get(origin) ?? UNKNOWN : UNKNOWN

// Pasang validator. whoOf(origin) = pengguna di balik transaksi (null = server sendiri).
export function attachValidator(doc: Doc, whoOf: (origin: unknown) => Who | null, log: (s: string) => void, opts?: ValidatorOptions) {
  const g = globalThis as { netmapValidator?: boolean }
  if (g.netmapValidator) return
  g.netmapValidator = true
  type AnyKind = Kind | 'vlans' | 'site'
  type Fix = { kind: AnyKind; key: string; old: V; why: string; who: string; by: string }
  type Snap = { kind: AnyKind; key: string; old: V; who: Who }
  let fixes: Fix[] = []
  const txSnaps = new Map<Transaction, Map<string, Snap>>()
  const floorRollback = new Set<Transaction>()
  const resolveAllowed = (who: Who) => (who.role === 'admin' ? null : who.allowedBuildings !== undefined ? who.allowedBuildings : opts?.allowedBuildingsOf?.(who))
  const recordSnap = (tr: Transaction, kind: AnyKind, key: string, old: V, who: Who) => {
    let m = txSnaps.get(tr)
    if (!m) { m = new Map(); txSnaps.set(tr, m) }
    const sk = `${kind}/${key}`
    if (!m.has(sk)) m.set(sk, { kind, key, old, who })
  }
  type Entry = { t: number; u: string; x: string; by?: string; k?: [string, string][] }
  const logArr = doc.getArray<Entry>('log')
  let logFix: { idx: number; who: string }[] = []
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
    const fx = fixes, lf = logFix, bad = logBad, trim = logTrim
    const snaps = [...txSnaps.entries()], rollbacks = new Set(floorRollback)
    fixes = []; logFix = []; logBad = null; logTrim = false
    txSnaps.clear(); floorRollback.clear()
    // Bila ada mutasi lantai yang gagal removedFloorInUse dalam transaksi, kembalikan seluruh kunci entitas di transaksi itu secara atomik
    const fixedKeys = new Set(fx.map((f) => `${f.kind}/${f.key}`))
    for (const [tr, snapMap] of snaps) {
      if (!rollbacks.has(tr)) continue
      for (const [sk, s] of snapMap) {
        if (fixedKeys.has(sk)) continue
        fixedKeys.add(sk)
        fx.push({ kind: s.kind, key: s.key, old: s.old, why: 'transaksi lantai dibatalkan secara atomik', who: s.who.name, by: s.who.username ?? '' })
      }
    }
    if (!fx.length && !lf.length && !bad && !trim) return
    doc.transact(() => {
      if (bad) { logArr.delete(0, logArr.length); logArr.insert(0, shadow); logArr.push([{ t: Date.now(), u: 'server', x: `menolak perubahan log (hanya boleh ditambah) dari ${bad}` }]) }
      else if (trim && logArr.length > MAX_LOG) logArr.delete(0, logArr.length - KEEP_LOG)
      // log: nama pengguna diambil dari sesi, bukan dari klien (indeks dari belakang supaya tidak bergeser)
      for (const { idx, who } of bad ? [] : lf.sort((a, b) => b.idx - a.idx)) {
        const e = logArr.get(idx)
        if (e && e.u !== who) { logArr.delete(idx, 1); logArr.insert(idx, [{ ...e, u: who }]) }
      }
      for (const f of fx) {
        const m = doc.getMap(f.kind)
        if (f.old === undefined) m.delete(f.key); else m.set(f.key, f.old)
      }
      // Revert per entitas: entitas baru yang ditolak bisa sudah dirujuk entitas sah di transaksi yang sama (ruangan ke gedung baru,
      // kabel ke perangkat baru). Kunci itu tidak ada sebelum transaksi, jadi perujuknya pasti juga baru: buang berantai sampai tetap (invarian 2)
      let gone = fx.filter((f) => f.old === undefined).map((f) => [f.kind, f.key] as const)
      while (gone.length) {
        const hit = (k: Kind) => new Set(gone.filter(([gk]) => gk === k).map(([, key]) => key))
        const bs = hit('buildings'), rs = hit('rooms'), ds = hit('devices')
        const next: (readonly [AnyKind, string])[] = []
        const sweep = (k: Kind, refs: (v: Record<string, V>) => V[], set: Set<string>) => {
          if (!set.size) return
          const m = doc.getMap(k)
          m.forEach((v, key) => { if (isObj(v) && refs(v).some((r) => set.has(String(r)))) { m.delete(key); next.push([k, key]); fx.push({ kind: k, key, old: undefined, why: 'merujuk entitas yang ditolak', who: fx[0].who, by: fx[0].by }) } })
        }
        for (const k of ['rooms', 'devices', 'doors'] as const) sweep(k, (v) => [props(v).building], bs)
        sweep('views', (v) => (v.bid ? [v.bid] : []), bs)
        sweep('doors', (v) => [props(v).room], rs)
        sweep('links', (v) => [v.a, v.b], ds)
        sweep('devices', (v) => (props(v).poweredBy ? [props(v).poweredBy] : []), ds)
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
      const allowed = resolveAllowed(who)
      const gone = new Map<string, unknown>()
      ev.changes.keys.forEach((ch, key) => {
        recordSnap(ev.transaction, kind, key, ch.oldValue, who)
        if (!allowedFor(who, allowed, doc, kind, key, ch.action === 'delete' ? undefined : m.get(key), ch.oldValue)) {
          fixes.push({ kind, key, old: ch.oldValue, why: 'akses gedung ditolak', who: who.name, by: who.username ?? '' })
          return
        }
        if (ch.action === 'delete' && who.role !== 'viewer') { gone.set(key, ch.oldValue); return } // diperiksa di bawah terhadap isi akhir transaksi
        const cur = m.get(key)
        const floorInUse = kind === 'buildings' && ch.action === 'update' && removedFloorInUse(doc, key, ch.oldValue, cur)
        if (floorInUse) floorRollback.add(ev.transaction)
        const why = who.role === 'viewer'
          ? 'peran viewer'
          : m.size > MAX_ENTITIES[kind] && ch.action === 'add'
            ? 'jumlah maksimum'
            : checkEntity(doc, kind, key, cur, ch.oldValue)
              ?? (floorInUse ? 'lantai masih dirujuk entitas lain' : null)
        if (why) fixes.push({ kind, key, old: ch.oldValue, why, who: who.name, by: who.username ?? '' })
      })
      // Hapus yang meninggalkan rujukan menggantung (klien sah menghapus berantai dalam satu transaksi) dikembalikan
      if (gone.size) stillReferenced(doc, kind, new Set(gone.keys())).forEach((key) => fixes.push({ kind, key, old: gone.get(key), why: 'masih dirujuk entitas lain', who: who.name, by: who.username ?? '' }))
      if (fixes.length || floorRollback.size) queueMicrotask(flush)
    })
  }
  for (const kind of ['vlans', 'site'] as const) {
    const m = doc.getMap(kind)
    const maxN = kind === 'vlans' ? MAX_VLANS : MAX_SITE_KEYS
    m.observe((ev: YMapEvent<unknown>) => {
      const who = whoOf(ev.transaction.origin)
      if (!who) return
      const allowed = resolveAllowed(who)
      ev.changes.keys.forEach((ch, key) => {
        recordSnap(ev.transaction, kind, key, ch.oldValue, who)
        const cur = m.get(key)
        const roleErr = kind === 'site'
          ? (who.role !== 'admin' ? 'hanya admin' : null)
          : who.role === 'viewer'
            ? 'peran viewer'
            : allowed !== null && allowed !== undefined
              ? 'akses gedung ditolak'
              : null
        const why = roleErr
          ?? (ch.action === 'delete'
            ? null
            : m.size > maxN && ch.action === 'add'
              ? 'jumlah maksimum'
              : checkMetaEntity(kind, key, cur))
        if (why) fixes.push({ kind, key, old: ch.oldValue, why, who: who.name, by: who.username ?? '' })
      })
      if (fixes.length) queueMicrotask(flush)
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
  // Root Yjs di luar KINDS + vlans + site + log tidak dikenal aplikasi tapi tetap tersimpan dan disebar: dikosongkan dan dicatat
  doc.on('afterTransaction', (tr: Transaction) => {
    const who = whoOf(tr.origin)
    if (!who) return
    if (floorRollback.has(tr)) queueMicrotask(flush)
    else if (!fixes.length && txSnaps.has(tr)) txSnaps.delete(tr)
    const stray = [...tr.changed.keys()].map((t) => [...doc.share].find(([, v]) => v === t)?.[0]).filter((n): n is string => n !== undefined && n !== 'log' && !META_MAPS.has(n) && !(KINDS as readonly string[]).includes(n))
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
