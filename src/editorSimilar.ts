import type { Devices, Link, Rooms } from './types'

// "Pilih yang serupa": semua objek di gedung + lantai ini yang sekategori dengan pilihan.
// Ruangan: jenis sama (dan fungsi `use` sama bila yang dipilih punya); perangkat: tipe sama; kabel: jenis sama.
// Pilihan campuran = gabungan per kategori. Kabel dianggap di lantai ini bila kedua ujungnya di sini.
export function matchingIds(selectedIds: string[], rooms: Rooms['features'], devices: Devices['features'], links: Link[], buildingId: string, level: number): string[] {
  const sel = new Set(selectedIds)
  const here = (p: { building: string; level: number }) => p.building === buildingId && p.level === level
  const rs = rooms.filter((f) => sel.has(f.properties.id)).map((f) => f.properties)
  const ds = new Set(devices.filter((f) => sel.has(f.properties.id)).map((f) => f.properties.type))
  const devHere = new Set(devices.filter((f) => here(f.properties)).map((f) => f.properties.id))
  const ls = new Set(links.filter((l) => sel.has(l.id)).map((l) => l.kind))
  return [
    ...rooms.filter((f) => here(f.properties) && rs.some((s) => s.kind === f.properties.kind && (!s.use || s.use === f.properties.use))).map((f) => f.properties.id),
    ...devices.filter((f) => here(f.properties) && ds.has(f.properties.type)).map((f) => f.properties.id),
    ...links.filter((l) => ls.has(l.kind) && devHere.has(l.a) && devHere.has(l.b)).map((l) => l.id),
  ]
}
