import * as THREE from 'three'
import { mPerDeg, type Pt } from '../src/geo'
import { deviceBox, deviceMatrix, deviceXform, localFrame, type TwinDevice } from '../src/components/twin3dGeom'
import { wallPose, wallSegs } from '../src/components/wallMount'
import { WALL_T } from '../src/components/storeys3d'
import type { DeviceType, Doors, Rooms } from '../src/types'

// Ruangan 10 x 6 m; pintu 1 m di tengah sisi selatan
const O: Pt = [110.43, -7.05], m = mPerDeg(O[1])
const at = (x: number, y: number): Pt => [O[0] + x / m.x, O[1] + y / m.y]
const ring = [at(0, 0), at(10, 0), at(10, 6), at(0, 6)]
const rooms = (extra = {}) => ({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: { id: 'r', building: 'b', level: 0, kind: 'room', name: 'R', ...extra }, geometry: { type: 'Polygon', coordinates: [[...ring, ring[0]]] } }] }) as unknown as Rooms
const doors = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { id: 'd', building: 'b', level: 0, room: 'r' }, geometry: { type: 'LineString', coordinates: [at(4.5, 0), at(5.5, 0)] } }] } as unknown as Doors
const segs = wallSegs('b', 0, rooms(), doors)
const local = localFrame(O)
const dev = (type: DeviceType, pt: Pt): TwinDevice => ({ id: 'x', type, mount: 'wall', wall: (p) => wallPose(p, segs, Infinity), level: 0, pt, z0: 0, ceil: 3.2, body: '#fff', led: '#fff' })

describe('perangkat menempel ke dinding', () => {
  it('punggung perangkat rata dengan muka tembok, di dalam ruangan, di keempat sisi', () => {
    for (const type of ['ap', 'router', 'switch'] as const) {
      const n = deviceBox(dev(type, at(3, 5)), local, 1, 1000), e = deviceBox(dev(type, at(9, 3)), local, 1, 1000)
      const s = deviceBox(dev(type, at(2, 1)), local, 1, 1000), w = deviceBox(dev(type, at(1, 3)), local, 1, 1000)
      expect(n.max.y).toBeCloseTo(6 - WALL_T / 2, 1)
      expect(e.max.x).toBeCloseTo(10 - WALL_T / 2, 1)
      expect(s.min.y).toBeCloseTo(WALL_T / 2, 1)
      expect(w.min.x).toBeCloseTo(WALL_T / 2, 1)
      expect(n.min.z).toBeGreaterThan(1) // di atas lantai
      expect(n.max.z).toBeLessThan(2.52) // di bawah puncak tembok lantai 3,5 m
    }
  })
  it('muka depan menghadap keluar tembok; AP rebah dengan kubah ke ruangan', () => {
    const face = (type: DeviceType, axis: THREE.Vector3) => axis.transformDirection(deviceMatrix(deviceXform(dev(type, at(9, 3)), local, 1, 1000)))
    expect(face('router', new THREE.Vector3(0, 0, 1)).x).toBeCloseTo(-1, 3)
    expect(face('ap', new THREE.Vector3(0, 1, 0)).x).toBeCloseTo(-1, 3)
  })
  it('tidak menempel di bukaan pintu, di luar jangkauan, atau di ruangan tanpa tembok 3D', () => {
    const p = wallPose(at(4.9, 0.5), segs, Infinity)!
    expect((p.pt[0] - O[0]) * m.x).toBeLessThanOrEqual(4.51)
    expect(wallPose(at(5, 3), segs, 1)).toBeNull()
    expect(wallSegs('b', 0, rooms({ walls3d: false }), doors)).toEqual([])
  })
  it('titik tepat di garis tembok menghadap ke dalam ruangan', () => {
    expect(wallPose(at(3, 6), segs, 1)!.n[1]).toBeCloseTo(-1, 3)
    expect(wallPose(at(0, 3), segs, 1)!.n[0]).toBeCloseTo(1, 3)
  })
})
