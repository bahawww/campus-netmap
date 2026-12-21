/** @jest-environment @happy-dom/jest-environment */
import { StrictMode } from 'react'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { stubGlobal } from '../helpers/jestCompat'
import { rectRing } from '../../src/geo'
import type { Data } from '../../src/dataStore'
import type { VersionInfo } from '../../src/live'

stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1', origin: 'http://127.0.0.1:1', pathname: '/digital-twin', search: '', hash: '' })
stubGlobal('fetch', jest.fn(() => Promise.resolve(new Response(JSON.stringify({}), { status: 200 }))))

jest.mock('../../src/components/MapView', () => ({
  __esModule: true,
  default: () => <div data-testid="mock-map-view" />,
}))

jest.mock('../../src/components/Topology', () => ({
  __esModule: true,
  default: () => <div data-testid="mock-topology" />,
}))

jest.mock('../../src/shell/Shell', () => ({
  __esModule: true,
  default: ({ children, actions, mobileActions }: { children: React.ReactNode; actions?: React.ReactNode; mobileActions?: React.ReactNode }) => (
    <div>
      <header>{actions}{mobileActions}</header>
      <main>{children}</main>
    </div>
  ),
}))

const { useDataStore } = require('../../src/dataStore')
const { useMapStore } = require('../../src/store')
const { useEditor } = require('../../src/editorStore')
const { useAnalysis } = require('../../src/analysis')
const { useReplay } = require('../../src/live')
const { useDiffStore } = require('../../src/diffStore')
const { useFollow, useMe, usePeers, follow } = require('../../src/collab')
const { useColorMode } = require('../../src/telemetry')
const { useRoute } = require('../../src/router')
const { default: DigitalTwin, applyTwinViewState } = require('../../src/screens/DigitalTwin')

const SAMPLE_DATA: Data = {
  buildings: [
    {
      id: 'b1',
      name: 'Gedung A',
      center: [110.434, -7.052],
      outline: rectRing([110.43, -7.055], [110.438, -7.049]),
      zoom: 19,
      floors: [
        { level: 0, name: 'Lantai 1' },
        { level: 1, name: 'Lantai 2' },
      ],
    },
    {
      id: 'b2',
      name: 'Gedung B',
      center: [110.436, -7.052],
      outline: rectRing([110.435, -7.055], [110.439, -7.049]),
      zoom: 19,
      floors: [{ level: 0, name: 'Lantai 1' }],
    },
  ],
  rooms: { type: 'FeatureCollection', features: [] },
  devices: {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [110.434, -7.052] },
        properties: { id: 'd1', building: 'b1', level: 1, name: 'SW-1', type: 'switch', ip: '10.0.0.1', status: 'up', room: 'R1' },
      },
      {
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [110.436, -7.052] },
        properties: { id: 'd2', building: 'b2', level: 0, name: 'AP-1', type: 'ap', ip: '10.0.0.2', status: 'up', room: 'R2' },
      },
    ],
  },
  links: [],
  doors: { type: 'FeatureCollection', features: [] },
  views: [],
  vlans: [{ id: 'v10', vid: 10, name: 'Manajemen' }],
}

const VER: VersionInfo = {
  id: 'v-test',
  t: 1,
  label: 'Snap 1',
  auto: false,
  counts: { buildings: 2, rooms: 0, devices: 2, links: 0 },
}

beforeEach(() => {
  useMe.setState({ name: 'Admin', username: 'admin', role: 'admin' })
  useDataStore.setState({ data: SAMPLE_DATA, error: null })
  useMapStore.setState({ view: 'peta', buildingId: '', level: 0, selectedId: null, inspecting: false, showCoverage: false, showLinks: true })
  useColorMode.setState({ mode: 'status' })
  useEditor.setState({ editing: false, locked: false, selectedIds: [], mode: 'rooms', tool: 'select' })
  useAnalysis.setState({ sim: false, simDevices: [], simLinks: [], hl: null })
  useReplay.setState({ on: false, t: null, devices: {} })
  useDiffStore.setState({ active: null, loadingId: null, error: null })
  usePeers.setState({ peers: [] })
  follow(null)
  useRoute.setState({ path: '/digital-twin', search: '', navSeq: 0 })
})

afterEach(() => {
  cleanup()
  jest.restoreAllMocks()
  useEditor.getState().setLocked(false)
})

