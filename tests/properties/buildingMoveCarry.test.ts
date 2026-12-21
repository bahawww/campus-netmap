import { stubGlobal } from '../helpers/jestCompat'
import { distM, distToRing, mPerDeg, open, rectRing, rotatePt, translate, type Pt } from '../../src/geo'

stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { useDataStore } = require('../../src/dataStore')
const { useEditor } = require('../../src/editorStore')
const { useMapStore } = require('../../src/store')
const { maps, provider, undo, undoManager, vlansMap, siteMap, ydoc } = require('../../src/collab')

const m = mPerDeg(-7.05)
const P = (x: number, y: number): Pt => [110.43 + x / m.x, -7.05 + y / m.y]
const B1_OUTLINE = rectRing(P(0, 0), P(20, 20))
const B2_OUTLINE = rectRing(P(40, 0), P(60, 20))
const PLAN_CORNERS: [Pt, Pt, Pt, Pt] = [P(1, 19), P(19, 19), P(19, 1), P(1, 1)]

function seed() {
  ydoc.transact(() => {
    ;(maps.buildings as never as Map<string, unknown>).clear()
    ;(maps.rooms as never as Map<string, unknown>).clear()
    ;(maps.devices as never as Map<string, unknown>).clear()
    ;(maps.links as never as Map<string, unknown>).clear()
    ;(maps.doors as never as Map<string, unknown>).clear()
    ;(maps.views as never as Map<string, unknown>).clear()
    ;(vlansMap as never as Map<string, unknown>).clear()
    ;(siteMap as never as Map<string, unknown>).clear()
    ;(maps.buildings as never as Map<string, unknown>).set('b1', {
      id: 'b1',
      name: 'G1',
      center: P(10, 10),
      outline: B1_OUTLINE,
      zoom: 19,
      floors: [
        {
          level: 0,
          name: 'L1',
          plan: { file: 'p.png', center: P(10, 10), width: 18, ratio: 1, rot: 15, opacity: 0.5, corners: PLAN_CORNERS },
        },
        { level: 1, name: 'L2' },
        { level: 2, name: 'L3' },
      ],
    })
    ;(maps.buildings as never as Map<string, unknown>).set('b2', {
      id: 'b2',
      name: 'G2',
      center: P(50, 10),
      outline: B2_OUTLINE,
      zoom: 19,
      floors: [{ level: 0, name: 'L1' }],
    })
  }, 'seed')
  undoManager.clear()
}

provider.synced = true
provider.disconnect()

beforeAll(async () => {
  seed()
  await useDataStore.getState().load()
})

const S = () => useDataStore.getState()
const D = () => S().data!

