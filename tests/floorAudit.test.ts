import { stubGlobal } from './helpers/jestCompat'
import { rectRing, type Pt } from '../src/geo'

// Audit mode edit: operasi lantai/gedung menjaga level 0..n-1 unik, tangga, dan bentuk lantai (Floor.outline)
stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { useDataStore } = require('../src/dataStore')
const { maps, ydoc, provider } = require('../src/collab')
const { shapeSource } = require('../src/dataFloor')
const BIG = rectRing([0, 0], [0.002, 0.002])
const SMALL = rectRing([0, 0], [0.001, 0.001])
const ring = (pts: Pt[]) => [[...pts, pts[0]]]
type Fl = { level: number; name: string; outline?: Pt[] }
const room = (id: string, level: number, pts: Pt[], extra: Record<string, unknown> = {}, bid = 'b1') => ({ type: 'Feature' as const, geometry: { type: 'Polygon' as const, coordinates: ring(pts) }, properties: { id, building: bid, level, kind: 'room' as const, name: id, ...extra } })
const stair = (id: string, level: number, sid = 's1') => room(id, level, rectRing([0.0002, 0.0002], [0.0004, 0.0004]), { kind: 'stair', stair: sid, name: 'Tangga' })
const door = (id: string, rid: string, level: number) => ({ type: 'Feature' as const, geometry: { type: 'LineString' as const, coordinates: [[0.0002, 0.0003], [0.0002, 0.00035]] }, properties: { id, building: 'b1', level, room: rid, width: 0.9 } })
const put = (items: { id: string; v: unknown }[], m: Map<string, unknown>) => { m.clear(); items.forEach((i) => m.set(i.id, i.v)) }
const lv = (n: number): Fl[] => Array.from({ length: n }, (_, i) => ({ level: i, name: `L${i + 1}` }))
function seed(floors: Fl[], rooms: ReturnType<typeof room>[] = [], doors: ReturnType<typeof door>[] = [], extraBuildings: unknown[] = []) {
  ydoc.transact(() => {
    put([{ id: 'b1', v: { id: 'b1', name: 'G', center: [0.001, 0.001], outline: BIG, zoom: 19, floors } }, ...extraBuildings.map((v) => ({ id: (v as { id: string }).id, v }))], maps.buildings as never)
    put(rooms.map((v) => ({ id: v.properties.id, v })), maps.rooms as never)
    put([], maps.devices as never)
    ;(maps.links as never as Map<string, unknown>).clear()
    put(doors.map((v) => ({ id: v.properties.id, v })), maps.doors as never)
  }, 'seed')
}
const S = () => useDataStore.getState()
const D = () => S().data!
const B = (id = 'b1') => D().buildings.find((b) => b.id === id)!
const levels = () => B().floors.map((f) => f.level)
const stairLevels = (sid = 's1') => D().rooms.features.filter((f) => f.properties.stair === sid).map((f) => f.properties.level).sort((a, b) => a - b)
provider.synced = true
provider.disconnect()
seed(lv(1))
beforeAll(async () => { await S().load() })

describe('removeFloor', () => {
  it('lantai terakhir tidak bisa dihapus (floors tidak kosong, isinya tidak hilang)', () => {
    seed(lv(1), [room('r1', 0, rectRing([0.0002, 0.0002], [0.0004, 0.0004]))])
    S().removeFloor('b1', 0)
    expect(levels()).toEqual([0])
    expect(D().rooms.features).toHaveLength(1)
  })
  it('level yang tidak ada: tidak menggeser lantai lain jadi level ganda', () => {
    seed(lv(3), [room('r1', 1, rectRing([0.0002, 0.0002], [0.0004, 0.0004])), room('r2', 2, rectRing([0.0002, 0.0002], [0.0004, 0.0004]))])
    S().removeFloor('b1', -1)
    S().removeFloor('b1', 7)
    expect(levels()).toEqual([0, 1, 2])
    expect(D().rooms.features.map((f) => f.properties.level).sort()).toEqual([1, 2])
  })
  it('level tetap 0..n-1 dan bentuk lantai ikut lantainya; tangga menyambung lantai yang tersisa', () => {
    seed([{ level: 0, name: 'A' }, { level: 1, name: 'B', outline: SMALL }, { level: 2, name: 'C' }], [stair('t0', 0), stair('t1', 1), stair('t2', 2)])
    S().removeFloor('b1', 0)
    expect(levels()).toEqual([0, 1])
    expect(B().floors[0]).toMatchObject({ name: 'B', outline: SMALL })
    expect(stairLevels()).toEqual([0, 1])
  })
})

