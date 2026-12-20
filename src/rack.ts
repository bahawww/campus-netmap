import type { DeviceProps, RoomProps } from './types'

export const DEFAULT_RACK_U = 42
export const MIN_U_POS = 1
export const MAX_U_POS = 52
export const MIN_U_HEIGHT = 1
export const MAX_U_HEIGHT = 10
export const MAX_RACK_NAME = 40

export type RackFace = 'front' | 'rear'

export interface URange {
  start: number
  end: number
  height: number
}

export interface RackSlot {
  dev: DeviceProps
  uPos: number
  uHeight: number
  uTop: number
  face: RackFace
  overlap: boolean
  overflow: boolean
}

export interface RackOverlap {
  a: DeviceProps
  b: DeviceProps
  face: RackFace
  fromU: number
  toU: number
}

export interface RackOverflow {
  dev: DeviceProps
  uPos: number
  uHeight: number
  uTop: number
  maxU: number
}

export interface RackGroup {
  key: string
  building: string
  rack: string
  maxU: number
  devices: DeviceProps[]
  placed: RackSlot[]
  unplaced: DeviceProps[]
  overlaps: RackOverlap[]
  overflows: RackOverflow[]
}

export interface RackIssue {
  key: string
  sev: 'err'
  text: string
  bid: string
  level: number
  ids: string[]
}

export const rackName = (d: Pick<DeviceProps, 'rack'>): string => (d.rack ?? '').trim()

export const rackKey = (building: string, rack: string): string => `${building}|${rack.trim().toLowerCase()}`

export const rackFaceOf = (d: Pick<DeviceProps, 'rackFace'>): RackFace => (d.rackFace === 'rear' ? 'rear' : 'front')

export function uRange(d: Pick<DeviceProps, 'uPos' | 'uHeight'>): URange | null {
  if (d.uPos === undefined || !Number.isInteger(d.uPos) || d.uPos < MIN_U_POS) return null
  const height = d.uHeight !== undefined && Number.isInteger(d.uHeight) && d.uHeight >= MIN_U_HEIGHT ? d.uHeight : 1
  return { start: d.uPos, end: d.uPos + height - 1, height }
}

// Deteksi tumpang-tindih dua perangkat di rak: simetris, perangkat tanpa uPos tidak pernah bertabrakan, sisi berbeda tidak bertabrakan.
export function slotsOverlap(
  a: Pick<DeviceProps, 'uPos' | 'uHeight' | 'rackFace'>,
  b: Pick<DeviceProps, 'uPos' | 'uHeight' | 'rackFace'>,
): { fromU: number; toU: number; face: RackFace } | null {
  const ra = uRange(a)
  const rb = uRange(b)
  if (!ra || !rb) return null
  const fa = rackFaceOf(a)
  if (fa !== rackFaceOf(b)) return null
  const fromU = Math.max(ra.start, rb.start)
  const toU = Math.min(ra.end, rb.end)
  return fromU <= toU ? { fromU, toU, face: fa } : null
}

