import { describe, expect, it } from 'vitest'
import { A_COLUMN, A_EDGE, A_ROOF, A_SLAB, A_STEP, A_WALL, A_WALL_EDGE } from '../src/components/twin3dGeom'

describe('twin3d visibility alphas', () => {
  it('keeps normal and active tiers opaque for slab, wall, column, and step, and ghost tier legible', () => {
    for (const a of [A_SLAB, A_WALL, A_STEP, A_COLUMN]) {
      expect(a[0]).toBe(1)
      expect(a[1]).toBe(1)
      expect(a[2]).toBeGreaterThanOrEqual(0.2)
    }
    expect(A_EDGE[1]).toBe(1)
    expect(A_EDGE[0]).toBeLessThan(0.5)
    expect(A_WALL_EDGE[0]).toBeLessThan(A_EDGE[0])
    expect(A_ROOF[0]).toBeGreaterThan(0.8)
    expect(A_ROOF[2]).toBeGreaterThanOrEqual(0.2)
  })
})
