/** @jest-environment @happy-dom/jest-environment */
import { stubGlobal } from '../helpers/jestCompat'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { buildGraph, impactOf, shortestPath } from '../../src/analysis'
import type { Building, DeviceProps, Devices, Link, RoomProps } from '../../src/types'

let mockPhone = true
let mockTabletOrUp = false
jest.mock('../../src/shell/phone', () => ({ usePhone: () => mockPhone, useMedia: () => mockTabletOrUp }))

stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1', origin: 'http://127.0.0.1:1', pathname: '/digital-twin', search: '?view=topologi', hash: '' })
stubGlobal('fetch', jest.fn(() => Promise.resolve(new Response(null, { status: 401 }))))

const { useLive } = require('../../src/live')
const { useAnalysis } = require('../../src/analysis')
const { useMapStore } = require('../../src/store')
const { default: RackElevation } = require('../../src/components/RackElevation')
const { RoomRackSection } = require('../../src/components/RackSection')
const { default: TopologyTree } = require('../../src/components/TopologyTree')

const bld = (id: string, name: string): Building => ({ id, name, floors: [{ level: 0, name: 'Lantai 1' }, { level: 1, name: 'Lantai 2' }], outline: [], center: [0, 0], zoom: 18 } as unknown as Building)
const dev = (id: string, name: string, type: DeviceProps['type'], building: string, extra: Partial<DeviceProps> = {}): DeviceProps => ({
  id, name, type, building, level: 0, status: 'up', ip: '10.0.0.1', room: '', ...extra,
})
const fc = (list: DeviceProps[]): Devices => ({
  type: 'FeatureCollection',
  features: list.map((p) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [110, -7] }, properties: p })),
})

beforeEach(() => {
  mockPhone = true
  mockTabletOrUp = false
  useLive.setState({ enabled: true, ok: true, stale: false, at: 1_700_000_000_000, devices: {}, stable: {} } as never)
  useAnalysis.setState({ hl: null, sim: false, simDevices: [], simLinks: [] })
  useMapStore.setState({ selectedId: null, level: 0, buildingId: 'b1', view: 'topologi' } as never)
  window.history.replaceState(null, '', '/digital-twin?view=topologi')
})
afterEach(() => cleanup())

describe('analysis bug fixes', () => {
  it('shortestPath picks minimum-weight parallel edge on MultiUndirectedGraph', () => {
    const devs = fc([dev('a', 'A', 'router', 'b1'), dev('b', 'B', 'switch', 'b1')])
    const links: Link[] = [
      { id: 'heavy', a: 'a', b: 'b', kind: 'utp' },
      { id: 'light', a: 'a', b: 'b', kind: 'fiber' },
    ]
    const g = buildGraph(devs, links)
    g.setEdgeAttribute('heavy', 'weight', 120)
    g.setEdgeAttribute('light', 'weight', 15)
    const res = shortestPath(g, 'a', 'b')
    expect(res).toEqual({ nodes: ['a', 'b'], links: ['light'], meters: 15 })
  })

  it('impactOf handles routerless disconnected component, hierarchical multi-router chain, and poweredBy UPS', () => {
    const d1 = fc([
      dev('r1', 'R1', 'router', 'b1'),
      dev('sw1', 'SW1', 'switch', 'b1'),
      dev('sw5', 'SW-5', 'switch', 'b2'),
      dev('ap11', 'AP-11', 'ap', 'b2'),
    ])
    const l1: Link[] = [
      { id: 'l1', a: 'r1', b: 'sw1', kind: 'fiber' },
      { id: 'l2', a: 'sw5', b: 'ap11', kind: 'utp' },
    ]
    expect(impactOf(buildGraph(d1, l1), d1, ['sw5']).affected).toEqual(['ap11'])

    const d2 = fc([
      dev('rcore', 'R-Core', 'router', 'core'),
      dev('rb1', 'R-B1', 'router', 'b1'),
      dev('rb2', 'R-B2', 'router', 'b2'),
      dev('s1', 'SW1', 'switch', 'b1'),
      dev('a1', 'AP1', 'ap', 'b1'),
    ])
    const l2: Link[] = [
      { id: 'c1', a: 'rcore', b: 'rb1', kind: 'fiber' },
      { id: 'c2', a: 'rcore', b: 'rb2', kind: 'fiber' },
      { id: 'c3', a: 'rb1', b: 's1', kind: 'utp' },
      { id: 'c4', a: 's1', b: 'a1', kind: 'utp' },
    ]
    expect(impactOf(buildGraph(d2, l2), d2, ['rcore']).affected.sort()).toEqual(['a1', 'rb1', 'rb2', 's1'])

    const d3 = {
      type: 'FeatureCollection' as const,
      features: [
        { type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: [110, -7] as [number, number] }, properties: dev('r', 'R', 'router', 'b1') },
        { type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: [110, -7] as [number, number] }, properties: dev('ups', 'UPS', 'server', 'b1') },
        { type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: [110, -7] as [number, number] }, properties: { ...dev('sw', 'SW', 'switch', 'b1'), poweredBy: 'ups' } },
        { type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: [110, -7] as [number, number] }, properties: dev('ap', 'AP', 'ap', 'b1') },
      ],
    } as unknown as Devices
    const l3: Link[] = [
      { id: 'u1', a: 'r', b: 'sw', kind: 'fiber' },
      { id: 'u2', a: 'sw', b: 'ap', kind: 'utp' },
    ]
    expect(impactOf(buildGraph(d3, l3), d3, ['ups']).affected.sort()).toEqual(['ap', 'sw'])
  })
})

