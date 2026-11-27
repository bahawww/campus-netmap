import { close, type Pt } from './geo'

export const newId = () => `r-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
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
