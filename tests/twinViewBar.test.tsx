/** @jest-environment @happy-dom/jest-environment */
import { stubGlobal } from './helpers/jestCompat'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { decodeTwinView, type TwinViewState } from '../src/twinView'

stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1', origin: 'http://127.0.0.1:1', pathname: '/digital-twin', search: '', hash: '' })
stubGlobal('fetch', jest.fn(() => Promise.resolve(new Response(null, { status: 401 }))))

const { useMe, provider } = require('../src/collab')
// WebsocketProvider ke port mati terus mencoba sambung ulang dan menahan teardown happy-dom: putus setelah semua tes
afterAll(() => { provider.disconnect() })
const { useDataStore } = require('../src/dataStore')
const { Twin3dControls } = require('../src/components/twin3dControls')
const sampleState: TwinViewState = {
  bid: 'gedung-a',
  level: 1,
  is3d: true,
  mode: 'tembus',
  explode: 2,
  showCoverage: true,
  showLinks: false,
  traceSel: { kind: 'dev', id: 'sw-1' },
  center: [110.43417, -7.05281],
  zoom: 19.2,
  pitch: 60,
  bearing: 45,
  colorMode: 'util',
  section: { active: true, box: false, x: { on: true, min: 0, max: 0.65 }, y: { on: false, min: 0.15, max: 0.85 }, z: { on: false, min: 0, max: 0.65 } },
}

describe('Twin3dControls + TwinViewBar', () => {
  beforeEach(() => {
    useMe.setState({ name: 'Admin', username: 'admin', role: 'editor' })
    useDataStore.setState({
      data: {
        buildings: [],
        rooms: { type: 'FeatureCollection', features: [] },
        devices: { type: 'FeatureCollection', features: [] },
        links: [],
        doors: { type: 'FeatureCollection', features: [] },
        views: [{ id: 'tv-1', name: 'Preset NOC', ...sampleState }],
      },
      error: null,
    })
  })

  afterEach(() => {
    cleanup()
    jest.restoreAllMocks()
  })

  it('tombol "Salin tautan tampilan" menyalin URL lengkap yang dapat didekode kembali', async () => {
    const writeText = jest.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true })

    render(
      <Twin3dControls
        defaultOpen
        mode="tembus"
        onMode={() => undefined}
        explode={2}
        onExplode={() => undefined}
        bookmarks={[]}
        onSave={() => undefined}
        onGo={() => undefined}
        onRemove={() => undefined}
        onCapture={() => sampleState}
        orbiting={false}
        onOrbit={() => undefined}
      />,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Salin tautan tampilan' }))
    expect(writeText).toHaveBeenCalledTimes(1)
    const copiedUrl = writeText.mock.calls[0][0] as string
    expect(decodeTwinView(copiedUrl)).toEqual(sampleState)
    expect(await screen.findByRole('button', { name: 'Tautan tersalin' })).toBeTruthy()
  })

  it('editor bisa membuka form preset tim & menghapus; viewer hanya bisa menerapkan preset tim', () => {
    const onGo = jest.fn()
    const { rerender } = render(
      <Twin3dControls
        defaultOpen
        mode="terurai"
        onMode={() => undefined}
        explode={1}
        onExplode={() => undefined}
        bookmarks={[]}
        onSave={() => undefined}
        onGo={onGo}
        onRemove={() => undefined}
        onCapture={() => sampleState}
        orbiting={false}
        onOrbit={() => undefined}
      />,
    )

    expect(screen.getByRole('button', { name: '+ Preset tim' })).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Hapus preset Preset NOC' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Preset NOC' }))
    expect(onGo).toHaveBeenCalledWith(expect.objectContaining({ id: 'tv-1', mode: 'tembus', explode: 2 }))

    useMe.setState({ name: 'Viewer', username: 'viewer', role: 'viewer' })
    rerender(
      <Twin3dControls
        defaultOpen
        mode="terurai"
        onMode={() => undefined}
        explode={1}
        onExplode={() => undefined}
        bookmarks={[]}
        onSave={() => undefined}
        onGo={onGo}
        onRemove={() => undefined}
        onCapture={() => sampleState}
        orbiting={false}
        onOrbit={() => undefined}
      />,
    )

    expect(screen.queryByRole('button', { name: '+ Preset tim' })).toBeNull()
    expect(screen.queryByRole('button', { name: 'Hapus preset Preset NOC' })).toBeNull()
    expect(screen.getByRole('button', { name: 'Preset NOC' })).toBeTruthy()
  })
})
