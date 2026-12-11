import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { assembleStairs, railsOf, type Pt, type StairPieceIn } from '../server/stairMerge.ts'
import { stairLayout } from '../server/stairCalc.ts'
import { setFloorHeights } from '../src/links'
import { stairGeoOf, stairInfo } from '../src/stairs'
import { stairPlan2d } from '../src/stairPlan2d'
import type { Building, Rooms } from '../src/types'

// Tangga yang digambar terpotong (lajur 2 lantai + "Bordes" satu lantai di ujungnya) dirakit jadi satu tangga U.
const LNG = 110.43, LAT = -7.05
const mx = 111320 * Math.cos((LAT * Math.PI) / 180), my = 110574
const at = (x: number, y: number): Pt => [LNG + x / mx, LAT + y / my]
const box = (x0: number, y0: number, x1: number, y1: number): Pt[] => [at(x0, y0), at(x1, y0), at(x1, y1), at(x0, y1)]
const toM = (p: Pt) => [(p[0] - LNG) * mx, (p[1] - LAT) * my]
const piece = (id: string, stair: string, level: number, ring: Pt[], o: Partial<StairPieceIn> = {}): StairPieceIn => ({ id, stair, level, building: 'B', ring, ...o })
const rise = () => 3.5

// GKT di data awal: lajur 3,81 × 1,65 m (lantai 1–2) dan bordes 0,9 × 3,29 m di ujungnya (lantai 1 saja)
const gktFlight = [at(26.07, 10.77), at(22.26, 10.77), at(22.26, 12.42), at(26.07, 12.42)]
const gktBordes = box(21.36, 10.77, 22.26, 14.06)

