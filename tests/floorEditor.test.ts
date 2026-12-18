import { stubGlobal } from './helpers/jestCompat'
import { rectRing, type Pt } from '../src/geo'

// Mode Bentuk lantai: gambar (brect/bpoly), geser/ubah sudut, putar lewat setFloorShape; ditolak dengan alasan; undo/redo
stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { useDataStore } = require('../src/dataStore')
const { useEditor, othersBoxes, snapPoint } = require('../src/editorStore')
const { useMapStore } = require('../src/store')
const { maps, ydoc, provider, undoManager, undo, redo } = require('../src/collab')
const BIG = rectRing([0, 0], [0.002, 0.002])
const SMALL = rectRing([0, 0], [0.001, 0.001])
const ring = (pts: Pt[]) => [[...pts, pts[0]]]
const room = (id: string, level: number, pts: Pt[]) => ({ type: 'Feature' as const, geometry: { type: 'Polygon' as const, coordinates: ring(pts) }, properties: { id, building: 'b1', level, kind: 'room' as const, name: id } })
const put = (items: { id: string; v: unknown }[], m: Map<string, unknown>) => { m.clear(); items.forEach((i) => m.set(i.id, i.v)) }
function seed(floors: unknown[], rooms: ReturnType<typeof room>[] = []) {
  ydoc.transact(() => {
    put([{ id: 'b1', v: { id: 'b1', name: 'G', center: [0.001, 0.001], outline: BIG, zoom: 19, floors } }], maps.buildings as never)
    put(rooms.map((v) => ({ id: v.properties.id, v })), maps.rooms as never)
    put([], maps.devices as never)
    ;(maps.links as never as Map<string, unknown>).clear()
    ;(maps.doors as never as Map<string, unknown>).clear()
  }, 'seed')
  undoManager.clear()
}
const S = () => useDataStore.getState()
const E = () => useEditor.getState()
const B = () => S().data!.buildings[0]
const own = (l = 0) => B().floors.find((f) => f.level === l)?.outline
provider.synced = true
provider.disconnect()
seed([{ level: 0, name: 'L1' }, { level: 1, name: 'L2' }])
beforeAll(async () => {
  await S().load()
})
const enter = (level = 0) => {
  useMapStore.setState({ buildingId: 'b1', level })
  E().setEditing(true)
  E().setMode('building')
  E().setShape('floor')
}

