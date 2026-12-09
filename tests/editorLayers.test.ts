import { describe, expect, it, vi } from 'vitest'
import { rectRing, type Pt } from '../src/geo'

vi.stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
// localStorage palsu yang selalu melempar: tampilan harus tetap jalan tanpa penyimpanan
vi.stubGlobal('localStorage', { getItem: () => { throw new Error('diblokir') }, setItem: () => { throw new Error('diblokir') } })
const { useDataStore } = await import('../src/dataStore')
const { useEditor } = await import('../src/editorStore')
const { useMapStore } = await import('../src/store')
const { maps, ydoc, provider } = await import('../src/collab')
const L = await import('../src/editorLayers')
const A = await import('../src/editorLayerActions')

const ring = (pts: Pt[]) => [[...pts, pts[0]]]
const room = (id: string, kind: 'room' | 'corridor' | 'stair' | 'void', x: number) => ({ type: 'Feature' as const, geometry: { type: 'Polygon' as const, coordinates: ring(rectRing([x, 0.0001], [x + 0.0001, 0.0002])) }, properties: { id, building: 'b1', level: 0, kind, name: id } })
const dev = (id: string, pt: Pt) => ({ type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: pt }, properties: { id, building: 'b1', level: 0, type: 'switch' as const, name: id, ip: '10.0.0.1', status: 'up' as const, room: '' } })
const put = (items: { id: string; v: unknown }[], m: Map<string, unknown>) => { m.clear(); items.forEach((i) => m.set(i.id, i.v)) }

provider.synced = true
provider.disconnect()
ydoc.transact(() => {
  put([{ id: 'b1', v: { id: 'b1', name: 'G', center: [0.001, 0.001], outline: rectRing([0, 0], [0.002, 0.002]), zoom: 19, floors: [{ level: 0, name: 'L1' }] } }], maps.buildings as never)
  put([room('r1', 'room', 0.0001), room('c1', 'corridor', 0.0003), room('s1', 'stair', 0.0005), room('v1', 'void', 0.0007)].map((v) => ({ id: v.properties.id, v })), maps.rooms as never)
  put([dev('d1', [0.0018, 0.0018])].map((v) => ({ id: v.properties.id, v })), maps.devices as never)
  ;(maps.links as never as Map<string, unknown>).clear()
  ;(maps.doors as never as Map<string, unknown>).clear()
}, 'seed')
await useDataStore.getState().load()
useMapStore.setState({ buildingId: 'b1', level: 0 })

const reset = () => { L.useEditorLayers.getState().reset(); useEditor.setState({ selectedIds: [] }) }
const sorted = (a: string[]) => [...a].sort()

describe('categoryOf', () => {
  it('tiap jenis', () => {
    expect(L.categoryOf(room('a', 'room', 0))).toBe('room')
    expect(L.categoryOf(room('a', 'corridor', 0))).toBe('corridor')
    expect(L.categoryOf(room('a', 'stair', 0))).toBe('stair')
    expect(L.categoryOf(room('a', 'void', 0))).toBe('void')
    expect(L.categoryOf(dev('d', [0, 0]))).toBe('device')
    expect(L.categoryOf({ properties: { id: 'x', building: 'b1', level: 0, room: 'r1', width: 0.9 } })).toBe('door')
    expect(L.categoryOf({ id: 'l1', a: 'd1', b: 'd2', kind: 'utp' })).toBe('link')
  })
})

