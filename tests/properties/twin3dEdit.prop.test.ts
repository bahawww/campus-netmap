import fc from 'fast-check'
import { describe, expect, it, vi } from 'vitest'
import type { Tool } from '../../src/editorStore'
import { distM, type Pt } from '../../src/geo'
import { localFrame } from '../../src/components/twin3dGeom'
import { canEditIn3d, canPlaceDevices3d, computeDrag3dEntries, EDIT_3D_TOOLS, mapTwin3dClick, toLngLatFrame } from '../../src/components/twin3dEdit'
import type { Building } from '../../src/types'

vi.stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { useDataStore } = await import('../../src/dataStore')
const { maps, provider, undo, undoManager, ydoc } = await import('../../src/collab')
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
