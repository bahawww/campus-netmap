import fc from 'fast-check'
import { describe, expect, it, vi } from 'vitest'
import type { Tool } from '../../src/editorStore'
import { distM, floorShape, inBuilding, nearestOnRing, rectRing, type Pt } from '../../src/geo'
import { localFrame, localInto } from '../../src/components/twin3dGeom'
import { canEditIn3d, canPlaceDevices3d, computeDrag3dEntries, drag3dCancel, drag3dCommit, drag3dEnd, drag3dFrame, EDIT_3D_TOOLS, mapTwin3dClick, toLngLatFrame, type Drag3d } from '../../src/components/twin3dEdit'
import type { Building } from '../../src/types'

vi.stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { useDataStore } = await import('../../src/dataStore')
const { maps, provider, undo, undoManager, ydoc } = await import('../../src/collab')
const { useEditor, devicePt } = await import('../../src/editorStore')
const { useMapStore } = await import('../../src/store')
const { beginDragUndo, endDragUndo } = await import('../../src/dragAssist')
provider.synced = true
provider.disconnect()

const ANCHOR: Pt = [110.434, -7.053]
const ALL_TOOLS: Tool[] = ['select', 'rect', 'poly', 'void', 'stair', 'door', 'device', 'link', 'split', 'ruler', 'brect', 'bpoly']

function seedTwinEdit() {
  const sq = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]
  const b1: Building = {
    id: 'b1',
    name: 'Gedung Uji',
    center: [110.4341, -7.0531],
    zoom: 19,
    outline: sq(110.434, -7.0532, 110.4342, -7.053),
    floors: [
      { level: 0, name: 'Lantai 1' },
      { level: 1, name: 'Lantai 2', outline: sq(110.43402, -7.05318, 110.43418, -7.05302) },
    ],
  }
  ydoc.transact(() => {
    ;(maps.buildings as never as Map<string, unknown>).clear()
    ;(maps.buildings as never as Map<string, unknown>).set('b1', b1)
    ;(maps.rooms as never as Map<string, unknown>).clear()
    const devs = maps.devices as never as Map<string, unknown>
    devs.clear()
    devs.set('sw-1', { type: 'Feature', properties: { id: 'sw-1', building: 'b1', level: 0, type: 'switch', name: 'SW1', ip: '10.0.1.10', status: 'up' }, geometry: { type: 'Point', coordinates: [110.4341, -7.0531] } })
    devs.set('sw-2', { type: 'Feature', properties: { id: 'sw-2', building: 'b1', level: 1, type: 'switch', name: 'SW2', ip: '10.0.2.10', status: 'up' }, geometry: { type: 'Point', coordinates: [110.4341, -7.0531] } })
    ;(maps.links as never as Map<string, unknown>).clear()
    ;(maps.doors as never as Map<string, unknown>).clear()
  }, 'seed')
  undoManager.clear()
}

