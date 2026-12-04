import { bbox, mPerDeg, type Pt } from './geo'

// Penempatan label nama gedung di peta 2D. Tabrakan simbol MapLibre hanya antar-label, tidak terhadap garis/isi gedung lain,
// jadi label gedung kecil yang dempet tetangga ("Mushola" di tepi GKT) dipindah ke sisi yang kosong lewat text-anchor + text-radial-offset per fitur.
// Diukur pada zoom acuan 17 (ukuran huruf bld-label 12,5px di sana).
export type LabelAnchor = 'center' | 'left' | 'right' | 'top' | 'bottom'
export type LabelPlace = { anchor: LabelAnchor; radial: number } // radial: jarak em ke arah anchor (text-radial-offset)

const REF_ZOOM = 17
const FONT_PX = 12.5
const CHAR_EM = 0.6 // lebar rata-rata huruf PlusJakartaSans Bold
const GAP_PX = 3

// Pecah per kata seperti text-max-width 7em (≈ 12 huruf per baris)
const wrap = (name: string) => name.split(/\s+/).reduce<string[]>((rows, word) => {
  const last = rows[rows.length - 1]
  if (last !== undefined && last.length + 1 + word.length <= 12) rows[rows.length - 1] = `${last} ${word}`
  else rows.push(word)
  return rows
}, [])

type Box = { minX: number; maxX: number; minY: number; maxY: number }
const hit = (a: Box, b: Box) => a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY

/** Satu entri per gedung (urutan sama dengan masukan). Koordinat keluaran dalam meter lokal, sumbu y ke utara. */
export function placeLabels(buildings: readonly { id: string; name: string; outline: readonly Pt[] }[]): Map<string, LabelPlace> {
  const out = new Map<string, LabelPlace>()
  if (!buildings.length) return out
  const lat0 = buildings[0].outline[0]?.[1] ?? 0
  const k = mPerDeg(lat0)
  const mPerPx = (156543.03 * Math.cos((lat0 * Math.PI) / 180)) / 2 ** REF_ZOOM / 2 // tile MapLibre 512px
  const boxes = buildings.map((b) => {
    const r = bbox(b.outline as Pt[])
    return { minX: r.minX * k.x, maxX: r.maxX * k.x, minY: r.minY * k.y, maxY: r.maxY * k.y }
  })
  buildings.forEach((b, i) => {
    const own = boxes[i]
    const cx = (own.minX + own.maxX) / 2
    const cy = (own.minY + own.maxY) / 2
    const rows = wrap(b.name)
    const lines = rows.length
    const w = (Math.max(...rows.map((r) => r.length)) * CHAR_EM * FONT_PX * mPerPx) / 2
    const h = (lines * 1.2 * FONT_PX * mPerPx) / 2
    const g = GAP_PX * mPerPx
    const others = boxes.filter((_, j) => j !== i)
    const free = (box: Box) => !others.some((o) => hit(box, o))
    const centre = { minX: cx - w, maxX: cx + w, minY: cy - h, maxY: cy + h }
    // Di tengah hanya bila muat di denah sendiri (sisa 2px kiri-kanan) dan tidak menyentuh tetangga; selain itu garis tepi menembus huruf
    const inset = 2 * mPerPx
    const fits = centre.minX >= own.minX + inset && centre.maxX <= own.maxX - inset && centre.minY >= own.minY && centre.maxY <= own.maxY
    if (fits && free(centre)) return out.set(b.id, { anchor: 'center', radial: 0 })
    // Kandidat di luar denah sendiri, sisi kiri dulu (teks Latin terbaca dari kiri), lalu kanan, bawah, atas
    const hw = (own.maxX - own.minX) / 2, hh = (own.maxY - own.minY) / 2
    const em = (m: number) => m / mPerPx / FONT_PX
    const cands: [LabelAnchor, Box, number][] = [
      ['right', { minX: own.minX - g - 2 * w, maxX: own.minX - g, minY: cy - h, maxY: cy + h }, em(hw + g)],
      ['left', { minX: own.maxX + g, maxX: own.maxX + g + 2 * w, minY: cy - h, maxY: cy + h }, em(hw + g)],
      ['top', { minX: cx - w, maxX: cx + w, minY: own.minY - g - 2 * h, maxY: own.minY - g }, em(hh + g)],
      ['bottom', { minX: cx - w, maxX: cx + w, minY: own.maxY + g, maxY: own.maxY + g + 2 * h }, em(hh + g)],
    ]
    // Sisi tanpa tabrakan menang; kalau semua sisi tersentuh, ambil yang irisannya paling kecil asal < separuh luas label
    const area = (x: Box) => (x.maxX - x.minX) * (x.maxY - x.minY)
    const cut = (x: Box) => others.reduce((s, o) => s + Math.max(0, Math.min(x.maxX, o.maxX) - Math.max(x.minX, o.minX)) * Math.max(0, Math.min(x.maxY, o.maxY) - Math.max(x.minY, o.minY)), 0)
    const pick = cands.find(([, box]) => free(box)) ?? cands.map((c) => [c, cut(c[1]) / area(c[1])] as const).sort((p, q) => p[1] - q[1]).find(([, f]) => f < 0.5)?.[0]
    out.set(b.id, pick ? { anchor: pick[0], radial: pick[2] } : { anchor: 'center', radial: 0 })
  })
  return out
}
