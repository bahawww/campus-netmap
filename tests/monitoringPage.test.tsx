/** @jest-environment @happy-dom/jest-environment */
import { stubGlobal } from './helpers/jestCompat'
import { act, cleanup, render, screen, within } from '@testing-library/react'
import type { Building, DeviceProps, Devices } from '../src/types'

// Pemantauan (redesign token B): pita KPI, Perlu perhatian, dan garis waktu per gedung dari data store + /api/nms
const H = 3_600_000
const now = 24 * H
const hours = Array.from({ length: 24 }, (_, i) => ({ t: i * H, n: 8, up: i === 23 ? 6 : 8, avg: 4 }))
const series = (down: boolean) => hours.map((h, i) => ({ t: h.t, n: 4, up: down && i === 23 ? 0 : 4, avg: 4 }))
const nms = { now, hours, devices: { d1: { up24: 1, up7: 1, rtt24: 4, series: series(false) }, d2: { up24: 0.9, up7: 0.9, rtt24: 4, series: series(true) } } }

stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1', origin: 'http://127.0.0.1:1', pathname: '/pemantauan', search: '', hash: '' })
stubGlobal('fetch', jest.fn((url: string) => Promise.resolve(new Response(JSON.stringify(String(url).includes('/api/nms') ? nms : { enabled: false }), { status: 200 }))))

const { useMe } = require('../src/collab')
const { useDataStore } = require('../src/dataStore')
const { useLive } = require('../src/live')
const { useRoute } = require('../src/router')
const { default: MonitoringPage } = require('../src/screens/Monitoring')
const bld = (id: string, name: string): Building => ({ id, name, floors: [{ level: 0, name: 'Lantai 1' }], outline: [[110.43, -7.05], [110.431, -7.05], [110.431, -7.051]] } as unknown as Building)
const dev = (id: string, building: string, name: string): DeviceProps => ({ id, name, type: 'switch', building, level: 0, status: 'up', ip: '10.0.0.1', room: null } as unknown as DeviceProps)

beforeEach(() => {
  useMe.setState({ name: 'Admin', username: 'admin', role: 'viewer' })
  useRoute.setState({ path: '/pemantauan', search: '' })
  useDataStore.setState({
    data: {
      buildings: [bld('a', 'LTB'), bld('b', 'SB')],
      rooms: { type: 'FeatureCollection', features: [] },
      devices: { type: 'FeatureCollection', features: [{ type: 'Feature', geometry: null, properties: dev('d1', 'a', 'Switch 1') }, { type: 'Feature', geometry: null, properties: dev('d2', 'b', 'Switch 3') }] } as unknown as Devices,
      links: [],
      doors: { type: 'FeatureCollection', features: [] },
      views: [],
    } as never,
    error: null,
  })
  useLive.setState({ enabled: true, stable: { d1: { status: 'up', since: 0, last: now }, d2: { status: 'down', since: now - 30 * 60_000, last: now } }, events: [], at: now } as never)
})

afterEach(() => { cleanup(); jest.restoreAllMocks() })

describe('Pemantauan', () => {
  it('judul, pita KPI, Perlu perhatian dengan perangkat mati, dan garis waktu dua gedung', async () => {
    await act(async () => { render(<MonitoringPage />) })
    await act(async () => { await Promise.resolve() })
    expect(screen.getByRole('heading', { level: 1, name: 'Pemantauan' })).toBeTruthy()
    const band = screen.getByRole('region', { name: 'Ringkasan telemetri' })
    expect(within(band).getByText('Ketersediaan 24 jam')).toBeTruthy()
    expect(within(band).getByText('1/2')).toBeTruthy()
    const att = screen.getByRole('list', { name: 'Perangkat yang perlu perhatian' })
    expect(within(att).getByText('Switch 3')).toBeTruthy()
    const tl = screen.getByRole('list', { name: 'Ketersediaan per gedung' })
    expect(within(tl).getByRole('img', { name: /^SB: 1 jam mati/ })).toBeTruthy()
    expect(within(tl).getByRole('img', { name: /^LTB: tanpa jam mati/ })).toBeTruthy()
  })

  it('filter gedung (?gedung=) menyempitkan KPI dan garis waktu ke satu gedung', async () => {
    useRoute.setState({ path: '/pemantauan', search: '?gedung=a' })
    await act(async () => { render(<MonitoringPage />) })
    await act(async () => { await Promise.resolve() })
    expect(within(screen.getByRole('region', { name: 'Ringkasan telemetri' })).getByText('1/1')).toBeTruthy()
    const tl = screen.getByRole('list', { name: 'Ketersediaan per gedung' })
    expect(within(tl).queryByText('SB')).toBeNull()
    expect(within(tl).getByText('LTB')).toBeTruthy()
  })
})
