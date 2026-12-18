import { stubGlobal } from './helpers/jestCompat'
import { mPerDeg, rectRing, type Pt } from '../src/geo'

stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
stubGlobal('localStorage', { getItem: () => null, setItem: () => {} })
const { useDataStore } = require('../src/dataStore')
const { maps, provider, undoManager, ydoc, SEED } = require('../src/collab')
const { corridorApPoints, repeatSelection, addCorridorAps } = require('../src/editorArray')
const m = mPerDeg(-7.05)
const P = (x: number, y: number): Pt => [110.43 + x / m.x, -7.05 + y / m.y]
const toM = (p: Pt): [number, number] => [(p[0] - 110.43) * m.x, (p[1] + 7.05) * m.y]
const ring = (pts: Pt[]) => [[...pts, pts[0]]]

describe('corridorApPoints', () => {
  it('koridor 3×20 m mendatar, X=5: 4 titik di garis tengah, jarak 5 m, tepi X/2', () => {
    const pts = corridorApPoints(rectRing(P(0, 0), P(20, 3)), 5, []).map(toM)
    expect(pts).toHaveLength(4)
    pts.forEach(([x, y], i) => { expect(x).toBeCloseTo(2.5 + 5 * i, 4); expect(y).toBeCloseTo(1.5, 4) })
  })
  it('sisa panjang dibagi rata di kedua ujung (X=6 → 3 titik di 4, 10, 16)', () => {
    const xs = corridorApPoints(rectRing(P(0, 0), P(20, 3)), 6, []).map((p) => toM(p)[0])
    expect(xs.map((x) => +x.toFixed(4))).toEqual([4, 10, 16])
  })
  it('koridor tegak: sumbu = sisi terpanjang (y)', () => {
    const pts = corridorApPoints(rectRing(P(0, 0), P(3, 20)), 10, []).map(toM)
    expect(pts.map(([x, y]) => [+x.toFixed(4), +y.toFixed(4)])).toEqual([[1.5, 5], [1.5, 15]])
  })
  it('titik yang sudah punya AP dalam X/3 dilewati', () => {
    const pts = corridorApPoints(rectRing(P(0, 0), P(20, 3)), 5, [P(8, 1.5)]).map((p) => +toM(p)[0].toFixed(4))
    expect(pts).toEqual([2.5, 12.5, 17.5])
  })
  it('lebih pendek dari X / X tidak valid → kosong', () => {
    expect(corridorApPoints(rectRing(P(0, 0), P(4, 3)), 5, [])).toEqual([])
    expect(corridorApPoints(rectRing(P(0, 0), P(20, 3)), 0, [])).toEqual([])
    expect(corridorApPoints(rectRing(P(0, 0), P(20, 3)), NaN, [])).toEqual([])
  })
  it('poligon L: titik di luar poligon dibuang', () => {
    // sisi terpanjang 20 m di bawah; garis tengah y=5 hanya di dalam untuk x<4
    const L: Pt[] = [P(0, 0), P(20, 0), P(20, 4), P(4, 4), P(4, 10), P(0, 10)]
    const pts = corridorApPoints(L, 4, []).map(toM)
    expect(pts.length).toBeGreaterThan(0)
    expect(pts.length).toBeLessThan(5)
  })
})

function seed() {
  ydoc.transact(() => {
    for (const k of Object.keys(maps) as (keyof typeof maps)[]) for (const key of [...maps[k].keys()]) maps[k].delete(key)
    maps.buildings.set('b1', { id: 'b1', name: 'G', center: P(15, 15), outline: rectRing(P(0, 0), P(30, 30)), zoom: 19, floors: [{ level: 0, name: 'L1' }] })
    maps.rooms.set('r1', { type: 'Feature', geometry: { type: 'Polygon', coordinates: ring(rectRing(P(1, 1), P(5, 5))) }, properties: { id: 'r1', building: 'b1', level: 0, kind: 'room', name: 'Kelas' } })
    maps.rooms.set('c1', { type: 'Feature', geometry: { type: 'Polygon', coordinates: ring(rectRing(P(0, 20), P(20, 23))) }, properties: { id: 'c1', building: 'b1', level: 0, kind: 'corridor', name: 'Koridor' } })
    maps.devices.set('d1', { type: 'Feature', geometry: { type: 'Point', coordinates: P(2, 2) }, properties: { id: 'd1', building: 'b1', level: 0, type: 'ap', name: 'AP-1-01', ip: '10.0.1.10', status: 'up', room: 'Kelas' } })
    maps.devices.set('d2', { type: 'Feature', geometry: { type: 'Point', coordinates: P(4, 4) }, properties: { id: 'd2', building: 'b1', level: 0, type: 'switch', name: 'SW', ip: '10.0.1.11', status: 'up', room: 'Kelas' } })
    maps.links.set('l1', { id: 'l1', a: 'd1', b: 'd2', kind: 'utp' })
    maps.doors.set('o1', { type: 'Feature', geometry: { type: 'LineString', coordinates: [P(1, 2), P(1, 3)] }, properties: { id: 'o1', building: 'b1', level: 0, room: 'r1', width: 1 } })
  }, SEED)
  undoManager.clear()
}
provider.synced = true
provider.disconnect()
seed()
beforeAll(async () => { await useDataStore.getState().load() })
const D = () => useDataStore.getState().data!
const snap = () => JSON.stringify([D().rooms, D().devices, D().doors, D().links])

