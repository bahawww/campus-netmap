import { close, linkPath, pathM, rectAround, type Pt } from './geo'
import type { DeviceProps, Link } from './types'

// Kabel antar lantai / antar gedung. Panjang = jalur mendatar + kenaikan vertikal:
// antar lantai satu gedung: jumlah tinggi lantai yang dilewati; antar gedung (backbone): turun ke lantai dasar di kedua ujung (saluran bawah tanah).
export const FLOOR_H = 3.5 // m per lantai (bawaan bila lantai tidak punya tinggi sendiri)

// Tinggi tiap lantai per gedung; diisi ulang dari data setiap kali data berubah (setFloorHeights)
let heights = new Map<string, Map<number, number>>()
export function setFloorHeights(buildings: { id: string; floors: { level: number; height?: number }[] }[]) {
  heights = new Map(buildings.map((b) => [b.id, new Map(b.floors.map((f) => [f.level, f.height && f.height > 0 ? f.height : FLOOR_H]))]))
}
export const floorH = (bid: string, level: number) => heights.get(bid)?.get(level) ?? FLOOR_H
// Ketinggian lantai `level` dari lantai dasar (jumlah tinggi lantai di bawahnya)
export function elevation(bid: string, level: number) {
  let z = 0
  for (let l = 0; l < level; l++) z += floorH(bid, l)
  return z
}
// Eksagerasi vertikal HANYA untuk render 3D (balok lantai, kubus perangkat, kabel, label) supaya tingkat terbaca di zoom kampus.
// Tinggi tersimpan (Properti lantai) dan panjang kabel (linkMeta) tetap memakai elevation()/floorH() asli.
export const Z_EXAG = 2
export const floorH3d = (bid: string, level: number) => floorH(bid, level) * Z_EXAG
// Faktor render: k = 0 → tinggi asli (tumpuk), k = 1 → Z_EXAG (bawaan "Lantai terurai"), k = 3 → renggang sekali.
// SEMUA tinggi 3D (pelat, kubus, kabel, label) lewat renderElevation supaya tetap menempel saat slider terurai digeser.
export const EXPLODE_MAX = 3
export const EXPLODE_DEFAULT = 0.2
export const explodeFactor = (k: number) => 1 + k * (Z_EXAG - 1)
export const renderElevation = (bid: string, level: number, k = EXPLODE_DEFAULT) => elevation(bid, level) * explodeFactor(k)
export const elevation3d = (bid: string, level: number) => renderElevation(bid, level)
// Ketinggian bertanda: basement (level < 0) di bawah nol, jadi tangga/kabel basement ↔ lantai dasar punya tinggi yang benar
export function levelZ(bid: string, level: number) {
  if (level >= 0) return elevation(bid, level)
  let z = 0
  for (let l = level; l < 0; l++) z -= floorH(bid, l)
  return z
}
export const riseBetween = (bid: string, a: number, b: number) => Math.abs(levelZ(bid, a) - levelZ(bid, b))
// Penanda perangkat 3D: tiang tipis + kepala kubus (~sideM m) di ketinggian lantai; basement (level < 0) dilewati karena elevation() mulai dari 0.
// z0 = tinggi lantai asli, off* = tinggi relatif ke pelat (m); base/top = hasil pada k tertentu.
export const STEM_H = 1.8, HEAD_H = 2.0, STEM_SIDE = 0.4
export function deviceCube(pt: Pt, building: string, level: number, sideM = 2.2, k = EXPLODE_DEFAULT) {
  if (level < 0) return null
  const z0 = elevation(building, level), f = explodeFactor(k)
  const offBase = 0.3 + STEM_H, offTop = offBase + HEAD_H
  return { ring: close(rectAround(pt, sideM, sideM)), stemRing: close(rectAround(pt, STEM_SIDE, STEM_SIDE)), z0, offStem: 0.3, offBase, offTop, base: z0 * f + offBase, top: z0 * f + offTop }
}
type Dev = { geometry: { coordinates: number[] }; properties: Pick<DeviceProps, 'building' | 'level'> }

export type LinkScope = 'floor' | 'cross-floor' | 'backbone' // sama lantai / antar lantai / antar gedung

export function linkScope(a: Dev, b: Dev): LinkScope {
  return a.properties.building !== b.properties.building ? 'backbone' : a.properties.level !== b.properties.level ? 'cross-floor' : 'floor'
}

export function linkMeta(l: Pick<Link, 'via' | 'route'>, a: Dev, b: Dev) {
  const scope = linkScope(a, b)
  const flat = pathM(linkPath(l, a.geometry.coordinates as Pt, b.geometry.coordinates as Pt))
  const rise = scope === 'cross-floor' ? riseBetween(a.properties.building, a.properties.level, b.properties.level) : scope === 'backbone' ? elevation(a.properties.building, a.properties.level) + elevation(b.properties.building, b.properties.level) : 0
  return { scope, flat, rise, meters: flat + rise }
}

// Kunci label port utuh (trim, huruf kecil, spasi dilipat): Gi1/0/1 dan Gi2/0/1 sama-sama kotak 1 tetapi port berbeda
export const portKey = (s?: string) => (s ?? '').trim().toLowerCase().replace(/\s+/g, ' ')
// Bentrok hanya bila dua kabel menunjuk label port yang sama persis
export const portConflict = (labels: (string | undefined)[]) => { const k = labels.map(portKey); return new Set(k).size < k.length }

/** Kabel tertutup lantai di depannya bila kedua ujungnya lebih rendah dari lantai yang kena sinar klik. Level tak dikenal = tidak dianggap tertutup. */
export const cableHiddenByFloor = (endLevels: readonly (number | undefined)[], floorLevel: number): boolean =>
  endLevels.length > 0 && endLevels.every((v) => v !== undefined && v < floorLevel)
