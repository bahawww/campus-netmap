import { describe, expect, it, vi } from 'vitest'
import { rectRing, type Pt } from '../src/geo'

// collab.ts membuka WebSocket saat diimpor: arahkan ke port mati (store tetap jalan lokal di Y.Doc)
vi.stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { useDataStore } = await import('../src/dataStore')
const { useEditor, marqueeIds, nudgeStep, mods } = await import('../src/editorStore')
const { useMapStore } = await import('../src/store')
const { maps, ydoc, provider, undoManager } = await import('../src/collab')
const { selActions, coreActions } = await import('../src/editorCoreActions')
const { RESERVED, normKey } = await import('../src/editorKeys')
const L = await import('../src/editorLayers')

const ring = (pts: Pt[]) => [[...pts, pts[0]]]
const room = (id: string, a: Pt, b: Pt) => ({ type: 'Feature' as const, geometry: { type: 'Polygon' as const, coordinates: ring(rectRing(a, b)) }, properties: { id, building: 'b1', level: 0, kind: 'room' as const, name: id } })
const dev = (id: string, pt: Pt, type: 'ap' | 'switch' = 'ap') => ({ type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: pt }, properties: { id, building: 'b1', level: 0, type, name: id, ip: `10.0.0.${id.length}${id.charCodeAt(1)}`, status: 'up' as const, room: '' } })
const put = (items: { id: string; v: unknown }[], m: Map<string, unknown>) => { m.clear(); items.forEach((i) => m.set(i.id, i.v)) }

function seed({ rooms = [] as ReturnType<typeof room>[], devices = [] as ReturnType<typeof dev>[], links = [] as { id: string; a: string; b: string; kind: 'utp'; via?: Pt[] }[], doors = [] as { id: string; pts: Pt[]; room: string }[] } = {}) {
  ydoc.transact(() => {
    put([{ id: 'b1', v: { id: 'b1', name: 'G', center: [0.001, 0.001], outline: rectRing([0, 0], [0.002, 0.002]), zoom: 19, floors: [{ level: 0, name: 'L1' }] } }], maps.buildings as never)
    put(rooms.map((v) => ({ id: v.properties.id, v })), maps.rooms as never)
    put(devices.map((v) => ({ id: v.properties.id, v })), maps.devices as never)
    put(links.map((l) => ({ id: l.id, v: l })), maps.links as never)
    put(doors.map((d) => ({ id: d.id, v: { type: 'Feature', geometry: { type: 'LineString', coordinates: d.pts }, properties: { id: d.id, building: 'b1', level: 0, room: d.room, width: 0.9 } } })), maps.doors as never)
  }, 'seed')
  useMapStore.setState({ buildingId: 'b1', level: 0 })
  useEditor.setState({ editing: true, mode: 'rooms', shape: 'building', tool: 'select', selectedIds: [], draft: [], toolLock: false, grid: 0, notice: '' })
  L.useEditorLayers.getState().reset()
  mods.shift = false
  mods.alt = false
}
const D = () => useDataStore.getState().data!
const sorted = (a: string[]) => [...a].sort()

provider.synced = true
provider.disconnect()
seed()
await useDataStore.getState().load()

describe('F01 kunci alat', () => {
  it('bawaan mati: alat kembali ke Pilih sesudah satu ruangan', () => {
    seed()
    expect(useEditor.getState().toolLock).toBe(false)
    const e = useEditor.getState()
    e.setTool('rect'); e.mapClick([0.0001, 0.0001]); e.mapClick([0.0003, 0.0003])
    expect(useEditor.getState().tool).toBe('select')
  })
  it('terkunci: alat kotak tetap aktif, ruangan baru terpilih', () => {
    seed()
    const run = selActions.find((a) => a.id === 'sel-tool-lock')!
    expect(run.keys).toEqual(['q'])
    run.run()
    expect(useEditor.getState().toolLock).toBe(true)
    const e = useEditor.getState()
    e.setTool('rect')
    e.mapClick([0.0001, 0.0001]); e.mapClick([0.0003, 0.0003])
    expect(useEditor.getState().tool).toBe('rect')
    const first = useEditor.getState().selectedIds
    expect(first).toHaveLength(1)
    useEditor.getState().mapClick([0.0005, 0.0001]); useEditor.getState().mapClick([0.0007, 0.0003])
    expect(useEditor.getState().tool).toBe('rect')
    expect(D().rooms.features).toHaveLength(2)
    expect(useEditor.getState().selectedIds).not.toEqual(first)
    // poligon juga
    useEditor.getState().setTool('poly')
    for (const p of [[0.001, 0.001], [0.0012, 0.001], [0.0012, 0.0012]] as Pt[]) useEditor.getState().mapClick(p)
    useEditor.getState().finishPoly()
    expect(useEditor.getState().tool).toBe('poly')
    expect(useEditor.getState().selectedIds).toHaveLength(1)
    run.run()
    expect(useEditor.getState().toolLock).toBe(false)
  })
})

