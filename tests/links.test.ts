import { describe, expect, it } from 'vitest'
import { FLOOR_H, linkScope, riseBetween, setFloorHeights } from '../src/links'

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
})
