import { describe, expect, it } from 'vitest'
import { A_EDGE, A_SLAB, A_STEP, A_WALL } from '../src/components/twin3dGeom'

describe('twin3d visibility alphas', () => {
  it('keeps normal and active tiers opaque for slab, wall, and step, and ghost tier legible', () => {
    for (const a of [A_SLAB, A_WALL, A_STEP]) {
      expect(a[0]).toBe(1)
      expect(a[1]).toBe(1)
      expect(a[2]).toBeGreaterThanOrEqual(0.2)
    }
    expect(A_EDGE[1]).toBe(1)
  })
})
