import { CAP_H, PARAPET_H, ROOF_H, SLAB_H, WALL_FRAC, WALL_T, buildStoreys3d, splitWallByDoors, wallQuad } from '../src/components/storeys3d'
import { areaM2, center, distM, mPerDeg, open, rectAround, rectRing, simpleRing, stairRun, subtractPolys, type Pt } from '../src/geo'
import { EXPLODE_MAX, Z_EXAG, elevation, explodeFactor, riseBetween, setFloorHeights } from '../src/links'
import { stairInfo, stairParts, stairSpec } from '../src/stairs'
import type { Building, Doors, Rooms, StairShape } from '../src/types'

const outline = [[110.4, -7.05], [110.4004, -7.05], [110.4004, -7.0504], [110.4, -7.0504]]
const b = { id: 'A', outline, floors: [{ level: 0, height: 4 }, { level: 1, height: 4 }] } as unknown as Building
const room = { type: 'Feature', properties: { id: 'r', building: 'A', level: 1, kind: 'room' }, geometry: { type: 'Polygon', coordinates: [[[110.4001, -7.0501], [110.4002, -7.0501], [110.4002, -7.0502], [110.4001, -7.0502], [110.4001, -7.0501]]] } }
const rooms = { type: 'FeatureCollection', features: [room] } as unknown as Rooms

const stairRing = rectAround([110.4002, -7.0502], 6, 3)
const mkStair = (id: string, level: number, extra: Record<string, unknown> = {}, ring: Pt[] = stairRing) => ({
  type: 'Feature' as const,
  properties: { id, building: 'A', level, kind: 'stair' as const, stair: 's1', name: 'Tangga', ...extra },
  geometry: { type: 'Polygon' as const, coordinates: [[...ring, ring[0]]] },
})
const stairColl = (...feats: ReturnType<typeof mkStair>[]) => ({ type: 'FeatureCollection' as const, features: feats }) as unknown as Rooms
const topAt = (p: { z0: number; offTop: number; fh: number }, k: number) => p.z0 * explodeFactor(k) + p.offTop + p.fh * explodeFactor(k)