describe('assembleStairs', () => {
  it('GKT: lajur + bordes → satu tangga U 4,7 × 3,3 m yang nyaman, bordes diserap', () => {
    const a = assembleStairs([piece('f0', 'S', 0, gktFlight), piece('f1', 'S', 1, gktFlight), piece('b0', 'B', 0, gktBordes)], rise)
    const fp = a.fp.get('S')!
    expect(fp).toBeDefined()
    expect(a.absorbed.get('b0')).toBe('S')
    const [[l0, l1], [r0]] = railsOf(fp.ring, fp.axis)
    const len = Math.hypot(toM(l1)[0] - toM(l0)[0], toM(l1)[1] - toM(l0)[1]), wid = Math.hypot(toM(r0)[0] - toM(l0)[0], toM(r0)[1] - toM(l0)[1])
    expect(len).toBeCloseTo(4.71, 1)
    expect(wid).toBeCloseTo(3.29, 1)
    // ujung bawah = ujung lajur yang jauh dari bordes (x 26,07), lajur pertama = lajur yang digambar (y 10,77–12,42)
    expect(toM(l0)[0]).toBeCloseTo(26.07, 1)
    expect(toM(l0)[1]).toBeCloseTo(10.77, 1)
    expect(toM(r0)[1]).toBeCloseTo(14.06, 1)
    const l = stairLayout(len, wid, 3.5, 'auto', false)
    expect(l.shape).toBe('u')
    expect(l.fit).toBe('ok')
    // sebelum dirakit: U mini dengan lajur < 0,8 m di jejak 1,65 m
    expect(stairLayout(3.81, 1.65, 3.5, 'auto', false).laneM).toBeLessThan(0.8)
  })

  it('tidak merakit bila tidak lebih nyaman, potongan jauh, lantai lain, atau gedung lain', () => {
    const ok = box(0, 0, 4.2, 2.6) // tangga U nyaman sendiri
    expect(stairLayout(4.2, 2.6, 3.5, 'auto', false).fit).toBe('ok')
    const near = assembleStairs([piece('f0', 'S', 0, ok), piece('f1', 'S', 1, ok), piece('b0', 'B', 0, box(4.2, 0, 5.4, 2.6))], rise)
    expect(near.fp.size).toBe(0)
    expect(near.absorbed.size).toBe(0)
    const far = assembleStairs([piece('f0', 'S', 0, gktFlight), piece('f1', 'S', 1, gktFlight), piece('b0', 'B', 0, box(10, 10, 11, 13))], rise)
    expect(far.fp.size).toBe(0)
    const otherLevel = assembleStairs([piece('f0', 'S', 0, gktFlight), piece('f1', 'S', 1, gktFlight), piece('b0', 'B', 3, gktBordes)], rise)
    expect(otherLevel.fp.size).toBe(0)
    const otherBld = assembleStairs([piece('f0', 'S', 0, gktFlight), piece('f1', 'S', 1, gktFlight), { ...piece('b0', 'B', 0, gktBordes), building: 'C' }], rise)
    expect(otherBld.fp.size).toBe(0)
  })

  it('bordes di ujung bawah: arah dibalik supaya belokan tetap di bordes', () => {
    const flight = box(0, 0, 3.8, 1.65), bordes = box(-0.9, 0, 0, 3.3)
    const a = assembleStairs([piece('f0', 'S', 0, flight), piece('f1', 'S', 1, flight), piece('b0', 'B', 0, bordes)], rise)
    const fp = a.fp.get('S')!
    const [[l0, l1]] = railsOf(fp.ring, fp.axis)
    expect(toM(l0)[0]).toBeCloseTo(3.8, 1) // naik menjauhi bordes
    expect(toM(l1)[0]).toBeCloseTo(-0.9, 1)
  })

  it('data awal: GKT dirakit, MST (lajur sudah nyaman) tidak diubah', () => {
    const rooms = JSON.parse(readFileSync('public/data/rooms.geojson', 'utf8')) as Rooms
    const buildings = JSON.parse(readFileSync('public/data/building.json', 'utf8')) as Building[]
    setFloorHeights(buildings)
    const info = stairInfo(rooms.features)
    const gkt = buildings.find((b) => b.name === 'GKT')!, mst = buildings.find((b) => b.name === 'MST')!
    const of = (b: Building) => rooms.features.filter((f) => f.properties.building === b.id && f.properties.kind === 'stair')
    const g = of(gkt)
    const flight = g.find((f) => f.properties.level === 0 && f.properties.name !== 'Bordes')!, bordes = g.find((f) => f.properties.name === 'Bordes')!
    expect(info.get(flight.properties.id)?.fp).toBeDefined()
    expect(info.get(bordes.properties.id)?.absorbed).toBe(flight.properties.stair)
    const geo = stairGeoOf(flight, info.get(flight.properties.id))
    expect(geo.layout.shape).toBe('u')
    expect(geo.layout.fit).toBe('ok')
    expect(geo.layout.laneM).toBeGreaterThan(1.5)
    expect(stairPlan2d(bordes, info.get(bordes.properties.id)).lines).toEqual([])
    expect(of(mst).some((f) => info.get(f.properties.id)?.fp)).toBe(false)
  })
})

