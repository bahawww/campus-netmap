import { stubGlobal } from '../helpers/jestCompat'
import fc from 'fast-check'
import { fitsBuilding, floorShape, inBuilding, mPerDeg, open, rectRing, type Pt } from '../../src/geo'

stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { useDataStore } = require('../../src/dataStore')
const { maps, provider, undoManager, ydoc, SEED } = require('../../src/collab')
const m = mPerDeg(-7.05)
const P = (x: number, y: number): Pt => [110.43 + x / m.x, -7.05 + y / m.y]
const ring = (pts: Pt[]) => [[...pts, pts[0]]]

// Gedung 40×40 m, 3 lantai; lantai 2 hanya separuh kiri (uji muat). Ruangan & perangkat acak di lantai 0.
interface Spec { rooms: { x: number; y: number; w: number; h: number; locked: boolean; stair: boolean }[]; devs: { x: number; y: number }[] }
function seed(s: Spec) {
  ydoc.transact(() => {
    for (const k of Object.keys(maps) as (keyof typeof maps)[]) for (const key of [...maps[k].keys()]) maps[k].delete(key)
    maps.buildings.set('b1', { id: 'b1', name: 'G', center: P(20, 20), outline: rectRing(P(0, 0), P(40, 40)), zoom: 19, floors: [{ level: 0, name: 'L1' }, { level: 1, name: 'L2', outline: rectRing(P(0, 0), P(20, 40)) }, { level: 2, name: 'L3' }] })
    s.rooms.forEach((r, i) => {
      const id = `r${i}`, pts = rectRing(P(r.x, r.y), P(r.x + r.w, r.y + r.h))
      maps.rooms.set(id, { type: 'Feature', geometry: { type: 'Polygon', coordinates: ring(pts) }, properties: { id, building: 'b1', level: 0, kind: r.stair ? 'stair' : 'room', name: `R${i}`, ...(r.stair ? { stair: `s${i}` } : {}), ...(r.locked ? { locked: true } : {}) } })
      maps.doors.set(`o${i}`, { type: 'Feature', geometry: { type: 'LineString', coordinates: [pts[0], pts[1]] }, properties: { id: `o${i}`, building: 'b1', level: 0, room: id, width: 0.9 } })
    })
    s.devs.forEach((p, i) => maps.devices.set(`d${i}`, { type: 'Feature', geometry: { type: 'Point', coordinates: P(p.x, p.y) }, properties: { id: `d${i}`, building: 'b1', level: 0, type: 'ap', name: `d${i}`, ip: `10.0.1.${10 + i}`, status: 'up', room: '' } }))
    for (let i = 1; i < s.devs.length; i++) maps.links.set(`l${i}`, { id: `l${i}`, a: `d${i - 1}`, b: `d${i}`, kind: 'utp' })
  }, SEED)
  undoManager.clear()
}

provider.synced = true
provider.disconnect()
seed({ rooms: [], devs: [] })
beforeAll(async () => { await useDataStore.getState().load() })
const S = () => useDataStore.getState()
const D = () => S().data!

const arbSpec: fc.Arbitrary<Spec> = fc.record({
  rooms: fc.array(fc.record({ x: fc.double({ min: 1, max: 30, noNaN: true }), y: fc.double({ min: 1, max: 30, noNaN: true }), w: fc.double({ min: 1, max: 9, noNaN: true }), h: fc.double({ min: 1, max: 9, noNaN: true }), locked: fc.boolean(), stair: fc.boolean() }), { maxLength: 4 }),
  devs: fc.array(fc.record({ x: fc.double({ min: 0.5, max: 39.5, noNaN: true }), y: fc.double({ min: 0.5, max: 39.5, noNaN: true }) }), { maxLength: 5 }),
})

describe('moveToLevel (properti)', () => {
  it('muat bentuk lantai, kabel utuh, pintu ikut, satu undo yang memulihkan semua', () => {
    fc.assert(fc.property(arbSpec, fc.integer({ min: 0, max: 3 }), fc.array(fc.nat({ max: 20 }), { maxLength: 8 }), (spec, level, picks) => {
      seed(spec)
      const pool = [...spec.rooms.map((_, i) => `r${i}`), ...spec.devs.map((_, i) => `d${i}`), 'nope']
      const ids = [...new Set(picks.map((k) => pool[k % pool.length]))]
      const before = JSON.stringify([D().rooms, D().devices, D().doors, D().links])
      const links = JSON.stringify(D().links)
      const r = S().moveToLevel(ids.map((id) => ({ id })), level)
      // setiap item masuk tepat satu daftar, urutan masukan terjaga
      expect([...r.moved, ...r.skipped].sort()).toEqual([...ids].sort())
      expect(r.moved.filter((id) => r.skipped.includes(id))).toEqual([])
      const b = D().buildings[0]
      for (const id of r.moved) {
        const room = D().rooms.features.find((f) => f.properties.id === id)
        const dev = D().devices.features.find((f) => f.properties.id === id)
        if (room) {
          expect(room.properties.kind).not.toBe('stair')
          expect(room.properties.locked).toBeFalsy()
          expect(room.properties.level).toBe(level)
          expect(fitsBuilding(open(room.geometry.coordinates[0]), floorShape(b, level))).toBe(true)
          for (const o of D().doors.features.filter((f) => f.properties.room === id)) expect(o.properties.level).toBe(level)
        } else {
          expect(dev!.properties.level).toBe(level)
          expect(inBuilding(dev!.geometry.coordinates as Pt, floorShape(b, level))).toBe(true)
        }
      }
      for (const id of r.skipped) {
        const f = [...D().rooms.features, ...D().devices.features].find((x) => x.properties.id === id)
        if (f) expect(f.properties.level).toBe(0)
      }
      expect(JSON.stringify(D().links)).toBe(links)
      const devIds = new Set(D().devices.features.map((f) => f.properties.id))
      expect(D().links.every((l) => devIds.has(l.a) && devIds.has(l.b))).toBe(true)
      const wrote = r.moved.length > 0 && level !== 0 // semua item mulai di lantai 0: pindah ke lantai 0 = tanpa tulisan
      expect(undoManager.undoStack.length).toBe(wrote ? 1 : 0)
      if (wrote) undoManager.undo()
      expect(JSON.stringify([D().rooms, D().devices, D().doors, D().links])).toBe(before)
    }), { numRuns: 60 })
  })
})
