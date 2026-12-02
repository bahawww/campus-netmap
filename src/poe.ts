import { linkMeta } from './links'
import type { DeviceProps, DeviceType, Link, LinkKind } from './types'

export const DEFAULT_AP_POE_W = 15

/** Konsumsi daya PoE bawaan per jenis perangkat saat poeDrawW kosong (tidak ditulis ke data). */
export function defaultPoeDrawW(type: DeviceType): number {
  return type === 'ap' ? DEFAULT_AP_POE_W : 0
}

/** Konsumsi daya PoE efektif sebuah perangkat (memakai nilai eksplisit atau bawaan per jenis). */
export function devicePoeDrawW(dev: Pick<DeviceProps, 'type' | 'poeDrawW'>): number {
  return dev.poeDrawW !== undefined && dev.poeDrawW !== null ? dev.poeDrawW : defaultPoeDrawW(dev.type)
}

export interface PoePeer {
  id: string
  name: string
  watts: number
}

export interface PoeUse {
  budget: number | null
  used: number
  free: number | null
  pct: number | null
  over: boolean
  warn: boolean
  peers: PoePeer[]
}

type DevInput = DeviceProps | { properties: DeviceProps }
const unwrap = (d: DevInput): DeviceProps => ('properties' in d ? d.properties : d)

/** Hitung pemakaian PoE hilir langsung dari kabel UTP ke switch (tanpa dobel hitung; fiber/wireless tidak memberi daya). */
export function poeUsage(switchId: string, devices: readonly DevInput[], links: readonly Link[]): PoeUse {
  const byId = new Map<string, DeviceProps>()
  for (const d of devices) {
    const p = unwrap(d)
    byId.set(p.id, p)
  }
  const sw = byId.get(switchId)
  const budget = sw?.poeBudgetW !== undefined && sw.poeBudgetW !== null ? sw.poeBudgetW : null

  const peerIds = new Set<string>()
  for (const l of links) {
    if (l.kind !== 'utp') continue
    if (l.a === switchId && l.b !== switchId) peerIds.add(l.b)
    else if (l.b === switchId && l.a !== switchId) peerIds.add(l.a)
  }

  const peers: PoePeer[] = []
  let used = 0
  for (const pid of [...peerIds].sort()) {
    const p = byId.get(pid)
    if (!p) continue
    const watts = devicePoeDrawW(p)
    used += watts
    if (watts > 0) peers.push({ id: p.id, name: p.name, watts })
  }
  peers.sort((a, b) => b.watts - a.watts || a.name.localeCompare(b.name) || a.id.localeCompare(b.id))

  const free = budget === null ? null : Math.max(0, budget - used)
  const over = budget !== null && used > budget
  const pct = budget === null ? null : budget > 0 ? (used / budget) * 100 : used > 0 ? 100 : 0
  const warn = budget !== null && !over && budget > 0 && used * 10 >= budget * 9

  return { budget, used, free, pct, over, warn, peers }
}

export interface CableBomEntry {
  kind: LinkKind
  count: number
  meters: number
}

export interface CableBom {
  utp: CableBomEntry
  fiber: CableBomEntry
  wireless: CableBomEntry
  wiredMeters: number
  totalCount: number
}

type DevGeom = { geometry: { coordinates: number[] }; properties: Pick<DeviceProps, 'id' | 'building' | 'level'> }

/** Ringkasan BOM kabel: jumlah dan total panjang (m) per jenis memakai linkMeta().meters. */
export function cableBom(links: readonly Link[], devices: readonly DevGeom[]): CableBom {
  const byId = new Map<string, DevGeom>()
  for (const d of devices) byId.set(d.properties.id, d)
  const acc: Record<LinkKind, CableBomEntry> = {
    utp: { kind: 'utp', count: 0, meters: 0 },
    fiber: { kind: 'fiber', count: 0, meters: 0 },
    wireless: { kind: 'wireless', count: 0, meters: 0 },
  }
  for (const l of links) {
    const entry = acc[l.kind]
    if (!entry) continue
    entry.count++
    const a = byId.get(l.a), b = byId.get(l.b)
    if (a && b) entry.meters += linkMeta(l, a, b).meters
  }
  return {
    utp: acc.utp,
    fiber: acc.fiber,
    wireless: acc.wireless,
    wiredMeters: acc.utp.meters + acc.fiber.meters,
    totalCount: acc.utp.count + acc.fiber.count + acc.wireless.count,
  }
}
