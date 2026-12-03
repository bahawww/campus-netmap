import fc from 'fast-check'
import { describe, expect, it, vi } from 'vitest'
import { floorShape, inBuilding, mPerDeg, rectRing, type Pt } from '../../src/geo'

vi.stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { useDataStore } = await import('../../src/dataStore')
const { maps, provider, undoManager, ydoc, SEED } = await import('../../src/collab')
const { useEditor } = await import('../../src/editorStore')
const { useMapStore } = await import('../../src/store')
const { copyToFloors, moveSelectionFloor } = await import('../../src/floorOps')

const m = mPerDeg(-7.05)
const P = (x: number, y: number): Pt => [110.43 + x / m.x, -7.05 + y / m.y]
const ring = (pts: Pt[]) => [[...pts, pts[0]]]

// Gedung 40×40 m, 4 lantai; lantai level 1 hanya separuh kiri (uji muat). Isi acak di lantai 0, kabel berantai antar perangkat.
interface Spec { rooms: { x: number; y: number; w: number; h: number; locked: boolean; stair: boolean }[]; devs: { x: number; y: number }[] }
function seed(s: Spec) {
  ydoc.transact(() => {
    for (const k of Object.keys(maps) as (keyof typeof maps)[]) for (const key of [...maps[k].keys()]) maps[k].delete(key)
    maps.buildings.set('b1', { id: 'b1', name: 'G', center: P(20, 20), outline: rectRing(P(0, 0), P(40, 40)), zoom: 19, floors: [{ level: 0, name: 'L1' }, { level: 1, name: 'L2', outline: rectRing(P(0, 0), P(20, 40)) }, { level: 2, name: 'L3' }, { level: 3, name: 'L4' }] })
    s.rooms.forEach((r, i) => {
      const id = `r${i}`, pts = rectRing(P(r.x, r.y), P(r.x + r.w, r.y + r.h))
      maps.rooms.set(id, { type: 'Feature', geometry: { type: 'Polygon', coordinates: ring(pts) }, properties: { id, building: 'b1', level: 0, kind: r.stair ? 'stair' : 'room', name: `R${i}`, ...(r.stair ? { stair: `s${i}` } : {}), ...(r.locked ? { locked: true } : {}) } })
      maps.doors.set(`o${i}`, { type: 'Feature', geometry: { type: 'LineString', coordinates: [pts[0], pts[1]] }, properties: { id: `o${i}`, building: 'b1', level: 0, room: id, width: 0.9 } })
    })
    s.devs.forEach((p, i) => maps.devices.set(`d${i}`, { type: 'Feature', geometry: { type: 'Point', coordinates: P(p.x, p.y) }, properties: { id: `d${i}`, building: 'b1', level: 0, type: 'ap', name: `d${i}`, ip: `10.0.1.${10 + i}`, status: 'up', room: '' } }))
    for (let i = 1; i < s.devs.length; i++) maps.links.set(`l${i}`, { id: `l${i}`, a: `d${i - 1}`, b: `d${i}`, kind: 'utp' })
  }, SEED)
  undoManager.clear()
  useMapStore.setState({ buildingId: 'b1', level: 0 })
  useEditor.setState({ editing: true, mode: 'rooms', tool: 'select', selectedIds: [], draft: [], notice: '' })
}

provider.synced = true
provider.disconnect()
seed({ rooms: [], devs: [] })
await useDataStore.getState().load()

const D = () => useDataStore.getState().data!
const snap = () => JSON.stringify([D().rooms, D().devices, D().doors, D().links])
const arbSpec: fc.Arbitrary<Spec> = fc.record({
  rooms: fc.array(fc.record({ x: fc.integer({ min: 0, max: 30 }), y: fc.integer({ min: 0, max: 30 }), w: fc.integer({ min: 2, max: 10 }), h: fc.integer({ min: 2, max: 10 }), locked: fc.boolean(), stair: fc.boolean() }), { maxLength: 4 }),
  devs: fc.array(fc.record({ x: fc.integer({ min: 1, max: 39 }), y: fc.integer({ min: 1, max: 39 }) }), { maxLength: 5 }),
})
const arbPick = (s: Spec) => fc.tuple(fc.subarray([...s.rooms.map((_, i) => `r${i}`), ...s.devs.map((_, i) => `d${i}`)]), fc.subarray([0, 1, 2, 3]))

describe('copyToFloors (properti)', () => {
  it('made + skipped = total; IP unik; kabel salinan = kabel asli yang kedua ujungnya muat; satu undo memulihkan', () => {
    fc.assert(fc.property(arbSpec.chain((s) => fc.tuple(fc.constant(s), arbPick(s))), ([s, [ids, levels]]) => {
      seed(s)
      useEditor.setState({ selectedIds: ids })
      const before = snap(), links0 = D().links.length
      const r = copyToFloors(levels)
      const targets = levels.filter((l) => l !== 0)
      expect(r.total).toBe(ids.length * targets.length)
      expect(r.made.length + r.skipped).toBe(r.total)
      const ips = D().devices.features.map((f) => f.properties.ip)
      expect(new Set(ips).size).toBe(ips.length)
      // tangga tidak pernah tersalin
      expect(D().rooms.features.filter((f) => r.made.includes(f.properties.id) && f.properties.kind === 'stair')).toEqual([])
      const b = D().buildings[0]
      const fits = (id: string, lv: number) => inBuilding(D().devices.features.find((f) => f.properties.id === id)!.geometry.coordinates as Pt, floorShape(b, lv))
      const want = targets.reduce((n, lv) => n + D().links.slice(0, links0).filter((l) => ids.includes(l.a) && ids.includes(l.b) && fits(l.a, lv) && fits(l.b, lv)).length, 0)
      expect(D().links.length - links0).toBe(want)
      expect(undoManager.undoStack.length).toBe(r.made.length ? 1 : 0)
      if (r.made.length) undoManager.undo()
      expect(snap()).toBe(before)
    }), { numRuns: 60 })
  })
})

describe('moveSelectionFloor (properti)', () => {
  it('moved ⊎ skipped = pilihan; tangga/terkunci tidak pernah pindah; lantai ikut hanya bila ada yang pindah; satu undo', () => {
    fc.assert(fc.property(arbSpec.chain((s) => fc.tuple(fc.constant(s), arbPick(s))), ([s, [ids]]) => {
      seed(s)
      useEditor.setState({ selectedIds: ids })
      const before = snap()
      const r = moveSelectionFloor(1)
      if (!ids.length) { expect(r).toBeNull(); return }
      expect([...r!.moved, ...r!.skipped].sort()).toEqual([...ids].sort())
      for (const id of r!.moved) {
        const f = [...D().rooms.features, ...D().devices.features].find((x) => x.properties.id === id)!
        expect(f.properties.level).toBe(1)
        expect('kind' in f.properties && (f.properties.kind === 'stair' || !!f.properties.locked)).toBe(false)
      }
      expect(useMapStore.getState().level).toBe(r!.moved.length ? 1 : 0)
      if (r!.moved.length) { expect(useEditor.getState().selectedIds).toEqual(r!.moved); expect(undoManager.undoStack.length).toBe(1); undoManager.undo() }
      expect(snap()).toBe(before)
    }), { numRuns: 60 })
  })
})
