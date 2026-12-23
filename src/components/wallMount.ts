// Perangkat dinding di 3D: titik tempel di tembok terdekat dan arah hadapnya. Tanpa three, supaya bisa dipakai MapView.
import { mPerDeg, open, pointInRing, type Pt } from '../geo'
import type { Doors, Rooms } from '../types'
import { GLASS_WALL_T, hasWalls3d, splitWallByDoors, WALL_T } from './storeys3d'

export interface WallSeg { a: Pt; b: Pt; half: number; ring: Pt[] } // half = setengah tebal tembok (m)
export interface WallPose { pt: Pt; n: Pt; half: number } // pt di garis tengah tembok, n = arah keluar tembok ke sisi perangkat (satuan, timur/utara)

/** Tembok yang benar-benar digambar di satu lantai (ruangan dan koridor berdinding), sudah dipotong bukaan pintu. */
export function wallSegs(building: string, level: number, rooms: Rooms, doors: Doors): WallSeg[] {
  const here = (p: { building: string; level: number }) => p.building === building && p.level === level
  const doorSegs = doors.features.filter((d) => here(d.properties)).map((d) => d.geometry.coordinates as [Pt, Pt]).filter((c) => c.length >= 2)
  return rooms.features.filter((r) => here(r.properties) && (r.properties.kind === 'room' || r.properties.kind === 'corridor') && hasWalls3d(r.properties)).flatMap((r) => {
    const ring = open(r.geometry.coordinates[0] as Pt[]), half = (r.properties.wallMat === 'glass' ? GLASS_WALL_T : WALL_T) / 2
    return ring.flatMap((p, i) => splitWallByDoors(p, ring[(i + 1) % ring.length], doorSegs).map(([a, b]) => ({ a, b, half, ring })))
  })
}

/** Tembok terdekat dari p dalam jarak reachM; null bila tidak ada. */
export function wallPose(p: Pt, segs: readonly WallSeg[], reachM: number): WallPose | null {
  const m = mPerDeg(p[1])
  let best: WallPose | null = null, bestD = reachM
  for (const { a, b, half, ring } of segs) {
    const dx = (b[0] - a[0]) * m.x, dy = (b[1] - a[1]) * m.y, len = Math.hypot(dx, dy)
    if (len < 0.05) continue
    const px = (p[0] - a[0]) * m.x, py = (p[1] - a[1]) * m.y
    const t = Math.max(0, Math.min(1, (px * dx + py * dy) / (len * len)))
    const d = Math.hypot(px - t * dx, py - t * dy)
    if (d > bestD || (best && d === bestD)) continue
    bestD = d
    let nx = -dy / len, ny = dx / len
    const side = px * nx + py * ny
    const pt: Pt = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]
    // Tepat di garis tembok: hadapkan ke dalam ruangan pemilik tembok
    if (Math.abs(side) > 0.02 ? side < 0 : !pointInRing([pt[0] + (nx * 0.3) / m.x, pt[1] + (ny * 0.3) / m.y], ring)) { nx = -nx; ny = -ny }
    best = { pt, n: [nx, ny], half }
  }
  return best
}
