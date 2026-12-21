// Sambung otomatis ke switch terdekat + isi port kosong. Murni (tanpa store) supaya bisa diuji properti.
import type { Data } from './dataStore'
import { distM, type Pt } from './geo'
import { portKey, riseBetween } from './links'
import { devicePoeDrawW, poeUsage } from './poe'
import { portUsage } from './ports'
import type { DeviceProps, DeviceType, Link, LinkKind } from './types'

const FIBER_THRESHOLD_M = 90

type MapData = Pick<Data, 'devices' | 'links'>
export interface Uplink { a: string; b: string; kind: LinkKind; portA?: string; portB?: string; meters: number }
// linked = sudah punya uplink; router = router tidak dicarikan hulu; full = port perangkat sendiri penuh; none = tak ada hulu berport kosong
// noPortData = jumlah hulu terpakai yang jumlah portnya belum diisi (kapasitas dianggap tak terbatas, kabel tanpa label port)
export type SkipReason = 'linked' | 'router' | 'full' | 'none'
export interface UplinkPlan { items: Uplink[]; skipped: { id: string; reason: SkipReason }[]; noPortData: number }

// Hulu yang dicari per jenis; switch→switch tetap dihitung "sudah ada uplink" agar switch akses yang menempel ke switch inti tidak diberi kabel ganda
const TARGET: Record<DeviceType, DeviceType[]> = { ap: ['switch'], server: ['switch'], switch: ['router'], router: [], ups: [], patch: [] }
const UPLINKED: Record<DeviceType, DeviceType[]> = { ap: ['switch', 'router'], server: ['switch', 'router'], switch: ['router', 'switch'], router: [], ups: [], patch: [] }

// Nomor kotak port = angka di ujung label (sama dengan PortGrid): Gi1/0/7 dan ether7 sama-sama port 7
const num = (s?: string) => { const m = /(\d+)\s*$/.exec(s ?? ''); return m ? Number(m[1]) : null }

// Pembagi port bersama untuk satu batch: tiap port yang diberikan langsung ditandai terpakai, jadi dua kabel tidak dapat port yang sama
function ports(devs: Map<string, DeviceProps>, links: Link[]) {
  const st = new Map<string, { budget: number | null; nums: Set<number>; keys: Set<string>; prefix: string; total: number }>()
  const get = (id: string) => {
    let s = st.get(id)
    if (s) return s
    const dev = devs.get(id)!
    const labels = links.filter((l) => l.kind !== 'wireless' && (l.a === id || l.b === id)).map((l) => (l.a === id ? l.portA : l.portB)).filter((p): p is string => !!p)
    s = {
      budget: portUsage(dev, links).free, // null = jumlah port belum diisi; kabel tanpa label ikut memakan kapasitas
      nums: new Set(labels.map(num).filter((n): n is number => n !== null)),
      keys: new Set(labels.map((p) => portKey(p))),
      prefix: /^(.*?)\d*\s*$/.exec(labels[0] ?? '')?.[1] || 'ether',
      total: dev.ports ?? 0,
    }
    st.set(id, s)
    return s
  }
  // fill = isi label kabel yang sudah ada (tidak menambah pemakaian); selain itu butuh sisa kapasitas
  const peek = (id: string, fill = false): string | null | undefined => {
    const s = get(id)
    if (s.budget === null) return undefined
    if (!fill && s.budget <= 0) return null
    for (let n = 1; n <= s.total; n++) if (!s.nums.has(n) && !s.keys.has(portKey(s.prefix + n))) return s.prefix + n
    return null
  }
  const take = (id: string, label: string | undefined, fill = false) => {
    const s = get(id)
    if (label === undefined) return
    s.nums.add(num(label)!); s.keys.add(portKey(label))
    if (!fill && s.budget !== null) s.budget--
  }
  return { peek, take }
}

const byId = (d: MapData) => new Map(d.devices.features.map((f) => [f.properties.id, f.properties]))
const ptOf = (d: MapData) => new Map(d.devices.features.map((f) => [f.properties.id, f.geometry.coordinates as Pt]))

