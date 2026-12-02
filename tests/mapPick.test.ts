// @vitest-environment happy-dom
import React from 'react'
import fc from 'fast-check'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Tool } from '../src/editorStore'
import type { Building, Devices, Doors, Link, Rooms } from '../src/types'
import type { Pt } from '../src/geo'
import type { TwinHit } from '../src/components/twin3dGeom'
import { resolvePick, type PickFeature, type PickInput } from '../src/components/mapPick'

vi.stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1', origin: 'http://127.0.0.1:1', pathname: '/digital-twin', search: '', hash: '' })

const BASE_STYLE = { version: 8, sources: {}, layers: [] }
vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response(JSON.stringify(BASE_STYLE), { status: 200, headers: { 'Content-Type': 'application/json' } }))))

type CapturedMapProps = {
  onClick?: (e: unknown) => void
  onMouseDown?: (e: unknown) => void
  onMouseMove?: (e: unknown) => void
  cursor?: string
  interactiveLayerIds?: string[]
}

const mapMock = {
  captured: {} as CapturedMapProps,
  setCaptured: (p: CapturedMapProps) => { mapMock.captured = p },
  dragPanDisable: vi.fn(),
  dragPanEnable: vi.fn(),
  layers: new Map<string, unknown>(),
  twinPick: vi.fn<(pt: { x: number; y: number }, devicesOnly?: boolean) => TwinHit | null>(() => null),
  twinPickAt: vi.fn(() => null as unknown),
  twinPickPlane: vi.fn<() => Pt | null>(() => null),
  twinSetHoverId: vi.fn(),
  cablePick: vi.fn<(pt: { x: number; y: number }, tol?: number) => string | null>(() => null),
  cableMeta: vi.fn<(id: string) => { label: string; down: boolean; warn?: boolean } | null>(() => null),
  labelSetCard: vi.fn(),
}

vi.mock('../src/maplibreWorker', () => ({}))
vi.mock('../src/deviceIcons', () => ({ ensureMapImages: () => {} }))

vi.mock('react-map-gl/maplibre', () => {
  const fakeMap = {
    on: vi.fn(),
    off: vi.fn(),
    once: vi.fn(),
    isMoving: () => false,
    isStyleLoaded: () => true,
    easeTo: vi.fn(),
    flyTo: vi.fn(),
    fitBounds: vi.fn(),
    getCenter: () => ({ lng: 110.4341, lat: -7.0531 }),
    getZoom: () => 19,
    getPitch: () => 0,
    getBearing: () => 0,
    getLayer: (id: string) => mapMock.layers.get(id),
    addLayer: (l: { id: string }) => { mapMock.layers.set(l.id, l) },
    removeLayer: (id: string) => { mapMock.layers.delete(id) },
    setLayoutProperty: vi.fn(),
    setPaintProperty: vi.fn(),
    setGlobalStateProperty: vi.fn(),
    hasImage: () => true,
    addImage: vi.fn(),
    dragPan: { disable: mapMock.dragPanDisable, enable: mapMock.dragPanEnable },
    getContainer: () => document.createElement('div'),
  }
  const MapComp = React.forwardRef((props: CapturedMapProps & { children?: React.ReactNode }, ref) => {
    React.useEffect(() => { mapMock.setCaptured(props) })
    React.useImperativeHandle(ref, () => ({ getMap: () => fakeMap, flyTo: fakeMap.flyTo, easeTo: fakeMap.easeTo, fitBounds: fakeMap.fitBounds }), [])
    return React.createElement('div', { 'data-testid': 'mock-map' }, props.children)
  })
  return {
    default: MapComp,
    Layer: () => null,
    Marker: () => null,
    Popup: () => null,
    Source: (p: { children?: React.ReactNode }) => React.createElement(React.Fragment, null, p.children),
    useMap: () => ({ current: undefined }),
  }
})

vi.mock('../src/components/twin3dScene', () => ({
  createTwin3dLayer: () => ({
    id: 'twin-3d',
    type: 'custom',
    render: () => {},
    setBuilding: () => {},
    setDevices: () => {},
    setFloors: () => {},
    setExplode: () => {},
    setSection: () => {},
    setRuler: () => {},
    setHoverId: mapMock.twinSetHoverId,
    setDragPreview: () => {},
    pick: mapMock.twinPick,
    pickAt: mapMock.twinPickAt,
    pickPlane: mapMock.twinPickPlane,
  }),
}))

vi.mock('../src/components/cables3d', () => ({
  buildCables3d: () => [],
  createCables3dLayer: () => ({
    id: 'cables-3d',
    type: 'custom',
    render: () => {},
    update: () => {},
    setExplode: () => {},
    setTrace: () => {},
    setSection: () => {},
    pick: mapMock.cablePick,
    meta: mapMock.cableMeta,
  }),
}))

vi.mock('../src/components/labels3d', () => ({
  buildLabels3d: () => [],
  createLabels3dLayer: () => ({
    id: 'labels-3d',
    type: 'custom',
    render: () => {},
    update: () => {},
    setPins: () => {},
    setExplode: () => {},
    setCard: mapMock.labelSetCard,
    setRulerLabel: () => {},
  }),
}))

vi.mock('../src/components/coverage3d', () => ({
  createCoverage3dLayer: () => ({
    id: 'coverage-3d',
    type: 'custom',
    render: () => {},
    setCoverage: () => {},
    setExplode: () => {},
    setSection: () => {},
  }),
}))

