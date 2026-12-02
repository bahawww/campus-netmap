import { close, open, pointInRing, type Pt } from './geo'
import type { Building, Rooms } from './types'

export const newId = () => `r-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
// Nama ruangan yang memuat titik p (ruang diutamakan daripada koridor)
export const roomAt = (rooms: Rooms['features'], bid: string, level: number, p: Pt) => {
  const hit = rooms.filter((f) => f.properties.building === bid && f.properties.level === level && pointInRing(p, open(f.geometry.coordinates[0])))
  return (hit.find((f) => f.properties.kind === 'room') ?? hit[0])?.properties.name ?? ''
}
export const poly = (pts: Pt[]) => ({ type: 'Polygon' as const, coordinates: [close(pts)] })

// IP otomatis perangkat baru: host bebas pertama di 10.0.<lantai+1>.x (mulai .10) yang belum dipakai perangkat mana pun; dicatat di used
export function freeIp(used: Set<string>, level: number): string {
  let h = 10
  while (used.has(`10.0.${level + 1}.${h}`) && h < 254) h++
  const ip = `10.0.${level + 1}.${h}`
  used.add(ip)
  return ip
}

// ID perangkat: nomor urut yang terbaca manusia + sufiks acak. Dua editor yang menambah bersamaan tidak lagi bertabrakan
// (kunci sama di Y.Map = salah satu perangkat hilang diam-diam). ID tidak pernah ditampilkan atau di-parse; nama yang tampil.
export const deviceId = (prefix: string, n: number) => `${prefix}-${n}-${Math.random().toString(36).slice(2, 6)}`

// Nama lantai tanpa spasi tepi. Cadangan = nomor yang dilihat orang (level 0 = Lantai 1), seperti FloorSwitcher.
export const floorName = (b: Building | undefined, level: number) => b?.floors.find((f) => f.level === level)?.name.trim() ?? String(level + 1)
// "Gedung · Lantai". onlyMulti: awalan gedung hanya bila ada lebih dari satu gedung.
export const floorLabel = (bs: Building[], p: { building: string; level: number }, onlyMulti = false) => {
  const b = bs.find((x) => x.id === p.building)
  return `${!onlyMulti || bs.length > 1 ? `${b?.name} · ` : ''}${floorName(b, p.level)}`
}
