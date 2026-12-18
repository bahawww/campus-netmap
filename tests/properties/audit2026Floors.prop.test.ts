import { stubGlobal } from '../helpers/jestCompat'
import fc from 'fast-check'
import { mPerDeg, rectRing, type Pt } from '../../src/geo'
import { KINDS, SERVER } from '../../server/kinds'
import { attachValidator, checkEntity, type Who } from '../../server/validate'

// Audit 2026-12 (docs/audit-2026-12.md): operasi lantai di editor (src/dataStore.ts) harus selalu lolos validator server.
// Validator server dipasang pada Y.Doc klien; edit lokal (origin LOCAL) diperlakukan sebagai koneksi editor.
// Bila server menolak satu entitas, server me-revert per entitas dan peta editor lain bisa tidak konsisten.
stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { useDataStore } = require('../../src/dataStore')
const { LOCAL, logArr, maps, provider, undoManager, ydoc } = require('../../src/collab')
const editor: Who = { name: 'Ed', role: 'editor', username: 'ed' }
attachValidator(ydoc as never, (o) => (o === LOCAL ? editor : o === SERVER || o === 'seed' ? null : editor), () => undefined)

const m = mPerDeg(-7.05)
const P = (x: number, y: number): Pt => [110.43 + x / m.x, -7.05 + y / m.y]
const ring = (pts: Pt[]) => [[...pts, pts[0]]]
const room = (id: string, level: number, x: number) => ({ type: 'Feature', geometry: { type: 'Polygon', coordinates: ring(rectRing(P(x, 2), P(x + 4, 6))) }, properties: { id, building: 'b1', level, kind: 'room', name: id } })
const stair = (id: string, level: number) => ({ type: 'Feature', geometry: { type: 'Polygon', coordinates: ring(rectRing(P(20, 20), P(24, 26))) }, properties: { id, building: 'b1', level, kind: 'stair', stair: 's1', name: 'Tangga' } })
const dev = (id: string, level: number, x: number) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: P(x, 10) }, properties: { id, building: 'b1', level, type: 'ap', name: id, ip: `10.0.${level}.${x}`, status: 'up', room: '' } })
const door = (id: string, rid: string, level: number, x: number) => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: [P(x, 4), P(x, 5)] }, properties: { id, building: 'b1', level, room: rid, width: 0.9 } })
const pin = (id: string, level: number) => ({ id, building: 'b1', level, pt: P(8, 8), title: 'Isu', note: '', status: 'open', author: 'Ed', createdAt: 1 })

function seed(n: number) {
  ydoc.transact(() => {
    for (const k of KINDS) for (const key of [...ydoc.getMap(k).keys()]) ydoc.getMap(k).delete(key)
    logArr.delete(0, logArr.length)
    maps.buildings.set('b1', { id: 'b1', name: 'G', center: P(15, 15), outline: rectRing(P(0, 0), P(30, 30)), zoom: 19, floors: Array.from({ length: n }, (_, i) => ({ level: i, name: `L${i + 1}` })) })
    for (let l = 0; l < n; l++) {
      maps.rooms.set(`r${l}`, room(`r${l}`, l, 2))
      maps.rooms.set(`t${l}`, stair(`t${l}`, l))
      maps.doors.set(`o${l}`, door(`o${l}`, `r${l}`, l, 2))
      maps.devices.set(`d${l}`, dev(`d${l}`, l, 10 + l))
      maps.pins.set(`p${l}`, pin(`p${l}`, l))
      if (l) maps.links.set(`l${l}`, { id: `l${l}`, a: `d${l - 1}`, b: `d${l}`, kind: 'utp' })
    }
  }, 'seed')
  undoManager.clear()
}

provider.synced = true
provider.disconnect()
seed(1)
beforeAll(async () => { await useDataStore.getState().load() })
const S = () => useDataStore.getState()
const tick = () => new Promise((r) => setTimeout(r, 0))
const floorCount = () => S().data!.buildings.find((b) => b.id === 'b1')!.floors.length

type Op = { name: string; run: (n: number) => void }
const op = fc.oneof(
  fc.tuple(fc.nat(9), fc.option(fc.nat(9), { nil: undefined })).map(([at, copy]): Op => ({ name: `addFloor(at ${at}, salin ${copy})`, run: (n) => { if (n < 6) S().addFloor('b1', 'Baru', copy === undefined ? undefined : copy % n, at % (n + 1)) } })),
  fc.nat(9).map((i): Op => ({ name: `removeFloor(${i})`, run: (n) => S().removeFloor('b1', i % n) })),
  fc.tuple(fc.nat(9), fc.nat(9)).map(([a, b]): Op => ({ name: `swapFloors(${a}, ${b})`, run: (n) => S().swapFloors('b1', a % n, b % n) })),
  fc.tuple(fc.nat(9), fc.nat(9)).map(([a, b]): Op => ({ name: `mergeFloors(${a}, ${b})`, run: (n) => { if (a % n !== b % n) S().mergeFloors('b1', [a % n, b % n]) } })),
  fc.tuple(fc.nat(9), fc.string({ maxLength: 30 })).map(([i, name]): Op => ({ name: `renameFloor(${i})`, run: (n) => S().renameFloor('b1', i % n, name || 'L') })),
)

describe('properti audit 2026-12: operasi lantai lolos validator server', () => {
  it('validator benar-benar terpasang: ruangan dipindah ke lantai yang tidak ada dikembalikan', async () => {
    seed(2)
    await tick()
    ydoc.transact(() => maps.rooms.set('r0', { ...room('r0', 0, 2), properties: { ...room('r0', 0, 2).properties, level: 7 } }), LOCAL)
    await tick()
    expect((maps.rooms.get('r0') as { properties: { level: number } }).properties.level).toBe(0)
    expect(logArr.toArray().some((e) => e.u === 'server' && e.x.startsWith('menolak'))).toBe(true)
  })

  it('barisan operasi lantai acak: server tidak pernah menolak, semua entitas valid, level 0..n-1', async () => {
    await fc.assert(fc.asyncProperty(fc.integer({ min: 1, max: 4 }), fc.array(op, { minLength: 1, maxLength: 8 }), async (n0, ops) => {
      seed(n0)
      await tick()
      for (const o of ops) {
        o.run(floorCount())
        await tick()
        const rejected = logArr.toArray().filter((e) => e.u === 'server' && e.x.startsWith('menolak'))
        expect(rejected.map((e) => `${o.name}: ${e.x}`)).toEqual([])
        for (const k of KINDS) ydoc.getMap(k).forEach((v, key) => expect([k, key, checkEntity(ydoc as never, k, key, v)]).toEqual([k, key, null]))
        const b = ydoc.getMap<{ floors: { level: number }[] }>('buildings').get('b1')!
        expect(b.floors.map((f) => f.level).sort((x, y) => x - y)).toEqual(b.floors.map((_, i) => i))
      }
    }), { numRuns: 60 })
  })
})
