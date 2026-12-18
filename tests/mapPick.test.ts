/** @jest-environment @happy-dom/jest-environment */
import { stubGlobal } from './helpers/jestCompat'
import React from 'react'
import fc from 'fast-check'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { Tool } from '../src/editorStore'
import type { Building, Devices, Doors, Link, Rooms } from '../src/types'
import type { Pt } from '../src/geo'
import type { TwinHit } from '../src/components/twin3dGeom'
import { resolvePick, type PickInput } from '../src/components/mapPick'
import { useIssues } from '../src/checks'

stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1', origin: 'http://127.0.0.1:1', pathname: '/digital-twin', search: '', hash: '' })

const BASE_STYLE = { version: 8, sources: {}, layers: [] }
stubGlobal('fetch', jest.fn(() => Promise.resolve(new Response(JSON.stringify(BASE_STYLE), { status: 200, headers: { 'Content-Type': 'application/json' } }))))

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
  dragPanDisable: jest.fn(),
  dragPanEnable: jest.fn(),
  easeTo: jest.fn(),
  layers: new Map<string, unknown>(),
  twinPick: jest.fn<(pt: { x: number; y: number }, devicesOnly?: boolean) => TwinHit | null>(() => null),
  twinPickAt: jest.fn(() => null as unknown),
  twinPickPlane: jest.fn<() => Pt | null>(() => null),
  twinSetHoverId: jest.fn(),
  cablePick: jest.fn<(pt: { x: number; y: number }, tol?: number) => string | null>(() => null),
  cableMeta: jest.fn<(id: string) => { label: string; down: boolean; warn?: boolean } | null>(() => null),
  labelSetCard: jest.fn(),
}

jest.mock('../src/maplibreWorker', () => ({}))
jest.mock('../src/deviceIcons', () => ({ ensureMapImages: () => {} }))

jest.mock('react-map-gl/maplibre', () => {
  const fakeMap = {
    on: jest.fn(),
    off: jest.fn(),
    once: jest.fn(),
    isMoving: () => false,
    isStyleLoaded: () => true,
    loaded: () => false, // scan label tepi (MapView) menunggu idle; harness tidak pernah idle
    easeTo: mapMock.easeTo,
    jumpTo: mapMock.easeTo, // padding panel memakai jumpTo; dicatat bersama easeTo
    unproject: () => ({ lng: 110.4341, lat: -7.0531 }),
    flyTo: jest.fn(),
    fitBounds: jest.fn(),
    getCenter: () => ({ lng: 110.4341, lat: -7.0531 }),
    getZoom: () => 19,
    getPitch: () => 0,
    getBearing: () => 0,
    getStyle: () => ({ layers: [] }),
    getLayer: (id: string) => mapMock.layers.get(id),
    addLayer: (l: { id: string }) => { mapMock.layers.set(l.id, l) },
    removeLayer: (id: string) => { mapMock.layers.delete(id) },
    setLayoutProperty: jest.fn(),
    setPaintProperty: jest.fn(),
    setGlobalStateProperty: jest.fn(),
    hasImage: () => true,
    addImage: jest.fn(),
    dragPan: { disable: mapMock.dragPanDisable, enable: mapMock.dragPanEnable },
    getContainer: () => document.createElement('div'),
  }
  const MapComp = React.forwardRef((props: CapturedMapProps & { children?: React.ReactNode }, ref) => {
    React.useEffect(() => { mapMock.setCaptured(props) })
    React.useImperativeHandle(ref, () => ({ getMap: () => fakeMap, flyTo: fakeMap.flyTo, easeTo: fakeMap.easeTo, fitBounds: fakeMap.fitBounds }), [])
    return React.createElement('div', { 'data-testid': 'mock-map' }, props.children)
  })
  return {
    __esModule: true,
    default: MapComp,
    Layer: () => null,
    Marker: () => null,
    Popup: () => null,
    Source: (p: { children?: React.ReactNode }) => React.createElement(React.Fragment, null, p.children),
    useMap: () => ({ current: undefined }),
  }
})

