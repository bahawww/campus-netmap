import { bbox, mPerDeg, type Pt } from './geo'

// Penempatan label nama gedung di peta 2D. Tabrakan simbol MapLibre hanya antar-label, tidak terhadap garis gedung atau kabel,
// jadi posisi label per gedung dihitung di sini dan diberikan ke text-variable-anchor-offset.
// Aturannya: label tidak pernah menimpa garis gedung lain (mutlak) dan sebisa mungkin tidak menimpa kabel backbone. Tiap gedung mendapat
// daftar posisi bebas urut prioritas (tengah, geser di dalam denah menjauhi kabel, lalu di luar denah). Bila semua posisi bebas garis
// melintasi kabel, posisi itu tetap dipakai dengan tanda cable (MapView memberi pelat di belakang label); tanpa posisi bebas garis, label tidak digambar.
// Huruf bld-label tumbuh lebih lambat dari gedung saat diperbesar, jadi setiap posisi diuji di beberapa zoom dalam rentangnya.
export type LabelAnchor = 'center' | 'left' | 'right' | 'top' | 'bottom'
/** offset dalam em seperti text-variable-anchor-offset: x ke kanan, y ke bawah layar */
export type LabelPlace = { anchor: LabelAnchor; offset: [number, number]; cable?: true } // cable: posisi ini melintasi kabel (beri pelat)

// Sama dengan text-size bld-label: interpolasi linear 11px di zoom 16 ke 14px di zoom 18
export const labelFontPx = (zoom: number) => 11 + 1.5 * (Math.min(18, Math.max(16, zoom)) - 16)
const CHAR_EM = 0.6 // lebar rata-rata huruf PlusJakartaSans Bold
const LINE_EM = 1.2
const GAP_PX = 3 // jarak label di luar denah ke tepi gedung
const INSET_PX = 2 // jarak minimum label ke garis denah sendiri
const CABLE_PX = 6 // setengah lebar kabel backbone (casing 8px di zoom 17,5) + jarak

// Pecah per kata seperti text-max-width 7em (≈ 12 huruf per baris)
const wrap = (name: string) => name.split(/\s+/).reduce<string[]>((rows, word) => {
  const last = rows[rows.length - 1]
  if (last !== undefined && last.length + 1 + word.length <= 12) rows[rows.length - 1] = `${last} ${word}`
  else rows.push(word)
  return rows
}, [])

type Box = { minX: number; maxX: number; minY: number; maxY: number }
const hit = (a: Box, b: Box) => a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY
const grow = (b: Box, d: number): Box => ({ minX: b.minX - d, maxX: b.maxX + d, minY: b.minY - d, maxY: b.maxY + d })
// Ruas a-b menyentuh kotak r (Liang-Barsky; ruas yang seluruhnya di dalam kotak juga kena)
const segHits = (r: Box, [ax, ay]: readonly [number, number], [bx, by]: readonly [number, number]) => {
  let t0 = 0, t1 = 1
  for (const [p, q] of [[ax - bx, ax - r.minX], [bx - ax, r.maxX - ax], [ay - by, ay - r.minY], [by - ay, r.maxY - ay]]) {
    if (p === 0) { if (q < 0) return false; continue }
    const t = q / p
    if (p < 0) { if (t > t1) return false; t0 = Math.max(t0, t) } else { if (t < t0) return false; t1 = Math.min(t1, t) }
  }
  return true
}

type B = { id: string; name: string; outline: readonly Pt[] }
/**
 * Per gedung: posisi bebas urut prioritas; daftar kosong berarti label tidak digambar.
 * Posisi diuji untuk seluruh rentang [fitZoom, offsetZoom]. cables: polyline kabel yang tampil di rentang itu (lng/lat).
 */