describe('storeys 3D', () => {
  it('bawaan berdinding untuk ruangan & koridor; walls3d false mematikannya per ruangan', () => {
    setFloorHeights([b])
    const door = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { id: 'd', building: 'A', level: 1, room: 'r' }, geometry: { type: 'LineString', coordinates: [[110.400145, -7.0501], [110.400155, -7.0501]] } }] } as unknown as Doors
    const count = (...props: Record<string, unknown>[]) => {
      const features = props.map((p, i) => ({ ...room, properties: { ...room.properties, id: `r${i}`, ...p } }))
      const f = buildStoreys3d([b], { type: 'FeatureCollection', features } as unknown as Rooms, door)
      return [f.filter((x) => x.properties.kind === 'wall').length, f.filter((x) => x.properties.kind === 'door').length]
    }
    expect(count({ kind: 'room' })).toEqual([5, 3]) // 4 sisi, satu terbelah pintu
    expect(count({ kind: 'corridor' })).toEqual([5, 3])
    expect(count({ kind: 'room', walls3d: false })).toEqual([0, 0])
    expect(count({ kind: 'room', walls3d: false }, { kind: 'corridor' })).toEqual([5, 3])
  })
  it('koridor tanpa tembok: pintu di tepinya tidak melayang', () => {
    setFloorHeights([b])
    const cor = { ...room, properties: { ...room.properties, id: 'k', kind: 'corridor', walls3d: false } }
    const doors = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { id: 'd', building: 'A', level: 1, room: 'k' }, geometry: { type: 'LineString', coordinates: [[110.400145, -7.0501], [110.400155, -7.0501]] } }] } as unknown as Doors
    const f = buildStoreys3d([b], { type: 'FeatureCollection', features: [cor] } as unknown as Rooms, doors)
    expect(f.filter((x) => ['wall', 'glassWall', 'door'].includes(x.properties.kind))).toHaveLength(0)
  })
  it('massing: satu balok per gedung sampai atap + tutup status; tinggi mengikuti terurai', () => {
    setFloorHeights([b])
    const f = buildStoreys3d([b], rooms)
    const mass = f.filter((x) => x.properties.kind === 'mass'), cap = f.filter((x) => x.properties.kind === 'cap')
    expect(mass).toHaveLength(1)
    expect(cap).toHaveLength(4) // bingkai atap: 1 segmen per sisi
    const m = mass[0].properties, c = cap[0].properties
    // top = z0·f + offTop + fh·f; k=0 → f=1: 2 lantai × 4 m
    expect(m.z0 + m.offTop + m.fh).toBe(8)
    expect(m.fh * Z_EXAG).toBe(8 * Z_EXAG) // terurai penuh: ikut faktor f
    expect(c.z0 + c.off).toBe(8 - CAP_H)
    expect(c.z0 + c.offTop).toBeGreaterThan(8)
  })
  it('gedung tanpa lantai di atas tanah tidak punya massing', () => {
    const base = { ...b, floors: [{ level: -1, height: 3 }] } as unknown as Building
    setFloorHeights([base])
    expect(buildStoreys3d([base], rooms).filter((x) => x.properties.kind === 'mass')).toHaveLength(0)
  })
  it('pelat tipis per lantai + dinding ruangan rendah (pecahan tinggi lantai); tanpa dinding luar gedung', () => {
    setFloorHeights([b])
    const f = buildStoreys3d([b], rooms)
    const slabs = f.filter((x) => x.properties.kind === 'slab')
    // style memakai base = z0·f + off, top = z0·f + offTop + fh·f dengan f = Z_EXAG di terurai penuh
    const base = (p: { z0: number; off: number }) => p.z0 * Z_EXAG + p.off
    const topOf = (p: { z0: number; offTop: number; fh: number }) => p.z0 * Z_EXAG + p.offTop + p.fh * Z_EXAG
    expect(slabs.map((s) => [s.properties.level, base(s.properties), topOf(s.properties)])).toEqual([[0, 0, SLAB_H], [1, 4 * Z_EXAG, 4 * Z_EXAG + SLAB_H]])
    const walls1 = f.filter((x) => x.properties.kind === 'wall' && x.properties.level === 1)
    expect(walls1).toHaveLength(4) // hanya 4 dinding ruangan; dinding luar gedung dihapus (kopong)
    expect(f.some((x) => (x.properties.kind as string) === 'rim')).toBe(false) // tepi pelat = garis tipis di three.js, bukan bingkai extrusion
    const top = topOf(walls1[0].properties)
    expect(top).toBeCloseTo(4 * Z_EXAG + 4 * Z_EXAG * WALL_FRAC, 5) // alas lantai 1 + pecahan tinggi lantai 1
    expect(top).toBeLessThan(base(slabs[1].properties) + 4 * Z_EXAG)
  })
  it('lantai pendek: dinding tidak terbalik; lantai sangat pendek tanpa dinding', () => {
    const low = { ...b, floors: [{ level: 0, height: 1.2 }, { level: 1, height: 1.2 }] } as unknown as Building
    setFloorHeights([low])
    for (const w of buildStoreys3d([low], rooms).filter((x) => x.properties.kind === 'wall')) {
      const p = w.properties
      expect(p.offTop + p.fh - p.off).toBeGreaterThan(0) // f = 1 (tanpa terurai); f lebih besar hanya menambah
    }
    const tiny = { ...b, floors: [{ level: 0, height: 0.5 }, { level: 1, height: 0.5 }] } as unknown as Building
    setFloorHeights([tiny])
    expect(buildStoreys3d([tiny], rooms).filter((x) => x.properties.kind === 'wall')).toHaveLength(0)
  })
  it('invarian: puncak dinding < alas pelat berikut dan > alas dinding, untuk semua tinggi lantai > 0 dan k ∈ [0, EXPLODE_MAX]', () => {
    for (const H of [0.1, 0.5, 1.2, 2.4, 3.5, 6]) {
      const bb = { ...b, floors: [{ level: 0, height: H }, { level: 1, height: H }, { level: 2, height: H }] } as unknown as Building
      const rr = { type: 'FeatureCollection', features: [0, 1].map((level) => ({ ...room, properties: { ...room.properties, level } })) } as unknown as Rooms
      setFloorHeights([bb])
      for (const w of buildStoreys3d([bb], rr).filter((x) => x.properties.kind === 'wall')) {
        const p = w.properties
        for (const k of [0, 0.5, 1, 2, EXPLODE_MAX]) {
          const fk = explodeFactor(k)
          const wTop = p.z0 * fk + p.offTop + p.fh * fk, wBase = p.z0 * fk + p.off
          expect(wTop).toBeLessThan(elevation('A', p.level + 1) * fk)
          expect(wTop).toBeGreaterThan(wBase)
        }
      }
    }
  })
  it('void & halaman dalam = lubang tembus di pelat lantai itu saja (tanpa dinding)', () => {
    const holeRing: Pt[] = [[110.40005, -7.05005], [110.4001, -7.05005], [110.4001, -7.0501], [110.40005, -7.0501]]
    const bh = { ...b, holes: [holeRing] } as unknown as Building
    const vRing = rectAround([110.4003, -7.0503], 3, 3)
    const voids = [1, 1].map((level, i) => ({ type: 'Feature', properties: { id: 'v' + i, building: 'A', level, kind: 'void' }, geometry: { type: 'Polygon', coordinates: [[...vRing, vRing[0]]] } }))
    setFloorHeights([bh])
    const f = buildStoreys3d([bh], { type: 'FeatureCollection', features: voids } as unknown as Rooms)
    const slab = (lv: number) => f.find((x) => x.properties.kind === 'slab' && x.properties.level === lv)!
    expect(slab(0).geometry.coordinates).toHaveLength(1 + 1) // luar + halaman dalam
    expect(slab(1).geometry.coordinates).toHaveLength(1 + 1 + 2) // + 2 void lantai 1
    expect(f.filter((x) => x.properties.kind === 'wall')).toHaveLength(0) // void dan halaman dalam tidak berdinding
  })
  it('bentuk lantai per lantai: pelat memakai Floor.outline', () => {
    const small: Pt[] = [[110.4001, -7.0501], [110.4003, -7.0501], [110.4003, -7.0503], [110.4001, -7.0503]]
    const bs = { ...b, floors: [{ level: 0, height: 4, outline: small }, { level: 1, height: 4 }] } as unknown as Building
    setFloorHeights([bs])
    const f = buildStoreys3d([bs], { type: 'FeatureCollection', features: [] } as unknown as Rooms)
    expect(open(f.find((x) => x.properties.kind === 'slab' && x.properties.level === 0)!.geometry.coordinates[0] as Pt[])).toEqual(small)
    expect(open(f.find((x) => x.properties.kind === 'slab' && x.properties.level === 1)!.geometry.coordinates[0] as Pt[])).toEqual(outline)
  })
  it('ruangan hanya digambar di lantainya sendiri; segmen terlalu pendek dibuang', () => {
    setFloorHeights([b])
    expect(buildStoreys3d([b], rooms).filter((x) => x.properties.level === 0 && x.properties.kind === 'wall')).toHaveLength(0)
    expect(wallQuad([0, 0], [0, 0], 0.2)).toBeNull()
  })
  it('pintu 3D memotong dinding sejajar dan menghasilkan kusen+daun dalam batas tinggi lantai', () => {
    setFloorHeights([b])
    const segA: Pt = [110.4001, -7.0501], segB: Pt = [110.4002, -7.0501]
    const doorCoords: [Pt, Pt] = [[110.400145, -7.0501], [110.400155, -7.0501]]
    expect(splitWallByDoors(segA, segB, [doorCoords])).toHaveLength(2)

    const closedDoors: Doors = {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: { id: 'd1', building: 'A', level: 1, room: 'r', width: 1.1 }, geometry: { type: 'LineString', coordinates: doorCoords } }],
    }
    const fClosed = buildStoreys3d([b], rooms, closedDoors)
    expect(fClosed.filter((x) => x.properties.kind === 'wall' && x.properties.level === 1)).toHaveLength(5) // 1 dinding terbelah 2
    const doorParts = fClosed.filter((x) => x.properties.kind === 'door' && x.properties.level === 1)
    expect(doorParts).toHaveLength(3) // 2 kusen + 1 daun
    for (const dp of doorParts) {
      for (const k of [0, 1, EXPLODE_MAX]) {
        const fk = explodeFactor(k)
        const top = topAt(dp.properties, k)
        const base = dp.properties.z0 * fk + dp.properties.off
        expect(top).toBeGreaterThan(base)
        expect(top).toBeLessThan(elevation('A', 2) * fk)
      }
    }

    const openDoors: Doors = {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: { id: 'd1', building: 'A', level: 1, room: 'r', width: 1.1, open: true }, geometry: { type: 'LineString', coordinates: doorCoords } }],
    }
    const fOpen = buildStoreys3d([b], rooms, openDoors)
    expect(fOpen.filter((x) => x.properties.kind === 'door' && x.properties.level === 1)).toHaveLength(3)
  })
})

