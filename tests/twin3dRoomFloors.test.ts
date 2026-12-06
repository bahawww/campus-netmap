import { describe, expect, it } from 'vitest'
import { SLAB_H, buildTwinRoomFloors } from '../src/components/storeys3d'
import { ROOM_FLOOR_LIFT, roomFloorGeometry } from '../src/components/twin3dGeom'
import type { DeviceProps, Rooms } from '../src/types'

const sq = (x: number, y: number): [number, number][] => [[x, y], [x + 0.0001, y], [x + 0.0001, y + 0.0001], [x, y + 0.0001], [x, y]]
const mkRoom = (id: string, name: string, kind: 'room' | 'corridor' | 'stair' | 'void', level = 0, building = 'b1'): Rooms['features'][number] => ({
  type: 'Feature',
  properties: { id, building, level, kind, name },
  geometry: { type: 'Polygon', coordinates: [sq(110.43, -7.05)] },
})
const mkDev = (id: string, room: string, status: 'up' | 'down', level = 0, building = 'b1'): DeviceProps => ({
  id, building, level, name: id, type: 'ap', ip: '10.0.1.1', status, room,
})

describe('buildTwinRoomFloors', () => {
  const healthOf = (ds: readonly DeviceProps[]) => {
    const down = ds.filter((d) => d.status === 'down').length
    if (!ds.length) return 'empty' as const
    if (down === ds.length) return 'down' as const
    if (down > 0) return 'warn' as const
    return 'up' as const
  }

  it('tints room and corridor by device status and never fills void or stair', () => {
    const rooms = [
      mkRoom('r1', 'Lab 1', 'room', 0),
      mkRoom('r2', 'Koridor', 'corridor', 0),
      mkRoom('r3', 'Ruang Kosong', 'room', 0),
      mkRoom('r4', 'Void Tengah', 'void', 0),
      mkRoom('r5', 'Tangga 1', 'stair', 0),
      mkRoom('r6', 'Lab 2', 'room', 1),
    ]
    const devs = [
      mkDev('d1', 'Lab 1', 'down', 0),
      mkDev('d2', 'Koridor', 'up', 0),
      mkDev('d3', 'Koridor', 'down', 0),
      mkDev('d4', 'Void Tengah', 'down', 0), // void must never be filled
      mkDev('d5', 'Tangga 1', 'down', 0), // stair must never be filled
      mkDev('d6', 'Lab 2', 'up', 1),
    ]
    const out = buildTwinRoomFloors(rooms, devs, 'b1', healthOf)
    expect(out.map((x) => [x.level, x.health])).toEqual([
      [0, 'down'],
      [0, 'warn'],
      [1, 'up'],
    ])
  })
})

describe('roomFloorGeometry', () => {
  it('returns null on empty input', () => {
    expect(roomFloorGeometry([], (p) => p, { up: '#ccc', warn: '#fa0', down: '#f44', unknown: '#888' })).toBeNull()
  })

  it('builds merged geometry with lift above slab and status colors/alphas', () => {
    const g = roomFloorGeometry([
      { level: 0, z0: 0, ring: [[0, 0], [4, 0], [4, 3], [0, 3]], health: 'down' },
      { level: 1, z0: 3.5, ring: [[0, 0], [4, 0], [4, 3], [0, 3]], health: 'up' },
    ], (p) => p, { up: '#cccccc', warn: '#ffaa00', down: '#ff0000', unknown: '#888888' })
    expect(g).not.toBeNull()
    const exp = g!.getAttribute('aExp'), meta = g!.getAttribute('aMeta'), alpha = g!.getAttribute('aAlpha'), col = g!.getAttribute('color')
    expect(exp).toBeTruthy()
    expect(meta).toBeTruthy()
    expect(alpha).toBeTruthy()
    expect(col).toBeTruthy()
    expect(exp.getY(0)).toBeCloseTo(SLAB_H + ROOM_FLOOR_LIFT, 5)
    expect(alpha.getX(0)).toBeGreaterThan(alpha.getX(alpha.count - 1)) // down alpha > up alpha
    expect(col.getX(0)).toBeCloseTo(1, 2) // red channel of #ff0000
    g!.dispose()
  })
})