export function placeLabels(buildings: readonly B[], fitZoom = 17, offsetZoom = 17.5, cables: readonly (readonly Pt[])[] = []): Map<string, LabelPlace[]> {
  const out = new Map<string, LabelPlace[]>()
  if (!buildings.length) return out
  const lat0 = buildings[0].outline[0]?.[1] ?? 0
  const k = mPerDeg(lat0)
  const mpp = (z: number) => (156543.03 * Math.cos((lat0 * Math.PI) / 180)) / 2 ** z / 2 // meter per piksel, tile MapLibre 512px
  const zs = [fitZoom, (fitZoom + offsetZoom) / 2, offsetZoom]
  const boxes = buildings.map((b) => {
    const r = bbox(b.outline as Pt[])
    return { minX: r.minX * k.x, maxX: r.maxX * k.x, minY: r.minY * k.y, maxY: r.maxY * k.y }
  })
  const segs = cables.flatMap((l) => l.slice(1).map((p, i) => [[l[i][0] * k.x, l[i][1] * k.y], [p[0] * k.x, p[1] * k.y]] as const))
  const campus = boxes.reduce((u, x) => ({ minX: Math.min(u.minX, x.minX), maxX: Math.max(u.maxX, x.maxX), minY: Math.min(u.minY, x.minY), maxY: Math.max(u.maxY, x.maxY) }))
  const spill = (x: Box) => Math.max(0, campus.minX - x.minX) + Math.max(0, x.maxX - campus.maxX) + Math.max(0, campus.minY - x.minY) + Math.max(0, x.maxY - campus.maxY)

  buildings.forEach((b, i) => {
    const own = boxes[i]
    const cx = (own.minX + own.maxX) / 2, cy = (own.minY + own.maxY) / 2
    const rows = wrap(b.name)
    const others = boxes.filter((_, j) => j !== i)
    // Kotak label (meter) di zoom z untuk anchor + offset em
    const boxAt = ({ anchor, offset: [ex, ey] }: LabelPlace, z: number): Box => {
      const u = labelFontPx(z) * mpp(z) // satu em dalam meter
      const W = Math.max(...rows.map((r) => r.length)) * CHAR_EM * u, H = rows.length * LINE_EM * u
      const px = cx + ex * u, py = cy - ey * u // y em ke bawah layar = ke selatan
      if (anchor === 'right') return { minX: px - W, maxX: px, minY: py - H / 2, maxY: py + H / 2 }
      if (anchor === 'left') return { minX: px, maxX: px + W, minY: py - H / 2, maxY: py + H / 2 }
      if (anchor === 'top') return { minX: px - W / 2, maxX: px + W / 2, minY: py - H, maxY: py }
      if (anchor === 'bottom') return { minX: px - W / 2, maxX: px + W / 2, minY: py, maxY: py + H }
      return { minX: px - W / 2, maxX: px + W / 2, minY: py - H / 2, maxY: py + H / 2 }
    }
    const crossesCable = (p: LabelPlace) => zs.some((z) => {
      const c = grow(boxAt(p, z), CABLE_PX * mpp(z))
      return segs.some(([a, b2]) => segHits(c, a, b2))
    })
    const ok = (p: LabelPlace) => zs.every((z) => {
      const x = boxAt(p, z)
      if (others.some((o) => hit(x, o))) return false
      const ins = INSET_PX * mpp(z)
      return p.anchor === 'center'
        ? x.minX >= own.minX + ins && x.maxX <= own.maxX - ins && x.minY >= own.minY && x.maxY <= own.maxY
        : !hit(x, own)
    })

    // Di dalam denah: tengah dulu, lalu digeser menjauhi kabel (grid setengah dan penuh ke tiap sisi), terdekat ke tengah dulu
    const u0 = labelFontPx(fitZoom) * mpp(fitZoom)
    const W0 = Math.max(...rows.map((r) => r.length)) * CHAR_EM * u0, H0 = rows.length * LINE_EM * u0
    const sx = Math.max(0, (own.maxX - own.minX - W0) / 2 - INSET_PX * mpp(fitZoom)) / u0
    const sy = Math.max(0, (own.maxY - own.minY - H0) / 2) / u0
    const inner: LabelPlace[] = []
    for (const fx of [0, -0.5, 0.5, -1, 1]) for (const fy of [0, -0.5, 0.5, -1, 1]) inner.push({ anchor: 'center', offset: [fx * sx, fy * sy] })
    inner.sort((p, q) => Math.hypot(...p.offset) - Math.hypot(...q.offset))

    // Di luar denah: jarak samping dihitung di zoom atas rentang, tempat gedung paling besar terhadap huruf
    const hw = (own.maxX - own.minX) / 2, hh = (own.maxY - own.minY) / 2
    const em = (half: number) => (half / mpp(offsetZoom) + GAP_PX) / labelFontPx(offsetZoom)
    const rx = em(hw), ry = em(hh)
    const outer: LabelPlace[] = [
      { anchor: 'right', offset: [-rx, 0] }, { anchor: 'left', offset: [rx, 0] },
      { anchor: 'top', offset: [0, ry] }, { anchor: 'bottom', offset: [0, -ry] },
    ]
    // Makin jauh keluar dari batas kampus makin belakang: di tepi peta label itu yang pertama terpotong (sort stabil)
    const outs = outer.filter(ok).sort((p, q) => spill(boxAt(p, fitZoom)) - spill(boxAt(q, fitZoom)))
    const ins = inner.filter(ok).filter((p, j, a) => a.findIndex((q) => q.offset[0] === p.offset[0] && q.offset[1] === p.offset[1]) === j)
    const all = [...ins, ...outs]
    const clear = all.filter((p) => !crossesCable(p))
    // Pelat menutup kabel di bawah teks; dengan pelat, tengah lebih rapi dari posisi luar (garis penunjuk tak perlu)
    out.set(b.id, clear.length ? clear : all.map((p) => ({ ...p, cable: true as const })))
  })
  return out
}
