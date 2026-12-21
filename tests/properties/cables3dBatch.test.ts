import * as THREE from 'three'
import {
  CABLE_CEIL_RATIO,
  CABLE_CEIL_Z,
  CABLE_VERT,
  buildCables3d,
  buildMergedCableBatch,
  cableCeilZ,
  cablePath3d,
} from '../../src/components/cables3d'
import { rssiColor } from '../../src/components/coverage3d'
import { DIFF_ROOM_OFFSET, offsetRingOutward } from '../../src/components/diff3d'
import { shadeMass } from '../../src/components/massing3d'
import { WALL_T } from '../../src/components/storeys3d'
import { EXPLODE_DEFAULT, explodeFactor, setFloorHeights } from '../../src/links'
import { MAP } from '../../src/mapPalette'
import type { Devices, Link } from '../../src/types'

const dev = (id: string, building: string, level: number, coords: [number, number], status: 'up' | 'down' = 'up') => ({
  type: 'Feature' as const,
  geometry: { type: 'Point' as const, coordinates: coords },
  properties: { id, building, name: id, type: 'switch' as const, level, ip: '', status, room: '' },
})

describe('cables3d batching, shader guards, ceiling offset, building filter', () => {
  beforeEach(() => {
    setFloorHeights([
      { id: 'A', floors: [{ level: 0, height: 2.0 }, { level: 1, height: 3.5 }, { level: 2, height: 5.0 }] },
      { id: 'B', floors: [{ level: 0, height: 2.8 }, { level: 1, height: 3.5 }] },
    ])
  })

  it('merges many cables into one BufferGeometry and one ShaderMaterial with depthWrite false', () => {
    const devices: Devices = {
      type: 'FeatureCollection',
      features: [
        dev('a0', 'A', 0, [110.43, -7.05]),
        dev('a1', 'A', 0, [110.431, -7.05]),
        dev('a2', 'A', 1, [110.431, -7.051]),
        dev('b0', 'B', 0, [110.434, -7.052]),
      ],
    }
    const links: Link[] = [
      { id: 'l1', a: 'a0', b: 'a1', kind: 'utp', route: 'straight' },
      { id: 'l2', a: 'a1', b: 'a2', kind: 'fiber', route: 'straight' },
      { id: 'l3', a: 'a0', b: 'b0', kind: 'fiber', route: 'straight' },
    ]
    const cables = buildCables3d(links, devices, {}, MAP.light)
    expect(cables).toHaveLength(3)

    const batch = buildMergedCableBatch(cables, EXPLODE_DEFAULT)
    expect(batch).not.toBeNull()
    const { mesh, entries } = batch!
    expect(mesh).toBeInstanceOf(THREE.Mesh)
    expect(mesh.geometry).toBeInstanceOf(THREE.BufferGeometry)
    expect(mesh.material).toBeInstanceOf(THREE.ShaderMaterial)
    expect(mesh.material.depthWrite).toBe(false)
    expect(mesh.material.transparent).toBe(true)
    expect(entries).toHaveLength(3)

    const totalPts = cables.reduce((s, c) => s + c.points.length, 0)
    const totalTris = cables.reduce((s, c) => s + (c.points.length - 1) * 2, 0)
    expect(mesh.geometry.getAttribute('position').count).toBe(totalPts * 2)
    expect(mesh.geometry.getIndex()!.count).toBe(totalTris * 3)
    for (const attr of ['prevP', 'nextP', 'side', 'dist', 'aColor', 'aHl', 'aRippleCol', 'aWidthScale', 'aMode', 'aDir', 'aHop', 'aMaxHop']) {
      expect(mesh.geometry.getAttribute(attr).count).toBe(totalPts * 2)
    }

    mesh.geometry.dispose()
    mesh.material.dispose()
  })

  it('vertex shader guards clip-space w <= 0 and clamps sharp-corner miters', () => {
    expect(CABLE_VERT).toMatch(/c\.w\s*<=\s*0\.0/)
    expect(CABLE_VERT).toContain('clipToward')
    expect(CABLE_VERT).toContain('MAX_MITER')
    expect(CABLE_VERT).toMatch(/clamp\(1\.0\s*\/\s*proj,\s*1\.0,\s*MAX_MITER\)/)
  })

  it('scales ceiling offset relative to floorH and caps at CABLE_CEIL_Z', () => {
    expect(cableCeilZ('A', 0)).toBeCloseTo(2.0 * CABLE_CEIL_RATIO, 6)
    expect(cableCeilZ('A', 0)).toBeLessThan(CABLE_CEIL_Z)
    expect(cableCeilZ('B', 0)).toBeCloseTo(2.8 * CABLE_CEIL_RATIO, 6)
    expect(cableCeilZ('A', 1)).toBe(CABLE_CEIL_Z)
    expect(cableCeilZ('A', 2)).toBe(CABLE_CEIL_Z)

    const a = dev('a', 'A', 0, [110.43, -7.05])
    const b = dev('b', 'A', 0, [110.431, -7.05])
    const pts = cablePath3d({ route: 'straight' }, a, b, EXPLODE_DEFAULT)!
    expect(pts[0][2]).toBeCloseTo(2.0 * CABLE_CEIL_RATIO, 6)
    expect(pts[1][2]).toBeCloseTo(2.0 * CABLE_CEIL_RATIO, 6)

    const c = dev('c', 'A', 1, [110.431, -7.051])
    const cross = cablePath3d({ route: 'straight' }, a, c, EXPLODE_DEFAULT)!
    const f = explodeFactor(EXPLODE_DEFAULT)
    expect(cross[0][2]).toBeCloseTo(2.0 * CABLE_CEIL_RATIO, 6)
    expect(cross[3][2]).toBeCloseTo(2.0 * f + CABLE_CEIL_Z, 6)
  })

  it('filters hidden indoor cables by visibleBuilding while preserving backbone', () => {
    const devices: Devices = {
      type: 'FeatureCollection',
      features: [
        dev('a0', 'A', 0, [110.43, -7.05]),
        dev('a1', 'A', 0, [110.431, -7.05]),
        dev('b0', 'B', 0, [110.434, -7.052]),
        dev('b1', 'B', 1, [110.435, -7.052]),
      ],
    }
    const links: Link[] = [
      { id: 'inA', a: 'a0', b: 'a1', kind: 'utp', route: 'straight' },
      { id: 'inB', a: 'b0', b: 'b1', kind: 'utp', route: 'straight' },
      { id: 'bb', a: 'a0', b: 'b0', kind: 'fiber', route: 'straight' },
    ]
    expect(buildCables3d(links, devices, {}, MAP.light).map((c) => c.id)).toEqual(['inA', 'inB', 'bb'])
    expect(buildCables3d(links, devices, {}, MAP.light, { visibleBuilding: null }).map((c) => c.id)).toEqual(['bb'])
    expect(buildCables3d(links, devices, {}, MAP.light, { visibleBuilding: 'A' }).map((c) => c.id)).toEqual(['inA', 'bb'])
    expect(buildCables3d(links, devices, {}, MAP.light, { visibleBuilding: 'B' }).map((c) => c.id)).toEqual(['inB', 'bb'])
  })

  it('reuses color Float32Array in massing3d shadeMass, aligns coverage3d RSSI stops, and offsets diff3d rings outward', () => {
    const g = new THREE.BoxGeometry(1, 1, 1)
    const count = g.getAttribute('position').count
    g.setAttribute('aMeta', new THREE.BufferAttribute(new Float32Array(count * 2), 2))
    const c1 = new THREE.Color(MAP.light.b3d.mass)
    const c2 = new THREE.Color(MAP.light.bld.outlineDown)
    shadeMass(g, [{ start: 0, count, body: c1, roof: c1 }])
    const firstBuf = g.getAttribute('color').array
    shadeMass(g, [{ start: 0, count, body: c2, roof: c2 }])
    expect(g.getAttribute('color').array).toBe(firstBuf)
    g.dispose()

    const stops: readonly [readonly [number, number, number], readonly [number, number, number], readonly [number, number, number], readonly [number, number, number]] = [
      [0, 200, 0],
      [100, 200, 0],
      [250, 180, 0],
      [220, 0, 0],
    ]
    expect(rssiColor(-60, stops)).toEqual(stops[0])
    expect(rssiColor(-70, stops)).toEqual(stops[1])
    expect(rssiColor(-75, stops)).toEqual(stops[2])
    expect(rssiColor(-90, stops)).toEqual(stops[3])

    expect(DIFF_ROOM_OFFSET).toBeCloseTo(WALL_T * 0.6, 6)
    const sq: [number, number][] = [[0, 0], [10, 0], [10, 10], [0, 10]]
    const out = offsetRingOutward(sq, DIFF_ROOM_OFFSET)
    expect(out[0][0]).toBeCloseTo(-DIFF_ROOM_OFFSET, 6)
    expect(out[0][1]).toBeCloseTo(-DIFF_ROOM_OFFSET, 6)
    expect(out[2][0]).toBeCloseTo(10 + DIFF_ROOM_OFFSET, 6)
    expect(out[2][1]).toBeCloseTo(10 + DIFF_ROOM_OFFSET, 6)
  })
})