describe('RackElevation & RoomRackSection fixes', () => {
  it('uses bg-line-strong for unmonitored LED dots', () => {
    const sw = dev('sw1', 'SW1', 'switch', 'b1', { rack: 'MDF-A', uPos: 10, uHeight: 1 })
    render(<RackElevation building="b1" rack="MDF-A" devices={[sw]} links={[]} onSelect={() => {}} live={{}} />)
    const led = document.querySelector('[data-led="none"]')!
    expect(led.className).toContain('bg-line-strong')
    expect(led.className).not.toContain('bg-surface-subtle')
  })

  it('computes RoomRackSection error icon from building-wide devices and switches floor on cross-floor select', async () => {
    const sw0 = dev('sw0', 'SW-L1', 'switch', 'b1', { level: 0, rack: 'MDF-A', uPos: 10, uHeight: 2 })
    const sw1 = dev('sw1', 'SW-L2', 'switch', 'b1', { level: 1, rack: 'MDF-A', uPos: 11, uHeight: 2 })
    const room: RoomProps = { id: 'rm1', building: 'b1', level: 0, kind: 'room', name: 'Ruang Server' }
    const pts: [number, number][] = [[109, -8], [111, -8], [111, -6], [109, -6]]
    const data = {
      buildings: [bld('b1', 'B1')],
      rooms: { type: 'FeatureCollection', features: [] },
      devices: {
        type: 'FeatureCollection',
        features: [
          { type: 'Feature', geometry: { type: 'Point', coordinates: [110, -7] }, properties: sw0 },
          { type: 'Feature', geometry: { type: 'Point', coordinates: [110, -7] }, properties: sw1 },
        ],
      },
      links: [],
      doors: { type: 'FeatureCollection', features: [] },
    }
    const onSelect = jest.fn()
    render(<RoomRackSection room={room} pts={pts} data={data as never} onSelectDevice={onSelect} />)
    const summary = document.querySelector('summary')!
    expect(summary.querySelector('svg.text-status-danger')).toBeTruthy()
    const btn = await screen.findByRole('button', { name: /SW-L2/ })
    fireEvent.click(btn)
    expect(useMapStore.getState().level).toBe(1)
    expect(onSelect).toHaveBeenCalledWith(sw1)
  })
})

