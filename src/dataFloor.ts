import { fitsBuilding, floorShape, inBuilding, open, ringInRing, simpleRing, type Pt } from './geo'
import type { Building } from './types'
import type { Data } from './dataStore'

// Satu predikat bentuk lantai untuk setFloorOutline, pesan galat editor, dan tab Periksa (src/checks.ts)

// Lantai tepat di bawah `level` (level terbesar yang lebih kecil); tidak ada = undefined
export const floorBelow = (b: Pick<Building, 'floors'>, level: number) => b.floors.map((f) => f.level).filter((l) => l < level).sort((x, y) => y - x)[0]
// Lantai tepat di atas `level`
export const floorAbove = (b: Pick<Building, 'floors'>, level: number) => b.floors.map((f) => f.level).filter((l) => l > level).sort((x, y) => x - y)[0]

// Level (sebelum bergeser) lantai yang bentuknya disalin ke lantai baru: lantai tepat di bawah posisi sisip.
// top = di atas semua lantai; below = di bawah lantai aktif (aktif paling bawah: lantai itu sendiri, yang akan berada di atas lantai baru)
export const shapeSource = (b: Pick<Building, 'floors'>, active: number, pos: 'top' | 'below') => (pos === 'below' ? floorBelow(b, active) ?? active : Math.max(...b.floors.map((f) => f.level)))

// Semua titik bentuk berada di dalam denah gedung (selubung)
export const shapeInsideBuilding = (b: Pick<Building, 'outline'>, pts: Pt[]) => pts.length >= 3 && ringInRing(pts, b.outline as Pt[])

// Ruangan dan perangkat lantai ini yang berada di luar `shape` (denah gedung + halaman dalam tetap berlaku)
export function outsideShape(d: Data, b: Building, level: number, outline: Pt[]) {
  const shape = { outline, holes: b.holes as Pt[][] | undefined }
  const here = (f: { properties: { building: string; level: number } }) => f.properties.building === b.id && f.properties.level === level
  return {
    rooms: d.rooms.features.filter((f) => here(f) && !fitsBuilding(open(f.geometry.coordinates[0]), shape)),
    devices: d.devices.features.filter((f) => here(f) && !inBuilding(f.geometry.coordinates as Pt, shape)),
  }
}

// Alasan `pts` ditolak sebagai bentuk lantai (null = boleh)
export function floorOutlineError(d: Data, bid: string, level: number, pts: Pt[]): string | null {
  const b = d.buildings.find((x) => x.id === bid)
  if (!b || !b.floors.some((f) => f.level === level)) return 'Lantai tidak ditemukan'
  if (pts.length < 3) return 'Bentuk lantai minimal 3 titik'
  if (!simpleRing(pts)) return 'Sisi bentuk lantai tidak boleh saling silang'
  if (!shapeInsideBuilding(b, pts)) return 'Bentuk lantai harus berada di dalam denah gedung'
  const out = outsideShape(d, b, level, pts)
  if (out.rooms.length || out.devices.length) return `Bentuk lantai harus memuat semua isi lantai ini (${out.rooms.length} ruangan, ${out.devices.length} perangkat di luar bentuk)`
  return null
}

// Bentuk lantai yang sedang berlaku: outline sendiri atau denah gedung
export const currentShape = (b: Building, level: number) => floorShape(b, level).outline