// Kelompokkan perangkat per (gedung, nama rak) dan hitung penempatan, tumpang-tindih U, serta kelebihan tinggi rak.
export function groupRacks(devices: DeviceProps[], maxU = DEFAULT_RACK_U): RackGroup[] {
  const limit = Number.isInteger(maxU) && maxU >= 1 ? maxU : DEFAULT_RACK_U
  const buckets = new Map<string, { building: string; rack: string; devices: DeviceProps[] }>()
  for (const d of devices) {
    const name = rackName(d)
    if (!name) continue
    const key = rackKey(d.building, name)
    const cur = buckets.get(key)
    if (cur) cur.devices.push(d)
    else buckets.set(key, { building: d.building, rack: name, devices: [d] })
  }

  const out: RackGroup[] = []
  for (const [key, b] of buckets) {
    const sorted = [...b.devices].sort((a, c) => (a.uPos ?? Infinity) - (c.uPos ?? Infinity) || a.id.localeCompare(c.id))
    const placed: RackSlot[] = []
    const unplaced: DeviceProps[] = []
    for (const d of sorted) {
      const r = uRange(d)
      if (!r) { unplaced.push(d); continue }
      placed.push({
        dev: d,
        uPos: r.start,
        uHeight: r.height,
        uTop: r.end,
        face: rackFaceOf(d),
        overlap: false,
        overflow: r.end > limit,
      })
    }

    const overlaps: RackOverlap[] = []
    for (let i = 0; i < placed.length; i++) {
      for (let j = i + 1; j < placed.length; j++) {
        const hit = slotsOverlap(placed[i].dev, placed[j].dev)
        if (!hit) continue
        placed[i].overlap = true
        placed[j].overlap = true
        const [first, second] = placed[i].dev.id.localeCompare(placed[j].dev.id) <= 0
          ? [placed[i].dev, placed[j].dev]
          : [placed[j].dev, placed[i].dev]
        overlaps.push({ a: first, b: second, face: hit.face, fromU: hit.fromU, toU: hit.toU })
      }
    }

    const overflows: RackOverflow[] = placed
      .filter((s) => s.overflow)
      .map((s) => ({ dev: s.dev, uPos: s.uPos, uHeight: s.uHeight, uTop: s.uTop, maxU: limit }))

    out.push({ key, building: b.building, rack: b.rack, maxU: limit, devices: sorted, placed, unplaced, overlaps, overflows })
  }

  return out.sort((a, b) => a.building.localeCompare(b.building) || a.rack.localeCompare(b.rack))
}

export function findRackGroup(devices: DeviceProps[], building: string, rack: string, maxU = DEFAULT_RACK_U): RackGroup | null {
  const target = rackKey(building, rack)
  if (!rack.trim()) return null
  return groupRacks(devices, maxU).find((g) => g.key === target) ?? null
}

export function rackNamesInBuilding(devices: DeviceProps[], building: string): string[] {
  const seen = new Map<string, string>()
  for (const d of devices) {
    if (d.building !== building) continue
    const n = rackName(d)
    if (!n) continue
    const low = n.toLowerCase()
    if (!seen.has(low)) seen.set(low, n)
  }
  return [...seen.values()].sort((a, b) => a.localeCompare(b))
}

export function isServerRoom(room: Pick<RoomProps, 'use' | 'name'>): boolean {
  return /\b(server|mdf|idf)\b/i.test(`${room.use ?? ''} ${room.name ?? ''}`)
}

export function formatRackSummary(d: Pick<DeviceProps, 'rack' | 'uPos' | 'uHeight' | 'rackFace'>): string {
  const r = rackName(d)
  if (!r) return ''
  const range = uRange(d)
  if (!range) return r
  const face = rackFaceOf(d) === 'rear' ? ', belakang' : ''
  const uText = range.height > 1 ? `${range.start}U–${range.end}U (${range.height}U${face})` : `${range.start}U${face ? ` (${face.slice(2)})` : ''}`
  return `${r}, ${uText}`
}

export function rackIssues(devices: DeviceProps[], maxU = DEFAULT_RACK_U): RackIssue[] {
  const out: RackIssue[] = []
  for (const g of groupRacks(devices, maxU)) {
    for (const ov of g.overlaps) {
      const span = ov.fromU === ov.toU ? `${ov.fromU}U` : `${ov.fromU}U–${ov.toU}U`
      const side = ov.face === 'rear' ? 'belakang' : 'depan'
      out.push({
        key: `rack-ov-${g.key}-${ov.face}-${ov.a.id}-${ov.b.id}`,
        sev: 'err',
        text: `Rak "${g.rack}" (${side}): ${ov.a.name} dan ${ov.b.name} tumpang-tindih di ${span}`,
        bid: g.building,
        level: ov.a.level,
        ids: [ov.a.id, ov.b.id],
      })
    }
    for (const hi of g.overflows) {
      out.push({
        key: `rack-hi-${hi.dev.id}`,
        sev: 'err',
        text: `Rak "${g.rack}": ${hi.dev.name} (${hi.uPos}U, tinggi ${hi.uHeight}U sampai ${hi.uTop}U) melebihi tinggi rak ${hi.maxU}U`,
        bid: g.building,
        level: hi.dev.level,
        ids: [hi.dev.id],
      })
    }
  }
  return out
}