describe('carry gedung, pintu tangga, batch, dan sinkronisasi ruang', () => {
  beforeEach(() => {
    seed()
  })

  it('setOutline dengan carry memindahkan dan memutar Floor.plan (center/corners/rot), Link.via internal, dan pintu tangga semua lantai', () => {
    const stairIdL0 = S().addStair('b1', 0, 2, { pts: rectRing(P(2, 2), P(6, 5)) })!
    const sid = D().rooms.features.find((f) => f.properties.id === stairIdL0)!.properties.stair!
    const stairIds = D().rooms.features.filter((f) => f.properties.stair === sid).map((f) => f.properties.id)
    expect(stairIds).toHaveLength(3)
    stairIds.forEach((rid, idx) => S().addDoor('b1', idx, rid, P(2, 3.5), 0.9))

    const [d1, d2] = S().addDevices('b1', 0, [
      { type: 'switch', pt: P(10, 5) },
      { type: 'ap', pt: P(15, 15) },
    ])
    const [dExt] = S().addDevices('b2', 0, [{ type: 'router', pt: P(50, 10) }])
    const lInt = S().addLink(d1, d2, 'utp')!
    const lBack = S().addLink(d1, dExt, 'fiber')!
    const intVia = P(15, 5)
    const backVia = P(30, 8)
    S().updateLink(lInt, { via: [intVia] })
    S().updateLink(lBack, { via: [backVia] })

    // Translasi + rotasi 90 derajat berlawanan jarum jam
    const origin = P(10, 10)
    const dx = 100 / m.x
    const dy = 20 / m.y
    const carry = (p: Pt): Pt => {
      const r = rotatePt(p, origin, 90)
      return [r[0] + dx, r[1] + dy]
    }
    expect(S().setOutline('b1', B1_OUTLINE.map(carry), carry)).toBe(true)

    const b1 = D().buildings.find((b) => b.id === 'b1')!
    const plan = b1.floors[0].plan!
    expect(distM(plan.center, carry(P(10, 10)))).toBeLessThan(0.01)
    expect(plan.rot).toBeCloseTo(-75, 1) // 15 - 90 CCW = -75 CW
    PLAN_CORNERS.forEach((c, i) => expect(distM(plan.corners![i], carry(c))).toBeLessThan(0.01))

    // Link internal ikut terbawa; backbone tetap
    const nextInt = D().links.find((l) => l.id === lInt)!
    const nextBack = D().links.find((l) => l.id === lBack)!
    expect(distM(nextInt.via![0], carry(intVia))).toBeLessThan(0.01)
    expect(distM(nextBack.via![0], backVia)).toBeLessThan(0.001)

    // Pintu tangga di semua lantai tetap menempel pada dinding tangganya
    for (const dr of D().doors.features) {
      const room = D().rooms.features.find((r) => r.properties.id === dr.properties.room)!
      const [a, b] = dr.geometry.coordinates as Pt[]
      const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
      expect(distToRing(mid, open(room.geometry.coordinates[0]))).toBeLessThan(1e-7)
    }
  })

  it('setPts pada satu salinan tangga mereseat pintu di seluruh lantai tangga dan menangani perubahan jumlah simpul', () => {
    const stairL0 = S().addStair('b1', 0, 2, { pts: rectRing(P(2, 2), P(6, 6)) })!
    const sid = D().rooms.features.find((f) => f.properties.id === stairL0)!.properties.stair!
    const segs = D().rooms.features.filter((f) => f.properties.stair === sid)
    segs.forEach((r) => S().addDoor('b1', r.properties.level, r.properties.id, P(4, 2), 0.9))

    // Ubah bentuk menjadi pentagon (4 -> 5 simpul) dan geser sisi bawah ke y=3
    const penta: Pt[] = [P(2, 3), P(6, 3), P(6, 6), P(4, 7), P(2, 6)]
    S().setPts([[stairL0, penta]])

    for (const dr of D().doors.features) {
      const room = D().rooms.features.find((r) => r.properties.id === dr.properties.room)!
      const [a, b] = dr.geometry.coordinates as Pt[]
      const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
      expect(distToRing(mid, open(room.geometry.coordinates[0]))).toBeLessThan(1e-7)
    }
  })

  it('batch menjalankan banyak mutasi dalam satu notifikasi Zustand, satu langkah undo, dan rollback bila melempar galat', () => {
    let notifications = 0
    const unsub = useDataStore.subscribe(() => { notifications++ })
    const stackBefore = undoManager.undoStack.length

    S().batch(() => {
      S().addRooms('b1', 0, [{ pts: rectRing(P(1, 1), P(6, 6)), name: 'Ruang A' }])
      S().addDevices('b1', 0, [{ type: 'ap', pt: P(3, 3) }])
      S().renameBuilding('b1', 'Gedung Batch')
    })
    unsub()

    expect(notifications).toBe(1)
    expect(undoManager.undoStack.length).toBe(stackBefore + 1)
    expect(D().buildings.find((b) => b.id === 'b1')!.name).toBe('Gedung Batch')
    expect(D().devices.features[0].properties.room).toBe('Ruang A')

    // Satu undo membatalkan seluruh batch
    undo()
    expect(D().buildings.find((b) => b.id === 'b1')!.name).toBe('G1')
    expect(D().rooms.features).toHaveLength(0)
    expect(D().devices.features).toHaveLength(0)

    // Rollback atomik saat callback melempar
    expect(() => {
      S().batch(() => {
        S().renameBuilding('b1', 'Tidak Boleh Tersimpan')
        throw new Error('boom')
      })
    }).toThrow('boom')
    expect(D().buildings.find((b) => b.id === 'b1')!.name).toBe('G1')
  })

  it('mergeFloors mengembalikan null tanpa mengubah data bila fixStairs menolak, dan setStairRange menolak fit tidak valid', () => {
    // Lantai 0 dan 2 lebar penuh, lantai 1 sempit hanya di sisi kanan (x: 12..20)
    expect(S().setFloorOutline('b1', 1, rectRing(P(12, 0), P(20, 20)))).toBe(true)
    const stairL0 = S().addStair('b1', 0, 0, { pts: rectRing(P(2, 2), P(5, 5)) })!
    const sid = D().rooms.features.find((f) => f.properties.id === stairL0)!.properties.stair!
    expect(S().setStairRange(sid, 0, 1)).toBe(false)
    expect(D().rooms.features.filter((f) => f.properties.stair === sid)).toHaveLength(1)

    // Seed 4 lantai: lantai 2 sempit di kanan; tangga hanya di lantai 0 dan 3 -> mergeFloors([0, 1]) memicu fixStairs di lantai antara yang sempit
    seed()
    ydoc.transact(() => {
      ;(maps.buildings as never as Map<string, unknown>).set('b1', {
        id: 'b1',
        name: 'G1',
        center: P(10, 10),
        outline: B1_OUTLINE,
        zoom: 19,
        floors: [
          { level: 0, name: 'L1' },
          { level: 1, name: 'L2' },
          { level: 2, name: 'L3', outline: rectRing(P(12, 0), P(20, 20)) },
          { level: 3, name: 'L4' },
        ],
      })
      const stairRing = rectRing(P(2, 2), P(5, 5))
      const stairGeom = { type: 'Polygon', coordinates: [[...stairRing, stairRing[0]]] }
      ;(maps.rooms as never as Map<string, unknown>).set('st0', {
        type: 'Feature',
        properties: { id: 'st0', building: 'b1', level: 0, kind: 'stair', stair: 's-gap', name: 'Tangga' },
        geometry: stairGeom,
      })
      ;(maps.rooms as never as Map<string, unknown>).set('st3', {
        type: 'Feature',
        properties: { id: 'st3', building: 'b1', level: 3, kind: 'stair', stair: 's-gap', name: 'Tangga' },
        geometry: stairGeom,
      })
    }, 'seed')
    const before = D().buildings.find((b) => b.id === 'b1')!.floors.length
    expect(S().mergeFloors('b1', [0, 1])).toBeNull()
    expect(D().buildings.find((b) => b.id === 'b1')!.floors.length).toBe(before)
  })

  it('recompute device.properties.room pada updateRoom, renameMany, removeItems, setPts tanpa carry, moveToLevel, dan splitRooms', () => {
    const [r1] = S().addRooms('b1', 0, [{ pts: rectRing(P(1, 1), P(9, 9)), name: 'Lab Lama' }])
    const [dev] = S().addDevices('b1', 0, [{ type: 'ap', pt: P(3, 3) }])
    expect(D().devices.features[0].properties.room).toBe('Lab Lama')

    S().updateRoom(r1, { name: 'Lab Baru' })
    expect(D().devices.features[0].properties.room).toBe('Lab Baru')

    S().renameMany([{ id: r1, field: 'name', value: 'Lab Rename' }])
    expect(D().devices.features[0].properties.room).toBe('Lab Rename')

    // Belah di x=5 -> perangkat di (3,3) mengikuti nama potongan yang memuatnya; geser potongan itu menjauh lalu kembalikan lewat moveToLevel
    S().splitRooms([{ id: r1, a: P(5, 0), b: P(5, 10) }])
    const hostName = D().devices.features.find((f) => f.properties.id === dev)!.properties.room
    const hostRoom = D().rooms.features.find((f) => f.properties.name === hostName)!
    const hostId = hostRoom.properties.id
    const hostRing = open(hostRoom.geometry.coordinates[0] as Pt[])
    S().setPts([[hostId, translate(hostRing, 10 / m.x, 0)]])
    expect(D().devices.features.find((f) => f.properties.id === dev)!.properties.room).toBe('')

    S().moveToLevel([{ id: hostId, pt: P(3, 5) }], 0)
    expect(D().devices.features.find((f) => f.properties.id === dev)!.properties.room).toBe(hostName)

    S().removeItems([hostId])
    expect(D().devices.features.find((f) => f.properties.id === dev)!.properties.room).toBe('')
  })

  it('menghapus gedung aktif saat mode edit berpindah ke gedung pertama yang tersisa', () => {
    useMapStore.setState({ buildingId: 'b1', level: 1 })
    useEditor.setState({ editing: true })
    ydoc.transact(() => {
      ;(maps.rooms as never as Map<string, unknown>).clear()
      ;(maps.doors as never as Map<string, unknown>).clear()
      ;(maps.devices as never as Map<string, unknown>).clear()
      ;(maps.buildings as never as Map<string, unknown>).delete('b1')
    }, 'remote')
    expect(useMapStore.getState().buildingId).toBe('b2')
    expect(useMapStore.getState().level).toBe(0)
    useEditor.setState({ editing: false })
  })
})
