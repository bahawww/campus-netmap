import { describe, expect, it, vi } from 'vitest'
import { floorShape, rectRing, type Pt } from '../src/geo'

// Bentuk lantai per lantai: lantai bawah boleh lebih kecil dari lantai atas (Floor.outline di dalam denah gedung)
vi.stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { useDataStore } = await import('../src/dataStore')
const { maps, ydoc, provider } = await import('../src/collab')

const BIG = rectRing([0, 0], [0.002, 0.002]) // denah gedung = selubung (lantai 3)
const SMALL = rectRing([0, 0], [0.001, 0.001]) // lantai 1 lebih kecil
const ring = (pts: Pt[]) => [[...pts, pts[0]]]
const put = (items: { id: string; v: unknown }[], m: Map<string, unknown>) => { m.clear(); items.forEach((i) => m.set(i.id, i.v)) }
function seed(floors: unknown[]) {
  ydoc.transact(() => {
    put([{ id: 'b1', v: { id: 'b1', name: 'G', center: [0.001, 0.001], outline: BIG, zoom: 19, floors } }], maps.buildings as never)
    put([], maps.rooms as never); put([], maps.devices as never)
    ;(maps.links as never as Map<string, unknown>).clear()
    ;(maps.doors as never as Map<string, unknown>).clear()
  }, 'seed')
}
const S = () => useDataStore.getState()
const B = () => S().data!.buildings.find((b) => b.id === 'b1')!
provider.synced = true
provider.disconnect()
seed([{ level: 0, name: 'L1' }])
await S().load()

describe('floorShape', () => {
  it('tanpa Floor.outline: ikut denah gedung', () => {
    expect(floorShape({ outline: BIG, floors: [{ level: 0 }] }, 0).outline).toBe(BIG)
  })
  it('dengan Floor.outline: bentuk lantai sendiri, lubang gedung tetap', () => {
    const holes = [rectRing([0.0001, 0.0001], [0.0002, 0.0002])]
    const s = floorShape({ outline: BIG, holes, floors: [{ level: 0, outline: SMALL }] }, 0)
    expect(s.outline).toBe(SMALL)
    expect(s.holes).toBe(holes)
  })
})

describe('setFloorOutline', () => {
  it('lantai 1 lebih kecil dari gedung: diterima; ruangan di luar bentuk lantai ditolak', () => {
    seed([{ level: 0, name: 'L1' }, { level: 1, name: 'L2' }])
    expect(S().setFloorOutline('b1', 0, SMALL)).toBe(true)
    expect(B().floors[0].outline).toEqual(SMALL)
    expect(S().addRooms('b1', 0, [{ pts: rectRing([0.0012, 0.0012], [0.0015, 0.0015]) }])).toEqual([]) // di luar lantai 1
    expect(S().addRooms('b1', 1, [{ pts: rectRing([0.0012, 0.0012], [0.0015, 0.0015]) }])).toHaveLength(1) // lantai 2 ikut gedung
  })
  it('bentuk di luar denah gedung ditolak', () => {
    seed([{ level: 0, name: 'L1' }])
    expect(S().setFloorOutline('b1', 0, rectRing([0, 0], [0.003, 0.003]))).toBe(false)
  })
  it('bentuk yang tidak memuat ruangan lantai itu ditolak; null = ikut gedung lagi', () => {
    seed([{ level: 0, name: 'L1' }])
    S().addRooms('b1', 0, [{ pts: rectRing([0.0012, 0.0012], [0.0015, 0.0015]) }])
    expect(S().setFloorOutline('b1', 0, SMALL)).toBe(false)
    expect(S().setFloorOutline('b1', 0, null)).toBe(true)
    expect(B().floors[0].outline).toBeUndefined()
  })
  it('denah gedung tidak boleh mengecil sampai memotong bentuk lantai', () => {
    seed([{ level: 0, name: 'L1', outline: SMALL }])
    expect(S().setOutline('b1', rectRing([0, 0], [0.0008, 0.0008]))).toBe(false)
    expect(S().setOutline('b1', rectRing([0, 0], [0.0015, 0.0015]))).toBe(true)
  })
})

describe('addFloor shapeFrom', () => {
  it('lantai baru menyalin bentuk lantai di bawahnya (posisi & ukuran sama)', () => {
    seed([{ level: 0, name: 'L1', outline: SMALL }])
    const lv = S().addFloor('b1', 'L2', undefined, undefined, 0)
    expect(lv).toBe(1)
    expect(B().floors.find((f) => f.level === 1)?.outline).toEqual(SMALL)
  })
  it('tanpa shapeFrom: lantai baru ikut denah gedung', () => {
    seed([{ level: 0, name: 'L1', outline: SMALL }])
    S().addFloor('b1', 'L2')
    expect(B().floors.find((f) => f.level === 1)?.outline).toBeUndefined()
  })
  it('sisip di bawah: bentuk sumber dibaca sebelum level bergeser', () => {
    seed([{ level: 0, name: 'L1', outline: SMALL }])
    S().addFloor('b1', 'B', undefined, 0, 0)
    expect(B().floors.map((f) => [f.level, f.name, !!f.outline])).toEqual([[0, 'B', true], [1, 'L1', true]])
  })
})

describe('mergeFloors bentuk', () => {
  it('semua berbentuk sendiri → gabungan; salah satu ikut gedung → ikut gedung', () => {
    seed([{ level: 0, name: 'L1', outline: SMALL }, { level: 1, name: 'L2', outline: rectRing([0.001, 0], [0.002, 0.001]) }])
    S().mergeFloors('b1', [0, 1])
    expect(B().floors).toHaveLength(1)
    expect(B().floors[0].outline?.length).toBeGreaterThanOrEqual(4)
    seed([{ level: 0, name: 'L1', outline: SMALL }, { level: 1, name: 'L2' }])
    S().mergeFloors('b1', [0, 1])
    expect(B().floors[0].outline).toBeUndefined()
  })
})

describe('review v4', () => {
  it('bentuk lantai dasi kupu-kupu ditolak', () => {
    seed([{ level: 0, name: 'L1' }])
    expect(S().setFloorOutline('b1', 0, [[0, 0], [0.001, 0.001], [0.001, 0], [0, 0.001]])).toBe(false)
  })
})