describe('twin3dEdit: konversi & pemetaan klik/seret 3D', () => {
  it('properti: round-trip toLocal ∘ toLngLatFrame ≈ identitas (< 1 mm)', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -500, max: 500, noNaN: true }),
        fc.double({ min: -500, max: 500, noNaN: true }),
        (x, y) => {
          const toLocal = localFrame(ANCHOR)
          const toLngLat = toLngLatFrame(ANCHOR)
          const ll = toLngLat([x, y])
          const back = toLocal(ll)
          expect(Math.hypot(back[0] - x, back[1] - y)).toBeLessThan(0.001)
          const ll2 = toLngLat(back)
          expect(distM(ll, ll2)).toBeLessThan(0.001)
        },
      ),
      { numRuns: 150 },
    )
  })

  it('properti: canEditIn3d hanya mengizinkan select/device/link/pin/ruler di mode ruangan', () => {
    fc.assert(
      fc.property(
        fc.boolean(),
        fc.constantFrom(...ALL_TOOLS),
        fc.constantFrom('rooms' as const, 'building' as const),
        fc.boolean(),
        fc.boolean(),
        (editing, tool, mode, focus, planMove) => {
          const got = canEditIn3d(editing, tool, mode, focus, planMove)
          if (!editing) expect(got).toBe(true)
          else expect(got).toBe(EDIT_3D_TOOLS.has(tool) && mode === 'rooms' && !focus && !planMove)
        },
      ),
      { numRuns: 150 },
    )
  })

  it('alat pin di mode edit ruangan tetap boleh 3D, tidak dipaksa ke 2D', () => {
    expect(canEditIn3d(true, 'pin', 'rooms', false, false)).toBe(true)
  })

  it('alat ruler di mode edit ruangan boleh 3D (penggaris twin), tidak dipaksa ke 2D', () => {
    expect(canEditIn3d(true, 'ruler', 'rooms', false, false)).toBe(true)
  })

  it('alat poligon/gambar tetap dipaksa ke 2D di mode edit 3D', () => {
    const poligon: Tool[] = ['rect', 'poly', 'void', 'stair', 'split', 'door', 'brect', 'bpoly']
    for (const tool of poligon) expect(canEditIn3d(true, tool, 'rooms', false, false), tool).toBe(false)
  })

  it('properti: mapTwin3dClick memetakan klik pelat/perangkat/kabel secara deterministik', () => {
    const toLngLat = toLngLatFrame(ANCHOR)
    fc.assert(
      fc.property(
        fc.double({ min: -50, max: 50, noNaN: true }),
        fc.double({ min: -50, max: 50, noNaN: true }),
        fc.integer({ min: 0, max: 5 }),
        fc.boolean(),
        (x, y, level, shiftKey) => {
          expect(mapTwin3dClick({ tool: 'device', hit: { kind: 'slab', level, at: [x, y] }, buildingId: 'b1', shiftKey, toLngLat }))
            .toEqual({ type: 'addDevice', buildingId: 'b1', level, pt: toLngLat([x, y]) })
          expect(mapTwin3dClick({ tool: 'device', hit: { kind: 'device', id: 'd1', level }, buildingId: 'b1', shiftKey, toLngLat }))
            .toEqual({ type: 'none' })
          expect(mapTwin3dClick({ tool: 'link', hit: { kind: 'device', id: 'd1', level }, buildingId: 'b1', shiftKey, toLngLat }))
            .toEqual({ type: 'linkClick', deviceId: 'd1' })
          expect(mapTwin3dClick({ tool: 'link', hit: { kind: 'slab', level, at: [x, y] }, buildingId: 'b1', shiftKey, toLngLat }))
            .toEqual({ type: 'none' })
          expect(mapTwin3dClick({ tool: 'select', hit: { kind: 'device', id: 'd1', level }, buildingId: 'b1', shiftKey, toLngLat }))
            .toEqual({ type: 'select', ids: ['d1'], toggle: shiftKey })
          expect(mapTwin3dClick({ tool: 'select', hit: { kind: 'slab', level, at: [x, y] }, cableId: 'l1', buildingId: 'b1', shiftKey, toLngLat }))
            .toEqual({ type: 'select', ids: ['l1'], toggle: shiftKey })
          expect(mapTwin3dClick({ tool: 'select', hit: { kind: 'slab', level, at: [x, y] }, cableId: null, buildingId: 'b1', shiftKey, toLngLat }))
            .toEqual({ type: 'clear' })
        },
      ),
      { numRuns: 100 },
    )
  })

  it('penolakan di luar bentuk lantai (invarian 20) & undo satu langkah per seret (invarian 23)', async () => {
    seedTwinEdit()
    await useDataStore.getState().load()
    const ds = useDataStore.getState()
    const D = () => useDataStore.getState().data!
    const b1 = D().buildings[0]

    // 1. addDevices di luar floorShape lantai 1 ditolak
    expect(ds.addDevices('b1', 1, [{ type: 'ap', pt: [110.434005, -7.053005] }])).toEqual([])
    // addDevices di dalam floorShape lantai 1 berhasil
    const added = ds.addDevices('b1', 1, [{ type: 'ap', pt: [110.4341, -7.0531] }])
    expect(added).toHaveLength(1)

    // 2. seret perangkat: computeDrag3dEntries + canPlaceDevices3d tidak menulis ke store
    const before = D().devices.features.find((f) => f.properties.id === 'sw-1')!.geometry.coordinates as Pt
    const badEntries = computeDrag3dEntries({ 'sw-1': before }, ['sw-1'], before, [110.435, -7.0531])
    expect(canPlaceDevices3d(b1, 0, badEntries)).toBe(false)
    expect(ds.moveDevices(badEntries)).toBe(false)
    expect(D().devices.features.find((f) => f.properties.id === 'sw-1')!.geometry.coordinates).toEqual(before)

    // 3. seret valid: tulis sekali saat dilepas → tepat 1 langkah undo
    undoManager.stopCapturing()
    const stackBefore = undoManager.undoStack.length
    const target: Pt = [110.43412, -7.05312]
    const goodEntries = computeDrag3dEntries({ 'sw-1': before }, ['sw-1'], before, target)
    expect(canPlaceDevices3d(b1, 0, goodEntries)).toBe(true)
    expect(ds.moveDevices(goodEntries)).toBe(true)
    expect(undoManager.undoStack.length).toBe(stackBefore + 1)
    expect(D().devices.features.find((f) => f.properties.id === 'sw-1')!.geometry.coordinates).toEqual(target)

    undo()
    expect(D().devices.features.find((f) => f.properties.id === 'sw-1')!.geometry.coordinates).toEqual(before)

    // 4. sambung kabel dua lantai (riser)
    const lid = ds.addLink('sw-1', 'sw-2', 'fiber')
    expect(lid).toBeTruthy()
    expect(D().links.some((l) => l.id === lid && l.a === 'sw-1' && l.b === 'sw-2')).toBe(true)
  })
})

