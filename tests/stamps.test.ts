import { describe, expect, it, vi } from 'vitest'
import * as Y from 'yjs'
import { center, mPerDeg, open, rectRing, sizeM, type Pt } from '../src/geo'

// collab.ts membuka WebSocket saat diimpor: arahkan ke port mati (store tetap jalan lokal di Y.Doc)
vi.stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const mem = new Map<string, string>()
vi.stubGlobal('localStorage', { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) })
const { useDataStore } = await import('../src/dataStore')
const { maps, provider, undoManager, ydoc, SEED } = await import('../src/collab')
const { BUILTIN_STAMPS, STAMPS_KEY, loadStamps, placeMany, stampFromSelection, useStamps } = await import('../src/stamps')
const { stampActions, arrayActions } = await import('../src/stampActions')
const { RESERVED, normKey } = await import('../src/editorKeys')
void Y

const m = mPerDeg(-7.05)
const P = (x: number, y: number): Pt => [110.43 + x / m.x, -7.05 + y / m.y]
const ring = (pts: Pt[]) => [[...pts, pts[0]]]
const room = (id: string, level: number, a: Pt, b: Pt) => ({ type: 'Feature', geometry: { type: 'Polygon', coordinates: ring(rectRing(a, b)) }, properties: { id, building: 'b1', level, kind: 'room', name: id.toUpperCase() } })
const dev = (id: string, pt: Pt, extra: object = {}) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: pt }, properties: { id, building: 'b1', level: 0, type: 'ap', name: id, ip: `10.0.1.1${id.length}`, status: 'up', room: '', ...extra } })

// Gedung 30×30 m; lantai 2 hanya separuh kiri (0..15 m)
function seed() {
  ydoc.transact(() => {
    for (const k of Object.keys(maps) as (keyof typeof maps)[]) for (const key of [...maps[k].keys()]) maps[k].delete(key)
    maps.buildings.set('b1', { id: 'b1', name: 'G', center: P(15, 15), outline: rectRing(P(0, 0), P(30, 30)), zoom: 19, floors: [{ level: 0, name: 'L1' }, { level: 1, name: 'L2', outline: rectRing(P(0, 0), P(15, 30)) }] })
    const r1 = room('r1', 0, P(2, 2), P(8, 8))
    maps.rooms.set('r1', r1)
    for (const d of [dev('d1', P(4, 4)), dev('d2', P(6, 6), { type: 'switch' })]) maps.devices.set(d.properties.id, d)
    maps.links.set('l1', { id: 'l1', a: 'd1', b: 'd2', kind: 'utp', via: [P(5, 4)] })
    maps.doors.set('o1', { type: 'Feature', geometry: { type: 'LineString', coordinates: [P(2, 4), P(2, 5)] }, properties: { id: 'o1', building: 'b1', level: 0, room: 'r1', width: 1 } })
  }, SEED)
  undoManager.clear()
}

provider.synced = true
provider.disconnect()
seed()
await useDataStore.getState().load()

const D = () => useDataStore.getState().data!
const snap = () => JSON.stringify([D().rooms, D().devices, D().doors, D().links])
const builtin = (name: string) => BUILTIN_STAMPS.find((s) => s.name.startsWith(name))!
const roomPts = (id: string) => open(D().rooms.features.find((f) => f.properties.id === id)!.geometry.coordinates[0] as Pt[])