describe('DigitalTwin navigation, unmount cleanup, and mutual exclusion', () => {
  it('mereset view ke peta, menghentikan follow, dan menandai twinMounted false saat unmount', () => {
    usePeers.setState({
      peers: [{ id: 7, user: { name: 'Rina', color: 'red' }, cursor: null, sel: [], bid: 'b1', level: 0, view: null }],
    })
    follow(7)
    useMapStore.setState({ view: 'topologi' })

    const { unmount } = render(<DigitalTwin />)

    // Saat mounted: restore lock sementara lalu lepas harus menghidupkan kembali mode editing
    act(() => { useEditor.getState().setEditing(true) })
    act(() => { useEditor.getState().setLocked(true) })
    expect(useEditor.getState().editing).toBe(false)
    act(() => { useEditor.getState().setLocked(false) })
    expect(useEditor.getState().editing).toBe(true)

    unmount()

    expect(useMapStore.getState().view).toBe('peta')
    expect(useFollow.getState().id).toBeNull()
    expect(useEditor.getState().editing).toBe(false)

    // Setelah unmount: twinMounted=false, jadi unlock tidak mengaktifkan ulang editing
    act(() => { useEditor.getState().setEditing(true) })
    act(() => { useEditor.getState().setLocked(true) })
    act(() => { useEditor.getState().setLocked(false) })
    expect(useEditor.getState().editing).toBe(false)
  })

  it('membersihkan editAutoPick saat unmount dan saat masuk edit dari perangkat', () => {
    const { unmount } = render(<DigitalTwin />)
    // Masuk edit dari ringkasan kampus -> auto-pick b1
    act(() => {
      fireEvent.click(screen.getAllByRole('button', { name: 'Edit peta' })[0])
    })
    expect(useMapStore.getState().buildingId).toBe('b1')
    unmount()

    // Mount ulang dengan ?b=b1 lalu keluar edit: editAutoPick sudah dibersihkan saat unmount sehingga b1 tidak direset ke ''
    useRoute.setState({ search: '?b=b1', navSeq: 1 })
    render(<DigitalTwin />)
    act(() => { useEditor.getState().setEditing(true) })
    act(() => { useEditor.getState().setEditing(false) })
    expect(useMapStore.getState().buildingId).toBe('b1')
  })

  it('applyTwinViewState menerapkan state penuh dan membersihkan buildingId/selectedId pada URL ringkasan', () => {
    applyTwinViewState(
      { bid: 'b1', level: 1, showCoverage: true, showLinks: false, colorMode: 'util' },
      null,
      SAMPLE_DATA,
    )
    expect(useMapStore.getState().buildingId).toBe('b1')
    expect(useMapStore.getState().level).toBe(1)
    expect(useMapStore.getState().showCoverage).toBe(true)
    expect(useMapStore.getState().showLinks).toBe(false)
    expect(useColorMode.getState().mode).toBe('util')

    // Pilih perangkat via node
    applyTwinViewState({}, 'd2', SAMPLE_DATA)
    expect(useMapStore.getState().selectedId).toBe('d2')
    expect(useMapStore.getState().buildingId).toBe('b2')

    // Navigasi ke URL ringkasan (/digital-twin tanpa b dan tanpa node)
    applyTwinViewState({}, null, SAMPLE_DATA)
    expect(useMapStore.getState().buildingId).toBe('')
    expect(useMapStore.getState().selectedId).toBeNull()
    expect(useMapStore.getState().inspecting).toBe(false)
  })

  it('saling mengecualikan Diff, Replay, dan Sim', () => {
    render(<DigitalTwin />)

    act(() => { useReplay.setState({ on: true, t: 1000, devices: {} }) })
    expect(useReplay.getState().on).toBe(true)

    act(() => { useDiffStore.setState({ active: { version: VER, oldData: SAMPLE_DATA } }) })
    expect(useDiffStore.getState().active).not.toBeNull()
    expect(useReplay.getState().on).toBe(false)
    expect(useAnalysis.getState().sim).toBe(false)

    act(() => { useAnalysis.getState().setSim(true) })
    expect(useAnalysis.getState().sim).toBe(true)
    expect(useDiffStore.getState().active).toBeNull()
    expect(useReplay.getState().on).toBe(false)

    act(() => { useReplay.setState({ on: true }) })
    expect(useReplay.getState().on).toBe(true)
    expect(useAnalysis.getState().sim).toBe(false)
    expect(useDiffStore.getState().active).toBeNull()
  })

  it('menyembunyikan indikator follow saat tampilan Topologi aktif', () => {
    usePeers.setState({
      peers: [{ id: 9, user: { name: 'Budi', color: 'green' }, cursor: null, sel: [], bid: 'b1', level: 0, view: null }],
    })
    follow(9)
    render(<DigitalTwin />)
    expect(screen.getByText('Menonton')).toBeTruthy()

    act(() => { useMapStore.getState().setView('topologi') })
    expect(screen.queryByText('Menonton')).toBeNull()
  })

  it('mempertahankan ?view=topologi di bawah StrictMode saat store sudah topologi (reproduksi stale closure cleanup)', () => {
    const loc = globalThis.location as { search: string }
    const origSearch = loc.search
    loc.search = '?view=topologi'
    const replaceSpy = jest.spyOn(history, 'replaceState').mockImplementation((_s, _t, url) => {
      if (typeof url === 'string') {
        const idx = url.indexOf('?')
        loc.search = idx === -1 ? '' : url.slice(idx)
      }
    })
    try {
      useMapStore.setState({ view: 'topologi' })
      useRoute.setState({ path: '/digital-twin', search: '?view=topologi', navSeq: 1 })
      render(<StrictMode><DigitalTwin /></StrictMode>)
      expect(useMapStore.getState().view).toBe('topologi')
      expect(useRoute.getState().search).toBe('?view=topologi')
      expect(loc.search).toBe('?view=topologi')
      expect(replaceSpy).not.toHaveBeenCalled()
    } finally {
      replaceSpy.mockRestore()
      loc.search = origSearch
    }
  })

  it('mempertahankan ?view=topologi di bawah StrictMode (simulasi cleanup Suspense)', () => {
    const loc = globalThis.location as { search: string }
    const origSearch = loc.search
    loc.search = '?view=topologi'
    const replaceSpy = jest.spyOn(history, 'replaceState').mockImplementation((_s, _t, url) => {
      if (typeof url === 'string') {
        const idx = url.indexOf('?')
        loc.search = idx === -1 ? '' : url.slice(idx)
      }
    })
    try {
      useRoute.setState({ path: '/digital-twin', search: '?view=topologi', navSeq: 1 })
      render(<StrictMode><DigitalTwin /></StrictMode>)
      expect(useMapStore.getState().view).toBe('topologi')
      expect(useRoute.getState().search).toBe('?view=topologi')
      expect(loc.search).toBe('?view=topologi')
      expect(replaceSpy).not.toHaveBeenCalled()
    } finally {
      replaceSpy.mockRestore()
      loc.search = origSearch
    }
  })
})
