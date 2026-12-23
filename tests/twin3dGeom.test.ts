import * as THREE from 'three'
import { mountOf } from '../src/mount'
import { DEVICE_SIZE } from '../src/components/deviceModels3d'
import { SLAB_H, buildStoreys3d } from '../src/components/storeys3d'
import { DEV_MAX_M, DEV_MIN_PX, deviceBox, deviceScale, deviceXform, edgeGeometry, localFrame, pickPolys, pickTwin, prismGeometry, slabTopSegments, zAt, type TwinDevice } from '../src/components/twin3dGeom'
import { EXPLODE_MAX, deviceCube, explodeFactor, setFloorHeights } from '../src/links'
import { areaM2, rectAround, rectRing, mPerDeg, type Pt } from '../src/geo'
import type { Building, Rooms } from '../src/types'

const outline: Pt[] = [[110.4, -7.05], [110.4004, -7.05], [110.4004, -7.0504], [110.4, -7.0504]]
const b = { id: 'A', outline, floors: [{ level: 0, height: 4 }, { level: 1, height: 4 }] } as unknown as Building
const vRing = rectAround([110.4002, -7.0502], 4, 4)
const feats = (extra: unknown[] = []) => ({
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', properties: { id: 'v', building: 'A', level: 1, kind: 'void' }, geometry: { type: 'Polygon', coordinates: [[...vRing, vRing[0]]] } },
    { type: 'Feature', properties: { id: 'r', building: 'A', level: 0, kind: 'room' }, geometry: { type: 'Polygon', coordinates: [[[110.4001, -7.0501], [110.4002, -7.0501], [110.4002, -7.0502], [110.4001, -7.0502], [110.4001, -7.0501]]] } },
    ...extra,
  ],
}) as unknown as Rooms
const toLocal = localFrame(outline[0])

