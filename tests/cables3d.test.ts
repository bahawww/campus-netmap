import { beforeEach, describe, expect, it } from 'vitest'
import { CABLE_CEIL_Z, buildCables3d, cablePath3d, memoProjection, pickProjectedCable, pointToSegmentDist, projectPolyline } from '../src/components/cables3d'
import { EXPLODE_DEFAULT, FLOOR_H, cableHiddenByFloor, explodeFactor, setFloorHeights } from '../src/links'
import { MAP } from '../src/mapPalette'
import type { Devices, Link } from '../src/types'

const dev = (id: string, building: string, level: number, coords: [number, number], status: 'up' | 'down' = 'up') => ({
  type: 'Feature' as const,
  geometry: { type: 'Point' as const, coordinates: coords },
  properties: { id, building, name: id, type: 'switch' as const, level, ip: '', status, room: '' },
})

describe('jalur kabel 3D', () => {
  beforeEach(() => {
    setFloorHeights([
      { id: 'A', floors: [{ level: 0, height: 4 }, { level: 1, height: 3.5 }, { level: 2 }] },
      { id: 'B', floors: [{ level: 0 }, { level: 1 }] },
    ])
  })

  it('kabel satu lantai tetap mendatar di ketinggian plafon', () => {
    const f = explodeFactor(EXPLODE_DEFAULT)
    const a = dev('a', 'A', 1, [110.43, -7.05])
    const b = dev('b', 'A', 1, [110.431, -7.051])
    const pts = cablePath3d({ route: 'straight' }, a, b)
    expect(pts).toEqual([
      [110.43, -7.05, 4 * f + CABLE_CEIL_Z],
      [110.431, -7.051, 4 * f + CABLE_CEIL_Z],
    ])
  })

  it('kabel antar lantai mendatar di asal, riser vertikal, lalu mendatar ke tujuan', () => {
    const f = explodeFactor(EXPLODE_DEFAULT)
    const a = dev('a', 'A', 0, [110.43, -7.05])
    const b = dev('b', 'A', 2, [110.432, -7.052])
    const pts = cablePath3d({ route: 'straight' }, a, b)!
    expect(pts).toHaveLength(4)
    expect(pts[0]).toEqual([110.43, -7.05, CABLE_CEIL_Z])
    expect(pts[1][0]).toBeCloseTo(110.431, 6)
    expect(pts[1][1]).toBeCloseTo(-7.051, 6)
    expect(pts[1][2]).toBe(CABLE_CEIL_Z)
    expect(pts[2][0]).toBeCloseTo(110.431, 6)
    expect(pts[2][1]).toBeCloseTo(-7.051, 6)
    expect(pts[2][2]).toBe(7.5 * f + CABLE_CEIL_Z)
    expect(pts[3]).toEqual([110.432, -7.052, 7.5 * f + CABLE_CEIL_Z])
  })

  it('kabel antar lantai dengan titik belok memakai riser di titik tengah', () => {
    const f = explodeFactor(EXPLODE_DEFAULT)
    const a = dev('a', 'A', 0, [110.43, -7.05])
    const b = dev('b', 'A', 1, [110.432, -7.052])
    const pts = cablePath3d({ via: [[110.431, -7.05]] }, a, b)!
    expect(pts).toEqual([
      [110.43, -7.05, CABLE_CEIL_Z],
      [110.431, -7.05, CABLE_CEIL_Z],
      [110.431, -7.05, 4 * f + CABLE_CEIL_Z],
      [110.432, -7.052, 4 * f + CABLE_CEIL_Z],
    ])
  })

  it('kabel backbone antar gedung turun ke 0 m di kedua ujung dan menyusuri tanah', () => {
    const f = explodeFactor(EXPLODE_DEFAULT)
    const a = dev('a', 'A', 1, [110.43, -7.05])
    const b = dev('b', 'B', 1, [110.435, -7.055])
    const pts = cablePath3d({ via: [[110.432, -7.052]] }, a, b)!
    expect(pts).toEqual([
      [110.43, -7.05, 4 * f + CABLE_CEIL_Z],
      [110.43, -7.05, 0],
      [110.432, -7.052, 0],
      [110.435, -7.055, 0],
      [110.435, -7.055, FLOOR_H * f + CABLE_CEIL_Z],
    ])
  })

  it('melewati perangkat di lantai negatif (basement)', () => {
    const a = dev('a', 'A', -1, [110.43, -7.05])
    const b = dev('b', 'A', 0, [110.431, -7.051])
    expect(cablePath3d({}, a, b)).toBeNull()
    expect(cablePath3d({}, b, a)).toBeNull()
  })

  it('buildCables3d memberi warna mati dari palet dan melewati lantai negatif', () => {
    const devices: Devices = {
      type: 'FeatureCollection',
      features: [
        dev('a', 'A', 0, [110.43, -7.05], 'up'),
        dev('b', 'A', 1, [110.431, -7.051], 'down'),
        dev('c', 'B', 0, [110.435, -7.055], 'up'),
        dev('d', 'A', -1, [110.43, -7.052], 'up'),
      ],
    }
    const links: Link[] = [
      { id: 'l1', a: 'a', b: 'b', kind: 'fiber', route: 'straight', label: 'Uplink' },
      { id: 'l2', a: 'a', b: 'c', kind: 'fiber', route: 'straight' },
      { id: 'l3', a: 'a', b: 'd', kind: 'utp', route: 'straight' },
    ]
    const live = { b: { status: 'down' as const, since: 0, last: 0 } }
    const cables = buildCables3d(links, devices, live, MAP.light)
    expect(cables).toHaveLength(2)
    expect(cables[0].id).toBe('l1')
    expect(cables[0].down).toBe(true)
    expect(cables[0].label).toContain('Uplink')
    expect(cables[0].label).toContain('Fiber')
    expect(cables[0].color).toBe(MAP.light.sig.down)
    expect(cables[1].id).toBe('l2')
    expect(cables[1].down).toBe(false)
    expect(cables[1].label).toContain('Backbone')
    expect(cables[1].color).toBe(MAP.light.link.backbone)
  })
})