const { default: MapView } = await import('../src/components/MapView')
const { useMapStore } = await import('../src/store')
const { useEditor } = await import('../src/editorStore')
const { useDataStore } = await import('../src/dataStore')
const { useAnalysis } = await import('../src/analysis')
const { usePinUi } = await import('../src/pins')
const { useEditorLayers } = await import('../src/editorLayers')
const { usePlan } = await import('../src/plan')
const { maps, provider, undoManager, ydoc } = await import('../src/collab')

provider.synced = true
provider.disconnect()

const sq = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]]

const BUILDINGS: Building[] = [
  {
    id: 'b1',
    name: 'Gedung 1',
    center: [110.4341, -7.0531],
    zoom: 19,
    outline: sq(110.434, -7.0532, 110.4342, -7.053),
    floors: [
      { level: 0, name: 'Lantai 1' },
      { level: 1, name: 'Lantai 2' },
      { level: 2, name: 'Lantai 3' },
    ],
  },
  {
    id: 'b2',
    name: 'Gedung 2',
    center: [110.4345, -7.0531],
    zoom: 19,
    outline: sq(110.4344, -7.0532, 110.4346, -7.053),
    floors: [
      { level: 0, name: 'Lantai 1' },
      { level: 1, name: 'Lantai 2' },
    ],
  },
]

const ROOMS: Rooms = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: { id: 'r1', building: 'b1', level: 0, kind: 'room', name: 'R1' },
      geometry: { type: 'Polygon', coordinates: [sq(110.43402, -7.05318, 110.4341, -7.0531)] },
    },
    {
      type: 'Feature',
      properties: { id: 'r2', building: 'b2', level: 0, kind: 'room', name: 'R2' },
      geometry: { type: 'Polygon', coordinates: [sq(110.43442, -7.05318, 110.4345, -7.0531)] },
    },
  ],
}

const DEVICES: Devices = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: { id: 'sw-0', building: 'b1', level: 0, type: 'switch', name: 'SW0', ip: '10.0.0.1', status: 'up', room: 'r1' },
      geometry: { type: 'Point', coordinates: [110.43405, -7.05315] },
    },
    {
      type: 'Feature',
      properties: { id: 'sw-1', building: 'b1', level: 1, type: 'switch', name: 'SW1', ip: '10.0.1.1', status: 'up', room: '' },
      geometry: { type: 'Point', coordinates: [110.43412, -7.05312] },
    },
    {
      type: 'Feature',
      properties: { id: 'sw-2', building: 'b1', level: 2, type: 'switch', name: 'SW2', ip: '10.0.2.1', status: 'up', room: '' },
      geometry: { type: 'Point', coordinates: [110.43415, -7.05308] },
    },
    {
      type: 'Feature',
      properties: { id: 'sw-b2', building: 'b2', level: 1, type: 'switch', name: 'SWB2', ip: '10.0.3.1', status: 'up', room: 'r2' },
      geometry: { type: 'Point', coordinates: [110.43445, -7.05315] },
    },
  ],
}

const LINKS: Link[] = [
  { id: 'c-low', a: 'sw-0', b: 'sw-1', kind: 'fiber' },
  { id: 'c-high', a: 'sw-0', b: 'sw-2', kind: 'utp' },
  { id: 'c-bb', a: 'sw-0', b: 'sw-b2', kind: 'fiber' },
]

const DOORS: Doors = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: { id: 'door-1', building: 'b1', level: 0, room: 'r1', width: 0.9 },
      geometry: { type: 'LineString', coordinates: [[110.43405, -7.05318], [110.43406, -7.05318]] },
    },
    {
      type: 'Feature',
      properties: { id: 'door-b2', building: 'b2', level: 0, room: 'r2', width: 0.9 },
      geometry: { type: 'LineString', coordinates: [[110.43445, -7.05318], [110.43446, -7.05318]] },
    },
  ],
}

type FakeFeat = { layer: { id: string }; properties?: Record<string, unknown> }

function makeEvt(feats: FakeFeat[], opts: { shiftKey?: boolean; button?: number; x?: number; y?: number; lng?: number; lat?: number } = {}) {
  return {
    point: { x: opts.x ?? 100, y: opts.y ?? 100 },
    lngLat: { lng: opts.lng ?? 110.43408, lat: opts.lat ?? -7.05313 },
    features: feats,
    originalEvent: { shiftKey: opts.shiftKey ?? false, button: opts.button ?? 0 },
    target: { getZoom: () => 19 },
  }
}

function seedStores() {
  ydoc.transact(() => {
    const bm = maps.buildings as unknown as Map<string, unknown>
    bm.clear()
    for (const b of BUILDINGS) bm.set(b.id, b)
    const rm = maps.rooms as unknown as Map<string, unknown>
    rm.clear()
    for (const r of ROOMS.features) rm.set(r.properties.id, r)
    const dm = maps.devices as unknown as Map<string, unknown>
    dm.clear()
    for (const d of DEVICES.features) dm.set(d.properties.id, d)
    const lm = maps.links as unknown as Map<string, unknown>
    lm.clear()
    for (const l of LINKS) lm.set(l.id, l)
    const drm = maps.doors as unknown as Map<string, unknown>
    drm.clear()
    for (const d of DOORS.features) drm.set(d.properties.id, d)
  }, 'seed')
  undoManager.clear()
  useDataStore.setState({ data: { buildings: BUILDINGS, rooms: ROOMS, devices: DEVICES, links: LINKS, doors: DOORS }, error: null })
  useMapStore.setState({ buildingId: 'b1', level: 0, levels: {}, selectedId: null, showLinks: true, showLabels: true, showCoverage: false, statusFilter: 'all', types: { router: true, switch: true, ap: true, server: true } })
  useEditor.setState({ editing: false, mode: 'rooms', shape: 'building', tool: 'select', selectedIds: [], draft: [], cursor: null, guides: [], linkFrom: null, focus: false, notice: '' })
  useAnalysis.setState({ sim: false, simDevices: [], simLinks: [], hl: null })
  usePinUi.setState({ placing: false, showPins: true, selectedPinId: null, draftPin: null, flyReq: null })
  useEditorLayers.getState().reset()
  usePlan.setState({ adjust: false })
}