describe('TopologyTree bugs and enhancements', () => {
  const devs = [
    dev('r1', 'Router Core', 'router', 'b1', { room: 'Ruang NOC', portInfo: { '1': { vlan: '99' } } }),
    dev('s1', 'Switch 1', 'switch', 'b1', { room: 'room-id-1', ports: 8, poeBudgetW: 100, rack: 'MDF-1', uPos: 5, portInfo: { '1': { vlan: '20' } } }),
    dev('s2', 'Switch 2', 'switch', 'b2', { room: 'Ruang Kelas', ports: 8 }),
    dev('a1', 'AP 1', 'ap', 'b1'),
  ]
  const links: Link[] = [
    { id: 'l1', a: 'r1', b: 's1', kind: 'fiber', portA: 'Gi1/0/1', portB: 'Gi1/0/1' },
    { id: 'l2', a: 'r1', b: 's2', kind: 'fiber' },
    { id: 'l3', a: 's1', b: 'a1', kind: 'utp' },
    { id: 'extra1', a: 's1', b: 's2', kind: 'fiber' },
  ]
  const data = {
    buildings: [bld('b1', 'Gedung A'), bld('b2', 'Gedung B')],
    rooms: {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', geometry: { type: 'Polygon', coordinates: [[]] }, properties: { id: 'room-id-1', building: 'b1', level: 0, kind: 'room', name: 'Server Utama' } }],
    },
    devices: fc(devs),
    links,
    doors: { type: 'FeatureCollection', features: [] },
  }

  it('honors mobile deep-link ?node, displays raw roomName and numeric VLAN fallback, shows search trigger & empty state, and pads sim list with pb-44', async () => {
    useMapStore.setState({ selectedId: 's1' } as never)
    render(<TopologyTree data={data as never} />)
    const sheet = screen.getByRole('complementary', { name: 'Detail perangkat' })
    expect(sheet.textContent).toContain('Server Utama')
    fireEvent.click(within(sheet).getByRole('button', { name: 'Lihat detail' }))
    fireEvent.click(within(sheet).getByRole('button', { name: /Lihat port/ }))
    expect(sheet.textContent).toContain('VLAN 20')

    // Mobile search trigger visible even when query is empty
    fireEvent.click(screen.getByRole('button', { name: 'Cari perangkat' }))
    const box = screen.getByRole('searchbox', { name: 'Cari perangkat di topologi' })
    fireEvent.change(box, { target: { value: 'zzzzz-no-match' } })
    expect(screen.getByText('Tidak ada perangkat yang cocok')).toBeTruthy()
    expect(screen.getByRole('img', { name: 'Sieve: filter tanpa hasil' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Hapus filter' }))

    // Mobile sim mode pads list with pb-44 and renders redundant link section
    act(() => {
      useAnalysis.setState({ sim: true })
    })
    const treeList = screen.getByRole('list', { name: 'Pohon topologi' })
    expect(treeList.parentElement!.className).toContain('pb-44')
    const extraSection = screen.getByRole('region', { name: 'Jalur cadangan' })
    expect(within(extraSection).getByRole('button', { name: 'Putuskan jalur Switch 1 ke Switch 2' })).toBeTruthy()
    await act(() => new Promise((r) => setTimeout(r, 0)))
  })

  it('treats tablet (>= 700px) as desktop canvas and exposes all essential topology controls and SVG export', async () => {
    mockPhone = true
    mockTabletOrUp = true
    const origCreate = URL.createObjectURL
    const origRevoke = URL.revokeObjectURL
    const createSpy = jest.fn(() => 'blob:mock-topo')
    const revokeSpy = jest.fn()
    const clickSpy = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: createSpy })
    Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: revokeSpy })
    useLive.setState({ enabled: true, ok: true, stale: true, at: 1_700_000_000_000 } as never)
    useMapStore.setState({ selectedId: 'r1' } as never)

    try {
      const onOpenPanel = jest.fn()
      const { rerender } = render(<TopologyTree data={data as never} panelHidden={true} onOpenPanel={onOpenPanel} />)
      // Pressing "/" reopens hidden panel
      fireEvent.keyDown(document, { key: '/' })
      expect(onOpenPanel).toHaveBeenCalledTimes(1)

      rerender(<TopologyTree data={data as never} panelHidden={false} onOpenPanel={onOpenPanel} />)
      const panel = screen.getByRole('complementary', { name: 'Panel topologi' })
      expect(panel.textContent).toContain('Data langsung basi')
      expect(within(panel).getByRole('switch', { name: 'Jalur cadangan' })).toBeTruthy()
      expect(within(panel).getByRole('switch', { name: 'Sorot SPOF' })).toBeTruthy()
      expect(within(panel).getByRole('switch', { name: 'Layout kompak' })).toBeTruthy()
      expect(within(panel).getByRole('switch', { name: 'Peta mini' })).toBeTruthy()
      expect(within(panel).getByRole('radiogroup', { name: 'Mode warna' })).toBeTruthy()

      // Raw roomName fallback ("Ruang NOC")
      const detail = screen.getByRole('complementary', { name: 'Detail perangkat' })
      expect(detail.textContent).toContain('Ruang NOC')
      expect(within(detail).getByRole('region', { name: 'Lacak jalur A ke B' })).toBeTruthy()

      // Export SVG revokes blob URL
      const exportBtn = within(panel).getByRole('button', { name: 'Ekspor SVG' })
      expect(exportBtn.hasAttribute('disabled')).toBe(false)
      fireEvent.click(exportBtn)
      expect(createSpy).toHaveBeenCalled()
      expect(clickSpy).toHaveBeenCalled()
      expect(revokeSpy).toHaveBeenCalledWith('blob:mock-topo')

      // Desktop close() clears useMapStore.selectedId
      fireEvent.click(within(detail).getByRole('button', { name: 'Tutup detail' }))
      expect(useMapStore.getState().selectedId).toBeNull()

      // Disabled monitoring footer state
      await act(() => {
        useLive.setState({ enabled: false } as never)
      })
      expect(panel.textContent).toContain('Pemantauan langsung dimatikan')
      await act(() => new Promise((r) => setTimeout(r, 0)))
    } finally {
      clickSpy.mockRestore()
      Object.defineProperty(URL, 'createObjectURL', { configurable: true, value: origCreate })
      Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: origRevoke })
    }
  })
})
