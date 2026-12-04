import { bbox, mPerDeg, type Pt } from './geo'

// Penempatan label nama gedung di peta 2D. Tabrakan simbol MapLibre hanya antar-label, tidak terhadap garis/isi gedung lain,
// jadi label gedung kecil yang dempet tetangga ("Mushola" di tepi GKT) dipindah ke sisi yang kosong lewat text-variable-anchor-offset per fitur.
// Aturannya: label tidak pernah menimpa garis gedung. Tiap gedung hanya mendapat posisi yang benar-benar bebas, urut dari yang terbaik;
// kalau tidak ada (gedung kecil terkepung), labelnya tidak digambar di tampilan kampus, sama seperti MapLibre menjatuhkan label yang bertabrakan.
// Huruf bld-label tumbuh lebih lambat dari gedung saat diperbesar, jadi tiap rentang zoom dihitung terpisah:
// muat/bebas diuji di zoom bawah rentang (gedung paling kecil terhadap huruf), jarak samping di zoom atas (gedung paling besar).
export type LabelAnchor = 'center' | 'left' | 'right' | 'top' | 'bottom'
export type LabelPlace = { anchor: LabelAnchor; radial: number } // radial: jarak em ke arah anchor

// Sama dengan text-size bld-label: interpolasi linear 11px di zoom 16 ke 14px di zoom 18
export const labelFontPx = (zoom: number) => 11 + 1.5 * (Math.min(18, Math.max(16, zoom)) - 16)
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

/** Per gedung: posisi bebas urut prioritas; daftar kosong berarti label tidak digambar. Hitungan dalam meter lokal, sumbu y ke utara. */
export function placeLabels(buildings: readonly { id: string; name: string; outline: readonly Pt[] }[], fitZoom = 17, offsetZoom = 17.5): Map<string, LabelPlace[]> {
  const out = new Map<string, LabelPlace[]>()
  if (!buildings.length) return out
  const lat0 = buildings[0].outline[0]?.[1] ?? 0
  const k = mPerDeg(lat0)
  const mPerPx = (156543.03 * Math.cos((lat0 * Math.PI) / 180)) / 2 ** fitZoom / 2 // tile MapLibre 512px
  const FONT_PX = labelFontPx(fitZoom)
  const boxes = buildings.map((b) => {
    const r = bbox(b.outline as Pt[])
    return { minX: r.minX * k.x, maxX: r.maxX * k.x, minY: r.minY * k.y, maxY: r.maxY * k.y }
  })
  const campus = boxes.reduce((u, x) => ({ minX: Math.min(u.minX, x.minX), maxX: Math.max(u.maxX, x.maxX), minY: Math.min(u.minY, x.minY), maxY: Math.max(u.maxY, x.maxY) }))
  buildings.forEach((b, i) => {
    const own = boxes[i]
    const cx = (own.minX + own.maxX) / 2
    const cy = (own.minY + own.maxY) / 2
    const rows = wrap(b.name)
    const lines = rows.length
    const w = (Math.max(...rows.map((r) => r.length)) * CHAR_EM * FONT_PX * mPerPx) / 2
    const h = (lines * 1.2 * FONT_PX * mPerPx) / 2
    const others = boxes.filter((_, j) => j !== i)
    const free = (box: Box) => !others.some((o) => hit(box, o))
    const centre = { minX: cx - w, maxX: cx + w, minY: cy - h, maxY: cy + h }
    // Di tengah hanya bila muat di denah sendiri (sisa 2px kiri-kanan) dan tidak menyentuh tetangga; selain itu garis tepi menembus huruf
    const inset = 2 * mPerPx
    const fits = centre.minX >= own.minX + inset && centre.maxX <= own.maxX - inset && centre.minY >= own.minY && centre.maxY <= own.maxY
    if (fits && free(centre)) return out.set(b.id, [{ anchor: 'center', radial: 0 }])
    // Kandidat di luar denah sendiri, sisi kiri dulu (teks Latin terbaca dari kiri), lalu kanan, bawah, atas
    const hw = (own.maxX - own.minX) / 2, hh = (own.maxY - own.minY) / 2
    const mPerPxMax = mPerPx / 2 ** (offsetZoom - fitZoom)
    const em = (half: number) => (half / mPerPxMax + GAP_PX) / labelFontPx(offsetZoom)
    const at = (r: number) => r * FONT_PX * mPerPx // jarak tepi dalam teks dari pusat gedung di zoom uji
    const rx = em(hw), ry = em(hh), dx = at(rx), dy = at(ry)
    const cands: [LabelAnchor, Box, number][] = [
      ['right', { minX: cx - dx - 2 * w, maxX: cx - dx, minY: cy - h, maxY: cy + h }, rx],
      ['left', { minX: cx + dx, maxX: cx + dx + 2 * w, minY: cy - h, maxY: cy + h }, rx],
      ['top', { minX: cx - w, maxX: cx + w, minY: cy - dy - 2 * h, maxY: cy - dy }, ry],
      ['bottom', { minX: cx - w, maxX: cx + w, minY: cy + dy, maxY: cy + dy + 2 * h }, ry],
    ]
    // Semua sisi bebas ikut, urut prioritas: kalau sisi pertama bertabrakan dengan label lain, MapLibre mencoba sisi berikutnya
    // Makin jauh keluar dari batas kampus makin belakang: di tepi peta label itu yang pertama terpotong (sort stabil, urutan lain tetap)
    const spill = (x: Box) => Math.max(0, campus.minX - x.minX) + Math.max(0, x.maxX - campus.maxX) + Math.max(0, campus.minY - x.minY) + Math.max(0, x.maxY - campus.maxY)
    const ok = cands.filter(([, box]) => free(box)).sort((p, q) => spill(p[1]) - spill(q[1]))
    out.set(b.id, ok.map(([anchor, , radial]) => ({ anchor, radial })))
  })
  return out
}
