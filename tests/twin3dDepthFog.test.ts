import { describe, expect, it } from 'vitest'
import * as THREE from 'three'
import { depthFogRange } from '../src/components/twin3dGeom'

describe('depthFogRange', () => {
  it('returns (0, 0) when bounds is null', () => {
    const r = depthFogRange(null, new THREE.Matrix4())
    expect(r.x).toBe(0)
    expect(r.y).toBe(0)
  })

  it('computes near and far clip-space w across all 8 box corners', () => {
    // Row 3 of m: w = 0.2*x + 0.5*y + 0.1*z + 10
    const m = new THREE.Matrix4().set(
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 1, 0,
      0.2, 0.5, 0.1, 10,
    )
    const r = depthFogRange({ minX: 0, maxX: 10, minY: -4, maxY: 6, minZ: 0, maxZ: 20 }, m)
    // min w = 0 + (-2) + 0 + 10 = 8; max w = 2 + 3 + 2 + 10 = 17
    expect(r.x).toBeCloseTo(8, 5)
    expect(r.y).toBeCloseTo(17, 5)
  })

  it('clamps near w above 0 when a corner is behind the camera', () => {
    const m = new THREE.Matrix4().set(
      1, 0, 0, 0,
      0, 1, 0, 0,
      0, 0, 1, 0,
      1, 0, 0, 0,
    )
    const r = depthFogRange({ minX: -5, maxX: 12, minY: 0, maxY: 1, minZ: 0, maxZ: 1 }, m)
    expect(r.x).toBeCloseTo(1e-6, 9)
    expect(r.y).toBeCloseTo(12, 5)
  })

  it('returns (0, 0) for orthographic matrix (constant w)', () => {
    const r = depthFogRange({ minX: 0, maxX: 10, minY: 0, maxY: 10, minZ: 0, maxZ: 10 }, new THREE.Matrix4())
    expect(r.x).toBe(0)
    expect(r.y).toBe(0)
  })
})
