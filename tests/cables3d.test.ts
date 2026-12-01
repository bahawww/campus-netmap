import { beforeEach, describe, expect, it } from 'vitest'
import { CABLE_CEIL_Z, buildCables3d, cablePath3d } from '../src/components/cables3d'
import { FLOOR_H, setFloorHeights } from '../src/links'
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
    const a = dev('a', 'A', 1, [110.43, -7.05])
    const b = dev('b', 'A', 1, [110.431, -7.051])
    const pts = cablePath3d({ route: 'straight' }, a, b)
    expect(pts).toEqual([
      [110.43, -7.05, 4 + CABLE_CEIL_Z],
      [110.431, -7.051, 4 + CABLE_CEIL_Z],
    ])
  })

  it('kabel antar lantai mendatar di asal, riser vertikal, lalu mendatar ke tujuan', () => {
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
    expect(pts[2][2]).toBe(7.5 + CABLE_CEIL_Z)
    expect(pts[3]).toEqual([110.432, -7.052, 7.5 + CABLE_CEIL_Z])
  })

  it('kabel antar lantai dengan titik belok memakai riser di titik tengah', () => {
    const a = dev('a', 'A', 0, [110.43, -7.05])
    const b = dev('b', 'A', 1, [110.432, -7.052])
    const pts = cablePath3d({ via: [[110.431, -7.05]] }, a, b)!
    expect(pts).toEqual([
      [110.43, -7.05, CABLE_CEIL_Z],
      [110.431, -7.05, CABLE_CEIL_Z],
      [110.431, -7.05, 4 + CABLE_CEIL_Z],
      [110.432, -7.052, 4 + CABLE_CEIL_Z],
    ])
  })

  it('kabel backbone antar gedung turun ke 0 m di kedua ujung dan menyusuri tanah', () => {
    const a = dev('a', 'A', 1, [110.43, -7.05])
    const b = dev('b', 'B', 1, [110.435, -7.055])
    const pts = cablePath3d({ via: [[110.432, -7.052]] }, a, b)!
    expect(pts).toEqual([
      [110.43, -7.05, 4 + CABLE_CEIL_Z],
      [110.43, -7.05, 0],
      [110.432, -7.052, 0],
      [110.435, -7.055, 0],
      [110.435, -7.055, FLOOR_H + CABLE_CEIL_Z],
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
      { id: 'l1', a: 'a', b: 'b', kind: 'fiber', route: 'straight' },
      { id: 'l2', a: 'a', b: 'c', kind: 'fiber', route: 'straight' },
      { id: 'l3', a: 'a', b: 'd', kind: 'utp', route: 'straight' },
    ]
    const live = { b: { status: 'down' as const, since: 0, last: 0 } }
    const cables = buildCables3d(links, devices, live, MAP.light)
    expect(cables).toHaveLength(2)
    expect(cables[0].color).toBe(MAP.light.sig.down)
    expect(cables[1].color).toBe(MAP.light.link.backbone)
  })
})