describe('tangga 3D (step)', () => {
  const baseAt = (p: { z0: number; off: number }, k: number) => p.z0 * explodeFactor(k) + p.off
  it('tangga lurus 2 lantai: satu prisma per injakan (risers − 1) + sisa jejak rata lantai atas, puncak naik monoton, tanjakan terakhir tepat di muka atas pelat atas di semua nilai terurai', () => {
    setFloorHeights([b])
    const rs = stairColl(mkStair('s0', 0, { shape: 'straight' }), mkStair('s1', 1, { shape: 'straight' }))
    const sp = stairSpec(rs.features[0].properties, rs.features[0].geometry.coordinates[0], stairInfo(rs.features).get('s0'))!
    const all = buildStoreys3d([b], rs)
    const steps0 = all.filter((x) => x.properties.kind === 'step' && x.properties.level === 0)
    const steps1 = all.filter((x) => x.properties.kind === 'step' && x.properties.level === 1)
    const treads = steps0.slice(0, sp.risers - 1)
    expect(steps0.length).toBe(sp.risers - 1 + sp.layout.landings.length)
    expect(treads.length).toBeLessThanOrEqual(40)
    expect(steps1).toHaveLength(0) // salinan teratas tidak membuat anak tangga
    expect(treads.map((s) => s.properties.odd)).toEqual(treads.map((_, i) => i % 2 === 1))

    const rise = riseBetween('A', 1, 0)
    for (const k of [0, 1, 3]) {
      const f = explodeFactor(k)
      for (let i = 1; i < treads.length; i++) expect(topAt(treads[i].properties, k)).toBeGreaterThan(topAt(treads[i - 1].properties, k))
      const upperSlabTop = rise * f + SLAB_H
      const lastTop = topAt(treads[treads.length - 1].properties, k)
      expect(lastTop + sp.riser * f).toBeCloseTo(upperSlabTop, 6) // tanjakan terakhir naik tepat ke muka atas pelat atas
      for (const s of steps0) expect(topAt(s.properties, k)).toBeLessThanOrEqual(upperSlabTop + 1e-9)
      for (const s of steps0) expect(topAt(s.properties, k)).toBeGreaterThan(baseAt(s.properties, k))
    }
  })

  it('tangga bordes tengah dan U: bordes antara di setengah tinggi, lajur kedua naik sampai lantai atas', () => {
    setFloorHeights([b])
    const rise = riseBetween('A', 1, 0)
    for (const shape of ['landing', 'u'] as const) {
      const rs = stairColl(mkStair('s0', 0, { shape }), mkStair('s1', 1, { shape }))
      const sp = stairSpec(rs.features[0].properties, rs.features[0].geometry.coordinates[0], stairInfo(rs.features).get('s0'))!
      const [fl1, fl2] = sp.layout.flights
      const steps = buildStoreys3d([b], rs).filter((x) => x.properties.kind === 'step')
      const f1 = steps.slice(0, fl1.risers - 1), f2 = steps.slice(fl1.risers - 1, fl1.risers - 1 + fl2.risers - 1)
      expect(steps).toHaveLength(f1.length + f2.length + sp.layout.landings.length)
      const flatRing = stairParts(stairRing, { shape }, rise).find((p) => p.flat)!.pts
      const landing = steps.find((s) => JSON.stringify(open(s.geometry.coordinates[0])) === JSON.stringify(flatRing))
      expect(landing).toBeDefined()
      expect(topAt(landing!.properties, 0)).toBeCloseTo(rise / 2 + SLAB_H, 6)
      expect(topAt(f1[f1.length - 1].properties, 0) + sp.riser).toBeCloseTo(rise / 2 + SLAB_H, 6)
      expect(topAt(f2[0].properties, 0)).toBeCloseTo(rise / 2 + sp.riser + SLAB_H, 6)
      expect(topAt(f2[f2.length - 1].properties, 0) + sp.riser).toBeCloseTo(rise + SLAB_H, 6)
    }
  })

  it('basement (level < 0) dilewati dan ramp menghasilkan ≤ 8 kotak', () => {
    const b3 = { id: 'A', outline, floors: [{ level: -1, height: 3 }, { level: 0, height: 4 }, { level: 1, height: 4 }] } as unknown as Building
    setFloorHeights([b3])
    for (const shape of ['straight', 'landing', 'u'] as const) {
      const rs = stairColl(mkStair('sb', -1, { ramp: true, shape }), mkStair('s0', 0, { ramp: true, shape }), mkStair('s1', 1, { ramp: true, shape }))
      const all = buildStoreys3d([b3], rs)
      const steps = all.filter((x) => x.properties.kind === 'step')
      expect(all.some((s) => (s.properties.kind === 'step' || s.properties.kind === 'rail') && s.properties.level < 0)).toBe(false)
      expect(steps.length).toBeGreaterThan(0)
      expect(steps.length).toBeLessThanOrEqual(8)
    }
  })

  it('arah tangga: anak tangga terendah paling dekat dengan stairRun.bottom untuk straight, landing, dan U (rev biasa & terbalik)', () => {
    setFloorHeights([b])
    const shapes: StairShape[] = ['straight', 'landing', 'u']
    for (const shape of shapes) {
      for (const rev of [undefined, true] as const) {
        const rs = stairColl(mkStair('s0', 0, { shape, ...(rev ? { rev } : {}) }), mkStair('s1', 1, { shape, ...(rev ? { rev } : {}) }))
        const steps = buildStoreys3d([b], rs).filter((x) => x.properties.kind === 'step')
        const sorted = [...steps].sort((a, b) => topAt(a.properties, 0) - topAt(b.properties, 0))
        const lowest = sorted[0]
        const run = stairRun(stairRing, undefined, rev)
        const lowCenter = center(open(lowest.geometry.coordinates[0]))
        const dBottom = distM(lowCenter, run.bottom)
        const dTop = distM(lowCenter, run.top)
        expect(dBottom).toBeLessThan(dTop)
        // anak tangga pertama jauh lebih dekat ke ujung bawah dibanding puncak lajur pertama
        const sp = stairSpec(rs.features[0].properties, rs.features[0].geometry.coordinates[0], stairInfo(rs.features).get('s0'))!
        const firstFlightTop = center(open(steps[sp.layout.flights[0].risers - 2].geometry.coordinates[0]))
        expect(dBottom).toBeLessThan(distM(firstFlightTop, run.bottom))
      }
    }
  })
})

