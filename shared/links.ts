// Pembantu panjang kabel dan alokasi IP otomatis murni tanpa DOM dan tanpa dependensi eksternal.
import { pathM, type Pt } from './geo.ts'

export const FLOOR_H = 3.5

export interface FloorHeightLike {
  level: number
  height?: number
}

export interface BuildingHeightLike {
  id: string
  floors: readonly FloorHeightLike[]
}

export interface LinkEndLike {
  building: string
  level: number
  pt: Pt
}

export interface LinkPathLike {
  via?: readonly Pt[]
  route?: string
}

export type LinkScope = 'floor' | 'cross-floor' | 'backbone'

export interface CableLength {
  scope: LinkScope
  flat: number
  rise: number
  total: number
}

function floorH(b: BuildingHeightLike | undefined, level: number): number {
  const h = b?.floors.find((f) => f.level === level)?.height
  return h && h > 0 ? h : FLOOR_H
}

function levelZ(b: BuildingHeightLike | undefined, level: number): number {
  let z = 0
  if (level >= 0) {
    for (let l = 0; l < level; l++) z += floorH(b, l)
  } else {
    for (let l = level; l < 0; l++) z -= floorH(b, l)
  }
  return z
}

function zRoute(a: Pt, b: Pt): Pt[] {
  if (Math.abs(a[0] - b[0]) < 1e-7 || Math.abs(a[1] - b[1]) < 1e-7) return []
  const mx = (a[0] + b[0]) / 2
  return [[mx, a[1]], [mx, b[1]]]
}

function findBuilding(
  buildings: ReadonlyMap<string, BuildingHeightLike> | readonly BuildingHeightLike[] | undefined,
  id: string,
): BuildingHeightLike | undefined {
  if (!buildings) return undefined
  if (buildings instanceof Map) return buildings.get(id)
  return (buildings as readonly BuildingHeightLike[]).find((b) => b.id === id)
}

export function cableM(
  l: LinkPathLike,
  a: LinkEndLike,
  b: LinkEndLike,
  buildings?: ReadonlyMap<string, BuildingHeightLike> | readonly BuildingHeightLike[],
): CableLength {
  const scope: LinkScope = a.building !== b.building ? 'backbone' : a.level !== b.level ? 'cross-floor' : 'floor'
  const via = l.via?.length ? l.via : l.route === 'orth' ? zRoute(a.pt, b.pt) : []
  const flat = pathM([a.pt, ...via, b.pt])
  const ba = findBuilding(buildings, a.building)
  const bb = findBuilding(buildings, b.building)
  const rise =
    scope === 'cross-floor'
      ? Math.abs(levelZ(ba, a.level) - levelZ(ba, b.level))
      : scope === 'backbone'
        ? Math.max(0, levelZ(ba, a.level)) + Math.max(0, levelZ(bb, b.level))
        : 0
  return { scope, flat, rise, total: flat + rise }
}

const intToIp = (n: number): string =>
  `${(n >>> 24) & 255}.${(n >>> 16) & 255}.${(n >>> 8) & 255}.${n & 255}`

function parseCidr(cidr: string): { net: number; size: number; prefix: number } {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/(\d{1,2})$/.exec(cidr.trim())
  if (!m) throw new Error(`CIDR tidak valid: ${cidr}`)
  const octets = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])]
  const prefix = Number(m[5])
  if (octets.some((o) => o < 0 || o > 255) || prefix < 8 || prefix > 30) {
    throw new Error(`CIDR di luar rentang: ${cidr}`)
  }
  const base = (((octets[0] << 24) | (octets[1] << 16) | (octets[2] << 8) | octets[3]) >>> 0)
  const mask = (0xffffffff << (32 - prefix)) >>> 0
  const net = (base & mask) >>> 0
  return { net, size: 2 ** (32 - prefix), prefix }
}

export interface FreeIpOptions {
  cidr?: string
  startHost?: number
}

// Alokasi IPv4 bebas pertama dengan pencocokan .trim().
// Tanpa CIDR: 10.0.<level+1>.10..254 dengan rollover oktet ketiga jika penuh.
// Dengan CIDR: mengikuti prefiks VLAN; rollover oktet ketiga terjadi alami untuk prefiks lebih lebar dari /24.
export function freeIp(used: Set<string>, level: number, opts?: FreeIpOptions): string {
  const taken = new Set<string>()
  for (const raw of used) {
    const trimmed = raw.trim()
    if (trimmed) taken.add(trimmed)
  }

  if (opts?.cidr?.trim()) {
    const { net, size, prefix } = parseCidr(opts.cidr)
    const first = net + 1
    const last = net + size - 2
    const preferred = opts.startHost ?? (prefix <= 24 ? 10 : 1)
    const start = Math.min(last, Math.max(first, net + preferred))
    for (let n = start; n <= last; n++) {
      const ip = intToIp(n)
      if (!taken.has(ip)) {
        used.add(ip)
        return ip
      }
    }
    for (let n = first; n < start; n++) {
      const ip = intToIp(n)
      if (!taken.has(ip)) {
        used.add(ip)
        return ip
      }
    }
    throw new Error(`Semua IP di CIDR ${opts.cidr.trim()} sudah terpakai`)
  }

  const startOct3 = Math.max(0, level + 1)
  if (startOct3 > 255) {
    throw new Error(`IP otomatis tidak tersedia untuk level ${level}`)
  }
  const startHost = Math.min(254, Math.max(1, opts?.startHost ?? 10))
  for (let oct3 = startOct3; oct3 <= 255; oct3++) {
    for (let h = startHost; h <= 254; h++) {
      const ip = `10.0.${oct3}.${h}`
      if (!taken.has(ip)) {
        used.add(ip)
        return ip
      }
    }
    for (let h = 1; h < startHost; h++) {
      const ip = `10.0.${oct3}.${h}`
      if (!taken.has(ip)) {
        used.add(ip)
        return ip
      }
    }
  }
  throw new Error('Semua IP otomatis 10.0.x.y sudah terpakai')
}
