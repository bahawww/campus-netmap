import { describe, expect, it, vi } from 'vitest'
import { bbox, mPerDeg, rectRing, type Pt } from '../src/geo'
import { normKey, RESERVED } from '../src/editorKeys'

// collab.ts membuka WebSocket saat diimpor: arahkan ke port mati (store tetap jalan lokal di Y.Doc)
vi.stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { useDataStore } = await import('../src/dataStore')
const { maps, provider, undoManager, ydoc, SEED } = await import('../src/collab')
const { useEditor, snapProviders, alignTargets } = await import('../src/editorStore')
const { useMapStore } = await import('../src/store')
const { copyToFloors, moveSelectionFloor, onionSnap, stepFloor, useOnion } = await import('../src/floorOps')
const { floorActions } = await import('../src/floorActions')
const { setTwinPicker } = await import('../src/components/twin3dEdit')

const m = mPerDeg(-7.05)
const P = (x: number, y: number): Pt => [110.43 + x / m.x, -7.05 + y / m.y]
const ring = (pts: Pt[]) => [[...pts, pts[0]]]
const room = (id: string, level: number, a: Pt, b: Pt, extra: object = {}) => ({ type: 'Feature', geometry: { type: 'Polygon', coordinates: ring(rectRing(a, b)) }, properties: { id, building: 'b1', level, kind: 'room', name: id.toUpperCase(), ...extra } })
const dev = (id: string, level: number, pt: Pt, ip: string) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: pt }, properties: { id, building: 'b1', level, type: 'ap', name: id, ip, status: 'up', room: '' } })

// Gedung 30×30 m, 4 lantai; lantai 3 (level 2) hanya separuh kiri 0..15 m
function seed() {
  ydoc.transact(() => {
    for (const k of Object.keys(maps) as (keyof typeof maps)[]) for (const key of [...maps[k].keys()]) maps[k].delete(key)
    maps.buildings.set('b1', { id: 'b1', name: 'G', center: P(15, 15), outline: rectRing(P(0, 0), P(30, 30)), zoom: 19, floors: [{ level: 0, name: 'L1' }, { level: 1, name: 'L2' }, { level: 2, name: 'L3', outline: rectRing(P(0, 0), P(15, 30)) }, { level: 3, name: 'L4' }] })
    for (const r of [room('r1', 0, P(2, 2), P(8, 8)), room('rlock', 0, P(2, 10), P(6, 14), { locked: true }), room('st', 0, P(20, 20), P(24, 26), { kind: 'stair', stair: 's1', name: 'Tangga A' }), room('rup', 1, P(10, 10), P(14, 14))]) maps.rooms.set(r.properties.id, r)
    for (const d of [dev('d1', 0, P(4, 4), '10.0.1.10'), dev('d2', 0, P(20, 4), '10.0.1.11'), dev('d3', 0, P(5, 5), '10.0.1.12')]) maps.devices.set(d.properties.id, d)
    maps.links.set('l1', { id: 'l1', a: 'd1', b: 'd2', kind: 'utp' })
    maps.links.set('l2', { id: 'l2', a: 'd2', b: 'd3', kind: 'utp' })
    maps.doors.set('o1', { type: 'Feature', geometry: { type: 'LineString', coordinates: [P(2, 4), P(2, 5)] }, properties: { id: 'o1', building: 'b1', level: 0, room: 'r1', width: 0.9 } })
  }, SEED)
  undoManager.clear()
  useMapStore.setState({ buildingId: 'b1', level: 0 })
  useEditor.setState({ editing: true, mode: 'rooms', tool: 'select', selectedIds: [], draft: [], notice: '' })
}

provider.synced = true
provider.disconnect()
seed()
await useDataStore.getState().load()

const D = () => useDataStore.getState().data!
const levelOf = (id: string) => [...D().rooms.features, ...D().devices.features].find((f) => f.properties.id === id)?.properties.level
const snap = () => JSON.stringify([D().rooms, D().devices, D().doors, D().links])
const act = (id: string) => floorActions.find((a) => a.id === id)!

describe('PageUp / PageDown', () => {
  it('ganti lantai, alat tetap, gambar setengah jadi dibuang; di ujung tidak aktif', () => {
    seed()
    useEditor.setState({ tool: 'rect', draft: [P(1, 1)] })
    expect(act('floor-down').enabled()).toBe(false)
    act('floor-up').run()
    expect(useMapStore.getState().level).toBe(1)
    expect(useEditor.getState()).toMatchObject({ tool: 'rect', draft: [] })
    useMapStore.setState({ level: 3 })
    expect(act('floor-up').enabled()).toBe(false)
    expect(stepFloor(1)).toBe(false)
    act('floor-down').run()
    expect(useMapStore.getState().level).toBe(2)
  })
  it('keys PageUp/PageDown/Alt+PageUp/Alt+PageDown, tidak bentrok RESERVED', () => {
    const keys = floorActions.flatMap((a) => a.keys ?? [])
    expect(keys).toEqual(['PageUp', 'PageDown', 'Alt+PageUp', 'Alt+PageDown'])
    const res = new Set(RESERVED.map(normKey))
    expect(keys.filter((k) => res.has(normKey(k)))).toEqual([])
    expect(floorActions.every((a) => a.id.startsWith('floor-'))).toBe(true)
  })
})

