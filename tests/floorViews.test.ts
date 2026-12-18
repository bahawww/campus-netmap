import { stubGlobal } from './helpers/jestCompat'
import { rectRing } from '../src/geo'

// Audit S7: preset tampilan (views[].level) harus ikut bergeser saat lantai ditambah, ditukar, dihapus, atau digabung
stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { useDataStore } = require('../src/dataStore')
const { maps, ydoc, provider } = require('../src/collab')
const BIG = rectRing([0, 0], [0.002, 0.002])
const view = (id: string, level: number, bid = 'b1') => ({ id, name: id, bid, level, is3d: false, mode: 'terurai', explode: 1, showCoverage: false, showLinks: false, traceSel: null, center: [0.001, 0.001], zoom: 19, pitch: 0, bearing: 0, colorMode: 'status', section: { on: false } })
function seed(n: number, views: ReturnType<typeof view>[]) {
  ydoc.transact(() => {
    for (const k of ['buildings', 'rooms', 'devices', 'links', 'doors', 'pins', 'views'] as const) (maps[k] as never as Map<string, unknown>).clear()
    const floors = Array.from({ length: n }, (_, i) => ({ level: i, name: `L${i + 1}` }))
    maps.buildings.set('b1', { id: 'b1', name: 'G', center: [0.001, 0.001], outline: BIG, zoom: 19, floors } as never)
    maps.buildings.set('b2', { id: 'b2', name: 'H', center: [0.01, 0.01], outline: rectRing([0.01, 0.01], [0.012, 0.012]), zoom: 19, floors } as never)
    for (const v of views) maps.views.set(v.id, v as never)
  }, 'seed')
}
const S = () => useDataStore.getState()
const lv = () => Object.fromEntries((S().data!.views ?? []).map((v) => [v.id, v.level]))
provider.synced = true
provider.disconnect()
seed(1, [])
beforeAll(async () => { await S().load() })

describe('preset tampilan ikut operasi lantai (S7)', () => {
  it('removeFloor: preset di atasnya turun satu, preset di lantai yang dihapus pindah ke lantai di bawahnya, gedung lain tidak berubah', () => {
    seed(3, [view('v0', 0), view('v1', 1), view('v2', 2), view('w2', 2, 'b2')])
    S().removeFloor('b1', 1)
    expect(lv()).toEqual({ v0: 0, v1: 0, v2: 1, w2: 2 })
  })
  it('removeFloor lantai 0: preset di lantai 0 tetap di lantai 0 (lantai baru paling bawah)', () => {
    seed(3, [view('v0', 0), view('v2', 2)])
    S().removeFloor('b1', 0)
    expect(lv()).toEqual({ v0: 0, v2: 1 })
  })
  it('addFloor sisipan: preset di level itu dan di atasnya naik satu', () => {
    seed(3, [view('v0', 0), view('v1', 1), view('v2', 2)])
    S().addFloor('b1', 'Mezanin', undefined, 1)
    expect(lv()).toEqual({ v0: 0, v1: 2, v2: 3 })
  })
  it('swapFloors: preset ikut lantainya', () => {
    seed(3, [view('v0', 0), view('v2', 2)])
    S().swapFloors('b1', 0, 2)
    expect(lv()).toEqual({ v0: 2, v2: 0 })
  })
  it('mergeFloors: preset di lantai yang digabung pindah ke lantai hasil, yang di atas turun', () => {
    seed(4, [view('v1', 1), view('v2', 2), view('v3', 3)])
    S().mergeFloors('b1', [1, 2])
    expect(lv()).toEqual({ v1: 1, v2: 1, v3: 2 })
  })
  it('setelah semua operasi, tidak ada preset yang menunjuk lantai yang tidak ada', () => {
    seed(3, [view('v0', 0), view('v1', 1), view('v2', 2)])
    S().removeFloor('b1', 2)
    S().removeFloor('b1', 1)
    const n = S().data!.buildings.find((b) => b.id === 'b1')!.floors.length
    expect(Object.values(lv()).every((l) => l < n)).toBe(true)
  })
})