describe('pemotongan void tepi pelat (storeys3d + geo)', () => {
  const m = mPerDeg(-7.05)
  const bx0 = 110.4, by0 = -7.0504
  const rectM = (x0: number, y0: number, x1: number, y1: number) => rectRing([bx0 + x0 / m.x, by0 + y0 / m.y], [bx0 + x1 / m.x, by0 + y1 / m.y])

  it('void menempel tepi dengan celah 2 cm & void menjorok keluar memotong pelat bersih tanpa ring void tersisa', () => {
    const b2 = { id: 'B', outline: rectM(0, 0, 40, 20), floors: [{ level: 0, height: 4 }, { level: 1, height: 4 }] } as unknown as Building
    setFloorHeights([b2])
    const rs = {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: { id: 'v1', building: 'B', level: 0, kind: 'void' }, geometry: { type: 'Polygon', coordinates: [[...rectM(10, 0.02, 20, 5), rectM(10, 0.02, 20, 5)[0]]] } },
        { type: 'Feature', properties: { id: 'v2', building: 'B', level: 1, kind: 'void' }, geometry: { type: 'Polygon', coordinates: [[...rectM(10, -2, 20, 6), rectM(10, -2, 20, 6)[0]]] } },
      ],
    } as unknown as Rooms
    const slabs = buildStoreys3d([b2], rs).filter((x) => x.properties.kind === 'slab')
    const s0 = slabs.find((x) => x.properties.level === 0)!
    const s1 = slabs.find((x) => x.properties.level === 1)!
    expect(s0.geometry.coordinates).toHaveLength(1)
    expect(s1.geometry.coordinates).toHaveLength(1)
    expect(s0.properties.edgeRings).toBe(1)
    expect(s1.properties.edgeRings).toBe(1)
    expect(simpleRing(open(s0.geometry.coordinates[0] as Pt[]))).toBe(true)
    expect(simpleRing(open(s1.geometry.coordinates[0] as Pt[]))).toBe(true)
    expect(areaM2(open(s0.geometry.coordinates[0] as Pt[]))).toBeCloseTo(800 - 50, 0)
    expect(areaM2(open(s1.geometry.coordinates[0] as Pt[]))).toBeCloseTo(800 - 60, 0)
  })

  it('void membelah lantai menjadi 2 pulau terpisah dengan luas masing-masing benar', () => {
    const b2 = { id: 'B', outline: rectM(0, 0, 40, 20), floors: [{ level: 0, height: 4 }] } as unknown as Building
    setFloorHeights([b2])
    const cut = rectM(15, 0, 25, 20)
    const rs = {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: { id: 'vs', building: 'B', level: 0, kind: 'void' }, geometry: { type: 'Polygon', coordinates: [[...cut, cut[0]]] } }],
    } as unknown as Rooms
    const slabs = buildStoreys3d([b2], rs).filter((x) => x.properties.kind === 'slab' && x.properties.level === 0)
    expect(slabs).toHaveLength(2)
    const totalArea = slabs.reduce((s, x) => s + areaM2(open(x.geometry.coordinates[0] as Pt[])), 0)
    expect(totalArea).toBeCloseTo(800 - 200, 0)
  })

  it('void interior menjaga edgeRings = 1 + halaman dalam dan tetap melubangi pelat', () => {
    const hole = rectM(4, 4, 8, 8)
    const b2 = { id: 'B', outline: rectM(0, 0, 40, 20), holes: [hole], floors: [{ level: 0, height: 4 }] } as unknown as Building
    setFloorHeights([b2])
    const iv = rectM(20, 5, 26, 11)
    const rs = {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: { id: 'vi', building: 'B', level: 0, kind: 'void' }, geometry: { type: 'Polygon', coordinates: [[...iv, iv[0]]] } }],
    } as unknown as Rooms
    const slabs = buildStoreys3d([b2], rs).filter((x) => x.properties.kind === 'slab' && x.properties.level === 0)
    expect(slabs).toHaveLength(1)
    expect(slabs[0].properties.edgeRings).toBe(2) // outer + 1 courtyard, void dilewati
    expect(slabs[0].geometry.coordinates).toHaveLength(3) // outer + courtyard + interior void
    expect(subtractPolys(rectM(0, 0, 10, 10), [])).toHaveLength(1)
  })
})