describe('repeatSelection', () => {
  it('3 salinan tiap 6 m ke kanan: ruangan, pintu, perangkat, kabel per salinan; satu undo', () => {
    seed()
    const before = snap()
    const r = repeatSelection('b1', 0, ['r1', 'd1', 'd2'], 3, 6, 0)
    expect(r).toMatchObject({ placed: 3, skipped: 0 })
    expect(D().rooms.features.filter((f) => f.properties.kind === 'room')).toHaveLength(4)
    expect(D().doors.features).toHaveLength(4)
    expect(D().devices.features).toHaveLength(8)
    expect(D().links).toHaveLength(4)
    expect(new Set(D().devices.features.map((f) => f.properties.ip)).size).toBe(8)
    // tiap salinan punya kabel sendiri antar perangkatnya
    for (const l of D().links) {
      const a = D().devices.features.find((f) => f.properties.id === l.a)!, b = D().devices.features.find((f) => f.properties.id === l.b)!
      expect(Math.abs(toM(a.geometry.coordinates as Pt)[0] - toM(b.geometry.coordinates as Pt)[0])).toBeCloseTo(2, 4)
    }
    const xs = D().rooms.features.filter((f) => f.properties.kind === 'room').map((f) => +toM(f.geometry.coordinates[0][0] as Pt)[0].toFixed(4)).sort((a, b) => a - b)
    expect(xs).toEqual([1, 7, 13, 19])
    expect(undoManager.undoStack.length).toBe(1)
    undoManager.undo()
    expect(snap()).toBe(before)
  })
  it('salinan di luar denah dilewati, sisanya tetap satu undo', () => {
    seed()
    const r = repeatSelection('b1', 0, ['r1', 'd1', 'd2'], 6, 6, 0)
    expect(r).toMatchObject({ placed: 4, skipped: 2 })
    expect(undoManager.undoStack.length).toBe(1)
  })
  it('N tidak valid / pilihan kosong → tanpa tulisan', () => {
    seed()
    expect(repeatSelection('b1', 0, ['r1'], 0, 6, 0).placed).toBe(0)
    expect(repeatSelection('b1', 0, [], 3, 6, 0).placed).toBe(0)
    expect(undoManager.undoStack.length).toBe(0)
  })
})

describe('addCorridorAps', () => {
  it('AP tiap 5 m di koridor 20 m: 4 AP bernama AP-1-02.., satu undo', () => {
    seed()
    const ids = addCorridorAps('b1', 0, 'c1', 5)
    expect(ids).toHaveLength(4)
    const names = D().devices.features.filter((f) => ids.includes(f.properties.id)).map((f) => f.properties.name)
    expect(names).toEqual(['AP-1-02', 'AP-1-03', 'AP-1-04', 'AP-1-05'])
    expect(D().devices.features.filter((f) => ids.includes(f.properties.id)).every((f) => f.properties.room === 'Koridor')).toBe(true)
    expect(undoManager.undoStack.length).toBe(1)
    expect(addCorridorAps('b1', 0, 'c1', 5)).toEqual([]) // semua titik sudah ada AP
    expect(addCorridorAps('b1', 0, 'r1', 5)).toEqual([]) // bukan koridor
    expect(undoManager.undoStack.length).toBe(1)
  })
})