describe('swapFloors', () => {
  it('bentuk lantai ikut lantainya', () => {
    seed([{ level: 0, name: 'A', outline: SMALL }, { level: 1, name: 'B' }])
    S().swapFloors('b1', 0, 1)
    expect(B().floors.map((f) => [f.name, !!f.outline])).toEqual([['B', false], ['A', true]])
  })
  it('level yang tidak ada ditolak', () => {
    seed(lv(2), [room('r1', 0, rectRing([0.0002, 0.0002], [0.0004, 0.0004]))])
    S().swapFloors('b1', 0, 5)
    expect(D().rooms.features[0].properties.level).toBe(0)
  })
  it('tangga tidak melompati lantai: lantai di antaranya mendapat salinan', () => {
    seed(lv(3), [stair('t0', 0), stair('t1', 1)])
    S().swapFloors('b1', 1, 2) // salinan tangga di lantai 1 pindah ke 2 → celah di 1
    expect(stairLevels()).toEqual([0, 1, 2])
    expect(new Set(D().rooms.features.map((f) => f.properties.id)).size).toBe(3)
  })
})

describe('addFloor', () => {
  it('sisip di tengah tangga: tangga ikut melewati lantai baru, nama bawaan ikut', () => {
    seed(lv(2), [stair('t0', 0), stair('t1', 1)])
    S().addFloor('b1', 'Mezanin', undefined, 1)
    expect(stairLevels()).toEqual([0, 1, 2])
    expect(D().rooms.features.every((f) => f.properties.name === 'Tangga L1 – L2')).toBe(true)
  })
  it('sisip di paling bawah: tangga tidak melompat', () => {
    seed(lv(2), [stair('t0', 0), stair('t1', 1)])
    S().addFloor('b1', 'B', undefined, 0)
    expect(stairLevels()).toEqual([1, 2]) // lantai baru di bawah ujung tangga: tangga tidak diperpanjang
  })
  it('salin lantai berisi tangga di lantai teratas: tangga tersambung, bukan tangga yatim', () => {
    seed(lv(2), [stair('t0', 0), stair('t1', 1)])
    S().addFloor('b1', 'L3', 1)
    expect(stairLevels()).toEqual([0, 1, 2])
    expect(new Set(D().rooms.features.map((f) => f.properties.stair))).toEqual(new Set(['s1']))
  })
  it('salinan ruangan yang tidak muat di bentuk lantai baru dibuang', () => {
    seed([{ level: 0, name: 'A', outline: SMALL }, { level: 1, name: 'B' }], [room('besar', 1, rectRing([0.0012, 0.0012], [0.0018, 0.0018])), room('kecil', 1, rectRing([0.0002, 0.0002], [0.0004, 0.0004]))])
    const l = S().addFloor('b1', 'C', 1, 1, 0) // salin lantai B ke bawahnya, bentuk dari lantai A (kecil)
    expect(l).toBe(1)
    expect(D().rooms.features.filter((f) => f.properties.level === 1).map((f) => f.properties.name)).toEqual(['kecil'])
    expect(B().floors.find((f) => f.level === 1)?.outline).toEqual(SMALL)
  })
  it('samakan bentuk: sumber = lantai tepat di bawah posisi sisip (atas / di bawah aktif / paling bawah)', () => {
    seed([{ level: 0, name: 'A' }, { level: 1, name: 'B', outline: SMALL }, { level: 2, name: 'C' }])
    expect(shapeSource(B(), 1, 'top')).toBe(2)
    expect(shapeSource(B(), 2, 'below')).toBe(1)
    expect(shapeSource(B(), 1, 'below')).toBe(0)
    expect(shapeSource(B(), 0, 'below')).toBe(0)
    seed([{ level: 0, name: 'A' }, { level: 1, name: 'B', outline: SMALL }])
    S().addFloor('b1', 'C', undefined, undefined, shapeSource(B(), 0, 'top')) // atas: ikut bentuk lantai teratas
    expect(B().floors.find((f) => f.level === 2)?.outline).toEqual(SMALL)
    seed([{ level: 0, name: 'A', outline: SMALL }, { level: 1, name: 'B' }])
    S().addFloor('b1', 'Bawah', undefined, 0, shapeSource(B(), 0, 'below')) // paling bawah: ikut lantai di atasnya
    expect(B().floors.map((f) => [f.name, !!f.outline])).toEqual([['Bawah', true], ['A', true], ['B', false]])
    seed([{ level: 0, name: 'A', outline: SMALL }, { level: 1, name: 'B' }])
    S().addFloor('b1', 'Sisip', undefined, 1, shapeSource(B(), 1, 'below')) // di bawah B: ikut A
    expect(B().floors.find((f) => f.name === 'Sisip')?.outline).toEqual(SMALL)
  })
  it('ruangan/perangkat di lantai yang tidak ada ditolak', () => {
    seed(lv(1))
    expect(S().addRooms('b1', 5, [{ pts: rectRing([0.0002, 0.0002], [0.0004, 0.0004]) }])).toEqual([])
    expect(S().addDevices('b1', 5, [{ type: 'ap', pt: [0.0003, 0.0003] }])).toEqual([])
  })
})

