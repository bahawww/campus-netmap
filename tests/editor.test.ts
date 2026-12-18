import { stubGlobal } from './helpers/jestCompat'
import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { pointInBuilding, inBuilding, rectRing, type Pt } from '../src/geo'

// collab.ts membuka WebSocket saat diimpor: beri location palsu ke port mati (store tetap jalan lokal di Y.Doc)
stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { useDataStore } = require('../src/dataStore')
const { useEditor } = require('../src/editorStore')
const { useMapStore } = require('../src/store')
const { maps, ydoc, provider } = require('../src/collab')
// outline 0..0.002 dengan halaman dalam di tengah (pusat jatuh di lubang)
const OUT = rectRing([0, 0], [0.002, 0.002])
const HOLE = rectRing([0.0005, 0.0005], [0.0015, 0.0015])
const ring = (pts: Pt[]) => [[...pts, pts[0]]]
const room = (id: string, locked?: boolean) => ({ type: 'Feature' as const, geometry: { type: 'Polygon' as const, coordinates: ring(rectRing([0.0001, 0.0001], [0.0003, 0.0003])) }, properties: { id, building: 'b1', level: 0, kind: 'room' as const, name: 'Lab', ...(locked ? { locked } : {}) } })
const dev = (id: string, pt: Pt) => ({ type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: pt }, properties: { id, building: 'b1', level: 0, type: 'switch' as const, name: id, ip: '10.0.0.1', status: 'up' as const, room: '' } })

// Isi dokumen Yjs langsung; load() lalu memasang pengamat yang mengisi store dari dokumen itu
const put = (items: { id: string; v: unknown }[], m: Map<string, unknown>) => { m.clear(); items.forEach((i) => m.set(i.id, i.v)) }
function seed() {
  ydoc.transact(() => {
    put([{ id: 'b1', v: { id: 'b1', name: 'G', center: [0.001, 0.001], outline: OUT, holes: [HOLE], zoom: 19, floors: [{ level: 0, name: 'L1' }] } }], maps.buildings as never)
    put([room('r1', true), room('r2')].map((v) => ({ id: v.properties.id, v })), maps.rooms as never)
    put([dev('d1', [0.0018, 0.0018]), dev('d2', [0.0018, 0.0012])].map((v) => ({ id: v.properties.id, v })), maps.devices as never)
    ;(maps.links as never as Map<string, unknown>).clear()
    ;(maps.doors as never as Map<string, unknown>).clear()
  }, 'seed')
}
const D = () => useDataStore.getState().data!

provider.synced = true // tanpa server: anggap sudah sinkron
provider.disconnect()
seed()
beforeAll(async () => { await useDataStore.getState().load() })

describe('pointInBuilding', () => {
  it('pusat di halaman dalam: titik pengganti tetap di dalam gedung', () => {
    const b = { outline: OUT, holes: [HOLE] }
    const p = pointInBuilding(b)!
    expect(p).not.toBeNull()
    expect(inBuilding(p, b)).toBe(true)
  })
})

