import { stubGlobal } from './helpers/jestCompat'
import { rectRing, type Pt } from '../src/geo'

// collab.ts membuka WebSocket saat diimpor: arahkan ke port mati (store tetap jalan lokal di Y.Doc)
stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { useDataStore } = require('../src/dataStore')
const { useEditor } = require('../src/editorStore')
const { useMapStore } = require('../src/store')
const { maps, ydoc, provider, undoManager } = require('../src/collab')
const { selActions } = require('../src/editorCoreActions')
const ring = (pts: Pt[]) => [[...pts, pts[0]]]
const dev = (id: string, pt: Pt, type: 'ap' | 'switch') => ({ type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: pt }, properties: { id, building: 'b1', level: 0, type, name: id, ip: `10.0.0.${id.charCodeAt(1)}`, status: 'up' as const, room: '' } })
const put = (items: { id: string; v: unknown }[], m: Map<string, unknown>) => { m.clear(); items.forEach((i) => m.set(i.id, i.v)) }
const VIA: Pt[] = [[0.0004, 0.0006]]

function seed() {
  ydoc.transact(() => {
    put([{ id: 'b1', v: { id: 'b1', name: 'G', center: [0.001, 0.001], outline: rectRing([0, 0], [0.002, 0.002]), zoom: 19, floors: [{ level: 0, name: 'L1' }] } }], maps.buildings as never)
    put([{ id: 'r1', v: { type: 'Feature', geometry: { type: 'Polygon', coordinates: ring(rectRing([0.0012, 0.0012], [0.0014, 0.0014])) }, properties: { id: 'r1', building: 'b1', level: 0, kind: 'room', name: 'R' } } }], maps.rooms as never)
    put([dev('sw', [0.0004, 0.0004], 'switch'), dev('a1', [0.0006, 0.0006], 'ap'), dev('a2', [0.0006, 0.0003], 'ap'), dev('zz', [0.0009, 0.0009], 'ap')].map((v) => ({ id: v.properties.id, v })), maps.devices as never)
    put([
      { id: 'l1', v: { id: 'l1', a: 'sw', b: 'a1', kind: 'utp', via: VIA, portA: 'Gi1/0/1' } },
      { id: 'l2', v: { id: 'l2', a: 'sw', b: 'a2', kind: 'fiber' } },
      { id: 'l3', v: { id: 'l3', a: 'sw', b: 'zz', kind: 'utp' } }, // zz tidak disalin: kabel ini tidak ikut
    ], maps.links as never)
    ;(maps.doors as never as Map<string, unknown>).clear()
  }, 'seed')
  useMapStore.setState({ buildingId: 'b1', level: 0 })
  useEditor.setState({ editing: true, mode: 'rooms', tool: 'select', selectedIds: [], clipboard: { rooms: [], devices: [] } })
}
const D = () => useDataStore.getState().data!
const pt = (id: string) => D().devices.features.find((f) => f.properties.id === id)!.geometry.coordinates as Pt

beforeAll(async () => {
  provider.synced = true
  provider.disconnect()
  seed()
  await useDataStore.getState().load()
})

