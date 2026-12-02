import { describe, expect, it } from 'vitest'
import * as fc from 'fast-check'
import * as THREE from 'three'
import {
  DEFAULT_SECTION,
  buildPlanes,
  clipSegmentToPlanes,
  pointInSection,
  sectionGuideSegments,
  sectionRangeBounds,
  type SectionBounds,
  type SectionState,
} from '../../src/components/twin3dSection'
import { pickTwin, pickTwinAt, type PickPoly } from '../../src/components/twin3dGeom'

const arbBounds: fc.Arbitrary<SectionBounds> = fc
  .tuple(
    fc.double({ min: -50, max: 0, noNaN: true }),
    fc.double({ min: 1, max: 50, noNaN: true }),
    fc.double({ min: -50, max: 0, noNaN: true }),
    fc.double({ min: 1, max: 50, noNaN: true }),
    fc.double({ min: 0, max: 2, noNaN: true }),
    fc.double({ min: 5, max: 40, noNaN: true }),
  )
  .map(([minX, maxX, minY, maxY, minZ, maxZ]) => ({ minX, maxX, minY, maxY, minZ, maxZ }))

const arbRange = fc
  .tuple(fc.boolean(), fc.double({ min: 0.05, max: 0.45, noNaN: true }), fc.double({ min: 0.55, max: 0.95, noNaN: true }))
  .map(([on, min, max]) => ({ on, min, max }))

const arbState: fc.Arbitrary<SectionState> = fc
  .tuple(fc.boolean(), arbRange, arbRange, arbRange)
  .filter(([, x, y, z]) => x.on || y.on || z.on)
  .map(([box, x, y, z]) => ({ active: true, box, x, y, z }))

describe('twin3dSection (properti bidang & kotak potong)', () => {
  it('tanpa potongan aktif: buildPlanes kosong & pointInSection selalu true', () => {
    fc.assert(
      fc.property(arbBounds, fc.double({ min: -100, max: 100, noNaN: true }), fc.double({ min: -100, max: 100, noNaN: true }), fc.double({ min: -100, max: 100, noNaN: true }), (b, x, y, z) => {
        const planes = buildPlanes({ ...DEFAULT_SECTION, active: false }, b)
        expect(planes).toEqual([])
        expect(pointInSection(x, y, z, planes)).toBe(true)
      }),
      { numRuns: 50 },
    )
  })

  it('titik di dalam rentang aktif selalu dipertahankan; titik di luar selalu ditolak', () => {
    fc.assert(
      fc.property(arbBounds, arbState, fc.double({ min: 0.01, max: 0.99, noNaN: true }), fc.double({ min: 0.01, max: 0.99, noNaN: true }), fc.double({ min: 0.01, max: 0.99, noNaN: true }), (b, st, tx, ty, tz) => {
        const planes = buildPlanes(st, b)
        const rb = sectionRangeBounds(st, b)
        const ix = rb.minX + (rb.maxX - rb.minX) * tx
        const iy = rb.minY + (rb.maxY - rb.minY) * ty
        const iz = rb.minZ + (rb.maxZ - rb.minZ) * tz
        expect(pointInSection(ix, iy, iz, planes)).toBe(true)

        if (st.x.on) expect(pointInSection(rb.maxX + 0.1, iy, iz, planes)).toBe(false)
        if (st.y.on) expect(pointInSection(ix, rb.maxY + 0.1, iz, planes)).toBe(false)
        if (st.z.on) expect(pointInSection(ix, iy, rb.maxZ + 0.1, planes)).toBe(false)
        if (st.box && st.x.on) expect(pointInSection(rb.minX - 0.1, iy, iz, planes)).toBe(false)
      }),
      { numRuns: 100 },
    )
  })

  it('clipSegmentToPlanes: setiap ujung segmen hasil berada di dalam potongan', () => {
    fc.assert(
      fc.property(
        arbBounds,
        arbState,
        fc.tuple(fc.double({ min: -80, max: 80, noNaN: true }), fc.double({ min: -80, max: 80, noNaN: true }), fc.double({ min: -10, max: 60, noNaN: true })),
        fc.tuple(fc.double({ min: -80, max: 80, noNaN: true }), fc.double({ min: -80, max: 80, noNaN: true }), fc.double({ min: -10, max: 60, noNaN: true })),
        (b, st, a, c) => {
          const planes = buildPlanes(st, b)
          const res = clipSegmentToPlanes(a, c, planes)
          if (res) {
            expect(pointInSection(res[0][0], res[0][1], res[0][2], planes, 1e-4)).toBe(true)
            expect(pointInSection(res[1][0], res[1][1], res[1][2], planes, 1e-4)).toBe(true)
          }
        },
      ),
      { numRuns: 100 },
    )
  })

  it('sectionGuideSegments: 0 saat mati, 24 verteks saat kotak aktif', () => {
    fc.assert(
      fc.property(arbBounds, arbState, (b, st) => {
        expect(sectionGuideSegments({ ...st, active: false }, b).count).toBe(0)
        const g = sectionGuideSegments(st, b)
        expect(g.count).toBeGreaterThan(0)
        if (st.box) expect(g.count).toBe(24)
      }),
      { numRuns: 50 },
    )
  })
})