describe('editor store', () => {
  it('moveDevices semua atau tidak sama sekali', () => {
    seed()
    const before = JSON.stringify(D().devices)
    expect(useDataStore.getState().moveDevices([['d1', [0.0018, 0.0019]], ['d2', [0.5, 0.5]]])).toBe(false)
    expect(JSON.stringify(D().devices)).toBe(before)
    expect(useDataStore.getState().moveDevices([['d1', [0.0018, 0.0019]], ['d2', [0.0018, 0.0013]]])).toBe(true)
    expect(D().devices.features[0].geometry.coordinates).toEqual([0.0018, 0.0019])
  })

  it('updateRoom: terkunci menolak ubahan, tetap boleh buka kunci', () => {
    seed()
    useDataStore.getState().updateRoom('r1', { name: 'X' })
    expect(D().rooms.features[0].properties.name).toBe('Lab')
    useDataStore.getState().updateRoom('r1', { locked: undefined })
    useDataStore.getState().updateRoom('r1', { name: 'X' })
    expect(D().rooms.features[0].properties.name).toBe('X')
  })

  it('nudge melewati ruangan terkunci dan memberi catatan', () => {
    seed()
    useMapStore.setState({ buildingId: 'b1', level: 0 })
    useEditor.setState({ editing: true, mode: 'rooms', selectedIds: ['r1', 'r2'] })
    const x = (id: string) => D().rooms.features.find((f) => f.properties.id === id)!.geometry.coordinates[0][0][0]
    const [x1, x2] = [x('r1'), x('r2')]
    useEditor.getState().nudge(1, 0)
    expect(x('r1')).toBe(x1)
    expect(x('r2')).toBeGreaterThan(x2)
    expect(useEditor.getState().notice).toMatch(/terkunci dilewati/)
  })

  it('tempel ke lantai lain: posisi asal, IP baru, ruangan ikut', () => {
    seed()
    useDataStore.getState().updateBuilding('b1', { floors: [{ level: 0, name: 'L1' }, { level: 1, name: 'L2' }] })
    useMapStore.setState({ buildingId: 'b1', level: 0 })
    const [d3] = useDataStore.getState().addDevices('b1', 0, [{ type: 'ap', pt: [0.0002, 0.0002] }])
    useEditor.setState({ editing: true, mode: 'rooms', selectedIds: ['r2', 'd1', d3] })
    useEditor.getState().copy()
    useMapStore.setState({ level: 1 })
    useEditor.getState().paste()
    const ids = useEditor.getState().selectedIds
    const r = D().rooms.features.find((f) => ids.includes(f.properties.id))!
    const d = D().devices.features.find((f) => ids.includes(f.properties.id) && f.properties.type === 'switch')!
    expect(r.properties.level).toBe(1)
    expect(r.geometry.coordinates).toEqual(room('r2').geometry.coordinates)
    expect(d.geometry.coordinates).toEqual([0.0018, 0.0018])
    expect(d.properties.ip).not.toBe('10.0.0.1')
    const ap = D().devices.features.find((f) => ids.includes(f.properties.id) && f.properties.type === 'ap')!
    expect(ap.properties.room).toBe(r.properties.name) // room = nama ruangan, dihitung ulang dari posisi
    // tempel kedua di lantai yang sama baru bergeser
    useEditor.getState().paste()
    const r2 = D().rooms.features.find((f) => useEditor.getState().selectedIds.includes(f.properties.id))!
    expect(r2.geometry.coordinates).not.toEqual(room('r2').geometry.coordinates)
  })

  it('selectNext memutar pilihan di lantai ini', () => {
    seed()
    useMapStore.setState({ buildingId: 'b1', level: 0 })
    useEditor.setState({ selectedIds: [] })
    const next = (d: 1 | -1) => { useEditor.getState().selectNext(d); return useEditor.getState().selectedIds }
    expect(next(1)).toEqual(['r1'])
    expect(next(-1)).toEqual(['d2'])
    expect(next(1)).toEqual(['r1'])
  })

  it('tangga: buat 3 lantai, geser satu lantai = semua ikut, ubah rentang, hapus semua', () => {
    seed()
    const ds = useDataStore.getState()
    ds.updateBuilding('b1', { floors: [{ level: 0, name: 'L1' }, { level: 1, name: 'L2' }, { level: 2, name: 'L3' }] })
    const pts = rectRing([0.0016, 0.0002], [0.0019, 0.0004])
    const id = ds.addStair('b1', 0, 2, { pts, shape: 'u' })!
    const copies = () => D().rooms.features.filter((f) => f.properties.kind === 'stair')
    expect(copies().map((f) => [f.properties.level, f.properties.shape, f.properties.name])).toEqual([[0, 'u', 'Tangga L1 – L3'], [1, 'u', 'Tangga L1 – L3'], [2, 'u', 'Tangga L1 – L3']])
    useDataStore.getState().setPts([[id, pts.map(([x, y]) => [x - 0.0001, y] as Pt)]])
    expect(new Set(copies().map((f) => JSON.stringify(f.geometry))).size).toBe(1)
    expect(copies()[2].geometry.coordinates[0][0][0]).toBeCloseTo(0.0015)
    const sid = copies()[0].properties.stair!
    useDataStore.getState().setStairRange(sid, 0, 1)
    expect(copies().map((f) => [f.properties.level, f.properties.name])).toEqual([[0, 'Tangga L1 – L2'], [1, 'Tangga L1 – L2']])
    useMapStore.setState({ buildingId: 'b1', level: 0 })
    useEditor.setState({ selectedIds: [id] })
    useEditor.getState().deleteSelected()
    expect(copies()).toEqual([])
  })

  it('tangga pintar: klik ganda = ukuran ideal, kotak kecil diperbesar sendiri, Otomatis tidak disimpan, straight disimpan, tanpa peringatan ukuran', async () => {
    const { stairInfo, stairSpec } = await import('../src/stairs')
    const { findIssues } = await import('../src/checks')
    seed()
    const ds = useDataStore.getState()
    ds.updateBuilding('b1', { floors: [{ level: 0, name: 'L1' }, { level: 1, name: 'L2' }] })
    useMapStore.setState({ buildingId: 'b1', level: 0 })
    const stairsNow = () => D().rooms.features.filter((f) => f.properties.kind === 'stair')
    const fitOf = (f: ReturnType<typeof stairsNow>[number]) => stairSpec(f.properties, f.geometry.coordinates[0], stairInfo(D().rooms.features).get(f.properties.id))!.layout.fit
    const ed = useEditor.getState
    ed().setTool('stair')
    expect(ed().stairKind).toBe('auto')
    const a: Pt = [0.0003, 0.0018]
    ed().mapClick(a); ed().mapClick(a) // klik ganda di titik yang sama
    expect(ed().notice).toBe('')
    const one = stairsNow()
    expect(one).toHaveLength(2)
    expect(one[0].properties.shape).toBeUndefined()
    expect(fitOf(one[0])).toBe('ok')
    // klik lalu Enter (finishPoly) juga menaruh tangga ukuran ideal
    ed().setTool('stair'); ed().mapClick([0.0003, 0.0004]); ed().finishPoly()
    expect(stairsNow()).toHaveLength(4)
    // kotak ±1 × 1 m: terlalu kecil → diperbesar dari klik pertama, tetap di dalam denah
    ed().setTool('stair')
    const b: Pt = [0.0017, 0.0002]
    ed().mapClick(b); ed().mapClick([b[0] + 0.000009, b[1] + 0.000009])
    const drawn = stairsNow().filter((f) => !one.concat(stairsNow().slice(2, 4)).includes(f))
    expect(drawn).toHaveLength(2)
    expect(fitOf(drawn[0])).toBe('ok')
    expect(drawn[0].geometry.coordinates[0].some((p) => Math.abs(p[0] - b[0]) < 1e-12 && Math.abs(p[1] - b[1]) < 1e-12)).toBe(true) // sudut klik pertama tetap
    // bentuk eksplisit disimpan, termasuk straight; tangga sempit tidak memberi peringatan ukuran di tab Periksa
    ds.addStair('b1', 0, 1, { pts: rectRing([0.0019, 0.0016], [0.00191, 0.00161]), shape: 'straight' })
    expect(stairsNow().filter((f) => f.properties.shape === 'straight')).toHaveLength(2)
    expect(findIssues(D()).filter((i) => i.text.startsWith('Tangga'))).toEqual([])
    // tidak ada ruang: klik ganda di sudut sempit → pesan ramah, tidak ada tangga baru
    const n = stairsNow().length
    ds.updateBuilding('b1', { floors: [{ level: 0, name: 'L1', outline: rectRing([0, 0], [0.00002, 0.00002]) }, { level: 1, name: 'L2' }] })
    ed().setTool('stair'); ed().mapClick([0.00001, 0.00001]); ed().mapClick([0.00001, 0.00001])
    expect(stairsNow()).toHaveLength(n)
    expect(ed().notice).toMatch(/tidak muat/)
  })

  // Dulu setStairRange tidak memeriksa `locked`: mempersempit rentang menghapus salinan tangga terkunci dan mengganti namanya.
  it('REGRESI: setStairRange tidak mengubah tangga terkunci (invarian 16)', () => {
    seed()
    const ds = useDataStore.getState()
    ds.updateBuilding('b1', { floors: [{ level: 0, name: 'L1' }, { level: 1, name: 'L2' }, { level: 2, name: 'L3' }] })
    const id = ds.addStair('b1', 0, 2, { pts: rectRing([0.0016, 0.0002], [0.0019, 0.0004]) })!
    useDataStore.getState().updateRoom(id, { locked: true })
    const copies = () => D().rooms.features.filter((f) => f.properties.kind === 'stair')
    const before = copies()
    expect(before.length).toBe(3)
    expect(before.every((f) => f.properties.locked)).toBe(true)
    useDataStore.getState().setStairRange(before[0].properties.stair!, 0, 1)
    expect(copies()).toEqual(before)
  })

  it('bantuan editor tampil di dalam panel editor (tanpa Dialog di dok/bilah status)', async () => {
    const toolbarSrc = readFileSync(new URL('../src/components/Toolbar.tsx', import.meta.url), 'utf8')
    expect(toolbarSrc).not.toContain('<Dialog')
    const hudSrc = readFileSync(new URL('../src/components/Hud.tsx', import.meta.url), 'utf8')
    expect(hudSrc).not.toContain('<Dialog')
    expect(hudSrc).toContain('ed.setHelp(!ed.help)')

    const panelSrc = readFileSync(new URL('../src/components/EditorPanel.tsx', import.meta.url), 'utf8')
    expect(panelSrc).toContain('ed.help ?')
    expect(panelSrc).toContain('<HelpPanel')

    const shortcutsSrc = readFileSync(new URL('../src/components/editorShortcuts.ts', import.meta.url), 'utf8')
    const toolsSrc = readFileSync(new URL('../src/editorTools.ts', import.meta.url), 'utf8')
    expect(toolsSrc).toContain("['?']")
    expect(toolsSrc).toContain('ed().setHelp(!ed().help)')
    expect(shortcutsSrc).toContain('if (s.help) s.setHelp(false)')

    useEditor.setState({ editing: true, help: false })
    useEditor.getState().setHelp(true)
    expect(useEditor.getState().help).toBe(true)

    const { default: HelpPanel } = await import('../src/components/editor/HelpPanel')
    const helpHtml = renderToStaticMarkup(createElement(HelpPanel, { onClose: () => useEditor.getState().setHelp(false) }))
    expect(helpHtml).toContain('Bantuan &amp; pintasan editor')
    expect(helpHtml).toContain('Fitur penting')
    expect(helpHtml).toContain('Pintasan keyboard')
    expect(helpHtml).toContain('Kembali')
    expect(helpHtml).toContain('Bantuan &amp; pintasan')
    expect(helpHtml).not.toContain('<dialog')

    // Keluar mode edit mereset state bantuan
    useEditor.getState().setEditing(false)
    expect(useEditor.getState().help).toBe(false)
  })
})
