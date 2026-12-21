import type { Data, DataState } from './dataStore'
import { roomAt, poly, syncDeviceRooms } from './dataUtil'
import { center, fitsBuilding, floorShape, inBuilding, open, translate, type Pt } from './geo'
import type { DeviceProps, Link, LinkKind } from './types'
import { uid } from './uid'

// Operasi massal: fungsi murni Data → Data (mudah diuji), dibungkus bulkOps jadi satu edit() = satu undo.
// Tanpa field/jenis baru; hasil sama dengan Data bila tidak ada yang berubah (edit() lalu tidak menulis apa pun).

export interface MoveItem { id: string; pt?: Pt } // pt: posisi baru (perangkat = titik, ruangan = titik tengah kotak batas)
export interface MoveResult { moved: string[]; skipped: string[] }
export type DevicePatch = Partial<Omit<DeviceProps, 'id' | 'building' | 'level'>>
export interface NewLink { a: string; b: string; kind: LinkKind; portA?: string; portB?: string; via?: Pt[] }

// Perangkat dan ruangan (bukan tangga, tidak terkunci) satu gedung ke lantai `level`. Gedung = gedung item pertama yang dikenal.
// Per item semua-atau-tidak terhadap bentuk lantai tujuan; pintu ikut ruangannya; kabel tidak disentuh (id tetap).
export function moveToLevelData(d: Data, items: MoveItem[], level: number): MoveResult & { data: Data } {
  const rooms = new Map(d.rooms.features.map((f) => [f.properties.id, f]))
  const devs = new Map(d.devices.features.map((f) => [f.properties.id, f]))
  const bid = items.map((i) => (rooms.get(i.id) ?? devs.get(i.id))?.properties.building).find(Boolean)
  const b = d.buildings.find((x) => x.id === bid)
  if (!b || !b.floors.some((f) => f.level === level)) return { data: d, moved: [], skipped: items.map((i) => i.id) }
  const shape = floorShape(b, level)
  const moved: string[] = [], skipped: string[] = []
  const roomTo = new Map<string, { ring: Pt[]; dx: number; dy: number }>(), devTo = new Map<string, Pt>()
  for (const it of items) {
    const r = rooms.get(it.id), v = devs.get(it.id)
    if (r && r.properties.building === bid && r.properties.kind !== 'stair' && !r.properties.locked) {
      const pts = open(r.geometry.coordinates[0]), c = center(pts)
      const dx = it.pt ? it.pt[0] - c[0] : 0, dy = it.pt ? it.pt[1] - c[1] : 0
      const ring = translate(pts, dx, dy)
      // lantai & posisi sama: dihitung pindah, tapi tidak ditulis (tanpa langkah undo kosong)
      if (fitsBuilding(ring, shape)) { if (dx || dy || r.properties.level !== level) roomTo.set(it.id, { ring, dx, dy }); moved.push(it.id); continue }
    } else if (v && v.properties.building === bid) {
      const p = it.pt ?? (v.geometry.coordinates as Pt)
      if (inBuilding(p, shape)) { if (it.pt || v.properties.level !== level) devTo.set(it.id, p); moved.push(it.id); continue }
    }
    skipped.push(it.id)
  }
  if (!roomTo.size && !devTo.size) return { data: d, moved, skipped }
  const nextRooms = d.rooms.features.map((f) => { const t = roomTo.get(f.properties.id); return t ? { ...f, geometry: poly(t.ring), properties: { ...f.properties, level } } : f })
  const movedDevs = devTo.size ? { ...d.devices, features: d.devices.features.map((f) => {
    const p = devTo.get(f.properties.id)
    return p ? { ...f, geometry: { type: 'Point' as const, coordinates: p }, properties: { ...f.properties, level, room: roomAt(nextRooms, f.properties.building, level, p) } } : f
  }) } : d.devices
  // bila ruangan berpindah, hitung ulang nama ruangan untuk perangkat diam di lantai asal maupun tujuan
  const roomScope = roomTo.size ? new Set<string>([
    `${bid}:${level}`,
    ...d.rooms.features.filter((f) => roomTo.has(f.properties.id)).map((f) => `${bid}:${f.properties.level}`),
  ]) : null
  const nextDevices = roomScope ? syncDeviceRooms(movedDevs, nextRooms, roomScope) : movedDevs
  const data: Data = {
    ...d,
    rooms: roomTo.size ? { ...d.rooms, features: nextRooms } : d.rooms,
    doors: roomTo.size ? { ...d.doors, features: d.doors.features.map((f) => {
      const t = roomTo.get(f.properties.room)
      return t ? { ...f, geometry: { ...f.geometry, coordinates: translate(f.geometry.coordinates as Pt[], t.dx, t.dy) }, properties: { ...f.properties, level } } : f
    }) } : d.doors,
    devices: nextDevices,
  }
  return { data, moved, skipped }
}

// Patch banyak perangkat; id/building/level dibuang (ganti kunci = kabel yatim; ganti lantai lewat moveToLevel)
export function updateDevicesData(d: Data, entries: [string, DevicePatch][]): Data {
  const patch = new Map<string, Record<string, unknown>>()
  for (const [id, p] of entries) {
    const { id: _i, building: _b, level: _l, ...rest } = p as Partial<DeviceProps>
    patch.set(id, { ...patch.get(id), ...rest })
  }
  let changed = false
  const features = d.devices.features.map((f) => {
    const p = patch.get(f.properties.id)
    if (!p || Object.entries(p).every(([k, v]) => f.properties[k as keyof DeviceProps] === v)) return f
    changed = true
    return { ...f, properties: { ...f.properties, ...p } }
  })
  return changed ? { ...d, devices: { ...d.devices, features } } : d
}

// Kabel baru; dilewati: a===b, ujung tidak ada, pasangan yang sudah tersambung (juga di dalam batch). ids = yang dibuat, urut masukan.
export function addLinksData(d: Data, items: NewLink[], newId: () => string = () => uid('l')): { data: Data; ids: string[] } {
  const devs = new Set(d.devices.features.map((f) => f.properties.id))
  const pair = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`)
  const seen = new Set(d.links.map((l) => pair(l.a, l.b)))
  const add: Link[] = []
  for (const it of items) {
    if (it.a === it.b || !devs.has(it.a) || !devs.has(it.b) || seen.has(pair(it.a, it.b))) continue
    seen.add(pair(it.a, it.b))
    add.push({ id: newId(), a: it.a, b: it.b, kind: it.kind, ...(it.portA ? { portA: it.portA } : {}), ...(it.portB ? { portB: it.portB } : {}), ...(it.via?.length ? { via: it.via } : {}) })
  }
  return { data: add.length ? { ...d, links: [...d.links, ...add] } : d, ids: add.map((l) => l.id) }
}

interface Ctx { get: () => DataState; edit: (fn: (d: Data) => Data) => void }

export const bulkOps = ({ edit }: Ctx) => ({
  moveToLevel: (items: MoveItem[], level: number): MoveResult => {
    let r: MoveResult = { moved: [], skipped: items.map((i) => i.id) }
    edit((d) => { const x = moveToLevelData(d, items, level); r = { moved: x.moved, skipped: x.skipped }; return x.data })
    return r
  },
  updateDevices: (entries: [string, DevicePatch][]) => edit((d) => updateDevicesData(d, entries)),
  addLinks: (items: NewLink[]): string[] => {
    let ids: string[] = []
    edit((d) => { const x = addLinksData(d, items); ids = x.ids; return x.data })
    return ids
  },
})
