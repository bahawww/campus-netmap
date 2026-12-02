import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { SLAB_H, buildStoreys3d } from '../src/components/storeys3d'
import { fromLocal, localFrame, pickPolys, pickTwinAt } from '../src/components/twin3dGeom'
import { formatRuler3d, measureRuler3d, rulerLabelAnchor, rulerRenderZ } from '../src/components/twin3dRuler'
import { explodeFactor, setFloorHeights } from '../src/links'
import type { Pt } from '../src/geo'
import type { Building, Rooms } from '../src/types'

const outline: Pt[] = [[110.4, -7.05], [110.4004, -7.05], [110.4004, -7.0504], [110.4, -7.0504]]
const b = { id: 'A', outline, floors: [{ level: 0, height: 4.5 }, { level: 1, height: 3.5 }] } as unknown as Building
const rooms = { type: 'FeatureCollection', features: [] } as unknown as Rooms

describe('twin3dRuler & pickTwinAt', () => {
  it('fromLocal adalah invers tepat dari localFrame', () => {
    const toLocal = localFrame(outline[0])
    const toLngLat = fromLocal(outline[0])
    const p: Pt = [110.40025, -7.05018]
    const back = toLngLat(toLocal(p))
    expect(back[0]).toBeCloseTo(p[0], 8)
    expect(back[1]).toBeCloseTo(p[1], 8)
  })

  it('pickTwinAt mengembalikan titik 3D yang benar untuk pelat & perangkat', () => {
    setFloorHeights([b])
    const st = buildStoreys3d([b], rooms)
    const toLocal = localFrame(outline[0])
    const polys = pickPolys(st, toLocal)
    const f = explodeFactor(2)
    const c = toLocal([110.4002, -7.0502])
    const ray = new THREE.Ray(new THREE.Vector3(c[0], c[1], 500), new THREE.Vector3(0, 0, -1))
    const hit = pickTwinAt(ray, [], polys, () => 0, f)
    expect(hit).not.toBeNull()
    expect(hit!.hit).toMatchObject({ kind: 'slab', level: 1 })
    expect(hit!.z0).toBeCloseTo(4.5, 6)
    expect(hit!.off).toBeCloseTo(SLAB_H, 6)
    expect(hit!.fh).toBe(0)
  })

  it('measureRuler3d melaporkan tinggi lantai NYATA meski tampilan terurai', () => {
    setFloorHeights([b])
    const p0 = { pt: [110.4001, -7.0501] as Pt, level: 0, z0: 0, off: SLAB_H, fh: 0 }
    const p1 = { pt: [110.4001, -7.0501] as Pt, level: 1, z0: 4.5, off: SLAB_H, fh: 0 }
    const m = measureRuler3d({ pt: p0.pt, level: 0, offset: SLAB_H }, { pt: p1.pt, level: 1, offset: SLAB_H }, 'A')
    expect(m.dxy).toBeCloseTo(0, 6)
    expect(m.dz).toBeCloseTo(4.5, 6)
    expect(m.total).toBeCloseTo(4.5, 6)
    // Di tampilan terurai k=2 (f=3), selisih Z tampilan = 4.5 * 3 = 13.5 m, tapi label tetap 4,50 m
    expect(rulerRenderZ(p1, 2) - rulerRenderZ(p0, 2)).toBeCloseTo(13.5, 6)
    const anchor = rulerLabelAnchor(p0, p1, 'A')
    expect(anchor.z0).toBeCloseTo(2.25, 6)
    expect(anchor.off).toBeCloseTo(SLAB_H, 6)
    expect(anchor.text).toBe(formatRuler3d(m))
    expect(anchor.text).toContain('Δz')
    expect(anchor.text).toMatch(/4,50\s*m/)
  })
})
