import type { Data } from './dataStore'
import type { Building, Devices, Doors, Link, Rooms } from './types'

export type DiffStatus = 'added' | 'removed' | 'modified'
export type DiffKind = 'buildings' | 'rooms' | 'devices' | 'links' | 'doors'

export interface EntityDiff {
  added: string[]
  removed: string[]
  modified: string[]
}

export interface DiffCounts {
  added: number
  removed: number
  modified: number
  total: number
}

export interface DataDiff {
  buildings: EntityDiff
  rooms: EntityDiff
  devices: EntityDiff
  links: EntityDiff
  doors: EntityDiff
  counts: DiffCounts
}

export interface DiffLookup {
  buildings: Map<string, DiffStatus>
  rooms: Map<string, DiffStatus>
  devices: Map<string, DiffStatus>
  links: Map<string, DiffStatus>
  doors: Map<string, DiffStatus>
}

export const DIFF_KINDS: readonly DiffKind[] = ['buildings', 'rooms', 'devices', 'links', 'doors']

// Serialisasi JSON deterministik: urutan kunci objek diabaikan, properti undefined diabaikan (setara JSON.stringify).
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return '[' + value.map((v) => (v === undefined ? 'null' : canonicalJson(v))).join(',') + ']'
  const obj = value as Record<string, unknown>
  const keys = Object.keys(obj).filter((k) => obj[k] !== undefined).sort()
  return '{' + keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`).join(',') + '}'
}

function diffByKey<T>(oldItems: readonly T[], curItems: readonly T[], keyOf: (item: T) => string): EntityDiff {
  const oldMap = new Map<string, T>()
  for (const item of oldItems) oldMap.set(keyOf(item), item)
  const curMap = new Map<string, T>()
  for (const item of curItems) curMap.set(keyOf(item), item)

  const added: string[] = []
  const removed: string[] = []
  const modified: string[] = []

  for (const [id, cur] of curMap) {
    const prev = oldMap.get(id)
    if (prev === undefined) added.push(id)
    else if (canonicalJson(prev) !== canonicalJson(cur)) modified.push(id)
  }
  for (const id of oldMap.keys()) {
    if (!curMap.has(id)) removed.push(id)
  }

  added.sort()
  removed.sort()
  modified.sort()
  return { added, removed, modified }
}

/** Bandingkan dua snapshot peta (oldData vs curData) per jenis entitas tanpa mengubah input. */
export function diffData(oldData: Data, curData: Data): DataDiff {
  const buildings = diffByKey(oldData.buildings, curData.buildings, (b) => b.id)
  const rooms = diffByKey(oldData.rooms.features, curData.rooms.features, (f) => f.properties.id)
  const devices = diffByKey(oldData.devices.features, curData.devices.features, (f) => f.properties.id)
  const links = diffByKey(oldData.links, curData.links, (l) => l.id)
  const doors = diffByKey(oldData.doors.features, curData.doors.features, (f) => f.properties.id)

  const list = [buildings, rooms, devices, links, doors]
  const added = list.reduce((s, d) => s + d.added.length, 0)
  const removed = list.reduce((s, d) => s + d.removed.length, 0)
  const modified = list.reduce((s, d) => s + d.modified.length, 0)
  return {
    buildings,
    rooms,
    devices,
    links,
    doors,
    counts: { added, removed, modified, total: added + removed + modified },
  }
}

function toStatusMap(d: EntityDiff): Map<string, DiffStatus> {
  const m = new Map<string, DiffStatus>()
  for (const id of d.added) m.set(id, 'added')
  for (const id of d.modified) m.set(id, 'modified')
  for (const id of d.removed) m.set(id, 'removed')
  return m
}

/** Indeks O(1) id -> status diff per jenis entitas untuk pewarnaan peta 2D & 3D. */
export function diffLookup(diff: DataDiff): DiffLookup {
  return {
    buildings: toStatusMap(diff.buildings),
    rooms: toStatusMap(diff.rooms),
    devices: toStatusMap(diff.devices),
    links: toStatusMap(diff.links),
    doors: toStatusMap(diff.doors),
  }
}

/** Konversi payload MapData dari endpoint /api/versions/:id/data menjadi bentuk Data klien. */
export function snapshotToData(raw: {
  buildings?: unknown[]
  rooms?: unknown[]
  devices?: unknown[]
  links?: unknown[]
  doors?: unknown[]
}): Data {
  return {
    buildings: Array.isArray(raw.buildings) ? (raw.buildings as Building[]) : [],
    rooms: { type: 'FeatureCollection', features: Array.isArray(raw.rooms) ? (raw.rooms as Rooms['features']) : [] },
    devices: { type: 'FeatureCollection', features: Array.isArray(raw.devices) ? (raw.devices as Devices['features']) : [] },
    links: Array.isArray(raw.links) ? (raw.links as Link[]) : [],
    doors: { type: 'FeatureCollection', features: Array.isArray(raw.doors) ? (raw.doors as Doors['features']) : [] },
  }
}

export function kindTotal(d: EntityDiff): number {
  return d.added.length + d.removed.length + d.modified.length
}

const KIND_LABELS: readonly [DiffKind, string][] = [
  ['buildings', 'gedung'],
  ['rooms', 'ruangan'],
  ['devices', 'perangkat'],
  ['links', 'kabel'],
  ['doors', 'pintu'],
]

export function formatDiffBreakdown(diff: DataDiff): string {
  const parts: string[] = []
  for (const [k, label] of KIND_LABELS) {
    const n = kindTotal(diff[k])
    if (n > 0) parts.push(`${n} ${label}`)
  }
  return parts.join(' · ')
}