describe('stamp bawaan', () => {
  it('Kelas 8×9 m: ukuran & pusat tepat, AP + pintu, satu undo', () => {
    seed()
    const before = snap()
    const at = P(15, 15)
    const r = placeMany('b1', 0, [{ stamp: builtin('Kelas'), at }])
    expect(r.placed).toBe(1)
    const rid = r.ids.find((id) => D().rooms.features.some((f) => f.properties.id === id))!
    const s = sizeM(roomPts(rid))
    expect(s.w).toBeCloseTo(8, 6)
    expect(s.h).toBeCloseTo(9, 6)
    const c = center(roomPts(rid))
    expect(c[0]).toBeCloseTo(at[0], 9)
    expect(c[1]).toBeCloseTo(at[1], 9)
    const ap = D().devices.features.filter((f) => r.ids.includes(f.properties.id))
    expect(ap.map((f) => f.properties.type)).toEqual(['ap'])
    expect(ap[0].properties.room).toBe(D().rooms.features.find((f) => f.properties.id === rid)!.properties.name)
    expect(D().devices.features.filter((f) => f.properties.ip === ap[0].properties.ip)).toHaveLength(1) // IP baru, tidak bentrok
    expect(D().doors.features.filter((f) => f.properties.room === rid)).toHaveLength(1)
    expect(undoManager.undoStack.length).toBe(1)
    undoManager.undo()
    expect(snap()).toBe(before)
  })

  it('Lab: switch + 2 AP, kabel switch→AP ikut dibuat', () => {
    seed()
    const r = placeMany('b1', 0, [{ stamp: builtin('Lab'), at: P(20, 20) }])
    const devs = D().devices.features.filter((f) => r.ids.includes(f.properties.id))
    expect(devs.map((f) => f.properties.type).sort()).toEqual(['ap', 'ap', 'switch'])
    const sw = devs.find((f) => f.properties.type === 'switch')!.properties.id
    const links = D().links.filter((l) => l.a === sw || l.b === sw)
    expect(links).toHaveLength(2)
    expect(undoManager.undoStack.length).toBe(1)
  })

  it('Ruang server: router, switch, server di rak yang sama', () => {
    seed()
    const r = placeMany('b1', 0, [{ stamp: builtin('Ruang server'), at: P(20, 20) }])
    const devs = D().devices.features.filter((f) => r.ids.includes(f.properties.id))
    expect(devs.map((f) => f.properties.type).sort()).toEqual(['router', 'server', 'switch'])
    expect(new Set(devs.map((f) => f.properties.rack))).toEqual(new Set(['Rak 1']))
    expect(undoManager.undoStack.length).toBe(1)
  })

  it('di luar bentuk lantai: ditolak utuh, tanpa tulisan', () => {
    seed()
    const before = snap()
    expect(placeMany('b1', 0, [{ stamp: builtin('Koridor'), at: P(28, 15) }]).ids).toEqual([]) // koridor 20 m melewati tepi
    expect(placeMany('b1', 1, [{ stamp: builtin('Toilet'), at: P(22, 15) }]).ids).toEqual([]) // lantai 2 hanya separuh kiri
    expect(placeMany('b1', 7, [{ stamp: builtin('Toilet'), at: P(10, 15) }]).ids).toEqual([]) // lantai tidak ada
    expect(snap()).toBe(before)
    expect(undoManager.undoStack.length).toBe(0)
  })
})

describe('stamp dari pilihan', () => {
  it('translasi tepat; pintu, kabel (+ titik belok) ikut; perangkat dapat IP baru; satu undo', () => {
    seed()
    const st = stampFromSelection(D(), ['r1', 'd1', 'd2'], 'Ruang uji')!
    expect(st.rooms).toHaveLength(1)
    expect(st.doors).toHaveLength(1)
    expect(st.links).toHaveLength(1)
    const c0 = center([...roomPts('r1'), P(4, 4), P(6, 6)])
    const before = snap()
    const at = P(17, 12)
    const r = placeMany('b1', 0, [{ stamp: st, at }])
    const dx = at[0] - c0[0], dy = at[1] - c0[1]
    const rid = r.ids.find((id) => D().rooms.features.some((f) => f.properties.id === id))!
    roomPts(rid).forEach((p, i) => {
      expect(p[0]).toBeCloseTo(roomPts('r1')[i][0] + dx, 9)
      expect(p[1]).toBeCloseTo(roomPts('r1')[i][1] + dy, 9)
    })
    const nd = D().devices.features.filter((f) => r.ids.includes(f.properties.id))
    expect(nd).toHaveLength(2)
    expect(nd.every((f) => !['10.0.1.12'].includes(f.properties.ip))).toBe(true)
    const l = D().links.find((x) => x.id !== 'l1')!
    expect(new Set([l.a, l.b])).toEqual(new Set(nd.map((f) => f.properties.id)))
    expect(l.via![0][0]).toBeCloseTo(P(5, 4)[0] + dx, 9)
    expect(l.via![0][1]).toBeCloseTo(P(5, 4)[1] + dy, 9)
    expect(D().doors.features.filter((f) => f.properties.room === rid)).toHaveLength(1)
    expect(undoManager.undoStack.length).toBe(1)
    undoManager.undo()
    expect(snap()).toBe(before)
  })

  it('tanpa ruangan/perangkat → null', () => {
    seed()
    expect(stampFromSelection(D(), [], 'x')).toBeNull()
    expect(stampFromSelection(D(), ['l1', 'o1'], 'x')).toBeNull()
  })
})