describe('isPickable / persistensi', () => {
  it('pickable = tampil dan tidak terkunci', () => {
    reset()
    expect(L.isPickable('room')).toBe(true)
    L.useEditorLayers.getState().set('room', { locked: true })
    expect(L.isPickable('room')).toBe(false)
    L.useEditorLayers.getState().set('room', { locked: false, visible: false })
    expect(L.isPickable('room')).toBe(false)
    expect(L.isVisible('room')).toBe(false)
    reset()
  })
  it('localStorage melempar: state tetap bekerja', () => {
    expect(() => L.useEditorLayers.getState().set('link', { visible: false })).not.toThrow()
    expect(L.isVisible('link')).toBe(false)
    expect(() => L.useEditorLayers.getState().reset()).not.toThrow()
    expect(L.isVisible('link')).toBe(true)
  })
  it('lapisan peta per kategori', () => {
    reset()
    L.useEditorLayers.getState().set('door', { locked: true })
    expect(L.pickableLayer('doors-hit')).toBe(false)
    expect(L.pickableLayer('devices')).toBe(true)
    expect(L.pickableHit({ layer: { id: 'rooms-fill' }, properties: { kind: 'room' } })).toBe(true)
    L.useEditorLayers.getState().set('room', { locked: true })
    expect(L.pickableHit({ layer: { id: 'rooms-fill' }, properties: { kind: 'room' } })).toBe(false)
    expect(L.pickableHit({ layer: { id: 'rooms-fill' }, properties: { kind: 'corridor' } })).toBe(true)
    reset()
  })
})

describe('selectAll / Tab / kotak pilih melewati layer tak bisa dipilih', () => {
  it('semua bisa dipilih secara bawaan', () => {
    reset()
    useEditor.getState().selectAll()
    expect(sorted(useEditor.getState().selectedIds)).toEqual(['c1', 'd1', 'r1', 's1', 'v1'])
  })
  it('hidden/locked dilewati', () => {
    reset()
    L.useEditorLayers.getState().set('corridor', { visible: false })
    L.useEditorLayers.getState().set('device', { locked: true })
    useEditor.getState().selectAll()
    expect(sorted(useEditor.getState().selectedIds)).toEqual(['r1', 's1', 'v1'])
    const seen = new Set<string>()
    for (let i = 0; i < 6; i++) { useEditor.getState().selectNext(1); seen.add(useEditor.getState().selectedIds[0]) }
    expect(sorted([...seen])).toEqual(['r1', 's1', 'v1'])
    reset()
  })
  it('kotak pilih', () => {
    reset()
    const all = { minX: -1, maxX: 1, minY: -1, maxY: 1 }
    L.useEditorLayers.getState().set('room', { locked: true })
    L.useEditorLayers.getState().set('void', { visible: false })
    useEditor.getState().marquee(all)
    expect(sorted(useEditor.getState().selectedIds)).toEqual(['c1', 'd1', 's1'])
    reset()
  })
})

describe('setLayer & aksi', () => {
  it('menyembunyikan/mengunci melepas objek kategori itu dari pilihan', () => {
    reset()
    useEditor.setState({ selectedIds: ['r1', 'd1', 'c1'] })
    A.setLayer('device', { locked: true })
    expect(sorted(useEditor.getState().selectedIds)).toEqual(['c1', 'r1'])
    A.setLayer('corridor', { visible: false })
    expect(useEditor.getState().selectedIds).toEqual(['r1'])
    A.setLayer('device', { locked: false }) // membuka tidak mengubah pilihan
    expect(useEditor.getState().selectedIds).toEqual(['r1'])
    reset()
  })
  it('layerActions', () => {
    reset()
    const byId = Object.fromEntries(A.layerActions.map((a) => [a.id, a]))
    expect(byId['layers-show-all'].enabled()).toBe(false)
    byId['layers-hide-links'].run()
    expect(L.isVisible('link')).toBe(false)
    expect(byId['layers-hide-links'].label).toBe('Tampilkan kabel')
    expect(byId['layers-show-all'].enabled()).toBe(true)
    byId['layers-lock-rooms'].run()
    expect(['room', 'corridor', 'stair', 'void'].every((c) => L.useEditorLayers.getState().layers[c as L.LayerCat].locked)).toBe(true)
    expect(byId['layers-lock-rooms'].label).toBe('Buka layer ruangan')
    byId['layers-show-all'].run()
    expect(L.CATS.every((c) => L.isPickable(c))).toBe(true)
    expect(A.layerActions.filter((a) => a.surfaces.includes('menu')).map((a) => a.id)).toEqual(['layers-show-all'])
  })
})