describe('twin3d geometri GPU', () => {
  it('atribut explode: z tiap verteks pada f mana pun = rumus BASE/TOP fiturnya', () => {
    setFloorHeights([b])
    const st = buildStoreys3d([b], feats()).filter((x) => x.properties.kind === 'slab' || x.properties.kind === 'wall')
    const g = prismGeometry(st, toLocal)!
    const pos = g.attributes.position.array, exp = g.attributes.aExp.array, meta = g.attributes.aMeta.array
    expect(g.attributes.aExp.itemSize).toBe(4)
    let tops = 0
    for (let i = 0; i < g.attributes.position.count; i++) {
      const top = meta[i * 2 + 1] === 1
      expect(top).toBe(pos[i * 3 + 2] > 0.5) // penanda puncak = sisi atas prisma
      tops += +top
      const p = { z0: exp[i * 4], off: exp[i * 4 + 1], offTop: exp[i * 4 + 2], fh: exp[i * 4 + 3] }
      const src = st.find((x) => x.properties.level === meta[i * 2] && x.properties.z0 === p.z0 && Math.abs(x.properties.offTop - p.offTop) < 1e-6 && Math.abs(x.properties.fh - p.fh) < 1e-5)
      expect(src).toBeDefined()
      for (const k of [0, 1, EXPLODE_MAX]) expect(zAt(p, top, explodeFactor(k))).toBeCloseTo(zAt(src!.properties, top, explodeFactor(k)), 4)
    }
    expect(tops).toBeGreaterThan(0)
  })
  it('void = lubang pelat: muka atas lantai 1 lebih kecil luasnya; tanpa dinding luar', () => {
    setFloorHeights([b])
    const st = buildStoreys3d([b], feats())
    const area = (lv: number) => {
      const g = prismGeometry(st.filter((x) => x.properties.kind === 'slab' && x.properties.level === lv), toLocal)!
      const p = g.attributes.position, n = g.attributes.normal
      let a = 0
      for (let i = 0; i < p.count; i += 3) {
        if (n.getZ(i) < 0.99 || p.getZ(i) < 0.5) continue // hanya segitiga muka atas
        const A = new THREE.Vector3().fromBufferAttribute(p, i), B = new THREE.Vector3().fromBufferAttribute(p, i + 1), C = new THREE.Vector3().fromBufferAttribute(p, i + 2)
        a += new THREE.Triangle(A, B, C).getArea()
      }
      return a
    }
    expect(area(0) - area(1)).toBeCloseTo(16, 0) // void 4 × 4 m
    expect(st.filter((x) => x.properties.kind === 'wall')).toHaveLength(4) // hanya dinding ruangan lantai 0
  })
  it('garis tepi: pelat atas+bawah hanya cincin luar & halaman dalam (lubang void dilewati); dinding hanya atas', () => {
    setFloorHeights([b])
    const st = buildStoreys3d([b], feats()).filter((x) => x.properties.kind === 'slab' || x.properties.kind === 'wall')
    const g = edgeGeometry(st, toLocal)!
    // lantai 0: 4 sisi × 2; lantai 1: 4 sisi luar × 2 (lubang void tidak diberi outline); dinding: 4 quad × 4 sisi atas → pasangan verteks
    expect(g.attributes.position.count / 2).toBe(8 + 8 + 16)
    const seg = slabTopSegments(st, toLocal)
    expect(seg.pos.length / 6).toBe(4 + 4)
    expect(seg.seg[2 + 3 * 4]).toBe(1) // segmen ke-5 milik lantai 1
    expect(seg.seg[1]).toBeCloseTo(SLAB_H, 6)
  })
  it('halaman dalam bangunan tetap mendapat garis tepi pelat, sedangkan lubang void tetap dilewati', () => {
    const hole = rectAround([110.40008, -7.05008], 2, 2)
    const bh = { ...b, holes: [hole] } as unknown as Building
    setFloorHeights([bh])
    const st = buildStoreys3d([bh], feats()).filter((x) => x.properties.kind === 'slab')
    expect(st.every((x) => x.properties.edgeRings === 2)).toBe(true)
    const g = edgeGeometry(st, toLocal)!
    expect(g.attributes.position.count / 2).toBe(16 + 16) // (4 luar + 4 halaman) × 2 per lantai; void di lantai 1 dilewati
    expect(slabTopSegments(st, toLocal).pos.length / 6).toBe(8 + 8)
  })
  it('void di tepi (dengan selisih 2 cm) memotong pelat bersih tanpa garis melintang & pick tembus ke lantai bawah', () => {
    setFloorHeights([b])
    const m = mPerDeg(-7.0504)
    const bx0 = 110.4, by0 = -7.0504
    const vBoundary = rectRing([bx0 + 10 / m.x, by0 + 0.02 / m.y], [bx0 + 20 / m.x, by0 + 4 / m.y])
    const rs = {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', properties: { id: 'vb', building: 'A', level: 1, kind: 'void' }, geometry: { type: 'Polygon', coordinates: [[...vBoundary, vBoundary[0]]] } }],
    } as unknown as Rooms
    const st = buildStoreys3d([b], rs)
    const slabs = st.filter((x) => x.properties.kind === 'slab')
    const s0 = slabs.find((x) => x.properties.level === 0)!
    const s1 = slabs.find((x) => x.properties.level === 1)!
    expect(s1.geometry.coordinates).toHaveLength(1) // void tepi terpotong dari outline, bukan lubang terpisah
    expect(areaM2(s0.geometry.coordinates[0].slice(0, -1) as Pt[]) - areaM2(s1.geometry.coordinates[0].slice(0, -1) as Pt[])).toBeCloseTo(40, 0)
    // Pastikan tidak ada segmen tepi atas pelat lantai 1 melintang di tengah mulut void tepi selatan (x = 15 m, y = 0 m)
    const topSeg = slabTopSegments([s1], toLocal)
    const midVx = toLocal([bx0 + 15 / m.x, by0])[0], southY = toLocal([bx0, by0])[1]
    for (let i = 0; i < topSeg.pos.length; i += 6) {
      const x1 = topSeg.pos[i], y1 = topSeg.pos[i + 1], x2 = topSeg.pos[i + 3], y2 = topSeg.pos[i + 4]
      const spansMouth = Math.abs(y1 - southY) < 0.05 && Math.abs(y2 - southY) < 0.05 && Math.min(x1, x2) < midVx && Math.max(x1, x2) > midVx
      expect(spansMouth).toBe(false)
    }
    // Raycast tepat di tengah void lantai 1 menembus ke lantai 0
    const rayPt = toLocal([bx0 + 15 / m.x, by0 + 2 / m.y])
    const polys = pickPolys(st, toLocal)
    expect(pickTwin(new THREE.Ray(new THREE.Vector3(rayPt[0], rayPt[1], 500), new THREE.Vector3(0, 0, -1)), [], polys, () => 0, explodeFactor(1))).toEqual({
      kind: 'slab', level: 0, at: [rayPt[0], rayPt[1]],
    })
  })
})

