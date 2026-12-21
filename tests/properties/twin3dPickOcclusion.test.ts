import * as THREE from 'three'
import { pickTwinAt, type PickPoly } from '../../src/components/twin3dGeom'
import type { Pt } from '../../src/geo'

const SQUARE: Pt[] = [
  [-5, -5],
  [5, -5],
  [5, 5],
  [-5, 5],
]

const HOLE: Pt[] = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
]

const makeSlab = (level: number, z0: number, offTop = 0.12, rings: Pt[][] = [SQUARE]): PickPoly => ({
  kind: 'slab',
  level,
  p: {
    kind: 'slab',
    level,
    z0,
    off: 0,
    offTop,
    fh: 0,
  } as PickPoly['p'],
  rings,
})

const makeDev = (id: string, level: number, z0: number, zMin: number, zMax: number, cx = 0, cy = 0) => ({
  id,
  level,
  z0,
  box: new THREE.Box3(new THREE.Vector3(cx - 0.5, cy - 0.5, zMin), new THREE.Vector3(cx + 0.5, cy + 0.5, zMax)),
})

describe('twin3dGeom pickTwinAt occlusion & ghost priority', () => {
  const downRay = (x = 0, y = 0, z = 30) => new THREE.Ray(new THREE.Vector3(x, y, z), new THREE.Vector3(0, 0, -1))

  it('rejects lower-floor device occluded by opaque upper slab (tier 0)', () => {
    const polys = [makeSlab(0, 0), makeSlab(1, 4)]
    const devs = [makeDev('dev-0', 0, 0, 0.12, 0.6)]
    const hit = pickTwinAt(downRay(), devs, polys, () => 0, 1)
    expect(hit).not.toBeNull()
    expect(hit!.hit).toMatchObject({ kind: 'slab', level: 1 })
  })

  it('rejects lower-floor device occluded by active upper slab (tier 1)', () => {
    const polys = [makeSlab(0, 0), makeSlab(1, 4)]
    const devs = [makeDev('dev-0', 0, 0, 0.12, 0.6)]
    const tiers = (lv: number) => (lv === 1 ? 1 : 0)
    const hit = pickTwinAt(downRay(), devs, polys, tiers, 1)
    expect(hit).not.toBeNull()
    expect(hit!.hit).toMatchObject({ kind: 'slab', level: 1 })
  })

  it('allows picking lower-floor device through a hole in the upper opaque slab', () => {
    const polys = [makeSlab(0, 0), makeSlab(1, 4, 0.12, [SQUARE, HOLE])]
    const devs = [makeDev('dev-0', 0, 0, 0.12, 0.6)]
    const hit = pickTwinAt(downRay(), devs, polys, () => 0, 1)
    expect(hit).not.toBeNull()
    expect(hit!.hit).toMatchObject({ kind: 'device', id: 'dev-0', level: 0 })
  })

  it('allows picking lower-floor device when upper slab is ghost (tier 2)', () => {
    const polys = [makeSlab(0, 0), makeSlab(1, 4)]
    const devs = [makeDev('dev-0', 0, 0, 0.12, 0.6)]
    const tiers = (lv: number) => (lv === 1 ? 2 : 1)
    const hit = pickTwinAt(downRay(), devs, polys, tiers, 1)
    expect(hit).not.toBeNull()
    expect(hit!.hit).toMatchObject({ kind: 'device', id: 'dev-0', level: 0 })
  })

  it('deprioritizes ghost-floor device (tier 2) behind active-floor slab hit (tier 1)', () => {
    const polys = [makeSlab(0, 0), makeSlab(1, 4)]
    const devs = [makeDev('dev-ghost', 1, 4, 4.12, 4.6)]
    const tiers = (lv: number) => (lv === 1 ? 2 : 1)
    const hit = pickTwinAt(downRay(), devs, polys, tiers, 1)
    expect(hit).not.toBeNull()
    expect(hit!.hit).toMatchObject({ kind: 'slab', level: 0 })
  })

  it('picks ghost-floor device when no active-floor hit lies along the ray', () => {
    const polys = [makeSlab(1, 4)]
    const devs = [makeDev('dev-ghost', 1, 4, 4.12, 4.6)]
    const hit = pickTwinAt(downRay(), devs, polys, () => 2, 1)
    expect(hit).not.toBeNull()
    expect(hit!.hit).toMatchObject({ kind: 'device', id: 'dev-ghost', level: 1 })
  })

  it('skips hidden-floor device (tier 3)', () => {
    const polys = [makeSlab(0, 0)]
    const devs = [makeDev('dev-hidden', 1, 4, 4.12, 4.6)]
    const tiers = (lv: number) => (lv === 1 ? 3 : 1)
    const hit = pickTwinAt(downRay(), devs, polys, tiers, 1)
    expect(hit).not.toBeNull()
    expect(hit!.hit).toMatchObject({ kind: 'slab', level: 0 })
  })

  it('handles unnormalized ray directions accurately when comparing t_slab vs t_dev', () => {
    const polys = [makeSlab(0, 0), makeSlab(1, 4)]
    const devs = [makeDev('dev-0', 0, 0, 0.12, 0.6)]
    const unnorm = new THREE.Ray(new THREE.Vector3(0, 0, 30), new THREE.Vector3(0, 0, -5))
    const hit = pickTwinAt(unnorm, devs, polys, () => 0, 1)
    expect(hit).not.toBeNull()
    expect(hit!.hit).toMatchObject({ kind: 'slab', level: 1 })
  })
})