// Pola B (GKT di data live): satu tangga U per inti digambar sebagai 3 tangga terpisah dengan rentang lantai sama:
// lajur 3,22 × 3,09 m di kiri bawah dan kiri atas + bordes 2,08 × 7,71 m di kanan yang digambar sebagai landai (ramp).
describe('assembleStairs: inti tangga dari potongan (pola B)', () => {
  const flightLo = box(1.7, 2.52, 4.92, 5.61), flightHi = box(1.7, 7.14, 4.92, 10.23), landing = box(4.92, 2.52, 7.0, 10.23)
  const core = (lv: number[], tag: string): StairPieceIn[] => [
    ...lv.map((l) => piece(`a${tag}${l}`, `A${tag}`, l, flightLo)),
    ...lv.map((l) => piece(`b${tag}${l}`, `B${tag}`, l, flightHi)),
    ...lv.map((l) => piece(`r${tag}${l}`, `R${tag}`, l, landing, { ramp: true })),
  ]
  it('tiga potongan → satu U 5,3 × 7,7 m, celah tengah 1,5 m, bordes 2,1 m di ujung landai', () => {
    const a = assembleStairs(core([0, 1], ''), rise)
    expect(a.fp.size).toBe(1)
    const [sid, fp] = [...a.fp][0]
    expect(fp.shape).toBe('u')
    expect(fp.well).toBeCloseTo(1.53, 1)
    const [[l0, l1], [r0]] = railsOf(fp.ring, fp.axis)
    const len = Math.hypot(toM(l1)[0] - toM(l0)[0], toM(l1)[1] - toM(l0)[1]), wid = Math.hypot(toM(r0)[0] - toM(l0)[0], toM(r0)[1] - toM(l0)[1])
    expect(len).toBeCloseTo(5.3, 1)
    expect(wid).toBeCloseTo(7.71, 1)
    expect(toM(l1)[0]).toBeCloseTo(7.0, 1) // naik menuju bordes (x 7)
    // lajur pertama di selatan (y 2,52), lajur kedua di utara (y 10,23): mulai dari ujung barat lajur selatan
    expect(sid).toBe('A')
    expect(toM(l0)[0]).toBeCloseTo(1.7, 1)
    expect(toM(l0)[1]).toBeCloseTo(2.52, 1)
    expect(toM(r0)[1]).toBeCloseTo(10.23, 1)
    const l = stairLayout(len, wid, 3.5, 'u', false, fp.well)
    expect(l.fit).toBe('ok')
    expect(l.laneM).toBeCloseTo(3.09, 1)
    const mid = l.landings.find((x) => x.kind === 'mid')!
    expect((mid.t1 - mid.t0) * len).toBeGreaterThan(1.8) // bordes ≈ yang digambar (2,08 m)
    // potongan lain diserap (4 salinan), lajur utama tidak
    expect(a.absorbed.size).toBe(4)
    for (const c of core([0, 1], '')) if (c.stair !== sid) expect(a.absorbed.get(c.id)).toBe(sid)
  })

  it('arah naik ikut mata angin: lari timur–barat mulai di lajur selatan, lari utara–selatan mulai di lajur barat', () => {
    const start = (ps: StairPieceIn[]) => { const fp = [...assembleStairs(ps, rise).fp.values()][0]; const [[l0, l1]] = railsOf(fp.ring, fp.axis); return [toM(l0), toM(l1)] }
    // bordes di ujung barat, lajur selatan digambar sebagai potongan "B": tetap mulai di selatan, naik ke barat
    const west = [...[0, 1].map((l) => piece(`n${l}`, 'N', l, box(3.78, 7.14, 7.0, 10.23))), ...[0, 1].map((l) => piece(`s${l}`, 'S', l, box(3.78, 2.52, 7.0, 5.61))), ...[0, 1].map((l) => piece(`w${l}`, 'W', l, box(1.7, 2.52, 3.78, 10.23), { ramp: true }))]
    const [w0, w1] = start(west)
    expect(w0[0]).toBeCloseTo(7.0, 1)
    expect(w0[1]).toBeCloseTo(2.52, 1)
    expect(w1[0]).toBeCloseTo(1.7, 1)
    // inti diputar 90°: lari utara–selatan, bordes di utara → mulai di lajur barat dari ujung selatan
    const rot = [...[0, 1].map((l) => piece(`e${l}`, 'E', l, box(7.14, 1.7, 10.23, 4.92))), ...[0, 1].map((l) => piece(`v${l}`, 'V', l, box(2.52, 1.7, 5.61, 4.92))), ...[0, 1].map((l) => piece(`t${l}`, 'T', l, box(2.52, 4.92, 10.23, 7.0), { ramp: true }))]
    const [n0, n1] = start(rot)
    expect(n0[0]).toBeCloseTo(2.52, 1)
    expect(n0[1]).toBeCloseTo(1.7, 1)
    expect(n1[1]).toBeCloseTo(7.0, 1)
  })

  it('tanpa bordes landai, atau satu lajur saja: tidak dirakit', () => {
    const noRamp = core([0, 1], '').map((p) => ({ ...p, ramp: undefined }))
    expect(assembleStairs(noRamp, rise).fp.size).toBe(0)
    const oneLane = core([0, 1], '').filter((p) => !p.stair.startsWith('B'))
    expect(assembleStairs(oneLane, rise).fp.size).toBe(0)
  })

  it('rentang lantai bertumpuk (Lantai 5–6 dua kali): satu tangga per lantai yang digambar', () => {
    const a = assembleStairs([...core([4, 5, 6], 'x'), ...core([5, 6], 'y'), ...core([5, 6, 7], 'z')], rise)
    expect(a.fp.size).toBe(3)
    const drawn = [...core([4, 5, 6], 'x'), ...core([5, 6], 'y'), ...core([5, 6, 7], 'z')].filter((c) => !a.absorbed.has(c.id))
    // lantai 4→5, 5→6, 6→7 masing-masing satu; ujung atas lantai 6 (lubang pelat) dan 7 satu
    expect(drawn.map((c) => c.level).sort()).toEqual([4, 5, 6, 6, 7])
  })

  it('2D, 3D, dan validator server memakai tangga rakitan yang sama', async () => {
    const { buildStoreys3d } = await import('../src/components/storeys3d')
    const { validateMap } = await import('../server/mcpMap.ts')
    const Y = await import('yjs')
    const bld = { id: 'B', name: 'Inti', center: at(4, 6), zoom: 19, outline: box(0, 0, 10, 12), floors: [0, 1, 2].map((level) => ({ level, name: `L${level + 1}` })) } as unknown as Building
    setFloorHeights([bld])
    const feats = core([0, 1], '').map((p) => ({ type: 'Feature' as const, properties: { id: p.id, building: 'B', level: p.level, kind: 'stair' as const, stair: p.stair, name: 'Tangga', ...(p.ramp ? { ramp: true } : {}) }, geometry: { type: 'Polygon' as const, coordinates: [[...p.ring, p.ring[0]]] } }))
    const rooms = { type: 'FeatureCollection', features: feats } as unknown as Rooms
    const info = stairInfo(rooms.features)
    const lead = feats.find((f) => info.get(f.properties.id)?.fp)!
    expect(lead).toBeDefined()
    // 2D: hanya lajur utama yang menggambar simbol
    const drawn2d = feats.filter((f) => stairPlan2d(f, info.get(f.properties.id)).lines.length > 0)
    expect(drawn2d.map((f) => f.properties.stair)).toEqual([lead.properties.stair, lead.properties.stair])
    // 3D: anak tangga hanya dari satu tangga di lantai 0 (bukan landai 45%), tidak ada yang keluar jejak rakitan
    const all = buildStoreys3d([bld], rooms)
    const steps = all.filter((x) => x.properties.kind === 'step')
    expect(steps.length).toBeGreaterThan(18)
    const fp = info.get(lead.properties.id)!.fp!
    const xs = fp.ring.map((p) => toM(p)[0]), ys = fp.ring.map((p) => toM(p)[1])
    for (const s of steps) for (const p of s.geometry.coordinates[0] as Pt[]) {
      expect(toM(p)[0]).toBeGreaterThan(Math.min(...xs) - 0.05)
      expect(toM(p)[0]).toBeLessThan(Math.max(...xs) + 0.05)
      expect(toM(p)[1]).toBeGreaterThan(Math.min(...ys) - 0.05)
      expect(toM(p)[1]).toBeLessThan(Math.max(...ys) + 0.05)
    }
    // server: tanpa peringatan ukuran (sebelumnya landai 2 × 7,7 m setinggi 3,5 m = tidak layak)
    const doc = new Y.Doc()
    doc.getMap('buildings').set('B', bld)
    for (const f of feats) doc.getMap('rooms').set(f.properties.id, f)
    const v = validateMap(doc) as { warnings: { type?: string }[] }
    expect(v.warnings.filter((w) => w.type === 'stair_size')).toEqual([])
    const lone = new Y.Doc()
    lone.getMap('buildings').set('B', bld)
    for (const f of feats.filter((f) => f.properties.ramp)) lone.getMap('rooms').set(f.properties.id, f)
    expect((validateMap(lone) as { warnings: { type?: string }[] }).warnings.filter((w) => w.type === 'stair_size').length).toBe(1)
  })
})