describe('F07 papan klip', () => {
  it('salin switch + 2 AP + 2 kabel → tempel: 2 kabel baru antar id baru, via ikut bergeser, satu undo', () => {
    seed()
    useEditor.setState({ selectedIds: ['sw', 'a1', 'a2', 'l1'] })
    useEditor.getState().copy()
    expect(useEditor.getState().clipboard.links).toHaveLength(2)
    undoManager.stopCapturing()
    const n = undoManager.undoStack.length
    useEditor.getState().paste()
    expect(undoManager.undoStack.length).toBe(n + 1)
    const ids = useEditor.getState().selectedIds
    expect(ids).toHaveLength(3)
    const fresh = D().links.filter((l) => !['l1', 'l2', 'l3'].includes(l.id))
    expect(fresh).toHaveLength(2)
    for (const l of fresh) { expect(ids).toContain(l.a); expect(ids).toContain(l.b) }
    const nsw = ids.find((id) => D().devices.features.find((f) => f.properties.id === id)!.properties.type === 'switch')!
    const off = [pt(nsw)[0] - pt('sw')[0], pt(nsw)[1] - pt('sw')[1]]
    expect(Math.hypot(off[0], off[1])).toBeGreaterThan(0)
    const lv = fresh.find((l) => l.kind === 'utp')!
    expect(lv.portA).toBe('Gi1/0/1')
    expect(lv.via![0][0]).toBeCloseTo(VIA[0][0] + off[0], 12)
    expect(lv.via![0][1]).toBeCloseTo(VIA[0][1] + off[1], 12)
    expect(fresh.find((l) => l.kind === 'fiber')!.via).toBeUndefined()
  })

  it('tempel di tempat (Mod+Shift+V): koordinat identik', () => {
    seed()
    useEditor.setState({ selectedIds: ['sw', 'a1', 'r1'] })
    useEditor.getState().copy()
    const act = selActions.find((a) => a.id === 'sel-paste-in-place')!
    expect(act.keys).toEqual(['Mod+Shift+v'])
    expect(act.enabled()).toBe(true)
    act.run()
    const ids = useEditor.getState().selectedIds
    expect(ids).toHaveLength(3)
    const types = ids.map((id) => D().devices.features.find((f) => f.properties.id === id))
    const coords = types.filter(Boolean).map((f) => f!.geometry.coordinates).sort()
    expect(coords).toEqual([pt('a1'), pt('sw')].sort())
    const r = D().rooms.features.find((f) => ids.includes(f.properties.id))!
    expect(r.geometry.coordinates).toEqual(D().rooms.features.find((f) => f.properties.id === 'r1')!.geometry.coordinates)
    const fresh = D().links.filter((l) => !['l1', 'l2', 'l3'].includes(l.id))
    expect(fresh).toHaveLength(1)
    expect(fresh[0].via).toEqual(VIA)
  })

  it('potong (Mod+X): isi ke papan klip, asal terhapus, tempel di tempat mengembalikan posisi + kabel', () => {
    seed()
    useEditor.setState({ selectedIds: ['sw', 'a2'] })
    const cut = selActions.find((a) => a.id === 'sel-cut')!
    expect(cut.keys).toEqual(['Mod+x'])
    cut.run()
    expect(D().devices.features.map((f) => f.properties.id)).not.toContain('sw')
    expect(useEditor.getState().clipboard.devices).toHaveLength(2)
    expect(useEditor.getState().clipboard.links).toHaveLength(1)
    useEditor.getState().pasteInPlace()
    const ids = useEditor.getState().selectedIds
    expect(ids.map((id) => D().devices.features.find((f) => f.properties.id === id)!.geometry.coordinates).sort()).toEqual([[0.0004, 0.0004], [0.0006, 0.0003]].sort())
    expect(D().links.some((l) => ids.includes(l.a) && ids.includes(l.b) && l.kind === 'fiber')).toBe(true)
  })

  it('perangkat yang tidak muat dilewati tanpa merusak pasangan kabel', () => {
    seed()
    useEditor.setState({ selectedIds: ['sw', 'a1', 'a2'] })
    useEditor.getState().copy()
    // geser salinan a1 keluar denah: kabel sw–a1 tidak boleh nyasar ke a2
    const c = useEditor.getState().clipboard
    useEditor.setState({ clipboard: { ...c, devices: c.devices.map((d) => (d.name === 'a1' ? { ...d, pt: [0.5, 0.5] as Pt } : d)) } })
    useEditor.getState().pasteInPlace()
    const ids = useEditor.getState().selectedIds
    expect(ids).toHaveLength(2)
    const fresh = D().links.filter((l) => !['l1', 'l2', 'l3'].includes(l.id))
    expect(fresh.map((l) => l.kind)).toEqual(['fiber'])
  })
})

describe('F15 duplikat pintar', () => {
  it('salinan digeser lalu Ctrl+D lagi: geseran yang sama diulang', () => {
    seed()
    useEditor.setState({ selectedIds: ['a2'] })
    useEditor.getState().duplicate()
    const [c1] = useEditor.getState().selectedIds
    useDataStore.getState().moveDevices([[c1, [0.0008, 0.0003]]]) // geser salinan 0.0002° ke kanan dari asal
    useEditor.getState().duplicate()
    const [c2] = useEditor.getState().selectedIds
    expect(pt(c2)[0]).toBeCloseTo(0.001, 12)
    expect(pt(c2)[1]).toBeCloseTo(0.0003, 12)
    useEditor.getState().duplicate() // tanpa digeser: ulang lagi
    const [c3] = useEditor.getState().selectedIds
    expect(pt(c3)[0]).toBeCloseTo(0.0012, 12)
    // pilihan lain: kembali ke geseran bawaan 2 m
    useEditor.setState({ selectedIds: ['a1'] })
    useEditor.getState().duplicate()
    const [c4] = useEditor.getState().selectedIds
    expect(pt(c4)[0]).toBeGreaterThan(pt('a1')[0])
    expect(pt(c4)[0] - pt('a1')[0]).toBeLessThan(0.0001)
  })
})
