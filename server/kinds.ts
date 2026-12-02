// Jenis entitas peta (satu Y.Map per jenis) dan kunci tiap entitas. Tanpa dependency supaya bisa dipakai di mana saja.
export const KINDS = ['buildings', 'rooms', 'devices', 'links', 'doors', 'pins', 'views'] as const
export type Kind = (typeof KINDS)[number]
export const SERVER = 'server' // origin transaksi dari server sendiri (seed, impor, validator)
export const RESTORE = 'restore' // origin transaksi kembalikan versi

// Kunci entitas di Y.Map = id (rooms/devices/doors di properties.id)
export const idOf = (kind: Kind, v: unknown): string => {
  const o = v as { id?: string; properties?: { id: string } }
  return kind === 'buildings' || kind === 'links' || kind === 'pins' || kind === 'views' ? String(o.id) : String(o.properties?.id)
}
