import { describe, expect, it } from 'vitest'
import { RAIL_H, SLAB_H, buildStoreys3d, type StoreyFeature } from '../src/components/storeys3d'
import { zAt } from '../src/components/twin3dGeom'
import { center, distM, mPerDeg, open, pointInRing, rectAround, type Pt } from '../src/geo'
import { riseBetween, setFloorHeights } from '../src/links'
import { stairGeo, stairInfo } from '../src/stairs'
import type { Building, Rooms, StairShape } from '../src/types'

// Tangga 3D sungguhan: injakan bertangga, bordes tipis, pagar, lubang pelat lantai atas
const outline = [[110.4, -7.05], [110.4004, -7.05], [110.4004, -7.0504], [110.4, -7.0504]]
const mkB = (n: number, h = 4) => ({ id: 'A', outline, floors: Array.from({ length: n }, (_, level) => ({ level, height: h })) }) as unknown as Building
const ring = rectAround([110.4002, -7.0502], 6, 3)
const mkStair = (id: string, level: number, extra: Record<string, unknown> = {}, r: Pt[] = ring) => ({
  type: 'Feature' as const,
  properties: { id, building: 'A', level, kind: 'stair' as const, stair: 's1', name: 'Tangga', ...extra },
  geometry: { type: 'Polygon' as const, coordinates: [[...r, r[0]]] },
})
const coll = (...f: ReturnType<typeof mkStair>[]) => ({ type: 'FeatureCollection' as const, features: f }) as unknown as Rooms
const top = (x: StoreyFeature, f: number) => zAt(x.properties, true, f)
const base = (x: StoreyFeature, f: number) => zAt(x.properties, false, f)
const of = (all: StoreyFeature[], kind: string, level: number) => all.filter((x) => x.properties.kind === kind && x.properties.level === level)
const ringOf = (x: StoreyFeature) => open(x.geometry.coordinates[0] as Pt[])
const SHAPES: StairShape[] = ['straight', 'landing', 'u']

// Injakan dikelompokkan per lajur memakai tata letak yang sama dengan storeys3d (urutan: lajur demi lajur, lalu bordes)
function build(shape: StairShape, floors = 2) {
  const bld = mkB(floors)
  setFloorHeights([bld])
  const rs = coll(...Array.from({ length: floors }, (_, l) => mkStair(`s${l}`, l, { shape })))
  const all = buildStoreys3d([bld], rs)
  const rise = riseBetween('A', 1, 0)
  const g = stairGeo(ring, { shape }, rise)
  const steps0 = of(all, 'step', 0)
  let i = 0
  const lanes = g.layout.flights.map((fl) => { const n = Math.max(fl.risers - 1, 0), s = steps0.slice(i, i + n); i += n; return s })
  return { all, rise, g, steps0, lanes, landings: steps0.slice(i) }
}

