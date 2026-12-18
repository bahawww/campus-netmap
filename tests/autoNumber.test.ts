import { stubGlobal } from './helpers/jestCompat'
import { duplicates, formatPattern, planNumbering, readingOrder } from '../src/autoNumber'
import { rectRing, type Pt } from '../src/geo'

// collab.ts membuka WebSocket saat diimpor: beri location palsu ke port mati (store tetap jalan lokal di Y.Doc)
stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { useDataStore } = require('../src/dataStore')
const { maps, ydoc, provider, undoManager } = require('../src/collab')
const M = 1 / 110574 // satu meter dalam derajat lintang
const ctx = { level: 2, floor: 'Lantai 3', building: 'Gedung A' }

describe('readingOrder', () => {
  it('dua baris, jitter 1 m tetap satu baris, urut kiri ke kanan', () => {
    const items: { id: string; c: Pt }[] = [
      { id: 'r2b', c: [0.002, 0.0005] },
      { id: 'r1b', c: [0.001, 0.001 - M] }, // 1 m di bawah r1a: masih baris yang sama
      { id: 'r1a', c: [0.002, 0.001] },
      { id: 'r2a', c: [0.001, 0.0005 + M] }, // 1 m di atas r2b
    ]
    expect(readingOrder(items)).toEqual(['r1b', 'r1a', 'r2a', 'r2b'])
  })

  it('selisih 5 m dipisah jadi baris lain', () => {
    const items = [
      { id: 'lower', c: [0.001, 0.001 - 5 * M] as Pt },
      { id: 'upper', c: [0.002, 0.001] as Pt },
    ]
    expect(readingOrder(items)).toEqual(['upper', 'lower'])
  })
})

describe('formatPattern', () => {
  it('semua token', () => {
    expect(formatPattern('{n}', 7, ctx)).toBe('7')
    expect(formatPattern('{nn}', 7, ctx)).toBe('07')
    expect(formatPattern('{nnn}', 7, ctx)).toBe('007')
    expect(formatPattern('{nn}', 123, ctx)).toBe('123')
    expect(formatPattern('{l}', 0, ctx)).toBe('3')
    expect(formatPattern('{lantai}', 0, ctx)).toBe('Lantai 3')
    expect(formatPattern('{gedung}.{l}{nn}', 5, ctx)).toBe('Gedung A.305')
  })

  it('token tak dikenal tetap literal', () => {
    expect(formatPattern('{x} {n} {}', 4, ctx)).toBe('{x} 4 {}')
  })
})

describe('planNumbering', () => {
  it('mulai dan langkah', () => {
    expect(planNumbering(['a', 'b', 'c'], { pattern: 'Ruang {n}', start: 5, step: 2, ctx })).toEqual([
      { id: 'a', next: 'Ruang 5' },
      { id: 'b', next: 'Ruang 7' },
      { id: 'c', next: 'Ruang 9' },
    ])
  })
})

describe('duplicates', () => {
  it('bentrok dengan nilai lantai dan sesama rencana', () => {
    const plan = [{ id: 'a', next: 'A' }, { id: 'b', next: 'A' }, { id: 'c', next: 'B' }, { id: 'd', next: 'C' }]
    expect(duplicates(plan, ['B', 'X'])).toEqual(new Set(['A', 'B']))
  })

  it('tanpa bentrok: kosong', () => {
    expect(duplicates(planNumbering(['a', 'b'], { pattern: 'R{n}', start: 1, step: 1, ctx }), ['X'])).toEqual(new Set())
  })
})

// Undo: satu renameMany = satu langkah undo
const OUT = rectRing([0, 0], [0.002, 0.002])
const ring = (pts: Pt[]) => [[...pts, pts[0]]]
const room = (id: string, extra: Record<string, unknown>) => ({ id, v: { type: 'Feature', geometry: { type: 'Polygon', coordinates: ring(rectRing([0.0001, 0.0001], [0.0003, 0.0003])) }, properties: { id, building: 'b1', level: 0, kind: 'room', name: 'Lab', ...extra } } })
const dev = (id: string) => ({ id, v: { type: 'Feature', geometry: { type: 'Point', coordinates: [0.0018, 0.0018] }, properties: { id, building: 'b1', level: 0, type: 'ap', name: id, ip: '10.0.0.1', status: 'up', room: '' } } })
const put = (items: { id: string; v: unknown }[], m: Map<string, unknown>) => { m.clear(); items.forEach((i) => m.set(i.id, i.v)) }
function seed() {
  ydoc.transact(() => {
    put([{ id: 'b1', v: { id: 'b1', name: 'G', center: [0.001, 0.001], outline: OUT, holes: [], zoom: 19, floors: [{ level: 0, name: 'L1' }] } }], maps.buildings as never)
    put([room('r1', { locked: true, code: 'B.101' }), room('r2', { code: 'B.102' })], maps.rooms as never)
    put([dev('d1')], maps.devices as never)
    ;(maps.links as never as Map<string, unknown>).clear()
    ;(maps.doors as never as Map<string, unknown>).clear()
  }, 'seed')
}
const D = () => useDataStore.getState().data!

describe('renameMany', () => {
  beforeAll(async () => {
    provider.synced = true
    provider.disconnect()
    seed()
    await useDataStore.getState().load()
  })

  it('satu aksi, satu undo mengembalikan semua nama dan kode; ruangan terkunci dilewati', () => {
    seed()
    undoManager.clear()
    const before = JSON.stringify([D().rooms.features, D().devices.features])
    useDataStore.getState().renameMany([
      { id: 'r1', field: 'code', value: 'X.1' },
      { id: 'r2', field: 'code', value: 'B.201' },
      { id: 'r2', field: 'name', value: 'Ruang 2' },
      { id: 'd1', field: 'name', value: 'AP-1-01' },
    ])
    expect(D().rooms.features.find((f) => f.properties.id === 'r1')!.properties.code).toBe('B.101')
    expect(D().rooms.features.find((f) => f.properties.id === 'r2')!.properties).toMatchObject({ code: 'B.201', name: 'Ruang 2' })
    expect(D().devices.features[0].properties.name).toBe('AP-1-01')
    expect(undoManager.undoStack.length).toBe(1)
    undoManager.undo()
    expect(JSON.stringify([D().rooms.features, D().devices.features])).toBe(before)
  })
})
