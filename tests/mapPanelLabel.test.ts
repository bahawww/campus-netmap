import { describe, expect, it } from 'vitest'
import { calloutSpot, labelSpot } from '../src/mapPanelLabel'

// Denah persegi dalam piksel layar
const sq = (x: number, y: number, w: number, h: number): [number, number][][] => [[[x, y], [x + w, y], [x + w, y + h], [x, y + h]]]
const view = { w: 400, h: 300 }
const mid = (q: { x0: number; y0: number; x1: number; y1: number } | null) => q && [(q.x0 + q.x1) / 2, (q.y0 + q.y1) / 2]

describe('labelSpot: label gedung peta Ringkasan tidak pernah memotong garis gedung', () => {
  it('muat di denah sendiri dengan inset 2px: di tengah', () => {
    expect(mid(labelSpot([sq(100, 100, 80, 40)], 0, 40, 12, view, []))).toEqual([140, 120])
  })
  it('lebih lebar dari denah sendiri: pindah ke kiri di luar denah, berjarak 3px', () => {
    expect(mid(labelSpot([sq(100, 100, 30, 40)], 0, 40, 12, view, []))).toEqual([100 - 3 - 20, 120])
  })
  it('kiri tertutup gedung tetangga: pindah ke kanan', () => {
    const q = labelSpot([sq(100, 100, 30, 40), sq(40, 90, 50, 60)], 0, 40, 12, view, [])
    expect(mid(q)).toEqual([130 + 3 + 20, 120])
  })
  it('tengah denah berlubang (halaman dalam) tidak dihitung muat', () => {
    const ring = [...sq(100, 100, 100, 100), [[130, 130], [170, 130], [170, 170], [130, 170]] as [number, number][]]
    expect(mid(labelSpot([ring], 0, 30, 12, view, []))).toEqual([100 - 3 - 15, 150])
  })
  it('empat sisi tertutup tetapi serong kosong: label di sudut', () => {
    // gedung kecil di tengah, tetangga menempel di kiri, kanan, atas, bawah (hanya selebar gedung)
    const blds = [sq(200, 140, 20, 20), sq(150, 140, 46, 20), sq(224, 140, 46, 20), sq(200, 90, 20, 46), sq(200, 164, 20, 46)]
    expect(mid(labelSpot(blds, 0, 40, 12, view, []))).toEqual([200 - 3 - 20, 140 - 3 - 6])
  })
  it('terkepung gedung lain, label lain, dan tepi peta: tidak digambar', () => {
    const blds = [sq(2, 100, 20, 20), sq(26, 60, 100, 100)]
    const taken = [{ x0: 0, y0: 0, x1: 400, y1: 100 }, { x0: 0, y0: 120, x1: 400, y1: 300 }]
    expect(labelSpot(blds, 0, 40, 12, view, taken)).toBeNull()
  })
})

type P = readonly [number, number]
const orient = (p: P, q: P, r: P) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
const crosses = (a: P, b: P, c: P, d: P) => orient(a, b, c) * orient(a, b, d) <= 0 && orient(c, d, a) * orient(c, d, b) <= 0
const edges = (rings: [number, number][][]) => rings.flatMap((r) => r.map((p, i) => [p, r[(i + 1) % r.length]] as const))