export function planUplinks(d: MapData, ids: string[]): UplinkPlan {
  const devs = byId(d), at = ptOf(d)
  const devList = [...devs.values()]
  const alloc = ports(devs, d.links)
  const poeFree = new Map<string, number | null>()
  const getPoeFree = (id: string): number | null => {
    if (poeFree.has(id)) return poeFree.get(id)!
    const free = poeUsage(id, devList, d.links).free
    poeFree.set(id, free)
    return free
  }
  const items: Uplink[] = [], skipped: UplinkPlan['skipped'] = []
  let noPortData = 0
  const noData = new Set<string>()
  // urut id: hasil tidak bergantung urutan pilih
  for (const id of [...new Set(ids)].filter((i) => devs.has(i)).sort()) {
    const dev = devs.get(id)!
    const up = UPLINKED[dev.type] ?? []
    if (d.links.some((l) => l.kind !== 'wireless' && (l.a === id || l.b === id) && up.includes(devs.get(l.a === id ? l.b : l.a)?.type as DeviceType))) { skipped.push({ id, reason: 'linked' }); continue }
    const want = TARGET[dev.type] ?? []
    if (!want.length) { skipped.push({ id, reason: 'router' }); continue }
    const own = alloc.peek(id)
    if (own === null) { skipped.push({ id, reason: 'full' }); continue }
    // pasangan yang sudah tersambung (mis. nirkabel) ditolak addLinks, jadi bukan kandidat
    const peers = new Set(d.links.flatMap((l) => (l.a === id ? [l.b] : l.b === id ? [l.a] : [])))
    const draw = devicePoeDrawW(dev)
    let best: { c: DeviceProps; port: string | undefined; kind: LinkKind; cost: number; other: number; poeShort: number; free: number | null } | null = null
    for (const c of devs.values()) {
      if (c.id === id || peers.has(c.id) || c.building !== dev.building || !want.includes(c.type)) continue
      const port = alloc.peek(c.id)
      if (port === null) continue // penuh; undefined = jumlah port belum diisi: tetap kandidat, tanpa label port
      const other = c.level === dev.level ? 0 : 1
      const cost = distM(at.get(id)!, at.get(c.id)!) + riseBetween(dev.building, dev.level, c.level)
      const kind: LinkKind = cost > FIBER_THRESHOLD_M ? 'fiber' : 'utp'
      const free = kind === 'utp' && draw > 0 && c.type === 'switch' ? getPoeFree(c.id) : null
      const poeShort = free !== null && free < draw ? 1 : 0
      // PoE cukup dulu, lalu lantai sama, lalu jarak (datar + naik lantai seperti panjang kabel), lalu id agar seri tetap stabil
      if (
        !best
        || poeShort < best.poeShort
        || (poeShort === best.poeShort && (other < best.other || (other === best.other && (cost < best.cost || (cost === best.cost && c.id < best.c.id)))))
      ) best = { c, port, kind, cost, other, poeShort, free }
    }
    if (!best) { skipped.push({ id, reason: 'none' }); continue }
    alloc.take(id, own); alloc.take(best.c.id, best.port)
    if (best.kind === 'utp' && draw > 0 && best.free !== null) poeFree.set(best.c.id, Math.max(0, best.free - draw))
    if (best.port === undefined && !noData.has(best.c.id)) { noData.add(best.c.id); noPortData++ }
    items.push({ a: id, b: best.c.id, kind: best.kind, ...(own ? { portA: own } : {}), ...(best.port ? { portB: best.port } : {}), meters: best.cost })
  }
  return { items, skipped, noPortData }
}

// Isi sisi kabel yang belum berlabel dengan port bebas terkecil; wireless dan perangkat tanpa data port dilewati
export function fillPorts(d: MapData, linkIds: string[]): [string, Pick<Link, 'portA' | 'portB'>][] {
  const devs = byId(d), alloc = ports(devs, d.links), want = new Set(linkIds)
  const out: [string, Pick<Link, 'portA' | 'portB'>][] = []
  for (const l of d.links) {
    if (!want.has(l.id) || l.kind === 'wireless' || !devs.has(l.a) || !devs.has(l.b)) continue
    const patch: Pick<Link, 'portA' | 'portB'> = {}
    if (!l.portA) { const p = alloc.peek(l.a, true); if (p) { alloc.take(l.a, p, true); patch.portA = p } }
    if (!l.portB) { const p = alloc.peek(l.b, true); if (p) { alloc.take(l.b, p, true); patch.portB = p } }
    if (patch.portA || patch.portB) out.push([l.id, patch])
  }
  return out
}

export const portNo = num