// ── S2: snap 3D, pindah lantai, batal Esc ────────────────────────────────────
const ROOM: Pt[] = rectRing([110.43405, -7.05315], [110.43415, -7.05305])
async function seedRoom() {
  seedTwinEdit()
  ydoc.transact(() => {
    ;(maps.rooms as never as Map<string, unknown>).set('r1', { type: 'Feature', properties: { id: 'r1', building: 'b1', level: 0, kind: 'room', name: 'R1' }, geometry: { type: 'Polygon', coordinates: [[...ROOM, ROOM[0]]] } })
  }, 'seed')
  undoManager.clear()
  await useDataStore.getState().load()
  useMapStore.setState({ buildingId: 'b1', level: 0 })
  useEditor.setState({ editing: true, mode: 'rooms', tool: 'select', snapOn: true, wallMagnet: true, grid: 0 })
}
const near = (a: Pt, b: Pt) => expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeLessThan(1e-12)
const devAt = (id: string) => useDataStore.getState().data!.devices.features.find((f) => f.properties.id === id)!
// Lapisan palsu: pickPlane mengembalikan lng/lat langsung (toLngLat = identitas), per lantai
const fakeLayer = (pts: Record<number, Pt | null>, over: number | null = null) => ({
  pickPlane: vi.fn((_: unknown, lv: number) => pts[lv] ?? null),
  slabLevelAt: vi.fn(() => over),
  setDragPreview: vi.fn(),
  setEditGuides: vi.fn(),
})
const grabOf = (id: string): Drag3d => { const p = devAt(id).geometry.coordinates as Pt; return { ids: [id], level: devAt(id).properties.level, orig: { [id]: p }, startPt: p, lastEntries: null, moved: true } }
const frame = (g: Drag3d, layer: ReturnType<typeof fakeLayer>, labels: string[] = []) =>
  drag3dFrame({ layer, point: { x: 5, y: 5 }, g, building: useDataStore.getState().data!.buildings[0], toLngLat: (p) => p, setNotice: () => {}, zoom: 19, snap: devicePt, setSnapLabel: (l) => labels.push(l) })