describe('Alt+PageUp: pindahkan pilihan', () => {
  it('ruangan + pintunya + perangkat yang dipilih ke lantai 1; satu undo; lantai & pilihan ikut', () => {
    seed()
    const before = snap()
    useEditor.setState({ selectedIds: ['r1', 'd1'] })
    act('floor-move-up').run()
    expect(levelOf('r1')).toBe(1)
    expect(levelOf('d1')).toBe(1)
    expect(levelOf('d3')).toBe(0) // di dalam r1 tapi tidak dipilih: tetap
    expect(D().doors.features[0].properties.level).toBe(1)
    expect(useMapStore.getState().level).toBe(1)
    expect(useEditor.getState().selectedIds).toEqual(['r1', 'd1'])
    expect(useEditor.getState().notice).toBe('')
    expect(undoManager.undoStack.length).toBe(1)
    undoManager.undo()
    expect(snap()).toBe(before)
  })
  it('terkunci & tangga dilewati dengan alasan di notice', () => {
    seed()
    useEditor.setState({ selectedIds: ['rlock', 'st', 'd2'] })
    const r = moveSelectionFloor(1)!
    expect(r.moved).toEqual(['d2'])
    expect(levelOf('rlock')).toBe(0)
    expect(useEditor.getState().notice).toBe('2 dilewati: RLOCK (terkunci), Tangga A (tangga)')
  })
  it('di luar bentuk lantai tujuan dilewati; tidak ada yang pindah = lantai tetap', () => {
    seed()
    useMapStore.setState({ level: 1 })
    useDataStore.getState().moveToLevel([{ id: 'd2' }], 1)
    useEditor.setState({ selectedIds: ['d2'] })
    expect(moveSelectionFloor(1)!.moved).toEqual([])
    expect(useMapStore.getState().level).toBe(1)
    expect(useEditor.getState().notice).toBe('1 dilewati: d2 (di luar bentuk lantai)')
  })
})

describe('Salin ke lantai', () => {
  it('3 lantai → item ×3, XY sama, kabel antar salinan, IP baru unik; satu undo menghapus semua', () => {
    seed()
    useDataStore.getState().updateRoom('r1', { color: '#123456' }) // edit sebelumnya tidak boleh ikut ter-undo
    const before = snap()
    useEditor.setState({ selectedIds: ['r1', 'd1', 'd2', 'st'] })
    const n0 = { rooms: D().rooms.features.length, devs: D().devices.features.length, links: D().links.length }
    const r = copyToFloors([1, 2, 3])
    expect(r.total).toBe(12)
    expect(r.made.length).toBe(8)
    expect(r.skipped).toBe(4) // tangga ×3 + d2 di lantai sempit
    expect(D().rooms.features.length).toBe(n0.rooms + 3)
    expect(D().devices.features.length).toBe(n0.devs + 5)
    expect(D().links.length).toBe(n0.links + 2) // l1 (d1–d2) di lantai 1 dan 3
    const ips = D().devices.features.map((f) => f.properties.ip)
    expect(new Set(ips).size).toBe(ips.length)
    const copies = D().devices.features.filter((f) => r.made.includes(f.properties.id))
    expect(copies.map((f) => f.properties.level).sort()).toEqual([1, 1, 2, 3, 3])
    expect(copies.filter((f) => f.properties.level === 1).map((f) => f.geometry.coordinates)).toEqual([P(4, 4), P(20, 4)])
    expect(copies.every((f) => f.properties.name !== 'd1' && f.properties.name !== 'd2')).toBe(true)
    expect(useEditor.getState().selectedIds).toEqual(['r1', 'd1', 'd2', 'st'])
    expect(undoManager.undoStack.length).toBe(2)
    undoManager.undo()
    expect(snap()).toBe(before)
  })
  it('lantai berbentuk sempit: item yang tidak muat dilewati, kabelnya tidak dibuat', () => {
    seed()
    useEditor.setState({ selectedIds: ['d1', 'd2'] })
    const r = copyToFloors([2])
    expect(r).toMatchObject({ total: 2, skipped: 1 })
    expect(D().links.length).toBe(2)
    useEditor.setState({ selectedIds: ['d1', 'd2'] })
    const r2 = copyToFloors([1])
    expect(r2.skipped).toBe(0)
    const [a, b] = r2.made
    expect(D().links.at(-1)).toMatchObject({ a, b, kind: 'utp' })
  })
  it('lantai aktif / tak dikenal diabaikan', () => {
    seed()
    useEditor.setState({ selectedIds: ['r1'] })
    expect(copyToFloors([0, 9])).toEqual({ made: [], total: 0, skipped: 0 })
    expect(undoManager.undoStack.length).toBe(0)
  })
})

describe('onion skin', () => {
  it('penyedia snap: kotak lantai bawah hanya saat menyala, mode ruangan 2D', () => {
    seed()
    useMapStore.setState({ level: 1 })
    if (useOnion.getState().on) useOnion.getState().toggle()
    expect(snapProviders).not.toContain(onionSnap)
    expect(onionSnap.boxes()).toEqual([])
    act('floor-onion').run()
    expect(useOnion.getState().on).toBe(true)
    expect(snapProviders).toContain(onionSnap)
    const r1 = bbox(rectRing(P(2, 2), P(8, 8)))
    expect(onionSnap.boxes()).toContainEqual(r1)
    expect(alignTargets([])).toContainEqual(r1)
    expect(onionSnap.points().filter((p) => p.label === 'Sudut lantai bawah').length).toBe(12) // r1, rlock, tangga
    useEditor.setState({ mode: 'building' })
    expect(onionSnap.boxes()).toEqual([])
    useEditor.setState({ mode: 'rooms' })
    setTwinPicker(() => null)
    expect(onionSnap.boxes()).toEqual([])
    setTwinPicker(null)
    useMapStore.setState({ level: 0 })
    expect(onionSnap.boxes()).toEqual([]) // tidak ada lantai di bawah
    useOnion.getState().toggle()
    expect(snapProviders).not.toContain(onionSnap)
  })
})
