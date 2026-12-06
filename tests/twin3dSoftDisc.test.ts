import { describe, expect, it } from 'vitest'
import { softDisc } from '../src/components/twin3dGeom'

describe('softDisc', () => {
  it('pekat di tengah, nol di sudut, turun monoton ke tepi', () => {
    const n = 32, px = softDisc(n).image.data as Uint8Array
    const g = (i: number, j: number) => px[(j * n + i) * 4 + 1]
    expect(g(16, 16)).toBeGreaterThan(240)
    expect(g(0, 0)).toBe(0)
    for (let i = 17; i < n; i++) expect(g(i, 16)).toBeLessThanOrEqual(g(i - 1, 16))
  })
})