describe('pick kabel 3D di ruang layar', () => {
  it('pointToSegmentDist menghitung jarak tegak lurus, ujung, dan segmen nol', () => {
    expect(pointToSegmentDist({ x: 5, y: 0 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBe(0)
    expect(pointToSegmentDist({ x: 5, y: 4 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBeCloseTo(4, 6)
    expect(pointToSegmentDist({ x: -3, y: 4 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBeCloseTo(5, 6)
    expect(pointToSegmentDist({ x: 13, y: 4 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBeCloseTo(5, 6)
    expect(pointToSegmentDist({ x: 3, y: 4 }, { x: 0, y: 0 }, { x: 0, y: 0 })).toBeCloseTo(5, 6)
  })

  it('pickProjectedCable memilih kabel terdekat dalam toleransi dan null di luar toleransi', () => {
    const cables = [
      { id: 'c1', points: [{ x: 0, y: 0 }, { x: 100, y: 0 }] },
      { id: 'c2', points: [{ x: 0, y: 10 }, { x: 50, y: 10 }, { x: 50, y: 60 }] },
    ]
    expect(pickProjectedCable(cables, { x: 50, y: 3 }, 8)).toBe('c1')
    expect(pickProjectedCable(cables, { x: 50, y: 7 }, 8)).toBe('c2')
    expect(pickProjectedCable(cables, { x: 55, y: 40 }, 8)).toBe('c2')
    expect(pickProjectedCable(cables, { x: 50, y: 8 }, 8)).toBe('c2')
    expect(pickProjectedCable(cables, { x: 10, y: 25 }, 8)).toBeNull()
    expect(pickProjectedCable([], { x: 0, y: 0 }, 8)).toBeNull()
    expect(pickProjectedCable([{ id: 'only', points: [{ x: 0, y: 0 }] }], { x: 0, y: 0 }, 8)).toBeNull()
  })

  it('pickProjectedCable menyertakan titik tepat di batas toleransi', () => {
    const cables = [{ id: 'edge', points: [{ x: 0, y: 0 }, { x: 100, y: 0 }] }]
    expect(pickProjectedCable(cables, { x: 50, y: 8 }, 8)).toBe('edge')
    expect(pickProjectedCable(cables, { x: 50, y: 8.1 }, 8)).toBeNull()
  })

  it('projectPolyline memetakan NDC ke piksel layar dan memotong titik di belakang kamera', () => {
    // Matriks identitas: x, y langsung menjadi NDC dengan w = 1
    const identity = [
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 1, 0,
      0, 0, 0, 1,
    ]
    const res = projectPolyline([-1, -1, 0, 0, 0, 0, 1, 1, 0], identity, 800, 600)
    expect(res).toHaveLength(1)
    expect(res[0]).toEqual([
      { x: 0, y: 600 },
      { x: 400, y: 300 },
      { x: 800, y: 0 },
    ])

    // w = z (kolom 2 baris 3 = 1, w offset = 0): z <= 0 berada di belakang kamera
    const wFromZ = [
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 0, 1,
      0, 0, 0, 0,
    ]
    expect(projectPolyline([0, 0, -2, 0, 0, -1], wFromZ, 800, 600)).toEqual([])
    const clipped = projectPolyline([0, 0, -1, 0, 0, 1], wFromZ, 800, 600)
    expect(clipped).toHaveLength(1)
    expect(clipped[0]).toHaveLength(2)
    expect(clipped[0][1]).toEqual({ x: 400, y: 300 })
  })
})

describe('cableHiddenByFloor', () => {
  it('kabel di bawah lantai yang kena sinar = tertutup', () => expect(cableHiddenByFloor([0, 1], 2)).toBe(true))
  it('salah satu ujung setinggi/lebih tinggi dari lantai = terlihat', () => {
    expect(cableHiddenByFloor([0, 2], 2)).toBe(false)
    expect(cableHiddenByFloor([1, 1], 1)).toBe(false)
  })
  it('level tak dikenal atau tanpa ujung = tidak dianggap tertutup', () => {
    expect(cableHiddenByFloor([undefined, 0], 2)).toBe(false)
    expect(cableHiddenByFloor([], 2)).toBe(false)
  })
})

describe('memoProjection', () => {
  it('kunci sama dua kali = satu proyeksi, nilai lama dikembalikan', () => {
    let calls = 0
    const proj = memoProjection((w: number, h: number) => ({ w, h, n: ++calls }))
    const first = proj(7, 800, 600)
    const second = proj(7, 800, 600)
    expect(calls).toBe(1)
    expect(second).toBe(first)
  })
  it('frame berubah = proyeksi ulang', () => {
    let calls = 0
    const proj = memoProjection(() => ++calls)
    proj(1, 800, 600)
    proj(2, 800, 600)
    expect(calls).toBe(2)
  })
  it('lebar atau tinggi berubah = proyeksi ulang', () => {
    let calls = 0
    const proj = memoProjection(() => ++calls)
    proj(1, 800, 600)
    proj(1, 900, 600)
    proj(1, 900, 500)
    expect(calls).toBe(3)
  })
  it('kunci kembali ke nilai sebelumnya tetap diproyeksi ulang (cache hanya satu entri)', () => {
    let calls = 0
    const proj = memoProjection(() => ++calls)
    proj(1, 800, 600)
    proj(2, 800, 600)
    proj(1, 800, 600)
    expect(calls).toBe(3)
  })
})
