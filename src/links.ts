import { linkPath, pathM, type Pt } from './geo'
import type { DeviceProps, Link } from './types'

// Kabel antar lantai / antar gedung. Panjang = jalur mendatar + kenaikan vertikal:
// antar lantai satu gedung: tinggi lantai × selisih lantai; antar gedung (backbone): turun ke lantai dasar di kedua ujung (saluran bawah tanah).
export const FLOOR_H = 3.5 // m per lantai
type Dev = { geometry: { coordinates: number[] }; properties: Pick<DeviceProps, 'building' | 'level'> }

export type LinkScope = 'floor' | 'cross-floor' | 'backbone' // sama lantai / antar lantai / antar gedung

export function linkScope(a: Dev, b: Dev): LinkScope {
  return a.properties.building !== b.properties.building ? 'backbone' : a.properties.level !== b.properties.level ? 'cross-floor' : 'floor'
}

export function linkMeta(l: Pick<Link, 'via' | 'route'>, a: Dev, b: Dev) {
  const scope = linkScope(a, b)
  const flat = pathM(linkPath(l, a.geometry.coordinates as Pt, b.geometry.coordinates as Pt))
  const rise = scope === 'cross-floor' ? FLOOR_H * Math.abs(a.properties.level - b.properties.level) : scope === 'backbone' ? FLOOR_H * (a.properties.level + b.properties.level) : 0
  return { scope, flat, rise, meters: flat + rise }
}