describe('twin3dEdit S2: snap, pindah lantai, batal', () => {
  it('magnet tembok: perangkat berhenti 0,25 m dari tembok ruangan (±1 mm), panduan + label Δ', async () => {
    await seedRoom()
    const g = grabOf('sw-1'), labels: string[] = []
    const cursor: Pt = [110.43415 - 0.5 / 110478, -7.0531] // ±0,5 m di dalam tembok timur
    const l = fakeLayer({ 0: cursor })
    const r = frame(g, l, labels)!
    expect(r.valid).toBe(true)
    const p = r.entries[0][1], n = nearestOnRing(p, ROOM)
    expect(Math.abs(distM(p, n.pt) - 0.25)).toBeLessThan(0.001)
    expect(r.guides.length).toBeGreaterThan(0)
    expect(l.setEditGuides).toHaveBeenLastCalledWith(r.guides, 0, null)
    expect(labels.at(-1)).toMatch(/^Tembok · Δ \d+,\d\d m$/)
  })

  it('properti: hasil seret yang di-snap lalu dilepas selalu di dalam floorShape', async () => {
    await seedRoom()
    const b1 = useDataStore.getState().data!.buildings[0], shape = floorShape(b1, 0)
    fc.assert(
      fc.property(fc.double({ min: 110.4338, max: 110.4344, noNaN: true }), fc.double({ min: -7.0534, max: -7.0528, noNaN: true }), fc.boolean(), (x, y, alt) => {
        useEditor.setState({ wallMagnet: alt })
        const g = grabOf('sw-1'), l = fakeLayer({ 0: [x, y] })
        const r = frame(g, l)!
        const ok = drag3dCommit(g, { layer: l, ds: useDataStore.getState(), setNotice: () => {} })
        expect(ok).toBe(r.valid)
        expect(inBuilding(devAt('sw-1').geometry.coordinates as Pt, shape)).toBe(true)
        if (ok) expect(devAt('sw-1').geometry.coordinates).toEqual(r.entries[0][1])
      }),
      { numRuns: 80 },
    )
  })

  it('pindah lantai: kursor di pelat lantai lain → target lantai itu, pratinjau + garis jatuh, commit moveToLevel satu undo + setLevel', async () => {
    await seedRoom()
    const g = grabOf('sw-1'), P1: Pt = [110.43408, -7.05308], labels: string[] = []
    const snap = vi.fn(devicePt)
    const l = fakeLayer({ 0: [110.4341, -7.0531], 1: P1 }, 1)
    const r = drag3dFrame({ layer: l, point: { x: 5, y: 5 }, g, building: useDataStore.getState().data!.buildings[0], toLngLat: (p) => p, setNotice: () => {}, zoom: 19, snap, setSnapLabel: (s) => labels.push(s) })!
    expect(l.pickPlane).toHaveBeenCalledWith({ x: 5, y: 5 }, 1)
    expect(r).toMatchObject({ level: 1, valid: true, guides: [] })
    expect(snap).not.toHaveBeenCalled() // target snap = lantai aktif; lantai lain tanpa snap
    expect(g.target).toBe(1)
    const pv = l.setDragPreview.mock.lastCall![0]
    expect(pv).toMatchObject({ ids: ['sw-1'], valid: true, level: 1 })
    near(pv.pts[0], P1)
    const eg = l.setEditGuides.mock.lastCall!
    expect(eg.slice(0, 2)).toEqual([[], 1])
    expect(eg[2].from).toBe(0)
    near(eg[2].pt, P1)
    expect(labels.at(-1)).toMatch(/^Ke Lantai 2 · Δ \d+,\d\d m$/)
    undoManager.stopCapturing()
    const before = undoManager.undoStack.length, setLevel = vi.fn()
    expect(drag3dCommit(g, { layer: l, ds: useDataStore.getState(), setNotice: () => {}, setLevel })).toBe(true)
    expect(devAt('sw-1').properties.level).toBe(1)
    near(devAt('sw-1').geometry.coordinates as Pt, P1)
    expect(undoManager.undoStack.length).toBe(before + 1)
    expect(setLevel).toHaveBeenCalledWith(1)
    expect(l.setEditGuides).toHaveBeenLastCalledWith(null, 0)
  })

  it('pindah lantai tidak muat di lantai tujuan → valid:false, tanpa tulisan', async () => {
    await seedRoom()
    const g = grabOf('sw-1'), notes: string[] = []
    const l = fakeLayer({ 0: [110.4341, -7.0531], 1: [110.434005, -7.053005] }, 1) // di dalam lantai 1 (gedung) tapi di luar bentuk lantai 2
    const r = drag3dFrame({ layer: l, point: { x: 5, y: 5 }, g, building: useDataStore.getState().data!.buildings[0], toLngLat: (p) => p, setNotice: (n) => notes.push(n), zoom: 19, snap: devicePt, setSnapLabel: () => {} })!
    expect(r).toMatchObject({ level: 1, valid: false })
    expect(g.lastEntries).toBeNull()
    expect(notes.at(-1)).toBe('Perangkat tidak bisa keluar dari bentuk lantai')
    const before = JSON.stringify(devAt('sw-1'))
    expect(drag3dCommit(g, { layer: l, ds: useDataStore.getState(), setNotice: () => {} })).toBe(false)
    expect(JSON.stringify(devAt('sw-1'))).toBe(before)
  })

  it('pemetaan retarget: pelat di bawah kursor menentukan lantai; tanpa pelat / tanpa titik bidang = lantai asal', async () => {
    await seedRoom()
    fc.assert(
      fc.property(fc.constantFrom(null, 0, 1), fc.boolean(), (over, planeOk) => {
        const g = grabOf('sw-1')
        const l = fakeLayer({ 0: [110.4341, -7.0531], 1: planeOk ? [110.43409, -7.05309] : null }, over)
        const r = frame(g, l)!
        const want = over === 1 && planeOk ? 1 : 0
        expect(r.level).toBe(want)
        expect(g.target).toBe(want)
      }),
      { numRuns: 30 },
    )
  })

  it('Esc (drag3dCancel): pratinjau & panduan dibuang, commit sesudahnya tidak menulis', async () => {
    await seedRoom()
    const g = grabOf('sw-1'), l = fakeLayer({ 0: [110.43409, -7.05309] })
    const before = devAt('sw-1').geometry.coordinates
    expect(frame(g, l)!.valid).toBe(true)
    drag3dCancel(g, { layer: l })
    expect(l.setDragPreview).toHaveBeenLastCalledWith(null)
    expect(l.setEditGuides).toHaveBeenLastCalledWith(null, 0)
    expect(g.moved).toBe(true) // MapView up() tetap membereskan label/panduan
    expect(drag3dCommit(g, { layer: l, ds: useDataStore.getState(), setNotice: () => {} })).toBe(false)
    expect(devAt('sw-1').geometry.coordinates).toEqual(before)
  })

  it('Esc 3D di MapView (drag3dEnd batal + endDragUndo(true)): tanpa tulisan, tumpukan undo tetap, edit sebelumnya utuh', async () => {
    await seedRoom()
    useDataStore.getState().moveDevices([['sw-1', [110.43411, -7.05311]]]) // edit sebelum seret
    undoManager.stopCapturing()
    const stack = undoManager.undoStack.length, before = devAt('sw-1').geometry.coordinates
    const g = grabOf('sw-1'), l = fakeLayer({ 0: [110.43409, -7.05309] }), notes: string[] = []
    beginDragUndo()
    expect(frame(g, l)!.valid).toBe(true)
    expect(drag3dEnd(g, true, { layer: l, ds: useDataStore.getState(), setNotice: (n) => notes.push(n) })).toBe(false)
    expect(endDragUndo(true)).toBe(false) // 3D tidak menulis selama seret: tidak ada langkah untuk diurungkan
    expect(devAt('sw-1').geometry.coordinates).toEqual(before)
    expect(undoManager.undoStack.length).toBe(stack)
    expect(undoManager.redoStack.length).toBe(0)
    expect(notes).toEqual([''])
    expect(l.setDragPreview).toHaveBeenLastCalledWith(null)
    // lepas biasa (bukan Esc) = satu langkah undo
    const g2 = grabOf('sw-1')
    beginDragUndo()
    frame(g2, l)
    expect(drag3dEnd(g2, false, { layer: l, ds: useDataStore.getState(), setNotice: () => {} })).toBe(true)
    endDragUndo()
    expect(undoManager.undoStack.length).toBe(stack + 1)
  })

  it('properti: localInto (tanpa alokasi) = localFrame (< 1 µm)', () => {
    const a = localFrame(ANCHOR), b = localInto(ANCHOR), out: Pt = [0, 0]
    fc.assert(fc.property(fc.double({ min: -0.01, max: 0.01, noNaN: true }), fc.double({ min: -0.01, max: 0.01, noNaN: true }), (dx, dy) => {
      const p: Pt = [ANCHOR[0] + dx, ANCHOR[1] + dy], q = a(p)
      expect(b(p, out)).toBe(out)
      expect(Math.abs(out[0] - q[0])).toBeLessThan(1e-6)
      expect(Math.abs(out[1] - q[1])).toBeLessThan(1e-6)
    }), { numRuns: 150 })
  })
})