describe('F02 susun perangkat', () => {
  it('sebar horizontal 3 AP: jarak titik tengah sama, satu undo', () => {
    seed({ devices: [dev('a1', [0.0002, 0.0005]), dev('a2', [0.00031, 0.0006]), dev('a3', [0.0009, 0.0004])] })
    useEditor.setState({ selectedIds: ['a1', 'a2', 'a3'] })
    expect(coreActions.find((a) => a.id === 'arrange-dist-h')!.enabled()).toBe(true)
    undoManager.stopCapturing()
    const n = undoManager.undoStack.length
    useEditor.getState().arrange('distH')
    expect(undoManager.undoStack.length).toBe(n + 1)
    const x = ['a1', 'a2', 'a3'].map((id) => D().devices.features.find((f) => f.properties.id === id)!.geometry.coordinates[0])
    expect(Math.abs((x[1] - x[0]) - (x[2] - x[1]))).toBeLessThan(1e-9)
    expect(x[0]).toBeCloseTo(0.0002, 12)
    expect(x[2]).toBeCloseTo(0.0009, 12)
  })
  it('campuran: rata kiri ruangan + perangkat; perangkat di dalam ruangan terpilih ikut; satu undo', () => {
    seed({ rooms: [room('r1', [0.0004, 0.0004], [0.0006, 0.0006])], devices: [dev('in', [0.0005, 0.0005]), dev('out', [0.0009, 0.0009])] })
    useEditor.setState({ selectedIds: ['r1', 'out', 'in'] })
    expect(coreActions.find((a) => a.id === 'arrange-left')!.enabled()).toBe(true)
    expect(coreActions.find((a) => a.id === 'arrange-dist-h')!.enabled()).toBe(false) // 'in' ikut ruangan: hanya 2 item
    undoManager.stopCapturing()
    const n = undoManager.undoStack.length
    useEditor.getState().arrange('right')
    expect(undoManager.undoStack.length).toBe(n + 1)
    const pt = (id: string) => D().devices.features.find((f) => f.properties.id === id)!.geometry.coordinates
    const rx = D().rooms.features[0].geometry.coordinates[0].map((p) => p[0])
    expect(Math.max(...rx)).toBeCloseTo(0.0009, 12)
    expect(pt('in')[0]).toBeCloseTo(0.0008, 12)
    expect(pt('out')[0]).toBeCloseTo(0.0009, 12)
  })
  it('perangkat saja tidak mengaktifkan samakan ukuran', () => {
    seed({ devices: [dev('a1', [0.0002, 0.0005]), dev('a2', [0.0003, 0.0006])] })
    useEditor.setState({ selectedIds: ['a1', 'a2'] })
    expect(coreActions.find((a) => a.id === 'match-w')!.enabled()).toBe(false)
    expect(coreActions.find((a) => a.id === 'arrange-left')!.enabled()).toBe(true)
  })
})