describe('mergeFloors', () => {
  it('tangga di dua lantai yang digabung: satu salinan, pintu dipindah', () => {
    seed(lv(2), [stair('t0', 0), stair('t1', 1)], [door('dr1', 't1', 1)])
    S().mergeFloors('b1', [0, 1])
    expect(levels()).toEqual([0])
    expect(stairLevels()).toEqual([0])
    const kept = D().rooms.features[0].properties.id
    expect(D().doors.features.map((f) => f.properties.room)).toEqual([kept])
  })
})

describe('mergeBuildings', () => {
  const other = { id: 'b2', name: 'H', center: [0.003, 0.001], outline: rectRing([0.002, 0], [0.004, 0.002]), zoom: 19, floors: [{ level: 0, name: 'H1', outline: rectRing([0.002, 0], [0.003, 0.001]) }, { level: 1, name: 'H2' }] }
  it('bentuk lantai gedung lain tidak hilang; lantai yang hanya ada di satu gedung tidak melebar', () => {
    seed(lv(1), [room('a', 0, rectRing([0.0002, 0.0002], [0.0004, 0.0004])), room('h', 0, rectRing([0.0022, 0.0002], [0.0028, 0.0008]), {}, 'b2'), room('h2', 1, rectRing([0.0032, 0.0012], [0.0038, 0.0018]), {}, 'b2')], [], [other])
    expect(S().mergeBuildings('b1', ['b2'])).toBe(true)
    expect(levels()).toEqual([0, 1])
    expect(B().floors[0].outline).toBeTruthy() // L1 gedung sendiri + bentuk kecil H1
    expect(B().floors[1].outline).toBeTruthy() // L2 hanya ada di H: jejaknya tetap denah H
    for (const f of B().floors) expect(S().setFloorOutline('b1', f.level, f.outline as Pt[])).toBe(true) // semua isi lantai termuat
  })
})

describe('putar/balik gedung', () => {
  it('Floor.outline ikut diputar bersama denah gedung', async () => {
    seed([{ level: 0, name: 'A', outline: SMALL }])
    const { useEditor } = await import('../src/editorStore')
    const { useMapStore } = await import('../src/store')
    useMapStore.setState({ buildingId: 'b1', level: 0 })
    useEditor.setState({ mode: 'building', editing: true })
    const before = B().floors[0].outline!.map((p) => [...p])
    useEditor.getState().rotate(180)
    const after = B().floors[0].outline!
    const c = B().center as Pt
    after.forEach((p, i) => {
      expect(p[0]).toBeCloseTo(2 * c[0] - before[i][0], 9)
      expect(p[1]).toBeCloseTo(2 * c[1] - before[i][1], 9)
    })
    useEditor.setState({ mode: 'rooms', editing: false })
  })
})