describe('twin3d perangkat', () => {
  it('skala nyata di zoom sangat dekat, dijepit minimal DEV_MIN_PX dan maksimal DEV_MAX_M', () => {
    expect(deviceScale('ap', 1000)).toBe(1) // 0,2 m × 1000 px/m = 200 px: tanpa pembesaran
    const dim = Math.max(DEVICE_SIZE.ap.w, DEVICE_SIZE.ap.d, DEVICE_SIZE.ap.h)
    expect(dim * deviceScale('ap', 20) * 20).toBeCloseTo(DEV_MIN_PX, 6)
    expect(dim * deviceScale('ap', 0.01)).toBeCloseTo(DEV_MAX_M, 6) // zoom jauh: tidak raksasa
    expect(deviceScale('server', 0.01)).toBeGreaterThanOrEqual(1) // tak pernah lebih kecil dari ukuran nyata
  })
  it('AP menggantung di bawah puncak deviceCube (jangkar label); server berdiri di pelat; ikut faktor terurai', () => {
    setFloorHeights([b])
    const cube = deviceCube(outline[0], 'A', 1)!
    const mk = (type: TwinDevice['type']): TwinDevice => ({ id: type, type, mount: mountOf({ type }), level: 1, pt: outline[0], z0: cube.z0, ceil: cube.offTop, body: '#fff', led: '#0f0' })
    for (const k of [0, 1, EXPLODE_MAX]) {
      const f = explodeFactor(k)
      const ap = deviceBox(mk('ap'), toLocal, f, 1000)
      expect(ap.max.z).toBeCloseTo(cube.z0 * f + cube.offTop, 6)
      expect(deviceXform(mk('server'), toLocal, f, 1000).z).toBeCloseTo(cube.z0 * f + SLAB_H, 6)
      expect(deviceBox(mk('router'), toLocal, f, 1000).max.z).toBeCloseTo(cube.z0 * f + cube.offTop, 6) // router di plafon, bukan di lantai
    }
  })
})

describe('twin3d pick', () => {
  const down = (x: number, y: number) => new THREE.Ray(new THREE.Vector3(x, y, 500), new THREE.Vector3(0, 0, -1))
  it('prioritas perangkat → tangga → pelat aktif → pelat hantu; lubang void tidak kena; lantai tersembunyi dilewati', () => {
    setFloorHeights([b])
    const st = buildStoreys3d([b], feats())
    const polys = pickPolys(st, toLocal)
    const f = explodeFactor(1)
    const c = toLocal([110.4002, -7.0502]), e = toLocal([110.40005, -7.05035])
    // tengah void lantai 1 → tembus ke pelat lantai 0
    expect(pickTwin(down(c[0], c[1]), [], polys, () => 0, f)).toEqual({ kind: 'slab', level: 0, at: [c[0], c[1]] })
    // di luar void kena lantai 1 (paling dekat kamera)
    expect(pickTwin(down(e[0], e[1]), [], polys, () => 0, f)).toEqual({ kind: 'slab', level: 1, at: [e[0], e[1]] })
    // lantai 1 hantu: pelat pekat lantai 0 didahulukan
    expect(pickTwin(down(e[0], e[1]), [], polys, (lv) => (lv === 1 ? 2 : 1), f)).toEqual({ kind: 'slab', level: 0, at: [e[0], e[1]] })
    // lantai 0 tersembunyi + lantai 1 hantu → pelat hantu
    expect(pickTwin(down(e[0], e[1]), [], polys, (lv) => (lv === 1 ? 2 : 3), f)).toEqual({ kind: 'ghost', level: 1, at: [e[0], e[1]] })
    const dev = { id: 'd', level: 0, box: new THREE.Box3(new THREE.Vector3(e[0] - 1, e[1] - 1, 0), new THREE.Vector3(e[0] + 1, e[1] + 1, 3)) }
    // pelat pekat lantai 1 menutupi perangkat lantai 0; saat lantai 1 hantu, perangkat lantai 0 terpilih
    expect(pickTwin(down(e[0], e[1]), [dev], polys, () => 0, f)).toEqual({ kind: 'slab', level: 1, at: [e[0], e[1]] })
    expect(pickTwin(down(e[0], e[1]), [dev], polys, (lv) => (lv === 1 ? 2 : 1), f)).toEqual({ kind: 'device', id: 'd', level: 0 })
    expect(pickTwin(down(e[0] + 50, e[1]), [dev], polys, () => 0, f)).toBeNull()
  })
  it('review v4: pelat lantai atas menutupi tangga lantai bawah; anak tangga menang saat sejajar pelatnya', () => {
    const sq: [number, number][] = [[-5, -5], [5, -5], [5, 5], [-5, 5]]
    const P = (kind: 'slab' | 'step', level: number, top: number) => ({ kind, level, p: { z0: 0, off: 0, offTop: top, fh: 0 }, rings: [sq] })
    expect(pickTwin(down(0, 0), [], [P('step', 0, 1), P('slab', 1, 4)], () => 0, 1)).toEqual({ kind: 'slab', level: 1, at: [0, 0] })
    expect(pickTwin(down(0, 0), [], [P('step', 0, 0.33), P('slab', 0, 0.3)], () => 0, 1)).toEqual({ kind: 'stair', level: 0, at: [0, 0] })
    expect(pickTwin(down(0, 0), [], [P('slab', 0, 0.3), P('step', 0, 0.28)], () => 0, 1)).toEqual({ kind: 'stair', level: 0, at: [0, 0] })
  })
})