describe('atap, parapet, kolom struktur, dan fasad kaca 3D', () => {
  const m = mPerDeg(-7.05)
  const bx0 = 110.4, by0 = -7.0504
  const rectM = (x0: number, y0: number, x1: number, y1: number) => rectRing([bx0 + x0 / m.x, by0 + y0 / m.y], [bx0 + x1 / m.x, by0 + y1 / m.y])
  const ptM = (x: number, y: number): Pt => [bx0 + x / m.x, by0 + y / m.y]
  const dummyRoom = (building: string, level: number, ring = rectM(2, 2, 8, 8), extra: Record<string, unknown> = {}) => ({
    type: 'Feature' as const,
    properties: { id: `rm-${building}-${level}`, building, level, kind: 'room' as const, name: 'R1', ...extra },
    geometry: { type: 'Polygon' as const, coordinates: [[...ring, ring[0]]] },
  })

  it('atap + parapet di topLv + 1; kolom selektif (auto >= 2 lantai, corners, none) sejajar pelat', () => {
    const b2 = { id: 'R', outline: rectM(0, 0, 30, 10), floors: [{ level: 0, height: 4 }, { level: 1, height: 3.5 }] } as unknown as Building
    setFloorHeights([b2])
    const feats = buildStoreys3d([b2], { type: 'FeatureCollection', features: [] })
    const roofs = feats.filter((x) => x.properties.kind === 'roof')
    expect(roofs.length).toBeGreaterThanOrEqual(5)
    expect(roofs.every((r) => r.properties.level === 2 && r.properties.z0 === 7.5)).toBe(true)
    const deck = roofs[0]
    expect(deck.properties.offTop).toBe(ROOF_H)
    expect(roofs[1].properties.off).toBe(ROOF_H)
    expect(roofs[1].properties.offTop).toBe(ROOF_H + PARAPET_H)

    const cols0 = feats.filter((x) => x.properties.kind === 'column' && x.properties.level === 0)
    expect(cols0).toHaveLength(8) // 4 sudut + 2 tengah bentang 30 m atas/bawah
    for (const k of [0, 0.2, 1, EXPLODE_MAX]) {
      const fk = explodeFactor(k)
      expect(cols0[0].properties.z0 * fk + cols0[0].properties.off).toBeCloseTo(SLAB_H, 6)
      expect(topAt(cols0[0].properties, k)).toBeCloseTo(4 * fk, 6)
    }

    // 1 lantai: tidak otomatis diberi kolom
    const b1 = { id: 'S', outline: rectM(0, 0, 30, 10), floors: [{ level: 0, height: 4 }] } as unknown as Building
    setFloorHeights([b1])
    expect(buildStoreys3d([b1], { type: 'FeatureCollection', features: [] }).filter((x) => x.properties.kind === 'column')).toHaveLength(0)

    // columns: 'corners' hanya taruh kolom sudut (meski 1 lantai), tanpa kolom bentang tengah
    const bCorners = { ...b1, columns: 'corners' as const } as unknown as Building
    setFloorHeights([bCorners])
    expect(buildStoreys3d([bCorners], { type: 'FeatureCollection', features: [] }).filter((x) => x.properties.kind === 'column')).toHaveLength(4)

    // columns: 'none' menonaktifkan kolom sepenuhnya
    const bNone = { ...b2, columns: 'none' as const } as unknown as Building
    setFloorHeights([bNone])
    expect(buildStoreys3d([bNone], { type: 'FeatureCollection', features: [] }).filter((x) => x.properties.kind === 'column')).toHaveLength(0)
  })

  it('simpul segaris (<25°) tidak memicu kolom ekstra dan lantai atas yang menjorok tidak menaruh kolom menggantung', () => {
    // Outline 10x10 dengan 2 simpul ekstra segaris di sisi bawah (x=4 dan x=6)
    const colPoly: Pt[] = [ptM(0, 0), ptM(4, 0), ptM(6, 0), ptM(10, 0), ptM(10, 10), ptM(0, 10)]
    const bCol = { id: 'C', outline: colPoly, floors: [{ level: 0, height: 4 }, { level: 1, height: 4 }] } as unknown as Building
    setFloorHeights([bCol])
    const cols0 = buildStoreys3d([bCol], { type: 'FeatureCollection', features: [] }).filter((x) => x.properties.kind === 'column' && x.properties.level === 0)
    expect(cols0).toHaveLength(4) // hanya 4 sudut nyata

    // Lantai 0 lebih sempit dari lantai 1: sudut lantai 1 di luar pelat lantai 0 tidak boleh menggantung
    const small0 = rectM(5, 0, 15, 10)
    const overhang = { id: 'O', outline: rectM(0, 0, 20, 10), floors: [{ level: 0, height: 4, outline: small0 }, { level: 1, height: 4 }] } as unknown as Building
    setFloorHeights([overhang])
    const cols1 = buildStoreys3d([overhang], { type: 'FeatureCollection', features: [] }).filter((x) => x.properties.kind === 'column' && x.properties.level === 1)
    for (const c of cols1) {
      const mid = center(open(c.geometry.coordinates[0] as Pt[]))
      expect(distM(mid, ptM(0, 0))).toBeGreaterThan(2) // sudut (0,0) lantai 1 tidak bertumpu di lantai 0 → dilewati
    }
  })

  it('fasad kaca auto hanya untuk gedung ≥ 3 lantai berruangan; override glass & none berfungsi', () => {
    const empty3 = { id: 'E3', outline: rectM(0, 0, 20, 10), floors: [{ level: 0, height: 4 }, { level: 1, height: 4 }, { level: 2, height: 4 }] } as unknown as Building
    const twoFl = { id: 'F2', outline: rectM(0, 0, 20, 10), floors: [{ level: 0, height: 4 }, { level: 1, height: 4 }] } as unknown as Building
    const threeFl = { id: 'F3', outline: rectM(0, 0, 20, 10), floors: [{ level: 0, height: 4 }, { level: 1, height: 4 }, { level: 2, height: 4 }] } as unknown as Building
    setFloorHeights([empty3, twoFl, threeFl])

    expect(buildStoreys3d([empty3], { type: 'FeatureCollection', features: [] }).filter((x) => x.properties.kind === 'facade')).toHaveLength(0)
    expect(buildStoreys3d([twoFl], { type: 'FeatureCollection', features: [dummyRoom('F2', 0)] } as unknown as Rooms).filter((x) => x.properties.kind === 'facade')).toHaveLength(0)

    const feats3 = buildStoreys3d([threeFl], { type: 'FeatureCollection', features: [dummyRoom('F3', 1)] } as unknown as Rooms)
    const f3Lv1 = feats3.filter((x) => x.properties.kind === 'facade' && x.properties.level === 1)
    expect(f3Lv1).toHaveLength(4)
    expect(f3Lv1[0].properties.z0).toBe(4)
    expect(f3Lv1[0].properties.fh).toBe(4)

    // Override manual: facade='glass' di 2 lantai, facade='none' di 3 lantai berruangan
    const forceGlass = { ...twoFl, facade: 'glass' as const } as unknown as Building
    setFloorHeights([forceGlass])
    expect(buildStoreys3d([forceGlass], { type: 'FeatureCollection', features: [] }).filter((x) => x.properties.kind === 'facade')).toHaveLength(8)

    const forceNone = { ...threeFl, facade: 'none' as const } as unknown as Building
    setFloorHeights([forceNone])
    expect(buildStoreys3d([forceNone], { type: 'FeatureCollection', features: [dummyRoom('F3', 1)] } as unknown as Rooms).filter((x) => x.properties.kind === 'facade')).toHaveLength(0)
  })

  it('void tepi memotong atap & melewati sisi dalam void dari fasad kaca dan kolom', () => {
    const b2 = { id: 'R', facade: 'glass' as const, columns: 'corners' as const, outline: rectM(0, 0, 30, 20), floors: [{ level: 0, height: 4 }] } as unknown as Building
    setFloorHeights([b2])
    const cut = rectM(10, 0, 20, 6)
    const rs = {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: { id: 'vc', building: 'R', level: 0, kind: 'void' }, geometry: { type: 'Polygon', coordinates: [[...cut, cut[0]]] } }],
    } as unknown as Rooms
    const feats = buildStoreys3d([b2], rs)
    const facades = feats.filter((x) => x.properties.kind === 'facade' && x.properties.level === 0)
    // Hanya 5 sisi eksterior asli (2 segmen bawah kanan/kiri + kanan + atas + kiri); 3 sisi dalam potongan void dilewati
    expect(facades).toHaveLength(5)
    // Kolom hanya di 4 sudut luar asli; sudut takik dalam void [(10,0), (10,6), (20,6), (20,0)] tidak dipasangi kolom
    expect(feats.filter((x) => x.properties.kind === 'column' && x.properties.level === 0)).toHaveLength(4)
    const roofDeck = feats.find((x) => x.properties.kind === 'roof')!
    expect(areaM2(open(roofDeck.geometry.coordinates[0] as Pt[]))).toBeCloseTo(600 - 60, 0)
  })

  it('void di sisi denah yang sedikit miring tidak menyisakan serpihan pelat atau kaca di luar bangunan (GKT)', () => {
    // Sisi kanan sayap depan miring 9 cm; void ikut sisi itu lalu melewati sudut denah (y 13,26) sampai 13,97
    const P = (x: number, y: number): Pt => rectM(x, y, x + 1, y + 1)[0]
    const outline = [P(0, 0), P(57.75, 0.02), P(57.84, 13.26), P(60.8, 13.26), P(60.8, 40), P(0, 40)]
    const b3 = { id: 'K', outline, floors: [0, 1, 2].map((level) => ({ level, height: 4 })) } as unknown as Building
    setFloorHeights([b3])
    const v = [P(0, 13.97), P(57.84, 13.97), P(57.75, 0.02), P(0, 0.02)]
    const void1 = { type: 'Feature', properties: { id: 'v1', building: 'K', level: 1, kind: 'void' }, geometry: { type: 'Polygon', coordinates: [[...v, v[0]]] } }
    const feats = buildStoreys3d([b3], { type: 'FeatureCollection', features: [dummyRoom('K', 1, rectM(0, 14, 60.8, 40)), void1] } as unknown as Rooms)
    const front = P(0, 12)[1]
    for (const kind of ['slab', 'facade', 'column']) {
      const lv1 = feats.filter((x) => x.properties.kind === kind && x.properties.level === 1)
      expect(lv1.length).toBeGreaterThan(0)
      expect(lv1.flatMap((x) => x.geometry.coordinates[0]).every((p) => p[1] > front)).toBe(true)
    }
  })

  it('kaca auto yang ujungnya tidak menempel dinding (teras di tepi void) tidak digambar; pilihan glass tetap', () => {
    const make = (facade?: 'glass') => {
      const b4 = { id: 'T', facade, outline: rectM(0, 0, 40, 30), floors: [0, 1, 2].map((level) => ({ level, height: 4 })) } as unknown as Building
      setFloorHeights([b4])
      const v = rectM(0, 0, 40, 9)
      const void0 = { type: 'Feature', properties: { id: 'v0', building: 'T', level: 0, kind: 'void' }, geometry: { type: 'Polygon', coordinates: [[...v, v[0]]] } }
      const wall = dummyRoom('T', 0, rectM(0, 14, 40, 14.2), { wallMat: 'concrete' })
      return buildStoreys3d([b4], { type: 'FeatureCollection', features: [wall, void0] } as unknown as Rooms).filter((x) => x.properties.kind === 'facade' && x.properties.level === 0)
    }
    expect(make('glass')).toHaveLength(5)
    expect(make()).toHaveLength(3) // dua panel teras (y 9–14) hilang; selubung di belakang dinding tetap
  })

  it('sisi menempel tangga, pintu, dinding masif, dan celah pendek (<2.8m) dilewati dari fasad kaca; ruang wallMat=glass menghasilkan glassWall', () => {
    const bGlass = { id: 'G', facade: 'glass' as const, outline: rectM(0, 0, 20, 12), floors: [{ level: 0, height: 4 }, { level: 1, height: 4 }] } as unknown as Building
    setFloorHeights([bGlass])
    // Tangga menempel penuh sisi kiri x=0 (0..12); ruang beton menempel sisi kanan x=20 (0..12); sisi bawah y=0 punya pintu panjang menyisakan celah <2.8m
    const stRing = rectM(0, 0, 3, 12)
    const concreteRoom = dummyRoom('G', 0, rectM(16, 0, 20, 12), { wallMat: 'concrete' })
    const glassRoom = dummyRoom('G', 1, rectM(4, 3, 10, 9), { wallMat: 'glass' })
    const rs = {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: { id: 's0', building: 'G', level: 0, kind: 'stair', stair: 'st1', name: 'T' }, geometry: { type: 'Polygon', coordinates: [[...stRing, stRing[0]]] } },
        { type: 'Feature', properties: { id: 's1', building: 'G', level: 1, kind: 'stair', stair: 'st1', name: 'T' }, geometry: { type: 'Polygon', coordinates: [[...stRing, stRing[0]]] } },
        concreteRoom,
        glassRoom,
      ],
    } as unknown as Rooms
    const drs: Doors = {
      type: 'FeatureCollection',
      features: [
        // Pintu luar besar di sisi bawah x=2..18 meninggalkan <2.8m di kiri/kanan -> sisi bawah dilewati fasad
        { type: 'Feature', properties: { id: 'dExt', building: 'G', level: 0, room: 'rm-G-0', width: 16 }, geometry: { type: 'LineString', coordinates: [ptM(2, 0), ptM(18, 0)] } },
        // Pintu di dinding ruang kaca L1 membelah glassWall jadi 5 bagian
        { type: 'Feature', properties: { id: 'dInt', building: 'G', level: 1, room: 'rm-G-1', width: 1.2 }, geometry: { type: 'LineString', coordinates: [ptM(6.4, 3), ptM(7.6, 3)] } },
      ],
    }
    const feats = buildStoreys3d([bGlass], rs, drs)
    const fac0 = feats.filter((x) => x.properties.kind === 'facade' && x.properties.level === 0)
    expect(fac0).toHaveLength(1) // hanya sisi atas y=12 yang bebas tangga/beton/pintu
    // Sudut kiri (0,0) & (0,12) berada di dalam area tangga → dilewati
    const cols0 = feats.filter((x) => x.properties.kind === 'column' && x.properties.level === 0)
    expect(cols0.every((c) => center(open(c.geometry.coordinates[0] as Pt[]))[0] > ptM(3, 0)[0])).toBe(true)

    // wallMat='glass' menghasilkan glassWall (bukan wall) dan tetap aktif meski facade gedung='none'
    const featsOff = buildStoreys3d([{ ...bGlass, facade: 'none' as const } as unknown as Building], rs, drs)
    expect(featsOff.filter((x) => x.properties.kind === 'facade')).toHaveLength(0)
    expect(featsOff.filter((x) => x.properties.kind === 'glassWall' && x.properties.level === 1)).toHaveLength(5)
    expect(featsOff.filter((x) => x.properties.kind === 'wall' && x.properties.level === 1)).toHaveLength(0)
  })
})

describe('dinding ruangan tebal', () => {
  it('WALL_T 0,3 m: dinding ruangan terbaca sebagai dinding 3D tebal (bukan garis)', () => {
    expect(WALL_T).toBeCloseTo(0.3, 6)
  })
})