async function mountMap(is3d = false, buildings: Building[] = BUILDINGS) {
  mapMock.captured = {}
  mapMock.layers.clear()
  mapMock.dragPanDisable.mockClear()
  mapMock.dragPanEnable.mockClear()
  mapMock.twinPick.mockReset().mockReturnValue(null)
  mapMock.twinPickAt.mockReset().mockReturnValue(null)
  mapMock.twinPickPlane.mockReset().mockReturnValue(null)
  mapMock.twinSetHoverId.mockClear()
  mapMock.cablePick.mockReset().mockReturnValue(null)
  mapMock.cableMeta.mockReset().mockReturnValue({ label: 'Kabel 1', down: false })
  mapMock.labelSetCard.mockClear()

  render(React.createElement(MapView, {
    buildings,
    rooms: ROOMS,
    devices: DEVICES,
    links: LINKS,
    doors: DOORS,
    initialTwin: is3d ? { is3d: true } : undefined,
  }))
  await waitFor(() => expect(mapMock.captured.onClick).toBeTypeOf('function'))
  if (is3d) {
    await waitFor(() => {
      expect(mapMock.layers.has('twin-3d')).toBe(true)
      expect(mapMock.layers.has('cables-3d')).toBe(true)
    })
  }
}

describe('MapView pick karakterisasi (harness tanpa WebGL)', () => {
  beforeEach(seedStores)
  afterEach(() => {
    cleanup()
    vi.clearAllMocks()
  })

  it('PERILAKU LAMA: perbedaan 1 - edit 3D alat select memilih kabel di belakang lantai tanpa cek floorLevel', async () => {
    await mountMap(true)
    act(() => {
      useMapStore.setState({ buildingId: 'b1', level: 2 })
      useEditor.setState({ editing: true, tool: 'select', selectedIds: [] })
    })
    mapMock.twinPick.mockReturnValue({ kind: 'slab', level: 2, at: [0, 0] })
    mapMock.cablePick.mockReturnValue('c-low')

    act(() => mapMock.captured.onClick!(makeEvt([])))
    expect(useEditor.getState().selectedIds).toEqual(['c-low'])

    // Pembanding mode lihat 3D: kabel di bawah level 2 tertutup lantai, sehingga masuk ke lantai 2
    act(() => {
      useEditor.setState({ editing: false })
      useMapStore.setState({ buildingId: 'b1', level: 0 })
    })
    act(() => mapMock.captured.onClick!(makeEvt([])))
    expect(useMapStore.getState().level).toBe(2)
  })

  it('PERILAKU LAMA: perbedaan 2 - hover 3D memanggil twin.pick dua kali saat bukan perangkat dan showLinks aktif', async () => {
    await mountMap(true)
    mapMock.twinPick
      .mockReturnValueOnce(null)
      .mockReturnValueOnce({ kind: 'slab', level: 2, at: [0, 0] })
    mapMock.cablePick.mockReturnValue('c-high')

    act(() => mapMock.captured.onMouseMove!(makeEvt([])))
    expect(mapMock.twinPick).toHaveBeenCalledTimes(2)
    expect(mapMock.twinPick).toHaveBeenNthCalledWith(1, { x: 100, y: 100 }, true)
    expect(mapMock.twinPick).toHaveBeenNthCalledWith(2, { x: 100, y: 100 })
    expect(mapMock.captured.cursor).toBe('pointer')

    // Saat perangkat 3D kena pick pertama, pick kedua dan pickCable tidak dipanggil
    mapMock.twinPick.mockReset().mockReturnValue({ kind: 'device', id: 'sw-0', level: 0 })
    mapMock.cablePick.mockClear()
    act(() => mapMock.captured.onMouseMove!(makeEvt([])))
    expect(mapMock.twinPick).toHaveBeenCalledTimes(1)
    expect(mapMock.cablePick).not.toHaveBeenCalled()
    expect(mapMock.captured.cursor).toBe('pointer')
  })

  it('PERILAKU LAMA: perbedaan 3 - hover kabel 3D memakai e.features mentah (perangkat terkunci tetap menghalangi kabel)', async () => {
    await mountMap(true)
    act(() => {
      useEditor.setState({ editing: true, tool: 'select' })
      useEditorLayers.getState().set('device', { locked: true })
    })
    mapMock.twinPick.mockReturnValue(null)
    mapMock.cablePick.mockReturnValue('c-high')

    const lockedDevFeat: FakeFeat = { layer: { id: 'devices-hit' }, properties: { id: 'sw-0', building: 'b1', level: 0 } }
    act(() => mapMock.captured.onMouseMove!(makeEvt([lockedDevFeat])))
    expect(mapMock.cablePick).not.toHaveBeenCalled()
    expect(mapMock.captured.cursor).toBeUndefined()

    // Sebaliknya klik memakai hits(e) yang menyaring layer terkunci, sehingga kabel tetap terpilih
    act(() => mapMock.captured.onClick!(makeEvt([lockedDevFeat])))
    expect(mapMock.cablePick).toHaveBeenCalledTimes(1)
    expect(useEditor.getState().selectedIds).toEqual(['c-high'])
  })

  it('PERILAKU LAMA: perbedaan 4 - hover 2D mode edit hanya mengenali perangkat dan ruangan, bukan kabel atau pintu', async () => {
    await mountMap(false)
    act(() => { useEditor.setState({ editing: true, tool: 'select' }) })

    act(() => mapMock.captured.onMouseMove!(makeEvt([{ layer: { id: 'links-hit' }, properties: { id: 'c-high' } }])))
    expect(mapMock.captured.cursor).toBeUndefined()

    act(() => mapMock.captured.onMouseMove!(makeEvt([{ layer: { id: 'doors-hit' }, properties: { id: 'door-1', building: 'b1', level: 0 } }])))
    expect(mapMock.captured.cursor).toBeUndefined()

    act(() => mapMock.captured.onMouseMove!(makeEvt([{ layer: { id: 'rooms-fill' }, properties: { id: 'r1', building: 'b1', level: 0 } }])))
    expect(mapMock.captured.cursor).toBe('grab')

    act(() => mapMock.captured.onMouseMove!(makeEvt([{ layer: { id: 'devices-hit' }, properties: { id: 'sw-0', building: 'b1', level: 0 } }])))
    expect(mapMock.captured.cursor).toBe('grab')
  })

  it('PERILAKU LAMA: perbedaan 5 - seret 3D hanya mengenal perangkat, sedangkan seret 2D mengenal perangkat, kabel, dan ruangan', async () => {
    await mountMap(true)
    act(() => { useEditor.setState({ editing: true, tool: 'select', selectedIds: ['c-high'] }) })
    mapMock.twinPick.mockReturnValue(null)
    mapMock.cablePick.mockReturnValue('c-high')

    act(() => mapMock.captured.onMouseDown!(makeEvt([{ layer: { id: 'links-hit' }, properties: { id: 'c-high' } }])))
    expect(mapMock.dragPanDisable).not.toHaveBeenCalled()

    mapMock.twinPick.mockReturnValue({ kind: 'device', id: 'sw-0', level: 0 })
    act(() => mapMock.captured.onMouseDown!(makeEvt([])))
    expect(mapMock.dragPanDisable).toHaveBeenCalledTimes(1)

    // Akhiri seret lewat mouseup lalu pindah ke 2D
    act(() => { window.dispatchEvent(new MouseEvent('mouseup')) })
    cleanup()

    await mountMap(false)
    act(() => { useEditor.setState({ editing: true, tool: 'select', selectedIds: ['c-high'] }) })
    act(() => mapMock.captured.onMouseDown!(makeEvt([{ layer: { id: 'links-hit' }, properties: { id: 'c-high' } }])))
    expect(mapMock.dragPanDisable).toHaveBeenCalledTimes(1)
    act(() => { window.dispatchEvent(new MouseEvent('mouseup')) })

    act(() => { useEditor.setState({ selectedIds: ['r1'] }) })
    act(() => mapMock.captured.onMouseDown!(makeEvt([{ layer: { id: 'rooms-fill' }, properties: { id: 'r1', building: 'b1', level: 0 } }])))
    expect(mapMock.dragPanDisable).toHaveBeenCalledTimes(2)
  })

  it('PERILAKU LAMA: simulasi 3D memanggil pick(point, true) sehingga level lantai kosong dan kabel tertutup lantai tetap toggle', async () => {
    await mountMap(true)
    act(() => {
      useMapStore.setState({ buildingId: 'b1', level: 2 })
      useAnalysis.setState({ sim: true })
    })
    mapMock.twinPick.mockReturnValue(null)
    mapMock.cablePick.mockReturnValue('c-low')

    act(() => mapMock.captured.onClick!(makeEvt([])))
    expect(mapMock.twinPick).toHaveBeenCalledWith({ x: 100, y: 100 }, true)
    expect(useAnalysis.getState().simLinks).toEqual(['c-low'])
  })

  it('jalur langka: simulasi 2D hanya toggle perangkat atau kabel, mengabaikan pin/riser/ruangan', async () => {
    await mountMap(false)
    act(() => { useAnalysis.setState({ sim: true }) })

    act(() => mapMock.captured.onClick!(makeEvt([
      { layer: { id: 'pins-hit' }, properties: { id: 'pin-1', building: 'b1', level: 0 } },
      { layer: { id: 'devices-hit' }, properties: { id: 'sw-0', building: 'b1', level: 0 } },
    ])))
    expect(useAnalysis.getState().simDevices).toEqual(['sw-0'])
    expect(usePinUi.getState().selectedPinId).toBeNull()

    act(() => mapMock.captured.onClick!(makeEvt([
      { layer: { id: 'rooms-fill' }, properties: { id: 'r1', building: 'b1', level: 0 } },
      { layer: { id: 'links-hit' }, properties: { id: 'c-high' } },
    ])))
    expect(useAnalysis.getState().simLinks).toEqual(['c-high'])
  })

  it('jalur langka: riser-dot melompat ke ujung lain saat tidak tertutup perangkat', async () => {
    await mountMap(false)
    const riserFeat: FakeFeat = { layer: { id: 'riser-dot' }, properties: { id: 'c-low', other: 'sw-1', otherLevel: 1, otherBuilding: 'b1' } }

    act(() => mapMock.captured.onClick!(makeEvt([riserFeat])))
    expect(useMapStore.getState().selectedId).toBe('sw-1')
    expect(useMapStore.getState().level).toBe(1)

    // Jika ada perangkat di atas riser, perangkat menang
    act(() => mapMock.captured.onClick!(makeEvt([
      riserFeat,
      { layer: { id: 'devices-hit' }, properties: { id: 'sw-0', building: 'b1', level: 0 } },
    ])))
    expect(useMapStore.getState().selectedId).toBe('sw-0')
    expect(useMapStore.getState().level).toBe(0)
  })

  it('jalur langka: mode gedung (bmode) tidak mengosongkan pilihan dan hanya pindah saat klik gedung lain', async () => {
    await mountMap(false)
    act(() => { useEditor.setState({ editing: true, mode: 'building', tool: 'select', selectedIds: ['r1'] }) })

    act(() => mapMock.captured.onClick!(makeEvt([{ layer: { id: 'bld-fill' }, properties: { id: 'b1' } }])))
    expect(useMapStore.getState().buildingId).toBe('b1')
    expect(useEditor.getState().selectedIds).toEqual(['r1'])

    act(() => mapMock.captured.onClick!(makeEvt([{ layer: { id: 'bld-fill' }, properties: { id: 'b2' } }])))
    expect(useMapStore.getState().buildingId).toBe('b2')
  })

  it('jalur langka: klik gedung lain di mode lihat/edit dan klik massing 3D di bawah lantai 3D', async () => {
    await mountMap(false)
    // Mode lihat: klik perangkat di gedung lain langsung masuk ke gedung + lantainya
    act(() => mapMock.captured.onClick!(makeEvt([{ layer: { id: 'devices-hit' }, properties: { id: 'sw-b2', building: 'b2', level: 1 } }])))
    expect(useMapStore.getState()).toMatchObject({ buildingId: 'b2', level: 1, selectedId: 'sw-b2' })

    // Mode edit di b1: klik ruangan gedung lain pindah ke gedung itu tanpa memilih ruangan
    act(() => {
      useMapStore.setState({ buildingId: 'b1', level: 0 })
      useEditor.setState({ editing: true, tool: 'select', selectedIds: ['r1'] })
    })
    act(() => mapMock.captured.onClick!(makeEvt([{ layer: { id: 'rooms-fill' }, properties: { id: 'r2', building: 'b2', level: 0 } }])))
    expect(useMapStore.getState().buildingId).toBe('b2')

    // Mode lihat 3D: lantai gedung aktif menang atas massing gedung lain
    cleanup()
    act(() => {
      useEditor.setState({ editing: false })
      useMapStore.setState({ buildingId: 'b1', level: 0 })
    })
    await mountMap(true)
    mapMock.twinPick.mockReturnValue({ kind: 'slab', level: 1, at: [0, 0] })
    act(() => mapMock.captured.onClick!(makeEvt([{ layer: { id: 'bld-3d-mass' }, properties: { id: 'b2', level: 0 } }])))
    expect(useMapStore.getState()).toMatchObject({ buildingId: 'b1', level: 1 })

    // Tanpa hit lantai gedung aktif, klik massing gedung lain pindah ke gedung itu
    mapMock.twinPick.mockReturnValue(null)
    act(() => mapMock.captured.onClick!(makeEvt([{ layer: { id: 'bld-3d-mass' }, properties: { id: 'b2', level: 0 } }])))
    expect(useMapStore.getState()).toMatchObject({ buildingId: 'b2', level: 0 })
  })

  it('jalur langka: mode edit 2D memilih kabel/pintu, ringkasan (overview), alat device/link 3D, dan pra-pick', async () => {
    await mountMap(false)
    // Mode lihat ringkasan (overview = ''): klik bld-fill masuk gedung, klik device masuk gedung+lantai
    act(() => { useMapStore.setState({ buildingId: '', level: 0, selectedId: null }) })
    act(() => mapMock.captured.onClick!(makeEvt([{ layer: { id: 'bld-fill' }, properties: { id: 'b1' } }])))
    expect(useMapStore.getState().buildingId).toBe('b1')

    act(() => { useMapStore.setState({ buildingId: '', level: 0, selectedId: null }) })
    act(() => mapMock.captured.onClick!(makeEvt([{ layer: { id: 'devices-hit' }, properties: { id: 'sw-b2', building: 'b2', level: 1 } }])))
    expect(useMapStore.getState()).toMatchObject({ buildingId: 'b2', level: 1, selectedId: 'sw-b2' })

    // Mode edit 2D: pintu dan kabel backbone bisa dipilih; klik gedung b1 mengosongkan, klik b2 pindah gedung
    act(() => {
      useMapStore.setState({ buildingId: 'b1', level: 0 })
      useEditor.setState({ editing: true, tool: 'select', selectedIds: [] })
    })
    act(() => mapMock.captured.onClick!(makeEvt([{ layer: { id: 'doors-hit' }, properties: { id: 'door-1', building: 'b1', level: 0 } }])))
    expect(useEditor.getState().selectedIds).toEqual(['door-1'])

    act(() => mapMock.captured.onClick!(makeEvt([
      { layer: { id: 'links-hit' }, properties: { id: 'c-bb' } },
      { layer: { id: 'bld-fill' }, properties: { id: 'b2' } },
    ])))
    expect(useEditor.getState().selectedIds).toEqual(['c-bb'])
    expect(useMapStore.getState().buildingId).toBe('b1')

    act(() => mapMock.captured.onClick!(makeEvt([{ layer: { id: 'bld-fill' }, properties: { id: 'b1' } }])))
    expect(useEditor.getState().selectedIds).toEqual([])

    act(() => mapMock.captured.onClick!(makeEvt([{ layer: { id: 'bld-fill' }, properties: { id: 'b2' } }])))
    expect(useMapStore.getState().buildingId).toBe('b2')

    // Mode edit 3D: alat link dan device
    cleanup()
    act(() => {
      useMapStore.setState({ buildingId: 'b1', level: 0 })
      useEditor.setState({ editing: true, tool: 'link', selectedIds: [], linkFrom: null })
    })
    await mountMap(true)
    mapMock.twinPick.mockReturnValue({ kind: 'device', id: 'sw-0', level: 0 })
    act(() => mapMock.captured.onClick!(makeEvt([])))
    expect(useEditor.getState().linkFrom).toBe('sw-0')

    act(() => { useEditor.setState({ tool: 'device', deviceType: 'ap', selectedIds: [] }) })
    mapMock.twinPick.mockReturnValue({ kind: 'slab', level: 1, at: [0, 0] })
    act(() => mapMock.captured.onClick!(makeEvt([])))
    expect(useEditor.getState().selectedIds).toHaveLength(1)
  })

  it('jalur langka: pin hit mengalahkan perangkat dan penempatan pin memakai lantai 3D bila ada', async () => {
    await mountMap(false)
    act(() => mapMock.captured.onClick!(makeEvt([
      { layer: { id: 'devices-hit' }, properties: { id: 'sw-0', building: 'b1', level: 0 } },
      { layer: { id: 'pins-hit' }, properties: { id: 'pin-1', building: 'b1', level: 0 } },
    ])))
    expect(usePinUi.getState().selectedPinId).toBe('pin-1')
    expect(useMapStore.getState().selectedId).toBeNull()

    cleanup()
    await mountMap(true)
    act(() => { usePinUi.setState({ placing: true }) })
    mapMock.twinPick.mockReturnValue({ kind: 'slab', level: 2, at: [1, 2] })
    act(() => mapMock.captured.onClick!(makeEvt([], { lng: 110.4341, lat: -7.0531 })))
    expect(usePinUi.getState().draftPin).toMatchObject({ building: 'b1', level: 2 })
    expect(usePinUi.getState().placing).toBe(false)
  })

  it('pra-pick: penggaris 3D (rulerActive) dan planMove 2D ditangani sebelum pick', async () => {
    await mountMap(true)
    mapMock.twinPickAt.mockReturnValue({ hit: { kind: 'slab', level: 1, at: [0, 0] }, x: 0, y: 0, z0: 0, off: 0.3, fh: 0 })
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Ukur 3D' })) })
    expect(mapMock.captured.cursor).toBe('crosshair')
    act(() => mapMock.captured.onClick!(makeEvt([])))
    expect(mapMock.twinPickAt).toHaveBeenCalledTimes(1)
    expect(mapMock.twinPick).not.toHaveBeenCalled()

    cleanup()
    const buildingsWithPlan: Building[] = [
      { ...BUILDINGS[0], floors: [{ level: 0, name: 'L1', plan: { file: 'p.png', center: [110.4341, -7.0531], width: 10, ratio: 1, rot: 0, opacity: 0.5 } }] },
      BUILDINGS[1],
    ]
    act(() => {
      useMapStore.setState({ buildingId: 'b1', level: 0 })
      useEditor.setState({ editing: true, tool: 'select', selectedIds: [] })
      usePlan.setState({ adjust: true })
    })
    await mountMap(false, buildingsWithPlan)
    act(() => mapMock.captured.onMouseDown!(makeEvt([])))
    expect(mapMock.dragPanDisable).toHaveBeenCalledTimes(1)
    act(() => { window.dispatchEvent(new MouseEvent('mouseup')) })
    act(() => mapMock.captured.onClick!(makeEvt([{ layer: { id: 'rooms-fill' }, properties: { id: 'r1', building: 'b1', level: 0 } }])))
    expect(useEditor.getState().selectedIds).toEqual([])
  })
})