describe('F16 kotak pilih', () => {
  const S = () => seed({
    rooms: [room('rin', [0.0002, 0.0002], [0.0004, 0.0004]), room('rhalf', [0.0005, 0.0002], [0.0009, 0.0004])],
    devices: [dev('d1', [0.0003, 0.0003]), dev('d2', [0.00085, 0.0003], 'switch')],
    links: [{ id: 'l1', a: 'd1', b: 'd2', kind: 'utp' }],
    doors: [{ id: 'o1', pts: [[0.00025, 0.0002], [0.00035, 0.0002]], room: 'rin' }],
  })
  const box = { minX: 0.0001, maxX: 0.0006, minY: 0.0001, maxY: 0.0005 }
  it('terlingkup: hanya yang penuh di dalam kotak (termasuk pintu)', () => {
    S()
    expect(sorted(marqueeIds(box, 'enclosed'))).toEqual(['d1', 'o1', 'rin'])
  })
  it('bersilangan: yang tersentuh ikut, termasuk kabel', () => {
    S()
    expect(sorted(marqueeIds(box, 'crossing'))).toEqual(['d1', 'l1', 'o1', 'rhalf', 'rin'])
    // kotak di dalam ruangan (tanpa sudut ruangan di dalamnya) tetap kena
    expect(sorted(marqueeIds({ minX: 0.0006, maxX: 0.0007, minY: 0.00025, maxY: 0.00035 }, 'crossing'))).toEqual(['l1', 'rhalf'])
    expect(marqueeIds({ minX: 0.0006, maxX: 0.0007, minY: 0.00025, maxY: 0.00035 }, 'enclosed')).toEqual([])
  })
  it('layer tersembunyi/terkunci dilewati', () => {
    S()
    L.useEditorLayers.getState().set('link', { visible: false })
    L.useEditorLayers.getState().set('door', { locked: true })
    expect(sorted(marqueeIds(box, 'crossing'))).toEqual(['d1', 'rhalf', 'rin'])
  })
  it('tambah lalu kurangi (Shift+Alt)', () => {
    S()
    useEditor.setState({ selectedIds: ['d2'] })
    useEditor.getState().marquee(box)
    expect(sorted(useEditor.getState().selectedIds)).toEqual(['d1', 'd2', 'o1', 'rin'])
    useEditor.getState().marquee(box, 'crossing', 'sub')
    expect(useEditor.getState().selectedIds).toEqual(['d2'])
  })
})

describe('F18 langkah geser', () => {
  it('grid aktif = langkah grid (Shift 10×), selain itu 0,5 / 5 m', () => {
    expect(nudgeStep(0, false)).toBe(0.5)
    expect(nudgeStep(0, true)).toBe(5)
    expect(nudgeStep(1, false)).toBe(1)
    expect(nudgeStep(0.5, true)).toBe(5)
    expect(nudgeStep(2, true)).toBe(20)
  })
})

describe('F11 kabel kipas', () => {
  it('Shift+klik tujuan: perangkat asal tetap', () => {
    seed({ devices: [dev('sw', [0.0003, 0.0003], 'switch'), dev('a1', [0.0005, 0.0005]), dev('a2', [0.0007, 0.0007])] })
    const e = useEditor.getState()
    e.setTool('link')
    e.linkClick('sw')
    mods.shift = true
    useEditor.getState().linkClick('a1')
    expect(useEditor.getState().linkFrom).toBe('sw')
    useEditor.getState().linkClick('a2')
    mods.shift = false
    expect(useEditor.getState().linkFrom).toBe('sw')
    expect(D().links.map((l) => [l.a, l.b])).toEqual([['sw', 'a1'], ['sw', 'a2']])
    // klik biasa menutup
    useEditor.getState().linkClick('a2') // pasangan sudah ada: tidak dibuat, asal dilepas
    expect(useEditor.getState().linkFrom).toBe(null)
  })
})

describe('F17 balik pilihan & isi ruangan', () => {
  it('Mod+I membalik pilihan; isi ruangan = perangkat + pintu di dalamnya', () => {
    seed({
      rooms: [room('r1', [0.0002, 0.0002], [0.0004, 0.0004]), room('r2', [0.0006, 0.0002], [0.0008, 0.0004])],
      devices: [dev('in', [0.0003, 0.0003]), dev('out', [0.0009, 0.0009])],
      doors: [{ id: 'o1', pts: [[0.00025, 0.0002], [0.00035, 0.0002]], room: 'r1' }],
    })
    useEditor.setState({ selectedIds: ['r1', 'out'] })
    const inv = selActions.find((a) => a.id === 'sel-invert')!
    expect(inv.keys).toEqual(['Mod+i'])
    inv.run()
    expect(sorted(useEditor.getState().selectedIds)).toEqual(['in', 'r2'])
    useEditor.setState({ selectedIds: ['r1'] })
    const c = selActions.find((a) => a.id === 'sel-room-contents')!
    expect(c.enabled()).toBe(true)
    c.run()
    expect(sorted(useEditor.getState().selectedIds)).toEqual(['in', 'o1'])
    expect(c.enabled()).toBe(false)
  })
})

describe('registry selActions', () => {
  it('keys tidak bertabrakan dengan RESERVED atau sesamanya, dan punya label pintasan', () => {
    const R = new Set(RESERVED.map(normKey))
    const ks = selActions.flatMap((a) => (a.keys ?? []).map(normKey))
    expect(ks.filter((k) => R.has(k))).toEqual([])
    expect(new Set(ks).size).toBe(ks.length)
    for (const a of selActions) { expect(a.id.startsWith('sel-')).toBe(true); if (a.keys) expect(a.shortcut).toBeTruthy() }
  })
})
