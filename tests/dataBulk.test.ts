import { stubGlobal } from './helpers/jestCompat'
import * as Y from 'yjs'
import { mPerDeg, rectRing, type Pt } from '../src/geo'

// collab.ts membuka WebSocket saat diimpor: arahkan ke port mati (store tetap jalan lokal di Y.Doc)
stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { useDataStore } = require('../src/dataStore')
const { maps, provider, undoManager, ydoc, LOCAL, SEED } = require('../src/collab')
const m = mPerDeg(-7.05)
const P = (x: number, y: number): Pt => [110.43 + x / m.x, -7.05 + y / m.y]
const ring = (pts: Pt[]) => [[...pts, pts[0]]]
const room = (id: string, level: number, a: Pt, b: Pt, extra: object = {}) => ({ type: 'Feature', geometry: { type: 'Polygon', coordinates: ring(rectRing(a, b)) }, properties: { id, building: 'b1', level, kind: 'room', name: id.toUpperCase(), ...extra } })
const dev = (id: string, level: number, pt: Pt, extra: object = {}) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: pt }, properties: { id, building: 'b1', level, type: 'ap', name: id, ip: `10.0.${level + 1}.${id.length}`, status: 'up', room: '', ...extra } })
const door = (id: string, roomId: string, a: Pt, b: Pt) => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: [a, b] }, properties: { id, building: 'b1', level: 0, room: roomId, width: 0.9 } })

// Gedung 30×30 m; lantai 2 punya bentuk sendiri 0..15 m (separuh kiri) untuk uji muat
function seed() {
  ydoc.transact(() => {
    for (const k of Object.keys(maps) as (keyof typeof maps)[]) for (const key of [...maps[k].keys()]) maps[k].delete(key)
    maps.buildings.set('b1', { id: 'b1', name: 'G', center: P(15, 15), outline: rectRing(P(0, 0), P(30, 30)), zoom: 19, floors: [{ level: 0, name: 'L1' }, { level: 1, name: 'L2', outline: rectRing(P(0, 0), P(15, 30)) }] })
    maps.buildings.set('b2', { id: 'b2', name: 'H', center: P(65, 15), outline: rectRing(P(50, 0), P(80, 30)), zoom: 19, floors: [{ level: 0, name: 'L1' }, { level: 1, name: 'L2' }] })
    for (const r of [room('r1', 0, P(2, 2), P(8, 8)), room('rbig', 0, P(10, 2), P(25, 8)), room('rlock', 0, P(2, 10), P(6, 14), { locked: true }), room('rup', 1, P(2, 20), P(10, 28), { name: 'ATAS' })]) maps.rooms.set(r.properties.id, r)
    for (const d of [dev('d1', 0, P(4, 4)), dev('d2', 0, P(20, 4)), dev('d3', 0, P(4, 24)), { ...dev('x1', 0, P(60, 4)), properties: { ...dev('x1', 0, P(60, 4)).properties, building: 'b2' } }]) maps.devices.set(d.properties.id, d)
    maps.links.set('l1', { id: 'l1', a: 'd1', b: 'd2', kind: 'utp' })
    maps.doors.set('o1', door('o1', 'r1', P(2, 4), P(2, 5)))
  }, SEED)
  undoManager.clear()
}

beforeAll(async () => {
  provider.synced = true
  provider.disconnect()
  seed()
  await useDataStore.getState().load()
})

const S = () => useDataStore.getState()
const D = () => S().data!
const devOf = (id: string) => D().devices.features.find((f) => f.properties.id === id)!
const roomOf = (id: string) => D().rooms.features.find((f) => f.properties.id === id)!
const snap = () => JSON.stringify([D().rooms, D().devices, D().doors, D().links])