describe('calloutSpot: label jauh dengan garis penunjuk bila tidak ada posisi bebas di dekat gedung', () => {
  // gedung kecil terjepit gedung di kiri/kanan dan label di atas/bawah; hanya celah 4px di atas tengahnya
  const blds = [sq(200, 140, 20, 20), sq(150, 130, 46, 40), sq(224, 130, 46, 40)]
  const taken = [{ x0: 170, y0: 110, x1: 208, y1: 138 }, { x0: 212, y0: 110, x1: 250, y1: 138 }, { x0: 170, y0: 162, x1: 250, y1: 200 }]
  it('gedung terkepung: labelSpot gagal, callout lewat celah dengan garis ke tengah denah', () => {
    expect(labelSpot(blds, 0, 40, 12, view, taken)).toBeNull()
    const c = calloutSpot(blds, 0, 40, 12, view, taken, [])!
    expect(c.box.y1).toBeLessThanOrEqual(110)
    expect(c.from[0]).toBeGreaterThan(208)
    expect(c.from[0]).toBeLessThan(212)
    expect(c.to[1]).toBeGreaterThan(140)
  })
  it('garis penunjuk tidak memotong gedung lain maupun label lain, dan kotaknya tidak menimpa gedung', () => {
    const c = calloutSpot(blds, 0, 40, 12, view, taken, [])!
    for (const b of blds.slice(1)) for (const [p, q] of edges(b)) expect(crosses(c.from, c.to, p, q)).toBe(false)
    for (const t of taken) expect(c.box.x1 <= t.x0 || t.x1 <= c.box.x0 || c.box.y1 <= t.y0 || t.y1 <= c.box.y0).toBe(true)
    for (const b of blds) for (const [p] of edges(b)) expect(p[0] > c.box.x0 && p[0] < c.box.x1 && p[1] > c.box.y0 && p[1] < c.box.y1).toBe(false)
  })
  it('garis penunjuk callout lain ikut menghalangi', () => {
    const c = calloutSpot(blds, 0, 40, 12, view, taken, [{ from: [190, 100], to: [230, 100] }])
    if (c) expect(crosses(c.from, c.to, [190, 100], [230, 100])).toBe(false)
  })
  it('semua tertutup: null', () => {
    const all = [{ x0: 0, y0: 0, x1: 400, y1: 138 }, { x0: 0, y0: 162, x1: 400, y1: 300 }, { x0: 0, y0: 138, x1: 198, y1: 162 }, { x0: 222, y0: 138, x1: 400, y1: 162 }]
    expect(calloutSpot([sq(200, 140, 20, 20)], 0, 40, 12, view, all, [])).toBeNull()
  })
})

describe('calloutSpot: celah sempit', () => {
  // gedung 40x20 terkurung rapat; satu-satunya bukaan celah 12px di atas, tidak segaris dengan tengah gedung
  const own = sq(200, 140, 40, 20)
  const walls = [sq(170, 110, 32, 26), sq(214, 110, 56, 26), sq(170, 136, 26, 28), sq(244, 136, 26, 28), sq(170, 164, 100, 26)]
  const ok = (c: NonNullable<ReturnType<typeof calloutSpot>>, blds: [number, number][][][]) => {
    const segs: [P, P][] = c.via ? [[c.from, c.via], [c.via, c.to]] : [[c.from, c.to]]
    for (const b of blds) for (const [p, q] of edges(b)) for (const [a, z] of segs) expect(crosses(a, z, p, q)).toBe(false)
  }
  it('label dicapai lewat celah 12px dengan garis lurus dari titik dalam denah di bawah celah', () => {
    expect(labelSpot([own, ...walls], 0, 50, 12, view, [])).toBeNull()
    const c = calloutSpot([own, ...walls], 0, 50, 12, view, [], [])!
    expect(c.via).toBeUndefined()
    expect(c.to[0]).toBeGreaterThan(202)
    expect(c.to[0]).toBeLessThan(214)
    ok(c, walls)
  })
  it('di atas celah ada atap: garis bersiku, tegak keluar celah lalu mendatar ke label', () => {
    const blds = [own, ...walls, sq(150, 80, 120, 18)]
    const c = calloutSpot(blds, 0, 50, 12, view, [], [])!
    expect(c.via).toBeDefined()
    expect(c.via![1]).toBe(c.from[1])
    expect(c.from[1]).toBeGreaterThan(98)
    expect(c.from[1]).toBeLessThan(110)
    ok(c, blds.slice(1))
  })
})

describe('calloutSpot: panjang garis penunjuk', () => {
  // Gedung di lorong 14px (label 12px tak muat di dalamnya); lorong terbuka di ujung kanan
  const corridor = (end: number) => [sq(100, 103, 20, 14), sq(0, 0, end, 103), sq(0, 117, end, 183)]
  it('ruang bebas dekat (≤ 1/4 sisi pendek peta): callout digambar', () => {
    const c = calloutSpot(corridor(170), 0, 50, 12, view, [], [])
    expect(c).not.toBeNull()
    expect(Math.hypot(c!.to[0] - c!.from[0], c!.to[1] - c!.from[1])).toBeLessThanOrEqual(75)
  })
  it('ruang bebas terlalu jauh: tidak digambar, bukan garis panjang membelah peta', () => {
    expect(calloutSpot(corridor(260), 0, 50, 12, view, [], [])).toBeNull()
  })
})