describe('penyimpanan localStorage', () => {
  it('rusak / versi salah / bukan array → []', () => {
    mem.set(STAMPS_KEY, '{rusak')
    expect(loadStamps()).toEqual([])
    mem.set(STAMPS_KEY, JSON.stringify({ v: 2, stamps: [] }))
    expect(loadStamps()).toEqual([])
    mem.set(STAMPS_KEY, JSON.stringify({ v: 1, stamps: 'x' }))
    expect(loadStamps()).toEqual([])
    mem.set(STAMPS_KEY, JSON.stringify({ v: 1, stamps: [{ id: 'a', name: 'A', rooms: [{ pts: [[0, 'x']] }], devices: [], doors: [], links: [] }] }))
    expect(loadStamps()).toEqual([]) // entri dengan angka tidak valid dibuang
    mem.set(STAMPS_KEY, JSON.stringify({ v: 1, stamps: [{ id: 'a', name: 'A', rooms: [], devices: [{ type: 'foo', at: [0, 0] }], doors: [], links: [] }] }))
    expect(loadStamps()).toEqual([]) // jenis perangkat tak dikenal dibuang
  })

  it('simpan → muat ulang sama; hapus ikut tersimpan', () => {
    mem.clear()
    seed()
    const st = stampFromSelection(D(), ['r1'], 'Ruang A')!
    useStamps.getState().add(st)
    expect(loadStamps()).toEqual([st])
    useStamps.getState().remove(st.id)
    expect(loadStamps()).toEqual([])
  })

  it('localStorage melempar: tidak crash, tetap di memori', () => {
    const orig = globalThis.localStorage
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('diblokir') }, setItem: () => { throw new Error('diblokir') } })
    expect(loadStamps()).toEqual([])
    seed()
    const st = stampFromSelection(D(), ['r1'], 'B')!
    expect(() => useStamps.getState().add(st)).not.toThrow()
    expect(useStamps.getState().custom.some((s) => s.id === st.id)).toBe(true)
    vi.stubGlobal('localStorage', orig)
  })
})

describe('registry', () => {
  it('id stamp-*, pintasan G tidak bentrok RESERVED, shortcut tampil', () => {
    const all = [...stampActions, ...arrayActions]
    expect(all.every((a) => a.id.startsWith('stamp-'))).toBe(true)
    const res = new Set(RESERVED.map(normKey))
    expect(all.flatMap((a) => a.keys ?? []).filter((k) => res.has(normKey(k)))).toEqual([])
    const g = all.find((a) => a.keys?.includes('g'))!
    expect(g.shortcut).toBe('G')
  })
  it('larik dari pilihan yang memuat item lantai lain (mis. dari penanda isu): hanya item lantai ini yang diulang', async () => {
    seed()
    ydoc.transact(() => { const x = dev('dx', P(20, 20)); x.properties.level = 1; maps.devices.set('dx', x) }, SEED)
    const { useEditor } = await import('../src/editorStore')
    const { useMapStore } = await import('../src/store')
    const { runRepeat, useArrayParams } = await import('../src/stampActions')
    useMapStore.setState({ buildingId: 'b1', level: 0 })
    useEditor.setState({ editing: true, mode: 'rooms', selectedIds: ['d1', 'dx'], notice: '' })
    useArrayParams.getState().set({ n: 2, dx: 2, dy: 0 })
    const n = () => useDataStore.getState().data!.devices.features.length, before = n()
    runRepeat()
    expect(useEditor.getState().notice).toBe('')
    expect(n()).toBe(before + 2)
    useEditor.setState({ editing: false, selectedIds: [] })
  })
  it('G di 3D: tidak menaruh (kursor 3D ≠ titik 2D), beri pesan', async () => {
    seed()
    const { useEditor, usePointer } = await import('../src/editorStore')
    const { setTwinPicker } = await import('../src/components/twin3dEdit')
    useStamps.getState().arm(BUILTIN_STAMPS[0].id)
    usePointer.setState({ p: P(20, 20) })
    const n = () => useDataStore.getState().data!.rooms.features.length, before = n()
    setTwinPicker(() => null)
    try { stampActions.find((a) => a.id === 'stamp-place')!.run() } finally { setTwinPicker(null) }
    expect(n()).toBe(before)
    expect(useEditor.getState().notice).toMatch(/hanya di 2D/)
    useStamps.getState().arm(null)
  })
})