describe('moveToLevel', () => {
  it('pindah perangkat + ruangan (pintu ikut) dalam satu undo; kabel utuh; room dihitung ulang', () => {
    seed()
    const before = snap()
    const r = S().moveToLevel([{ id: 'r1' }, { id: 'd1' }, { id: 'd3' }], 1)
    expect(r).toEqual({ moved: ['r1', 'd1', 'd3'], skipped: [] })
    expect(roomOf('r1').properties.level).toBe(1)
    expect(D().doors.features[0].properties.level).toBe(1)
    expect(devOf('d1').properties).toMatchObject({ level: 1, room: 'R1' })
    expect(devOf('d3').properties).toMatchObject({ level: 1, room: 'ATAS' })
    expect(D().links).toEqual([{ id: 'l1', a: 'd1', b: 'd2', kind: 'utp' }])
    expect(undoManager.undoStack.length).toBe(1)
    undoManager.undo()
    expect(snap()).toBe(before)
  })
  it('pt baru: perangkat ke titik itu, ruangan digeser (pusat ke pt) beserta pintunya', () => {
    seed()
    const r = S().moveToLevel([{ id: 'r1', pt: P(6, 16) }, { id: 'd2', pt: P(5, 5) }], 1)
    expect(r.moved).toEqual(['r1', 'd2'])
    const c = roomOf('r1').geometry.coordinates[0] as Pt[]
    expect(c[0][0]).toBeCloseTo(P(3, 13)[0], 9)
    expect(c[0][1]).toBeCloseTo(P(3, 13)[1], 9)
    const o = D().doors.features[0].geometry.coordinates as Pt[]
    expect(o[0][1]).toBeCloseTo(P(2, 15)[1], 9)
    expect(devOf('d2').geometry.coordinates).toEqual(P(5, 5))
  })
  it('lewati terkunci, tangga, tidak muat bentuk lantai, gedung lain, id tak dikenal', () => {
    seed()
    const sid = S().addStair('b1', 0, 1, { pts: rectRing(P(2, 16), P(4, 20)) })!
    expect(sid).toBeTruthy()
    undoManager.clear()
    const r = S().moveToLevel([{ id: 'd1' }, { id: 'rlock' }, { id: sid }, { id: 'rbig' }, { id: 'd2' }, { id: 'x1' }, { id: 'nope' }, { id: 'l1' }], 1)
    expect(r.moved).toEqual(['d1'])
    expect(r.skipped).toEqual(['rlock', sid, 'rbig', 'd2', 'x1', 'nope', 'l1'])
    expect(roomOf('rlock').properties.level).toBe(0)
    expect(devOf('d2').properties.level).toBe(0)
  })
  it('lantai tujuan tidak ada / tak ada yang muat: tanpa transaksi', () => {
    seed()
    const before = snap()
    expect(S().moveToLevel([{ id: 'd1' }], 7)).toEqual({ moved: [], skipped: ['d1'] })
    expect(S().moveToLevel([{ id: 'd2' }], 1)).toEqual({ moved: [], skipped: ['d2'] })
    expect(S().moveToLevel([{ id: 'd1' }, { id: 'r1' }], 0)).toEqual({ moved: ['d1', 'r1'], skipped: [] }) // sudah di lantai itu
    expect(undoManager.undoStack.length).toBe(0)
    expect(snap()).toBe(before)
  })
  it('migrateDoc tidak memicu transaksi susulan (ada tangga di lantai asal)', async () => {
    seed()
    expect(S().addStair('b1', 0, 1, { pts: rectRing(P(2, 16), P(4, 20)) })).toBeTruthy()
    await new Promise((r) => setTimeout(r, 0))
    const seen: unknown[] = []
    const on = (tr: Y.Transaction) => { seen.push(tr.origin) }
    ydoc.on('afterTransaction', on)
    try {
      S().moveToLevel([{ id: 'r1' }, { id: 'd1' }], 1)
      await new Promise((r) => setTimeout(r, 0))
    } finally { ydoc.off('afterTransaction', on) }
    expect(seen).toEqual([LOCAL])
  })
  it('dua klien: edit bersamaan perangkat lain tetap ada; undo hanya membatalkan pindah lantai', () => {
    seed()
    const B = new Y.Doc()
    Y.applyUpdate(B, Y.encodeStateAsUpdate(ydoc))
    const toB = (u: Uint8Array, o: unknown) => { if (o !== 'B') Y.applyUpdate(B, u, 'A') }
    const toA = (u: Uint8Array, o: unknown) => { if (o !== 'A') Y.applyUpdate(ydoc, u, 'B') }
    ydoc.on('update', toB); B.on('update', toA)
    try {
      S().moveToLevel([{ id: 'd1' }], 1)
      B.transact(() => { const mm = B.getMap('devices'); const v = mm.get('d2') as ReturnType<typeof dev>; mm.set('d2', { ...v, properties: { ...v.properties, name: 'dari-B' } }) }, 'B')
      expect(devOf('d2').properties.name).toBe('dari-B')
      expect((B.getMap('devices').get('d1') as ReturnType<typeof dev>).properties.level).toBe(1)
      undoManager.undo()
      expect(devOf('d1').properties.level).toBe(0)
      expect(devOf('d2').properties.name).toBe('dari-B')
    } finally { ydoc.off('update', toB); B.off('update', toA) }
  })
})

describe('updateDevices', () => {
  it('banyak perangkat, satu undo; id/building/level diabaikan; tanpa perubahan = tanpa transaksi', () => {
    seed()
    S().updateDevices([['d1', { model: 'X', channel: 36 }], ['d2', { model: 'X' }], ['d1', { band: '5' }], ['d3', { id: 'zz', level: 1, building: 'b2' } as never]])
    expect(devOf('d1').properties).toMatchObject({ model: 'X', channel: 36, band: '5' })
    expect(devOf('d2').properties.model).toBe('X')
    expect(devOf('d3').properties).toMatchObject({ id: 'd3', level: 0, building: 'b1' })
    expect(undoManager.undoStack.length).toBe(1)
    S().updateDevices([['d1', { model: 'X' }], ['nope', { model: 'Y' }]])
    expect(undoManager.undoStack.length).toBe(1)
    undoManager.undo()
    expect(devOf('d1').properties.model).toBeUndefined()
  })
})

describe('addLinks', () => {
  it('satu undo; lewati a===b, ujung hilang, pasangan ganda; id urut masukan', () => {
    seed()
    const ids = S().addLinks([
      { a: 'd1', b: 'd3', kind: 'utp', portA: '1', via: [P(4, 10)] },
      { a: 'd1', b: 'd1', kind: 'utp' },
      { a: 'd1', b: 'gone', kind: 'utp' },
      { a: 'd2', b: 'd1', kind: 'fiber' }, // sudah ada l1
      { a: 'd3', b: 'd1', kind: 'utp' }, // ganda dalam batch
      { a: 'd2', b: 'd3', kind: 'fiber', portB: '24' },
    ])
    expect(ids).toHaveLength(2)
    expect(D().links.find((l) => l.id === ids[0])).toEqual({ id: ids[0], a: 'd1', b: 'd3', kind: 'utp', portA: '1', via: [P(4, 10)] })
    expect(D().links.find((l) => l.id === ids[1])).toEqual({ id: ids[1], a: 'd2', b: 'd3', kind: 'fiber', portB: '24' })
    expect(undoManager.undoStack.length).toBe(1)
    expect(S().addLinks([{ a: 'd1', b: 'd1', kind: 'utp' }])).toEqual([])
    expect(undoManager.undoStack.length).toBe(1)
  })
})