describe('tangga 3D sungguhan', () => {
  it('(a) puncak injakan naik monoton per lajur; injakan terakhir + tanjakan terakhir = tinggi lantai (zAt di f = 1 dan f = 2)', () => {
    for (const shape of SHAPES) {
      const { all, g, lanes } = build(shape)
      const r = g.layout.riser
      const slab0 = of(all, 'slab', 0)[0], slab1 = of(all, 'slab', 1)[0]
      for (const f of [1, 2]) {
        g.layout.flights.forEach((fl, li) => {
          const ts = lanes[li]
          expect(ts.length).toBe(fl.risers - 1)
          for (let i = 1; i < ts.length; i++) expect(top(ts[i], f)).toBeGreaterThan(top(ts[i - 1], f))
          // tiap injakan: puncak zA + j·r, alas satu tanjakan + WAIST di bawahnya (pelat miring bertangga), bukan dari lantai
          ts.forEach((t, j) => {
            expect(top(t, f)).toBeCloseTo(top(slab0, f) + (fl.zA + (j + 1) * r) * f, 6)
            if (j > 0) expect(top(t, f) - base(t, f)).toBeCloseTo((r + 0.12) * f, 6)
          })
          expect(top(ts[ts.length - 1], f) + r * f).toBeCloseTo(top(slab0, f) + fl.zB * f, 6)
        })
        const lastLane = lanes[lanes.length - 1]
        expect(top(lastLane[lastLane.length - 1], f) + r * f).toBeCloseTo(top(slab1, f), 6)
        // salinan terbawah: injakan pertama dijepit di muka atas pelat lantai (tidak menembus ke bawah)
        expect(base(lanes[0][0], f)).toBeCloseTo(top(slab0, f), 6)
      }
    }
  })

  it('(b) tidak ada bagian tangga yang lebih tinggi dari muka atas pelat lantai atas (3 lantai, beberapa f)', () => {
    for (const shape of SHAPES) {
      for (const ramp of [false, true]) {
        const bld = mkB(3)
        setFloorHeights([bld])
        const all = buildStoreys3d([bld], coll(mkStair('s0', 0, { shape, ramp }), mkStair('s1', 1, { shape, ramp }), mkStair('s2', 2, { shape, ramp })))
        for (const f of [1, 2, 3.5]) {
          for (const lv of [0, 1]) {
            const upper = top(of(all, 'slab', lv + 1)[0], f), own = top(of(all, 'slab', lv)[0], f)
            const steps = of(all, 'step', lv)
            expect(steps.length).toBeGreaterThan(0)
            for (const s of steps) {
              expect(top(s, f)).toBeLessThanOrEqual(upper + 1e-9)
              expect(base(s, f)).toBeGreaterThanOrEqual(own - 0.12 * f - 1e-9)
              expect(top(s, f)).toBeGreaterThan(base(s, f))
            }
          }
          expect(of(all, 'step', 2)).toHaveLength(0) // salinan teratas tidak membuat anak tangga
        }
      }
    }
  })

  it('(c) pelat lantai atas berlubang selebar jejak tangga; lantai paling bawah dan atap tidak', () => {
    const { all } = build('u')
    const s0 = of(all, 'slab', 0), s1 = of(all, 'slab', 1)
    expect(s0).toHaveLength(1)
    expect(s0[0].geometry.coordinates).toHaveLength(1)
    expect(s1[0].geometry.coordinates).toHaveLength(2)
    expect(open(s1[0].geometry.coordinates[1] as Pt[])).toEqual(ring)
    expect(s1[0].properties.edgeRings).toBe(1) // tepi lubang tangga tidak digambar sebagai tepi pelat
    const roof = all.filter((x) => x.properties.kind === 'roof' && x.properties.edgeRings !== undefined)
    expect(roof[0].geometry.coordinates).toHaveLength(1)
  })

  it('(c) lubang dilewati bila jejak tangga menembus tepi pelat; basement tidak membuat lubang di lantai dasar', () => {
    const edge = rectAround([110.4, -7.0502], 6, 3) // setengah di luar denah
    const bld = mkB(2)
    setFloorHeights([bld])
    const all = buildStoreys3d([bld], coll(mkStair('s0', 0, {}, edge), mkStair('s1', 1, {}, edge)))
    expect(of(all, 'slab', 1)[0].geometry.coordinates).toHaveLength(1)
    const b3 = { ...mkB(2), floors: [{ level: -1, height: 3 }, { level: 0, height: 4 }, { level: 1, height: 4 }] } as unknown as Building
    setFloorHeights([b3])
    const all3 = buildStoreys3d([b3], coll(mkStair('sb', -1), mkStair('s0', 0)))
    expect(of(all3, 'slab', 0)[0].geometry.coordinates).toHaveLength(1)
    expect(all3.some((x) => x.properties.level < 0 && (x.properties.kind === 'step' || x.properties.kind === 'rail'))).toBe(false)
  })

  it('(d) U: dua lajur di sisi berbeda, bordes antara setinggi setengah lantai, sisa jejak rata lantai atas setebal pelat', () => {
    const { all, g, lanes, landings, rise } = build('u')
    expect(lanes).toHaveLength(2)
    const c = (xs: StoreyFeature[]): Pt => center(xs.map((x) => center(ringOf(x))))
    const side0 = g.P(0.5, 0), side1 = g.P(0.5, 1)
    expect(distM(c(lanes[0]), side0)).toBeLessThan(distM(c(lanes[0]), side1))
    expect(distM(c(lanes[1]), side1)).toBeLessThan(distM(c(lanes[1]), side0))
    const slab0 = of(all, 'slab', 0)[0], slab1 = of(all, 'slab', 1)[0]
    const mid = landings.find((l) => Math.abs(top(l, 1) - top(slab0, 1) - rise / 2) < 1e-6)
    expect(mid).toBeDefined()
    expect(top(mid!, 1) - base(mid!, 1)).toBeCloseTo(0.15, 6)
    const topL = landings.filter((l) => l !== mid)
    expect(topL).toHaveLength(g.layout.landings.filter((l) => l.kind === 'top').length)
    for (const f of [1, 2]) for (const l of topL) {
      expect(top(l, f)).toBeCloseTo(top(slab1, f), 6)
      expect(base(l, f)).toBeCloseTo(base(slab1, f), 6)
    }
  })

  it('(e) pagar: panel di sisi terbuka tiap injakan, puncak = puncak injakan + 0,9 m', () => {
    for (const shape of SHAPES) {
      const { all, lanes, landings } = build(shape)
      const rails = of(all, 'rail', 0)
      expect(rails.length).toBeGreaterThan(0)
      const treads = lanes.flat()
      const perTread = shape === 'u' ? 1 : 2
      for (const t of treads) {
        const tr = ringOf(t)
        const mine = rails.filter((x) => pointInRing(center(ringOf(x)), tr))
        expect(mine).toHaveLength(perTread)
        for (const x of mine) {
          expect(top(x, 1)).toBeCloseTo(top(t, 1) + RAIL_H, 6)
          expect(base(x, 1)).toBeLessThan(top(t, 1))
        }
      }
      const mid = landings.find((l) => l.properties.off === SLAB_H) // bordes antara (sisa jejak rata lantai atas: off 0)
      expect(!!mid).toBe(shape !== 'straight')
      const onMid = mid ? rails.filter((x) => pointInRing(center(ringOf(x)), ringOf(mid))) : []
      expect(onMid.length).toBe(shape === 'u' ? 1 : shape === 'landing' ? 2 : 0)
      for (const x of onMid) expect(top(x, 1)).toBeCloseTo(top(mid!, 1) + RAIL_H, 6)
      if (shape === 'u') {
        // pagar U di sisi dalam (dekat celah tengah), tidak di sisi luar
        const g = stairGeo(ring, { shape }, 4), o = g.P(0, 0), e = g.P(0, 1), m = mPerDeg(o[1])
        const wOf = (p: Pt) => { const ex = (e[0] - o[0]) * m.x, ey = (e[1] - o[1]) * m.y; return (((p[0] - o[0]) * m.x) * ex + ((p[1] - o[1]) * m.y) * ey) / (ex * ex + ey * ey) }
        for (const x of rails) {
          const w = wOf(center(ringOf(x)))
          expect(w).toBeGreaterThan(0.4)
          expect(w).toBeLessThan(0.6)
        }
      }
    }
  })
})