describe('pickTwin menghormati bidang potong', () => {
  const down = (x: number, y: number) => new THREE.Ray(new THREE.Vector3(x, y, 50), new THREE.Vector3(0, 0, -1))
  const poly = (level: number, z0: number): PickPoly => ({
    kind: 'slab',
    level,
    p: { building: 'b', level, kind: 'slab', z0, off: 0, offTop: 0.3, fh: 0 },
    rings: [[[-10, -10], [10, -10], [10, 10], [-10, 10], [-10, -10]]],
  })

  it('mengabaikan pelat atas dan perangkat yang terpotong bidang X/Z, tetap memilih bagian di sisi sah', () => {
    const polys = [poly(0, 0), poly(1, 4)]
    const dev = { id: 'd1', level: 1, box: new THREE.Box3(new THREE.Vector3(4, -1, 4.3), new THREE.Vector3(6, 1, 5.3)) }

    // Potong Z di bawah lantai 1 (z <= 2.0): lantai 1 dan perangkat di lantai 1 terpotong -> kena lantai 0
    const planesZ = [{ nx: 0, ny: 0, nz: -1, c: 2.0 }]
    expect(pickTwin(down(5, 0), [dev], polys, () => 0, 1, planesZ)).toEqual({ kind: 'slab', level: 0, at: [5, 0] })

    // Potong X <= 3.0: perangkat di x=[4..6] terpotong, titik x=5 di pelat juga terpotong -> null; titik x=1 kena lantai 1
    const planesX = [{ nx: -1, ny: 0, nz: 0, c: 3.0 }]
    expect(pickTwin(down(5, 0), [dev], polys, () => 0, 1, planesX)).toBeNull()
    expect(pickTwin(down(1, 0), [dev], polys, () => 0, 1, planesX)).toEqual({ kind: 'slab', level: 1, at: [1, 0] })
  })

  it('properti: pickTwinAt tidak pernah mengenai bagian yang terpotong bidang', () => {
    const polys = [poly(0, 0), poly(1, 4), poly(2, 8)]
    const devs = [
      { id: 'd0', level: 0, z0: 0, box: new THREE.Box3(new THREE.Vector3(-4, -4, 0.3), new THREE.Vector3(-2, -2, 1.3)) },
      { id: 'd1', level: 1, z0: 4, box: new THREE.Box3(new THREE.Vector3(3, -1, 4.3), new THREE.Vector3(5, 1, 5.3)) },
      { id: 'd2', level: 2, z0: 8, box: new THREE.Box3(new THREE.Vector3(-1, 3, 8.3), new THREE.Vector3(1, 5, 9.3)) },
    ]
    const bounds: SectionBounds = { minX: -10, maxX: 10, minY: -10, maxY: 10, minZ: 0, maxZ: 10 }
    fc.assert(
      fc.property(
        arbState,
        fc.double({ min: -12, max: 12, noNaN: true }),
        fc.double({ min: -12, max: 12, noNaN: true }),
        fc.double({ min: -0.4, max: 0.4, noNaN: true }),
        fc.double({ min: -0.4, max: 0.4, noNaN: true }),
        (st, ox, oy, dx, dy) => {
          const planes = buildPlanes(st, bounds)
          const dir = new THREE.Vector3(dx, dy, -1).normalize()
          const ray = new THREE.Ray(new THREE.Vector3(ox, oy, 30), dir)
          const res = pickTwinAt(ray, devs, polys, () => 0, 1, planes)
          if (res) {
            const hz = res.z0 + res.off + res.fh
            expect(pointInSection(res.x, res.y, hz, planes, 1e-3)).toBe(true)
          }
        },
      ),
      { numRuns: 150 },
    )
  })
})
