import { close, open, pointInRing, type Pt } from './geo'
import type { Building, Devices, Rooms } from './types'
import { uid } from './uid'
export { freeIp, type FreeIpOptions } from '../shared/links'

export const newId = () => uid('r')
// Nama ruangan yang memuat titik p (ruang diutamakan daripada koridor)
export const roomAt = (rooms: Rooms['features'], bid: string, level: number, p: Pt) => {
  const hit = rooms.filter((f) => f.properties.building === bid && f.properties.level === level && pointInRing(p, open(f.geometry.coordinates[0])))
  return (hit.find((f) => f.properties.kind === 'room') ?? hit[0])?.properties.name ?? ''
}
// Hitung ulang properties.room perangkat berdasarkan ruangan saat ini (opsional dibatasi ke kunci "bid:level")
export function syncDeviceRooms(devices: Devices, rooms: Rooms['features'], scope?: Set<string>): Devices {
  let changed = false
  const features = devices.features.map((f) => {
    if (scope && !scope.has(`${f.properties.building}:${f.properties.level}`)) return f
    const r = roomAt(rooms, f.properties.building, f.properties.level, f.geometry.coordinates as Pt)
    if (r === f.properties.room) return f
    changed = true
    return { ...f, properties: { ...f.properties, room: r } }
  })
  return changed ? { ...devices, features } : devices
}
export const poly = (pts: Pt[]) => ({ type: 'Polygon' as const, coordinates: [close(pts)] })

// ID perangkat: nomor urut yang terbaca manusia + sufiks acak. Dua editor yang menambah bersamaan tidak lagi bertabrakan
// (kunci sama di Y.Map = salah satu perangkat hilang diam-diam). ID tidak pernah ditampilkan atau di-parse; nama yang tampil.
export const deviceId = (prefix: string, n: number) => uid(`${prefix}-${n}`)

// Nama lantai tanpa spasi tepi. Cadangan = nomor yang dilihat orang (level 0 = Lantai 1), seperti FloorSwitcher.
export const floorName = (b: Building | undefined, level: number) => b?.floors.find((f) => f.level === level)?.name.trim() ?? String(level + 1)
// "Gedung · Lantai". onlyMulti: awalan gedung hanya bila ada lebih dari satu gedung.
export const floorLabel = (bs: Building[], p: { building: string; level: number }, onlyMulti = false) => {
  const b = bs.find((x) => x.id === p.building)
  return `${!onlyMulti || bs.length > 1 ? `${b?.name}, ` : ''}${floorName(b, p.level)}`
}
