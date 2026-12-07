import { describe, expect, it } from 'vitest'
import { open, sizeM, type Pt } from '../src/geo'
import { EXPLODE_DEFAULT, deviceCube, elevation, elevation3d, explodeFactor, floorH3d, FLOOR_H, Z_EXAG, linkScope, riseBetween, setFloorHeights } from '../src/links'

describe('panjang vertikal kabel', () => {
  it('memakai tinggi lantai bawaan 3,5 m', () => {
    setFloorHeights([{ id: 'b', floors: [{ level: 0 }, { level: 1 }, { level: 2 }] }])
    expect(riseBetween('b', 0, 2)).toBeCloseTo(2 * FLOOR_H)
  })
  it('memakai tinggi lantai khusus', () => {
    setFloorHeights([{ id: 'b', floors: [{ level: 0, height: 5 }, { level: 1, height: 4 }, { level: 2 }] }])
    expect(riseBetween('b', 0, 2)).toBeCloseTo(9)
    expect(riseBetween('b', 2, 0)).toBeCloseTo(9)
  })
  it('lingkup kabel', () => {
    const d = (building: string, level: number) => ({ properties: { building, level } }) as never
    expect(linkScope(d('a', 0), d('a', 0))).toBe('floor')
    expect(linkScope(d('a', 0), d('a', 1))).toBe('cross-floor')
    expect(linkScope(d('a', 0), d('b', 0))).toBe('backbone')
  })
  it('eksagerasi 3D hanya di render: elevation asli tetap, elevation3d = asli x faktor default', () => {
    setFloorHeights([{ id: 'b', floors: [{ level: 0, height: 4 }, { level: 1 }] }])
    expect(elevation('b', 1)).toBe(4)
    expect(elevation3d('b', 1)).toBeCloseTo(4 * explodeFactor(EXPLODE_DEFAULT))
    expect(floorH3d('b', 1)).toBe(FLOOR_H * Z_EXAG)
    expect(elevation3d('b', 0)).toBe(0)
  })
  it('deviceCube: tiang + kepala ~2,2 m di ketinggian lantai, skip basement', () => {
    setFloorHeights([{ id: 'b', floors: [{ level: 0, height: 4 }, { level: 1 }] }])
    const pt: Pt = [110.4343, -7.0528]
    const c0 = deviceCube(pt, 'b', 0)!
    expect(c0.base).toBeCloseTo(2.1)
    expect(c0.top).toBeCloseTo(4.1)
    expect(c0.ring).toHaveLength(5)
    expect(c0.ring[0]).toEqual(c0.ring[4])
    const sz = sizeM(open(c0.ring))
    expect(sz.w).toBeCloseTo(2.2, 2)
    expect(sz.h).toBeCloseTo(2.2, 2)
    const c1 = deviceCube(pt, 'b', 1)!
    expect(c1.base).toBeCloseTo(4 * explodeFactor(EXPLODE_DEFAULT) + 2.1)
    expect(c1.top).toBeCloseTo(4 * explodeFactor(EXPLODE_DEFAULT) + 4.1)
    // slider terurai: k = 0 → tinggi asli, k = 3 → 4x; z0 tetap tinggi lantai asli
    expect(deviceCube(pt, 'b', 1, 2.2, 0)!.base).toBeCloseTo(4 + 2.1)
    expect(deviceCube(pt, 'b', 1, 2.2, 3)!.base).toBeCloseTo(16 + 2.1)
    expect(c1.z0).toBe(4)
    expect(deviceCube(pt, 'b', -1)).toBeNull()
  })
})
