import { beforeAll, describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { arbRotatedRect } from './properties/_arb'
import { bbox, mPerDeg, rectRing, type Pt } from '../src/geo'
import { setFloorHeights } from '../src/links'
import { stairGeoOf, stairInfo, stairLines } from '../src/stairs'
import { stairPlan2d, type StairPlan } from '../src/stairPlan2d'
import type { Building, Rooms, StairShape } from '../src/types'

type Room = Rooms['features'][number]
const O: Pt = [110.4, -7.02]
const m = mPerDeg(O[1])
const B: Building = { id: 'b1', name: 'G', center: O, outline: rectRing([110.39, -7.03], [110.41, -7.01]), zoom: 19, floors: [0, 1, 2].map((level) => ({ level, name: `L${level + 1}`, height: 3.5 })) }
// Jejak len × wid meter, lari sepanjang +x (timur)
const ringM = (len: number, wid: number): Pt[] => rectRing(O, [O[0] + len / m.x, O[1] + wid / m.y])
const room = (id: string, level: number, ring: Pt[], extra: Record<string, unknown> = {}): Room => ({
  type: 'Feature', geometry: { type: 'Polygon', coordinates: [[...ring, ring[0]]] },
  properties: { id, building: 'b1', level, kind: 'stair', name: '', stair: 's', ...extra } as Room['properties'],
})
// Tiga salinan (bawah, tengah, atas) satu tangga
function copies(shape: StairShape, ring: Pt[], extra: Record<string, unknown> = {}) {
  const rs = [0, 1, 2].map((l) => room(`x${l}`, l, ring, { shape, ...extra }))
  const info = stairInfo(rs)
  return rs.map((f) => ({ f, it: info.get(f.properties.id)!, plan: stairPlan2d(f, info.get(f.properties.id)!) }))
}
const RINGS: Record<StairShape, Pt[]> = { straight: ringM(6.5, 1.2), landing: ringM(7.5, 1.2), u: ringM(4.5, 2.5) }
const SHAPES: StairShape[] = ['straight', 'landing', 'u']
const count = (p: StairPlan, role: string) => p.lines.filter((l) => l.role === role).length
const walkBody = (p: StairPlan) => p.lines.filter((l) => l.role === 'walk' && l.coords.length < 13) // bulatan = 13 titik
const heads = (p: StairPlan) => p.lines.filter((l) => l.role === 'head')

beforeAll(() => setFloorHeights([B]))

describe('simbol denah tangga (stairPlan2d)', () => {
  it('jumlah garis injakan = jumlah injakan tata letak (lantai bawah: sebagian putus-putus)', () => {
    for (const s of SHAPES) {
      const [lo, mid, top] = copies(s, RINGS[s])
      const total = stairGeoOf(top.f, top.it).layout.flights.reduce((n, f) => n + Math.max(f.risers - 1, 0), 0)
      expect(total).toBeGreaterThan(10)
      expect(count(top.plan, 'tread')).toBe(total)
      expect(count(mid.plan, 'tread')).toBe(total)
      expect(count(top.plan, 'hidden') + count(mid.plan, 'hidden')).toBe(0)
      // lantai bawah: injakan di bawah garis potong penuh, sisanya (dan bordes/lajur berikut) putus-putus
      const solid = count(lo.plan, 'tread')
      expect(solid).toBeGreaterThan(3)
      expect(solid).toBeLessThan(total)
      expect(solid + count(lo.plan, 'hidden')).toBeGreaterThanOrEqual(total)
    }
  })

  it('garis potong (ganda) hanya di salinan yang punya lantai di atas', () => {
    for (const s of SHAPES) {
      const [lo, mid, top] = copies(s, RINGS[s])
      expect([count(lo.plan, 'cut'), count(mid.plan, 'cut'), count(top.plan, 'cut')]).toEqual([2, 2, 0])
    }
    const one = room('solo', 0, RINGS.u, { shape: 'u' })
    expect(count(stairPlan2d(one, stairInfo([one]).get('solo')), 'cut')).toBe(0)
  })

  it('teks NAIK/TURUN per salinan; satu lantai saja tanpa panah', () => {
    for (const s of SHAPES) {
      const [lo, mid, top] = copies(s, RINGS[s])
      expect(lo.plan.labels.map((l) => l.text)).toEqual(['NAIK'])
      expect(mid.plan.labels.map((l) => l.text)).toEqual(['NAIK', 'TURUN'])
      expect(top.plan.labels.map((l) => l.text)).toEqual(['TURUN'])
      expect([heads(lo.plan).length, heads(mid.plan).length, heads(top.plan).length]).toEqual([1, 2, 1])
      for (const c of [lo, mid, top]) for (const l of c.plan.labels) expect(Math.abs(l.angleDeg)).toBeLessThan(1) // sejajar lajur (timur–barat)
    }
    const one = room('solo', 0, RINGS.straight, { shape: 'straight' })
    const p = stairPlan2d(one, stairInfo([one]).get('solo'))
    expect(p.labels).toEqual([])
    expect(count(p, 'walk') + count(p, 'head') + count(p, 'hidden')).toBe(0)
    expect(count(p, 'tread')).toBeGreaterThan(0)
  })

  it('tangga U: garis jalan satu polyline yang berbelok di tengah bordes', () => {
    const [, , top] = copies('u', RINGS.u)
    const g = stairGeoOf(top.f, top.it)
    const land = bbox(g.landings.find((q) => q.l.kind === 'mid')!.pts)
    const [body] = walkBody(top.plan)
    expect(body.coords.length).toBe(4)
    for (const p of body.coords.slice(1, -1)) {
      expect(p[0]).toBeGreaterThan(land.minX); expect(p[0]).toBeLessThan(land.maxX)
      expect(p[1]).toBeGreaterThan(land.minY); expect(p[1]).toBeLessThan(land.maxY)
    }
    expect(count(top.plan, 'well')).toBe(3)
    // lantai tengah: panah TURUN dari ujung kedatangan (lajur 2) lewat bordes sampai garis potong di lajur 1
    const [, mid] = copies('u', RINGS.u)
    const down = walkBody(mid.plan)[1]
    expect(down.coords.length).toBe(4)
    expect(down.coords[3][1]).toBeLessThan(down.coords[0][1]) // berakhir di lajur 1 (sisi w0)
  })

  it('rev membalik arah panah', () => {
    const tipVsDot = (rev?: boolean) => {
      const [lo] = copies('straight', RINGS.straight, { rev })
      const [dot] = lo.plan.lines.filter((l) => l.role === 'walk' && l.coords.length === 13)
      const c = bbox(dot.coords)
      return heads(lo.plan)[0].coords[0][0] - (c.minX + c.maxX) / 2 // > 0: naik ke timur
    }
    expect(tipVsDot()).toBeGreaterThan(0)
    expect(tipVsDot(true)).toBeLessThan(0)
  })

  it('landai: tanpa garis injakan, tetap ada panah dan garis potong', () => {
    const [lo, mid, top] = copies('straight', ringM(40, 1.5), { ramp: true })
    for (const c of [lo, mid, top]) expect(count(c.plan, 'tread')).toBe(0)
    expect(count(lo.plan, 'cut')).toBe(2)
    expect(heads(mid.plan).length).toBe(2)
    expect(top.plan.labels.map((l) => l.text)).toEqual(['TURUN'])
  })

  it('semua titik (garis dan teks) di dalam jejak, juga jejak diputar 90°', () => {
    const eps = 1e-9
    const cases: [StairShape, Pt[], Record<string, unknown>][] = [
      ...SHAPES.map((s): [StairShape, Pt[], Record<string, unknown>] => [s, RINGS[s], {}]),
      ...SHAPES.map((s): [StairShape, Pt[], Record<string, unknown>] => [s, RINGS[s], { rev: true }]),
      ['u', ringM(2.5, 4.5), {}], ['straight', ringM(1.2, 6.5), { rev: true }], ['landing', ringM(20, 1.4), { ramp: true }],
    ]
    for (const [s, ring, extra] of cases) {
      const b = bbox(ring)
      for (const { plan } of copies(s, ring, extra)) {
        for (const p of [...plan.lines.flatMap((l) => l.coords), ...plan.labels.map((l) => l.pt)]) {
          expect(p[0]).toBeGreaterThanOrEqual(b.minX - eps); expect(p[0]).toBeLessThanOrEqual(b.maxX + eps)
          expect(p[1]).toBeGreaterThanOrEqual(b.minY - eps); expect(p[1]).toBeLessThanOrEqual(b.maxY + eps)
        }
      }
    }
    // lari utara–selatan: teks berdiri tegak lurus (±90°)
    const [lo] = copies('straight', ringM(1.2, 6.5))
    expect(Math.abs(lo.plan.labels[0].angleDeg)).toBeCloseTo(90, 0)
  })

  it('stairLines = garis yang tampak (tanpa putus-putus)', () => {
    const [lo] = copies('u', RINGS.u)
    expect(stairLines(lo.f, lo.it)).toEqual(lo.plan.lines.filter((l) => l.role !== 'hidden').map((l) => l.coords))
    expect(count(lo.plan, 'hidden')).toBeGreaterThan(0)
  })

  it('properti: jejak diputar acak, semua bentuk/arah/landai: titik hingga dan di dalam jejak', () => {
    fc.assert(fc.property(arbRotatedRect(1.5, 14), fc.constantFrom<StairShape>('straight', 'landing', 'u'), fc.boolean(), fc.boolean(), fc.boolean(), (ring, shape, rev, axis, ramp) => {
      const mm = mPerDeg(ring[0][1]), loc = (p: Pt): Pt => [(p[0] - ring[0][0]) * mm.x, (p[1] - ring[0][1]) * mm.y]
      const e1 = loc(ring[1]), e2 = loc(ring[3])
      for (const { plan } of copies(shape, ring, { rev, axis, ramp })) {
        for (const p of [...plan.lines.flatMap((l) => l.coords), ...plan.labels.map((l) => l.pt)]) {
          expect(Number.isFinite(p[0]) && Number.isFinite(p[1])).toBe(true)
          const v = loc(p)
          for (const e of [e1, e2]) { const l = Math.hypot(e[0], e[1]), k = (v[0] * e[0] + v[1] * e[1]) / l; expect(k).toBeGreaterThan(-1e-3); expect(k).toBeLessThan(l + 1e-3) } // toleransi 1 mm
        }
      }
    }), { numRuns: 150 })
  })
})
