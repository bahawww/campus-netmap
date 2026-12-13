import * as stylex from '@stylexjs/stylex'
import { c } from '../../../styles/app.stylex'
import { MAP } from '../../../mapPalette'
import { bbox, mPerDeg, translate, type Pt } from '../../../geo'

// Baris ringkasan di bawah nama: bagian kosong dibuang
export const joinMeta = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' · ')

// Posisi ruangan dalam meter dari pojok barat-daya denah gedung (sumbu Y ke utara)
export function posM(ring: Pt[], origin: Pt[]): { x: number; y: number } {
  const r = bbox(ring), o = bbox(origin)
  const m = mPerDeg((r.minY + r.maxY) / 2)
  return { x: (r.minX - o.minX) * m.x, y: (r.minY - o.minY) * m.y }
}

// Geser ring agar posisi (posM) jadi nilai baru pada satu sumbu
export function moveToM(ring: Pt[], origin: Pt[], axis: 'x' | 'y', v: number): Pt[] {
  const cur = posM(ring, origin), r = bbox(ring)
  const m = mPerDeg((r.minY + r.maxY) / 2)
  return axis === 'x' ? translate(ring, (v - cur.x) / m.x, 0) : translate(ring, 0, (v - cur.y) / m.y)
}

// Ringkasan pilihan per jenis untuk chip penyempit; jenis kosong tidak ditampilkan
export function narrowChips(groups: [string, string[]][], total: number) {
  return groups.filter(([, ids]) => ids.length).map(([name, ids]) => ({ name, ids, current: ids.length === total }))
}

// Pilihan warna cepat: kotak pertama = warna bawaan (disimpan sebagai "tanpa warna")
const L = MAP.light
const TINTS = [L.diff.addedFill, L.diff.modifiedFill, L.diff.removedFill, L.room.stairFill] as const
export const FLOOR_SWATCHES = (def: string) => [def, ...TINTS]
export const swatchValue = (hex: string, def: string) => (hex.toLowerCase() === def.toLowerCase() ? undefined : hex)

// Tumpukan lipatan (Fold) di Properti: satu garis bawah untuk sekelompok bagian
export const stack = 'border-b border-(--color-border) px-3.5 py-1'

// Versi StyleX dari `stack`: {...stylex.props(stackStyles.stack)}; string `stack` dihapus koordinator setelah semua pemakai pindah
export const stackStyles = stylex.create({
  stack: { borderBottomWidth: 1, borderBottomStyle: 'solid', borderColor: c.border, paddingInline: '0.875rem', paddingBlock: '0.25rem' },
})