const ALL_TOOLS: Tool[] = ['select', 'rect', 'poly', 'void', 'stair', 'door', 'device', 'link', 'split', 'ruler', 'brect', 'bpoly', 'pin']
const VALID_KINDS = new Set(['device', 'cable', 'door', 'room', 'pin', 'riser', 'floor', 'mass', 'building', 'none'])

function mkInput(over: Partial<PickInput> = {}): PickInput {
  return {
    feats: [],
    twin: null,
    cable: () => null,
    purpose: 'click',
    editing: false,
    tool: 'select',
    sim: false,
    show3d: false,
    overview: false,
    bmode: false,
    buildingId: 'b1',
    level: 0,
    selectedIds: [],
    ...over,
  }
}

describe('resolvePick (fungsi murni tanpa WebGL)', () => {
  it('PERILAKU LAMA: resolvePick perbedaan 1 - edit 3D select memanggil cable() tanpa floorLevel', () => {
    const cable = vi.fn(() => 'c-low')
    const hit = resolvePick(mkInput({
      show3d: true,
      editing: true,
      tool: 'select',
      twin: { kind: 'slab', level: 2, at: [1, 2] },
      cable,
    }))
    expect(cable).toHaveBeenCalledWith()
    expect(cable.mock.calls[0]?.[0]).toBeUndefined()
    expect(hit).toEqual({ kind: 'cable', id: 'c-low', level: null, building: null })

    // Mode lihat mengirim level lantai twin ke thunk cable
    cable.mockClear()
    const viewHit = resolvePick(mkInput({
      show3d: true,
      editing: false,
      twin: { kind: 'slab', level: 2, at: [1, 2] },
      cable: (lv) => (lv === 2 ? null : 'c-low'),
    }))
    expect(viewHit).toEqual({ kind: 'floor', id: null, level: 2, building: 'b1', floorKind: 'slab', at: [1, 2] })
  })

  it('PERILAKU LAMA: resolvePick perbedaan 2 - hover 3D memanggil twinFloor (pick kedua) hanya saat bukan perangkat dan showLinks aktif', () => {
    const twinFloor = vi.fn<() => TwinHit | null>(() => ({ kind: 'slab', level: 2, at: [0, 0] }))
    const cable = vi.fn((lv?: number) => (lv === 2 ? 'c-high' : null))

    const res = resolvePick(mkInput({
      purpose: 'hover',
      show3d: true,
      showLinks: true,
      twin: null,
      twinFloor,
      cable,
    }))
    expect(twinFloor).toHaveBeenCalledTimes(1)
    expect(cable).toHaveBeenCalledWith(2)
    expect(res).toEqual({ kind: 'cable', id: 'c-high', level: null, building: null })

    // Bila pick pertama sudah perangkat, twinFloor & cable tidak dipanggil
    twinFloor.mockClear()
    cable.mockClear()
    const devRes = resolvePick(mkInput({
      purpose: 'hover',
      show3d: true,
      showLinks: true,
      twin: { kind: 'device', id: 'sw-0', level: 0 },
      twinFloor,
      cable,
    }))
    expect(twinFloor).not.toHaveBeenCalled()
    expect(cable).not.toHaveBeenCalled()
    expect(devRes).toEqual({ kind: 'device', id: 'sw-0', level: 0, building: 'b1' })
  })

  it('PERILAKU LAMA: resolvePick perbedaan 3 - hover 3D memakai rawFeats (bukan feats tersaring) untuk cek perangkat', () => {
    const cable = vi.fn(() => 'c-high')
    const rawDev: PickFeature = { layer: { id: 'devices-hit' }, properties: { id: 'sw-0', building: 'b1', level: 0 } }
    const hoverRes = resolvePick(mkInput({
      purpose: 'hover',
      show3d: true,
      editing: true,
      tool: 'select',
      feats: [],
      rawFeats: [rawDev],
      cable,
    }))
    expect(cable).not.toHaveBeenCalled()
    expect(hoverRes).toEqual({ kind: 'none', id: null, level: null, building: null })

    // Klik memakai feats tersaring sehingga kabel tetap terpilih
    const clickRes = resolvePick(mkInput({
      purpose: 'click',
      show3d: true,
      editing: true,
      tool: 'select',
      feats: [],
      rawFeats: [rawDev],
      cable,
    }))
    expect(clickRes).toEqual({ kind: 'cable', id: 'c-high', level: null, building: null })
  })

  it('PERILAKU LAMA: resolvePick perbedaan 4 - hover 2D edit hanya mengenal perangkat & ruangan, bukan kabel/pintu', () => {
    expect(resolvePick(mkInput({
      purpose: 'hover',
      editing: true,
      tool: 'select',
      feats: [{ layer: { id: 'links-hit' }, properties: { id: 'c-high' } }],
    }))).toEqual({ kind: 'none', id: null, level: null, building: null })

    expect(resolvePick(mkInput({
      purpose: 'hover',
      editing: true,
      tool: 'select',
      feats: [{ layer: { id: 'doors-hit' }, properties: { id: 'door-1', building: 'b1', level: 0 } }],
    }))).toEqual({ kind: 'none', id: null, level: null, building: null })

    expect(resolvePick(mkInput({
      purpose: 'hover',
      editing: true,
      tool: 'select',
      feats: [{ layer: { id: 'rooms-fill' }, properties: { id: 'r1', building: 'b1', level: 0 } }],
    }))).toEqual({ kind: 'room', id: 'r1', level: 0, building: 'b1' })
  })

  it('PERILAKU LAMA: resolvePick perbedaan 5 - grab 3D hanya mengenal perangkat, grab 2D juga kabel & ruangan terpilih', () => {
    expect(resolvePick(mkInput({
      purpose: 'grab',
      editing: true,
      tool: 'select',
      show3d: true,
      selectedIds: ['c-high'],
      feats: [{ layer: { id: 'links-hit' }, properties: { id: 'c-high' } }],
      cable: () => 'c-high',
    }))).toEqual({ kind: 'none', id: null, level: null, building: null })

    expect(resolvePick(mkInput({
      purpose: 'grab',
      editing: true,
      tool: 'select',
      show3d: true,
      twin: { kind: 'device', id: 'sw-0', level: 0 },
    }))).toEqual({ kind: 'device', id: 'sw-0', level: 0, building: 'b1' })

    expect(resolvePick(mkInput({
      purpose: 'grab',
      editing: true,
      tool: 'select',
      show3d: false,
      selectedIds: ['c-high'],
      feats: [{ layer: { id: 'links-hit' }, properties: { id: 'c-high' } }],
    }))).toEqual({ kind: 'cable', id: 'c-high', level: null, building: null })

    expect(resolvePick(mkInput({
      purpose: 'grab',
      editing: true,
      tool: 'select',
      show3d: false,
      selectedIds: ['r1'],
      feats: [{ layer: { id: 'rooms-fill' }, properties: { id: 'r1', building: 'b1', level: 0 } }],
    }))).toEqual({ kind: 'room', id: 'r1', level: 0, building: 'b1' })
  })

  it('PERILAKU LAMA: resolvePick simulasi 3D menerima twin=null dari pick(devicesOnly) sehingga cable dipanggil tanpa floorLevel', () => {
    const cable = vi.fn(() => 'c-low')
    const hit = resolvePick(mkInput({
      purpose: 'click',
      show3d: true,
      sim: true,
      twin: null,
      cable,
    }))
    expect(cable).toHaveBeenCalledWith(undefined)
    expect(hit).toEqual({ kind: 'cable', id: 'c-low', level: null, building: null })
  })

  it('memetakan semua jenis target (pin, riser, door, room, floor, mass, building, none) & thunk cable malas', () => {
    const cableLazy = vi.fn(() => 'c-1')
    expect(resolvePick(mkInput({
      show3d: true,
      twin: { kind: 'device', id: 'sw-0', level: 0 },
      cable: cableLazy,
    }))).toEqual({ kind: 'device', id: 'sw-0', level: 0, building: 'b1' })
    expect(cableLazy).not.toHaveBeenCalled()

    expect(resolvePick(mkInput({
      feats: [{ layer: { id: 'pins-hit' }, properties: { id: 'p1', level: 1, building: 'b1' } }],
    }))).toEqual({ kind: 'pin', id: 'p1', level: 1, building: 'b1' })

    expect(resolvePick(mkInput({
      feats: [{ layer: { id: 'riser-dot' }, properties: { id: 'c1', other: 'sw-2', otherLevel: 2, otherBuilding: 'b1' } }],
    }))).toEqual({ kind: 'riser', id: 'sw-2', level: 2, building: 'b1' })

    expect(resolvePick(mkInput({
      editing: true,
      tool: 'select',
      feats: [{ layer: { id: 'doors-hit' }, properties: { id: 'door-1', level: 0, building: 'b1' } }],
    }))).toEqual({ kind: 'door', id: 'door-1', level: 0, building: 'b1' })

    expect(resolvePick(mkInput({
      show3d: true,
      feats: [{ layer: { id: 'bld-3d-mass' }, properties: { id: 'b2', level: 0 } }],
    }))).toEqual({ kind: 'mass', id: 'b2', level: 0, building: 'b2' })

    expect(resolvePick(mkInput({
      overview: true,
      feats: [{ layer: { id: 'bld-fill' }, properties: { id: 'b1' } }],
    }))).toEqual({ kind: 'building', id: 'b1', level: null, building: 'b1' })

    expect(resolvePick(mkInput({
      overview: false,
      feats: [{ layer: { id: 'bld-fill' }, properties: { id: 'b1' } }],
    }))).toEqual({ kind: 'none', id: null, level: null, building: null })
  })

  it('properti: resolvePick deterministik, selalu menghasilkan varian valid, dan grab/hover non-select selalu none', () => {
    const featArb = fc.oneof(
      fc.constant({ layer: { id: 'devices-hit' }, properties: { id: 'sw-0', building: 'b1', level: 0 } }),
      fc.constant({ layer: { id: 'links-hit' }, properties: { id: 'c-1' } }),
      fc.constant({ layer: { id: 'doors-hit' }, properties: { id: 'd-1', building: 'b1', level: 0 } }),
      fc.constant({ layer: { id: 'rooms-fill' }, properties: { id: 'r-1', building: 'b1', level: 0 } }),
      fc.constant({ layer: { id: 'pins-hit' }, properties: { id: 'p-1', building: 'b1', level: 0 } }),
      fc.constant({ layer: { id: 'riser-dot' }, properties: { id: 'c-low', other: 'sw-1', otherLevel: 1, otherBuilding: 'b1' } }),
      fc.constant({ layer: { id: 'bld-fill' }, properties: { id: 'b2' } }),
      fc.constant({ layer: { id: 'bld-3d-mass' }, properties: { id: 'b2', level: 0 } }),
    )
    const twinArb = fc.oneof(
      fc.constant(null),
      fc.constant<TwinHit>({ kind: 'device', id: 'sw-0', level: 0 }),
      fc.constant<TwinHit>({ kind: 'slab', level: 1, at: [2, 3] }),
      fc.constant<TwinHit>({ kind: 'stair', level: 0, at: [0, 0] }),
    )
    fc.assert(
      fc.property(
        fc.constantFrom<'click' | 'grab' | 'hover'>('click', 'grab', 'hover'),
        fc.boolean(),
        fc.constantFrom(...ALL_TOOLS),
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        fc.boolean(),
        fc.array(featArb, { maxLength: 4 }),
        twinArb,
        (purpose, editing, tool, sim, show3d, overview, bmode, feats, twin) => {
          const res = resolvePick(mkInput({
            purpose,
            editing,
            tool,
            sim: sim && !editing,
            show3d,
            overview,
            bmode,
            feats,
            twin,
            cable: () => 'c-3d',
          }))
          expect(VALID_KINDS.has(res.kind)).toBe(true)
          if (purpose === 'grab' && (!editing || bmode || tool !== 'select')) {
            expect(res.kind).toBe('none')
          }
          if (purpose === 'hover' && !show3d && (!editing || tool !== 'select')) {
            expect(res.kind).toBe('none')
          }
        },
      ),
      { numRuns: 200 },
    )
  })
})