describe('mode Bentuk lantai', () => {
  it('gambar kotak dengan brect jadi bentuk lantai aktif (bukan gedung baru); undo/redo jalan', () => {
    seed([{ level: 0, name: 'L1' }, { level: 1, name: 'L2' }])
    enter()
    E().setTool('brect')
    expect(E().tool).toBe('brect') // setTool tidak mengembalikan target ke gedung
    E().mapClick([0.0001, 0.0001])
    E().mapClick([0.001, 0.001])
    expect(S().data!.buildings).toHaveLength(1)
    expect(own()).toHaveLength(4)
    expect(own(1)).toBeUndefined()
    expect(E().tool).toBe('select')
    undoManager.stopCapturing()
    undo()
    expect(own()).toBeUndefined()
    redo()
    expect(own()).toHaveLength(4)
  })
  it('poligon (bpoly) + Enter', () => {
    seed([{ level: 0, name: 'L1' }])
    enter()
    E().setTool('bpoly')
    for (const p of [[0.0001, 0.0001], [0.001, 0.0001], [0.0005, 0.001]] as Pt[]) E().mapClick(p)
    E().finishPoly()
    expect(own()).toHaveLength(3)
  })
  it('di luar denah gedung / tidak memuat ruangan: ditolak dengan alasan, data tetap', () => {
    seed([{ level: 0, name: 'L1' }], [room('r1', 0, rectRing([0.0012, 0.0012], [0.0015, 0.0015]))])
    enter()
    expect(E().setFloorShape(rectRing([0, 0], [0.003, 0.003]))).toBe(false)
    expect(E().notice).toMatch(/di dalam denah gedung/)
    expect(E().setFloorShape(SMALL)).toBe(false)
    expect(E().notice).toMatch(/memuat semua isi lantai/)
    expect(own()).toBeUndefined()
    expect(E().setFloorShape(rectRing([0.001, 0.001], [0.0018, 0.0018]))).toBe(true)
    expect(E().notice).toBe('')
  })
  it('geser (nudge) dan putar/balik hanya mengubah bentuk lantai; denah gedung dan ruangan tetap', () => {
    seed([{ level: 0, name: 'L1', outline: SMALL }], [room('r1', 0, rectRing([0.0002, 0.0002], [0.0004, 0.0004]))])
    enter()
    const b0 = JSON.stringify(B().outline), r0 = JSON.stringify(S().data!.rooms.features[0].geometry)
    E().nudge(5, 0)
    expect(own()![0][0]).toBeGreaterThan(SMALL[0][0])
    E().rotate(90)
    E().flip('h')
    expect(JSON.stringify(B().outline)).toBe(b0)
    expect(JSON.stringify(S().data!.rooms.features[0].geometry)).toBe(r0)
    expect(own()).toHaveLength(4)
  })
  it('lantai tanpa bentuk sendiri: geser/putar tidak mengubah apa pun, ada petunjuk', () => {
    seed([{ level: 0, name: 'L1' }])
    enter()
    const b0 = JSON.stringify(B())
    E().rotate(90)
    expect(E().notice).toMatch(/bentuk sendiri/)
    E().nudge(5, 0)
    expect(JSON.stringify(B())).toBe(b0)
  })
  it('target snap: gedung sendiri + bentuk lantai di bawah (bukan gedung lain); setMode mengembalikan target gedung', () => {
    seed([{ level: 0, name: 'L1', outline: SMALL }, { level: 1, name: 'L2' }])
    enter(1)
    const boxes = othersBoxes([])
    expect(boxes.some((b) => b.maxX === SMALL[2][0] && b.maxY === SMALL[2][1])).toBe(true) // onion skin lantai 1
    expect(boxes.some((b) => b.maxX === BIG[2][0])).toBe(true) // selubung
    E().setMode('rooms')
    expect(E().shape).toBe('building')
    E().setEditing(false)
  })
  it('snap: titik sudut bentuk lantai yang sedang diseret tidak menarik dirinya sendiri', () => {
    const INSET = rectRing([0.0003, 0.0003], [0.0008, 0.0008]) // tidak menyentuh sudut gedung
    seed([{ level: 0, name: 'L1', outline: INSET }])
    enter()
    const v = INSET[2], p: Pt = [v[0] + 1e-8, v[1] + 1e-8]
    expect(snapPoint(p, 20).p).toEqual(p) // tanpa perbaikan: kembali ke v (Titik sudut)
    E().setMode('rooms') // mode ruangan: bentuk lantai tetap target snap untuk ruangan
    expect(snapPoint(p, 20).p).toEqual(v)
    E().setEditing(false)
  })
  it('tempel ke lantai bentuk lebih kecil: yang tidak muat dilewati dan dilaporkan', () => {
    seed([{ level: 0, name: 'L1', outline: SMALL }, { level: 1, name: 'L2' }], [room('kecil', 1, rectRing([0.0002, 0.0002], [0.0004, 0.0004])), room('besar', 1, rectRing([0.0012, 0.0012], [0.0018, 0.0018]))])
    E().setEditing(true)
    E().setMode('rooms')
    useMapStore.setState({ buildingId: 'b1', level: 1 })
    E().select(['kecil', 'besar'])
    E().copy()
    useMapStore.setState({ level: 0 })
    E().paste()
    const l0 = S().data!.rooms.features.filter((f) => f.properties.level === 0).map((f) => f.properties.name)
    expect(l0).toEqual(['kecil (salin)'])
    expect(E().notice).toMatch(/1 dari 2 item tidak muat/)
    E().setEditing(false)
  })
})