jest.mock('../src/components/twin3dScene', () => ({
  createTwin3dLayer: () => ({
    id: 'twin-3d',
    type: 'custom',
    render: () => {},
    setBuilding: () => {},
    setRoomFloors: () => {},
    setDevices: () => {},
    setFloors: () => {},
    setExplode: () => {},
    setSection: () => {},
    setRuler: () => {},
    setImpact: () => {},
    setHoverId: mapMock.twinSetHoverId,
    setDragPreview: () => {},
    setEditGuides: () => {},
    slabLevelAt: () => null,
    pick: mapMock.twinPick,
    pickAt: mapMock.twinPickAt,
    pickPlane: mapMock.twinPickPlane,
  }),
}))

jest.mock('../src/components/cables3d', () => ({
  buildCables3d: () => [],
  createCables3dLayer: () => ({
    id: 'cables-3d',
    type: 'custom',
    render: () => {},
    update: () => {},
    setExplode: () => {},
    setTrace: () => {},
    setSection: () => {},
    setRipple: () => {},
    pick: mapMock.cablePick,
    meta: mapMock.cableMeta,
  }),
}))

jest.mock('../src/components/labels3d', () => ({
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

jest.mock('../src/components/coverage3d', () => ({
  createCoverage3dLayer: () => ({
    id: 'coverage-3d',
    type: 'custom',
    render: () => {},
    setCoverage: () => {},
    setExplode: () => {},
    setSection: () => {},
  }),
}))

jest.mock('../src/components/massing3d', () => ({
  createMassing3dLayer: () => ({
    id: 'massing-3d',
    type: 'custom',
    render: () => {},
    setBuildings: () => {},
    setStatus: () => {},
    setExplode: () => {},
  }),
}))

const { default: MapView } = require('../src/components/MapView')
const { useMapStore } = require('../src/store')
const { useEditor } = require('../src/editorStore')
const { useDataStore } = require('../src/dataStore')
const { useAnalysis } = require('../src/analysis')
const { usePinUi } = require('../src/pins')
const { useEditorLayers } = require('../src/editorLayers')
const { usePlan } = require('../src/plan')
const { maps, provider, undoManager, ydoc } = require('../src/collab')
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

function makeEvt(feats: FakeFeat[], opts: { shiftKey?: boolean; button?: number; x?: number; y?: number; lng?: number; lat?: number; target?: EventTarget; zoom?: number } = {}) {
  return {
    point: { x: opts.x ?? 100, y: opts.y ?? 100 },
    lngLat: { lng: opts.lng ?? 110.43408, lat: opts.lat ?? -7.05313 },
    features: feats,
    originalEvent: { shiftKey: opts.shiftKey ?? false, button: opts.button ?? 0, target: opts.target ?? null },
    target: { getZoom: () => opts.zoom ?? 19 },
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
  await waitFor(() => expect(typeof mapMock.captured.onClick).toBe('function'))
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
    jest.clearAllMocks()
  })

  it('PERILAKU BARU: zoom jauh 3D, klik gedung masuk ke gedung itu, kabel di bawahnya diabaikan', async () => {
    await mountMap(true)
    act(() => useMapStore.setState({ buildingId: 'b1', level: 0 }))
    mapMock.cablePick.mockReturnValue('c-low')
    const feats = [{ layer: { id: 'bld-3d-mass' }, properties: { id: 'b2' } }]
    act(() => mapMock.captured.onClick!(makeEvt(feats, { zoom: 16 })))
    expect(useMapStore.getState().buildingId).toBe('b2')
    mapMock.cablePick.mockReturnValue(null)
  })

  it('PERILAKU BARU: klik penanda isu di edit 2D memilih semua perangkat isu, bukan hanya perangkat di bawahnya', async () => {
    await mountMap(false)
    act(() => {
      useMapStore.setState({ buildingId: 'b1', level: 0 })
      useEditor.setState({ editing: true, tool: 'select', selectedIds: [] })
      useIssues.setState({ issues: [{ key: 'noip-d1', sev: 'err', text: 'IP sama', bid: 'b1', level: 0, ids: ['d1', 'd2'] }] })
    })
    const feats = [
      { layer: { id: 'devices-hit' }, properties: { id: 'd1', building: 'b1', level: 0 } },
      { layer: { id: 'issues-hit' }, properties: { id: 'noip-d1', bid: 'b1', level: 0, ids: '["d1","d2"]' } },
    ]
    act(() => mapMock.captured.onMouseDown!(makeEvt(feats)))
    act(() => mapMock.captured.onClick!(makeEvt(feats)))
    expect(useEditor.getState().selectedIds).toEqual(['d1', 'd2'])
    act(() => useIssues.setState({ issues: [] }))
  })

  it('PERILAKU BARU: klik penanda isu tanpa ids (bentuk lantai fo-*) jatuh ke perangkat di bawahnya, tidak memilih kosong', async () => {
    await mountMap(false)
    act(() => {
      useMapStore.setState({ buildingId: 'b1', level: 0 })
      useEditor.setState({ editing: true, tool: 'select', selectedIds: [] })
      useIssues.setState({ issues: [{ key: 'fo-b1-0', sev: 'err', text: 'Bentuk keluar denah', bid: 'b1', level: 0, ids: [] }] })
    })
    const feats = [
      { layer: { id: 'devices-hit' }, properties: { id: 'd1', building: 'b1', level: 0 } },
      { layer: { id: 'issues-hit' }, properties: { id: 'fo-b1-0', bid: 'b1', level: 0, ids: '[]' } },
    ]
    act(() => mapMock.captured.onMouseDown!(makeEvt(feats)))
    act(() => mapMock.captured.onClick!(makeEvt(feats)))
    expect(useEditor.getState().selectedIds).toEqual(['d1'])
    act(() => useIssues.setState({ issues: [] }))
  })

  it('PERILAKU BARU: perbedaan 1 - edit 3D alat select mengirim floorLevel ke pick kabel sehingga kabel di bawah lantai kalah dari lantai', async () => {
    await mountMap(true)
    act(() => {
      useMapStore.setState({ buildingId: 'b1', level: 2 })
      useEditor.setState({ editing: true, tool: 'select', selectedIds: ['sw-0'] })
    })
    mapMock.twinPick.mockReturnValue({ kind: 'slab', level: 2, at: [0, 0] })
    mapMock.cablePick.mockReturnValue('c-low')

    // Kabel c-low (lv 0 <-> lv 1) tertutup pelat lantai 2 → ditolak, klik lantai mengosongkan pilihan
    act(() => mapMock.captured.onClick!(makeEvt([])))
    expect(useEditor.getState().selectedIds).toEqual([])

    // Kabel c-high (lv 0 <-> lv 2) setinggi lantai 2 → tetap terpilih
    mapMock.cablePick.mockReturnValue('c-high')
    act(() => mapMock.captured.onClick!(makeEvt([])))
    expect(useEditor.getState().selectedIds).toEqual(['c-high'])
  })

  it('edit 3D mode select menerapkan cableHiddenByFloor seperti tests/cables3d.test.ts', async () => {
    await mountMap(true)
    const orphanLinks: Link[] = [...LINKS, { id: 'c-orphan', a: 'sw-missing', b: 'sw-0', kind: 'utp' }]
    act(() => {
      useDataStore.setState((s) => ({ ...s, data: s.data ? { ...s.data, links: orphanLinks } : s.data }))
      useMapStore.setState({ buildingId: 'b1', level: 2 })
      useEditor.setState({ editing: true, tool: 'select', selectedIds: ['sw-0'] })
    })

    // Kedua ujung di bawah lantai yang kena sinar ([0, 1] vs 2) → tertutup
    mapMock.twinPick.mockReturnValue({ kind: 'slab', level: 2, at: [0, 0] })
    mapMock.cablePick.mockReturnValue('c-low')
    act(() => mapMock.captured.onClick!(makeEvt([])))
    expect(useEditor.getState().selectedIds).toEqual([])

    // Salah satu ujung setinggi lantai ([0, 2] vs 2, atau [0, 1] vs 1) → terlihat
    mapMock.cablePick.mockReturnValue('c-high')
    act(() => mapMock.captured.onClick!(makeEvt([])))
    expect(useEditor.getState().selectedIds).toEqual(['c-high'])

    mapMock.twinPick.mockReturnValue({ kind: 'slab', level: 1, at: [0, 0] })
    mapMock.cablePick.mockReturnValue('c-low')
    act(() => mapMock.captured.onClick!(makeEvt([])))
    expect(useEditor.getState().selectedIds).toEqual(['c-low'])

    // Level ujung tak dikenal ([undefined, 0] vs 2) → tidak dianggap tertutup
    mapMock.twinPick.mockReturnValue({ kind: 'slab', level: 2, at: [0, 0] })
    mapMock.cablePick.mockReturnValue('c-orphan')
    act(() => mapMock.captured.onClick!(makeEvt([])))
    expect(useEditor.getState().selectedIds).toEqual(['c-orphan'])
  })

  it('PERILAKU BARU: perbedaan 2 - hover 3D memanggil twin.pick penuh tepat satu kali per gerakan mouse', async () => {
    await mountMap(true)
    mapMock.twinPick.mockReturnValue({ kind: 'slab', level: 2, at: [0, 0] })
    mapMock.cablePick.mockReturnValue('c-high')

    act(() => mapMock.captured.onMouseMove!(makeEvt([])))
    expect(mapMock.twinPick).toHaveBeenCalledTimes(1)
    expect(mapMock.twinPick).toHaveBeenCalledWith({ x: 100, y: 100 })
    expect(mapMock.captured.cursor).toBe('pointer')

    // Kabel di bawah lantai tetap mengandalkan satu twin.pick penuh dan ditolak
    mapMock.twinPick.mockClear()
    mapMock.cablePick.mockReturnValue('c-low')
    act(() => mapMock.captured.onMouseMove!(makeEvt([])))
    expect(mapMock.twinPick).toHaveBeenCalledTimes(1)
    expect(mapMock.captured.cursor).toBeUndefined()

    // Saat perangkat 3D kena pick penuh, pick tetap satu kali dan pickCable tidak dipanggil
    mapMock.twinPick.mockReset().mockReturnValue({ kind: 'device', id: 'sw-0', level: 0 })
    mapMock.cablePick.mockClear()
    act(() => mapMock.captured.onMouseMove!(makeEvt([])))
    expect(mapMock.twinPick).toHaveBeenCalledTimes(1)
    expect(mapMock.twinPick).toHaveBeenCalledWith({ x: 100, y: 100 })
    expect(mapMock.cablePick).not.toHaveBeenCalled()
    expect(mapMock.captured.cursor).toBe('pointer')

    // Di mode edit 3D select, hover perangkat memakai kursor grab dan tetap satu twin.pick
    act(() => { useEditor.setState({ editing: true, tool: 'select' }) })
    mapMock.twinPick.mockClear()
    act(() => mapMock.captured.onMouseMove!(makeEvt([])))
    expect(mapMock.twinPick).toHaveBeenCalledTimes(1)
    expect(mapMock.captured.cursor).toBe('grab')
  })

  it('PERILAKU BARU: perbedaan 3 - hover & klik kabel 3D tetap jalan saat e.features memuat ruangan terkunci (disaring hits(e))', async () => {
    await mountMap(true)
    act(() => {
      useEditor.setState({ editing: true, tool: 'select' })
      useEditorLayers.getState().set('room', { locked: true })
    })
    mapMock.twinPick.mockReturnValue(null)
    mapMock.cablePick.mockReturnValue('c-high')

    const lockedRoomFeat: FakeFeat = { layer: { id: 'rooms-fill' }, properties: { id: 'r-1', kind: 'room', building: 'b1', level: 0 } }
    act(() => mapMock.captured.onMouseMove!(makeEvt([lockedRoomFeat])))
    expect(mapMock.cablePick).toHaveBeenCalledTimes(1)
    expect(mapMock.captured.cursor).toBe('pointer')

    // Klik memakai hits(e) yang sama, sehingga kabel tetap terpilih
    act(() => mapMock.captured.onClick!(makeEvt([lockedRoomFeat])))
    expect(mapMock.cablePick).toHaveBeenCalledTimes(2)
    expect(useEditor.getState().selectedIds).toEqual(['c-high'])
  })

  it('PERILAKU BARU: perbedaan 4 (K1) - hover 2D mode edit mengenali kabel & pintu dengan kursor pointer, perangkat & ruangan tetap grab', async () => {
    await mountMap(false)
    act(() => { useEditor.setState({ editing: true, tool: 'select' }) })

    act(() => mapMock.captured.onMouseMove!(makeEvt([{ layer: { id: 'links-hit' }, properties: { id: 'c-high' } }])))
    expect(mapMock.captured.cursor).toBe('pointer')

    act(() => mapMock.captured.onMouseMove!(makeEvt([{ layer: { id: 'doors-hit' }, properties: { id: 'door-1', building: 'b1', level: 0 } }])))
    expect(mapMock.captured.cursor).toBe('pointer')

    act(() => mapMock.captured.onMouseMove!(makeEvt([{ layer: { id: 'rooms-fill' }, properties: { id: 'r1', building: 'b1', level: 0 } }])))
    expect(mapMock.captured.cursor).toBe('grab')

    act(() => mapMock.captured.onMouseMove!(makeEvt([{ layer: { id: 'devices-hit' }, properties: { id: 'sw-0', building: 'b1', level: 0 } }])))
    expect(mapMock.captured.cursor).toBe('grab')

    // Prioritas hover 2D mengikuti klik: device > door > cable > room
    act(() => mapMock.captured.onMouseMove!(makeEvt([
      { layer: { id: 'rooms-fill' }, properties: { id: 'r1', building: 'b1', level: 0 } },
      { layer: { id: 'links-hit' }, properties: { id: 'c-high' } },
    ])))
    expect(mapMock.captured.cursor).toBe('pointer')

    act(() => mapMock.captured.onMouseMove!(makeEvt([
      { layer: { id: 'links-hit' }, properties: { id: 'c-high' } },
      { layer: { id: 'devices-hit' }, properties: { id: 'sw-0', building: 'b1', level: 0 } },
    ])))
    expect(mapMock.captured.cursor).toBe('grab')

    act(() => mapMock.captured.onMouseMove!(makeEvt([])))
    expect(mapMock.captured.cursor).toBeUndefined()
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

  it('padding peta (inspektor terbuka karena tekan memilih) baru diterapkan sesudah lepas: peta tidak bergeser di bawah kursor saat seret', async () => {
    const props = { buildings: BUILDINGS, rooms: ROOMS, devices: DEVICES, links: LINKS, doors: DOORS }
    const { rerender } = render(React.createElement(MapView, { ...props, padRight: 0 }))
    await waitFor(() => expect(typeof mapMock.captured.onMouseDown).toBe('function'))
    act(() => { useEditor.setState({ editing: true, tool: 'select', selectedIds: ['r1'] }) })
    const pad = () => mapMock.easeTo.mock.calls.filter((c) => (c[0] as { padding?: { right: number } }).padding?.right === 396).length
    act(() => mapMock.captured.onMouseDown!(makeEvt([{ layer: { id: 'rooms-fill' }, properties: { id: 'r1', building: 'b1', level: 0 } }])))
    rerender(React.createElement(MapView, { ...props, padRight: 396 }))
    expect(pad()).toBe(0)
    act(() => { window.dispatchEvent(new MouseEvent('mouseup')) })
    expect(pad()).toBe(1)
    // tanpa seret: langsung
    rerender(React.createElement(MapView, { ...props, padRight: 0 }))
    expect(mapMock.easeTo.mock.calls.at(-1)?.[0]).toMatchObject({ padding: { right: 0 } })
  })

  it('tekan di handle marker (dorong dinding) tidak memulai seret badan ruangan di bawahnya', async () => {
    await mountMap(false)
    act(() => { useEditor.setState({ editing: true, tool: 'select', selectedIds: ['r1'] }) })
    const mk = document.body.appendChild(document.createElement('div'))
    mk.className = 'maplibregl-marker'
    const inner = mk.appendChild(document.createElement('div'))
    inner.setAttribute('data-nograb', '')
    const room = [{ layer: { id: 'rooms-fill' }, properties: { id: 'r1', building: 'b1', level: 0 } }]
    act(() => mapMock.captured.onMouseDown!(makeEvt(room, { target: inner })))
    expect(mapMock.dragPanDisable).not.toHaveBeenCalled()
    // handle perangkat/geser (tanpa data-nograb) tetap lewat seret badan MapView: ketik jarak saat seret
    const plain = mk.appendChild(document.createElement('div'))
    act(() => mapMock.captured.onMouseDown!(makeEvt(room, { target: plain })))
    expect(mapMock.dragPanDisable).toHaveBeenCalledTimes(1)
    act(() => { window.dispatchEvent(new MouseEvent('mouseup')) })
    mk.remove()
  })

  it('PERILAKU BARU: simulasi 3D memanggil pick(point) penuh sehingga kabel tertutup lantai tidak toggle', async () => {
    await mountMap(true)
    act(() => {
      useMapStore.setState({ buildingId: 'b1', level: 2 })
      useAnalysis.setState({ sim: true })
    })
    mapMock.twinPick.mockReturnValue({ kind: 'slab', level: 2, at: [0, 0] })
    mapMock.cablePick.mockReturnValue('c-low')

    act(() => mapMock.captured.onClick!(makeEvt([])))
    expect(mapMock.twinPick).toHaveBeenCalledWith({ x: 100, y: 100 })
    expect(useAnalysis.getState().simLinks).toEqual([])

    mapMock.cablePick.mockReturnValue('c-high')
    act(() => mapMock.captured.onClick!(makeEvt([])))
    expect(useAnalysis.getState().simLinks).toEqual(['c-high'])
  })

  it('edit 3D saat outline gedung kosong (toLngLat3d null) tidak memilih kabel 3D', async () => {
    const emptyOutlineBlds: Building[] = [{ ...BUILDINGS[0], outline: [] }, BUILDINGS[1]]
    await mountMap(true, emptyOutlineBlds)
    act(() => {
      useMapStore.setState({ buildingId: 'b1', level: 0 })
      useEditor.setState({ editing: true, tool: 'select', selectedIds: ['sw-0'] })
    })
    mapMock.twinPick.mockReturnValue(null)
    mapMock.cablePick.mockReturnValue('c-high')

    act(() => mapMock.captured.onClick!(makeEvt([])))
    expect(mapMock.cablePick).not.toHaveBeenCalled()
    expect(useEditor.getState().selectedIds).toEqual([])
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
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Kontrol 3D' })) })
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
  it('PERILAKU BARU: zoom jauh 3D, klik gedung memilih massa gedung, bukan kabel', () => {
    const cable = jest.fn(() => 'c1')
    const feats = [{ layer: { id: 'bld-3d-mass' }, properties: { id: 'b2' } }]
    expect(resolvePick(mkInput({ show3d: true, far: true, cable, feats }))).toEqual({ kind: 'mass', id: 'b2', level: null, building: 'b2' })
  })

  it('PERILAKU BARU: zoom jauh 2D overview, klik gedung memilih gedung, bukan perangkat', () => {
    const feats = [
      { layer: { id: 'devices-hit' }, properties: { id: 'd1', building: 'b1', level: 0 } },
      { layer: { id: 'bld-fill' }, properties: { id: 'b2' } },
    ]
    expect(resolvePick(mkInput({ overview: true, far: true, feats }))).toEqual({ kind: 'building', id: 'b2', level: null, building: 'b2' })
  })

  it('PERILAKU BARU: hover 3D zoom jauh tidak memanggil pick kabel', () => {
    const cable = jest.fn(() => 'c1')
    expect(resolvePick(mkInput({ purpose: 'hover', show3d: true, far: true, cable }))).toEqual({ kind: 'none', id: null, level: null, building: null })
    expect(cable).not.toHaveBeenCalled()
  })

  it('zoom dekat (far false) tetap memilih kabel dan perangkat seperti sebelumnya', () => {
    const cable = jest.fn(() => 'c1')
    expect(resolvePick(mkInput({ show3d: true, far: false, cable, feats: [{ layer: { id: 'bld-3d-mass' }, properties: { id: 'b2' } }] }))).toEqual({ kind: 'cable', id: 'c1', level: null, building: null })
    const feats = [{ layer: { id: 'devices-hit' }, properties: { id: 'd1', building: 'b1', level: 0 } }, { layer: { id: 'bld-fill' }, properties: { id: 'b2' } }]
    expect(resolvePick(mkInput({ overview: true, far: false, feats }))).toEqual({ kind: 'device', id: 'd1', level: 0, building: 'b1' })
  })

  it('edit dan sim tidak terpengaruh zoom jauh: kabel tetap terpilih', () => {
    const feats = [{ layer: { id: 'links-hit' }, properties: { id: 'l1' } }]
    expect(resolvePick(mkInput({ editing: true, far: true, feats }))).toEqual({ kind: 'cable', id: 'l1', level: null, building: null })
    expect(resolvePick(mkInput({ sim: true, far: true, feats }))).toEqual({ kind: 'cable', id: 'l1', level: null, building: null })
  })

  it('PERILAKU BARU: penanda isu menang atas perangkat dan kabel di bawahnya saat edit 2D alat select', () => {
    const feats = [
      { layer: { id: 'devices-hit' }, properties: { id: 'd1', building: 'b1', level: 0 } },
      { layer: { id: 'links-hit' }, properties: { id: 'l1' } },
      { layer: { id: 'issues-hit' }, properties: { id: 'noip-d1', bid: 'b1', level: 0, ids: '["d1","d2"]' } },
    ]
    expect(resolvePick(mkInput({ editing: true, feats }))).toEqual({ kind: 'issue', id: 'noip-d1', level: 0, building: 'b1' })
  })

  it('PERILAKU BARU: penanda isu ids kosong tidak memegang klik, hasil jatuh ke perangkat di bawahnya', () => {
    const feats = [
      { layer: { id: 'devices-hit' }, properties: { id: 'd1', building: 'b1', level: 0 } },
      { layer: { id: 'issues-hit' }, properties: { id: 'fo-b1-0', bid: 'b1', level: 0, ids: '[]' } },
    ]
    expect(resolvePick(mkInput({ editing: true, feats }))).toEqual({ kind: 'device', id: 'd1', level: 0, building: 'b1' })
  })

  it('PERILAKU BARU: pin menang atas penanda isu di koordinat yang sama', () => {
    const feats = [
      { layer: { id: 'pins-hit' }, properties: { id: 'p1', building: 'b1', level: 0 } },
      { layer: { id: 'issues-hit' }, properties: { id: 'noip-d1', bid: 'b1', level: 0, ids: '["d1","d2"]' } },
    ]
    expect(resolvePick(mkInput({ editing: true, feats }))).toEqual({ kind: 'pin', id: 'p1', level: 0, building: 'b1' })
  })

  it.each([
    ['alat link', { tool: 'link' as const }],
    ['mode simulasi', { sim: true }],
    ['mode pilih gedung', { bmode: true }],
    ['edit 3D', { show3d: true }],
    ['mode ringkasan', { overview: true }],
    ['mode lihat', { editing: false }],
  ])('PERILAKU BARU: penanda isu tidak dipilih saat %s', (_, over) => {
    const feats = [
      { layer: { id: 'devices-hit' }, properties: { id: 'd1', building: 'b1', level: 0 } },
      { layer: { id: 'issues-hit' }, properties: { id: 'noip-d1', bid: 'b1', level: 0, ids: '["d1"]' } },
    ]
    const hit = resolvePick(mkInput({ editing: true, feats, ...over }))
    expect(hit.kind).not.toBe('issue')
  })

  it('PERILAKU BARU: resolvePick perbedaan 1 - edit 3D select mengirim floorLevel hasil twin ke cable()', () => {
    const cable = jest.fn((lv?: number) => (lv === 2 ? null : 'c-low'))
    const hit = resolvePick(mkInput({
      show3d: true,
      editing: true,
      tool: 'select',
      twin: { kind: 'slab', level: 2, at: [1, 2] },
      cable,
    }))
    expect(cable).toHaveBeenCalledWith(2)
    expect(hit).toEqual({ kind: 'floor', id: null, level: 2, building: 'b1', floorKind: 'slab', at: [1, 2] })

    cable.mockClear()
    const visibleHit = resolvePick(mkInput({
      show3d: true,
      editing: true,
      tool: 'select',
      twin: { kind: 'slab', level: 2, at: [1, 2] },
      cable: () => 'c-high',
    }))
    expect(visibleHit).toEqual({ kind: 'cable', id: 'c-high', level: null, building: null })
  })

  it('PERILAKU BARU: resolvePick perbedaan 2 - hover 3D memakai satu twin penuh (device atau floorLevel untuk kabel)', () => {
    const cable = jest.fn((lv?: number) => (lv === 2 ? 'c-high' : null))

    const res = resolvePick(mkInput({
      purpose: 'hover',
      show3d: true,
      showLinks: true,
      twin: { kind: 'slab', level: 2, at: [0, 0] },
      cable,
    }))
    expect(cable).toHaveBeenCalledWith(2)
    expect(res).toEqual({ kind: 'cable', id: 'c-high', level: null, building: null })

    // Bila pick penuh sudah perangkat, cable tidak dipanggil
    cable.mockClear()
    const devRes = resolvePick(mkInput({
      purpose: 'hover',
      show3d: true,
      showLinks: true,
      twin: { kind: 'device', id: 'sw-0', level: 0 },
      cable,
    }))
    expect(cable).not.toHaveBeenCalled()
    expect(devRes).toEqual({ kind: 'device', id: 'sw-0', level: 0, building: 'b1' })
  })

  it('PERILAKU BARU: resolvePick perbedaan 3 - hover 3D memakai feats tersaring seperti klik', () => {
    const cable = jest.fn(() => 'c-high')
    const hoverRes = resolvePick(mkInput({
      purpose: 'hover',
      show3d: true,
      editing: true,
      tool: 'select',
      feats: [],
      cable,
    }))
    expect(cable).toHaveBeenCalledTimes(1)
    expect(hoverRes).toEqual({ kind: 'cable', id: 'c-high', level: null, building: null })

    // Klik memakai feats tersaring yang sama sehingga keduanya cocok
    const clickRes = resolvePick(mkInput({
      purpose: 'click',
      show3d: true,
      editing: true,
      tool: 'select',
      feats: [],
      cable,
    }))
    expect(clickRes).toEqual({ kind: 'cable', id: 'c-high', level: null, building: null })
  })

  it('PERILAKU BARU: resolvePick perbedaan 4 - hover 2D edit mengenali kabel, pintu, perangkat, dan ruangan sesuai prioritas klik', () => {
    expect(resolvePick(mkInput({
      purpose: 'hover',
      editing: true,
      tool: 'select',
      feats: [{ layer: { id: 'links-hit' }, properties: { id: 'c-high' } }],
    }))).toEqual({ kind: 'cable', id: 'c-high', level: null, building: null })

    expect(resolvePick(mkInput({
      purpose: 'hover',
      editing: true,
      tool: 'select',
      feats: [{ layer: { id: 'doors-hit' }, properties: { id: 'door-1', building: 'b1', level: 0 } }],
    }))).toEqual({ kind: 'door', id: 'door-1', level: 0, building: 'b1' })

    expect(resolvePick(mkInput({
      purpose: 'hover',
      editing: true,
      tool: 'select',
      feats: [{ layer: { id: 'rooms-fill' }, properties: { id: 'r1', building: 'b1', level: 0 } }],
    }))).toEqual({ kind: 'room', id: 'r1', level: 0, building: 'b1' })

    expect(resolvePick(mkInput({
      purpose: 'hover',
      editing: true,
      tool: 'select',
      feats: [
        { layer: { id: 'rooms-fill' }, properties: { id: 'r1', building: 'b1', level: 0 } },
        { layer: { id: 'links-hit' }, properties: { id: 'c-high' } },
        { layer: { id: 'doors-hit' }, properties: { id: 'door-1', building: 'b1', level: 0 } },
      ],
    }))).toEqual({ kind: 'door', id: 'door-1', level: 0, building: 'b1' })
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

  it('PERILAKU BARU: resolvePick simulasi 3D menerima twin penuh sehingga cable dipanggil dengan floorLevel', () => {
    const cable = jest.fn((lv?: number) => (lv === 2 ? null : 'c-low'))
    const hit = resolvePick(mkInput({
      purpose: 'click',
      show3d: true,
      sim: true,
      twin: { kind: 'slab', level: 2, at: [0, 0] },
      feats: [{ layer: { id: 'links-hit' }, properties: { id: 'c-low' } }],
      cable,
    }))
    expect(cable).toHaveBeenCalledWith(2)
    expect(hit).toEqual({ kind: 'none', id: null, level: null, building: null })
  })

  it('resolvePick edit 3D select hanya memilih kabel bila toLngLat3d tersedia', () => {
    const cable = jest.fn(() => 'c-high')
    const hit = resolvePick(mkInput({
      purpose: 'click',
      show3d: true,
      editing: true,
      tool: 'select',
      toLngLat3d: false,
      cable,
    }))
    expect(cable).not.toHaveBeenCalled()
    expect(hit).toEqual({ kind: 'none', id: null, level: null, building: null })
  })

  it('resolvePick edit 3D select tanpa toLngLat3d tidak memilih kabel lewat fitur links-hit 2D', () => {
    const cable = jest.fn(() => 'c-high')
    const hit = resolvePick(mkInput({
      purpose: 'click',
      show3d: true,
      editing: true,
      tool: 'select',
      toLngLat3d: false,
      feats: [{ layer: { id: 'links-hit' }, properties: { id: 'c-high' } }],
      cable,
    }))
    expect(cable).not.toHaveBeenCalled()
    expect(hit).toEqual({ kind: 'none', id: null, level: null, building: null })
  })

  it('memetakan semua jenis target (pin, riser, door, room, floor, mass, building, none) & thunk cable malas', () => {
    const cableLazy = jest.fn(() => 'c-1')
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
