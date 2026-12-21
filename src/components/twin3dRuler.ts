import { unit } from '../format'
import { mPerDeg, type Pt } from '../geo'
import { EXPLODE_DEFAULT, elevation, explodeFactor } from '../links'

// Titik ukur 3D: koordinat geografis + level lantai + komponen tinggi di atas dasar lantai.
// offset = off + (fh ?? 0) adalah tinggi NYATA (m) di atas dasar lantai pada faktor terurai f = 1.
// Saat f != 1 (terurai), titik tampilan berada di z0*f + off + fh*f, tetapi Δz yang dilaporkan tetap memakai tinggi NYATA.
export interface RulerPt3d {
  pt: Pt
  level: number
  z0: number
  off: number
  fh?: number
}

export interface RulerMeasure {
  dxy: number
  dz: number
  total: number
}

// Offset vertikal nyata (m) di atas dasar lantai `level`
export const rulerOffset = (p: Pick<RulerPt3d, 'off' | 'fh'>) => p.off + (p.fh ?? 0)

// Ketinggian nyata (m) dari lantai dasar (f = 1). Memakai p.z0 + p.off + p.fh bila tersedia agar anak tangga & bordes atas tepat.
export const rulerRealZ = (building: string, p: { level: number; offset?: number; z0?: number; off?: number; fh?: number }) => {
  const base = p.z0 !== undefined ? p.z0 : elevation(building, p.level)
  const delta = p.off !== undefined ? p.off + (p.fh ?? 0) : (p.offset ?? 0)
  return base + delta
}

// Ketinggian tampilan 3D (m) pada faktor terurai k (mengikuti rumus BASE/TOP shader)
export const rulerRenderZ = (p: RulerPt3d, k = EXPLODE_DEFAULT) => {
  const f = explodeFactor(k)
  return p.z0 * f + p.off + (p.fh ?? 0) * f
}

// Jarak titik-ke-titik 3D: Δxy (horizontal mPerDeg), Δz (beda tinggi nyata antar lantai), dan total 3D.
// Tidak bergantung pada faktor terurai k: lantai yang direnggangkan tetap melaporkan tinggi bangunan sebenarnya.
export function measureRuler3d(
  a: { pt: Pt; level: number; offset?: number; z0?: number; off?: number; fh?: number },
  b: { pt: Pt; level: number; offset?: number; z0?: number; off?: number; fh?: number },
  building: string,
): RulerMeasure {
  const m = mPerDeg((a.pt[1] + b.pt[1]) / 2)
  const dxy = Math.hypot((b.pt[0] - a.pt[0]) * m.x, (b.pt[1] - a.pt[1]) * m.y)
  const dz = Math.abs(rulerRealZ(building, b) - rulerRealZ(building, a))
  return { dxy, dz, total: Math.hypot(dxy, dz) }
}

// Titik tengah segmen ukur untuk penempatan label CSS2D (ikut faktor terurai f lewat z0 & off)
export function rulerLabelAnchor(a: RulerPt3d, b: RulerPt3d, building: string): { pt: Pt; z0: number; off: number; text: string } {
  const m = measureRuler3d(
    { pt: a.pt, level: a.level, z0: a.z0, off: a.off, fh: a.fh, offset: rulerOffset(a) },
    { pt: b.pt, level: b.level, z0: b.z0, off: b.off, fh: b.fh, offset: rulerOffset(b) },
    building,
  )
  return {
    pt: [(a.pt[0] + b.pt[0]) / 2, (a.pt[1] + b.pt[1]) / 2],
    z0: (a.z0 + (a.fh ?? 0) + b.z0 + (b.fh ?? 0)) / 2,
    off: (a.off + b.off) / 2,
    text: formatRuler3d(m),
  }
}

export function formatRuler3d(m: RulerMeasure): string {
  return `xy ${unit(m.dxy, 'm', 2)}, Δz ${unit(m.dz, 'm', 2)}, Total ${unit(m.total, 'm', 2)}`
}
