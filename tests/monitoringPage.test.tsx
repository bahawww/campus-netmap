/** @jest-environment @happy-dom/jest-environment */
import { stubGlobal } from './helpers/jestCompat'
import { act, cleanup, render, screen, within } from '@testing-library/react'
import { gridTimes, type Range } from '../shared/ranges'
import type { Building, DeviceProps, Devices } from '../src/types'

// Pemantauan (redesign token B): pita KPI, Perlu perhatian, dan garis waktu per gedung dari data store + /api/nms
const H = 3_600_000
const now = 24 * H
const hours = Array.from({ length: 24 }, (_, i) => ({ t: i * H, n: 8, up: i === 23 ? 6 : 8, avg: 4 }))
const series = (down: boolean) => hours.map((h, i) => ({ t: h.t, n: 4, up: down && i === 23 ? 0 : 4, avg: 4 }))
const nms = { now, hours, devices: { d1: { up24: 1, up7: 1, rtt24: 4, series: series(false) }, d2: { up24: 0.9, up7: 0.9, rtt24: 4, series: series(true) } } }

stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1', origin: 'http://127.0.0.1:1', pathname: '/pemantauan', search: '', hash: '' })
// Deret grafik per rentang: 24 jam = jam yang sama dengan nms, rentang lain cukup kisinya
const trend = (url: string) => {
  const q = new URL(url, 'http://x').searchParams, range = q.get('range') as Range
  return range === '24h' ? hours.map((h) => ({ ...h, resp: 2 })) : gridTimes(range, now).map((t) => ({ t, n: 8, up: 8, avg: 4, resp: 2 }))
}
// Trafik (/api/twin) tidak diisi di tes ini
stubGlobal('fetch', jest.fn((url: string) => Promise.resolve(String(url).includes('/api/twin') ? new Response('{}', { status: 503 }) : new Response(JSON.stringify(String(url).includes('/api/nms/series') ? trend(url) : String(url).includes('/api/nms') ? nms : { enabled: false }), { status: 200 }))))

const { useMe } = require('../src/collab')
const { useDataStore } = require('../src/dataStore')
const { useLive } = require('../src/live')
const { useMetrics } = require('../src/metrics/client')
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
  it('judul, nilai di kepala grafik, Perlu perhatian dengan perangkat mati, dan garis waktu dua gedung', async () => {
    await act(async () => { render(<MonitoringPage />) })
    await act(async () => { await Promise.resolve() })
    expect(screen.getByRole('heading', { level: 1, name: 'Pemantauan' })).toBeTruthy()
    expect(document.querySelector('[aria-label="Ringkasan telemetri"]')).toBeNull()
    expect(within(screen.getByRole('region', { name: 'Ping (perangkat merespons)' })).getByText('1/2')).toBeTruthy()
    const att = screen.getByRole('list', { name: 'Perangkat yang perlu perhatian' })
    expect(within(att).getByText('Switch 3')).toBeTruthy()
    const tl = screen.getByRole('list', { name: 'Availability per gedung' })
    expect(within(tl).getByRole('img', { name: /^SB: 1 jam mati/ })).toBeTruthy()
    expect(within(tl).getByRole('img', { name: /^LTB: tanpa jam mati/ })).toBeTruthy()
  })

  it('mockup 18 Des: rentang waktu di bilah filter atas, lencana mati di Perlu perhatian, satu kartu per grafik dengan alat zoom', async () => {
    await act(async () => { render(<MonitoringPage />) })
    await act(async () => { await Promise.resolve() })
    // Rentang waktu pindah dari kartu trafik ke bilah filter halaman (satu kontrol saja)
    const ranges = screen.getAllByRole('radiogroup', { name: 'Rentang waktu' })
    expect(ranges).toHaveLength(1)
    for (const l of ['1 jam', '24 jam', '7 hari', '1 bulan']) expect(within(ranges[0]).getByText(l)).toBeTruthy()
    // Lencana "1 mati" di samping judul, baris = satu tautan tanpa tombol peta terpisah
    expect(screen.getByTitle(/^1\s?mati$/)).toBeTruthy()
    const att = screen.getByRole('list', { name: 'Perangkat yang perlu perhatian' })
    expect(within(att).getAllByRole('link')).toHaveLength(1)
    expect(within(att).queryByRole('button')).toBeNull()
    // Satu kartu per metrik, masing-masing dengan alat zoom; tautan ke alarm berupa tautan teks
    for (const name of ['Availability', 'Latency', 'Packet loss', 'Ping (perangkat merespons)']) {
      const card = within(screen.getByRole('region', { name }))
      expect(card.getByRole('button', { name: 'Atur ulang zoom' })).toHaveProperty('disabled', true)
      act(() => { card.getByRole('button', { name: 'Perbesar' }).click() })
      expect(card.getByText('Menampilkan', { exact: false }).textContent).toMatch(/sampai/)
      act(() => { card.getByRole('button', { name: 'Atur ulang zoom' }).click() })
      expect(card.queryByText('Menampilkan', { exact: false })).toBeNull()
    }
    expect(screen.getByRole('heading', { level: 2, name: 'Availability per gedung' })).toBeTruthy()
    expect(screen.getByRole('link', { name: /Buka di alarm/ }).getAttribute('href')).toBe('/alarm')
  })

  it('grafik mengikuti tab waktu: 1 bulan meminta deret 30 hari', async () => {
    useRoute.setState({ path: '/pemantauan', search: '?rentang=30d' })
    await act(async () => { render(<MonitoringPage />) })
    await act(async () => { await Promise.resolve() })
    expect((fetch as unknown as jest.Mock).mock.calls.some(([u]) => String(u).includes('/api/nms/series?range=30d'))).toBe(true)
    expect((fetch as unknown as jest.Mock).mock.calls.some(([u]) => String(u) === '/api/nms' || String(u).endsWith('/api/nms'))).toBe(true)
    expect((fetch as unknown as jest.Mock).mock.calls.some(([u]) => String(u).includes('/api/nms?hours=1'))).toBe(false)
    expect(screen.getAllByText(/30 hari terakhir/).length).toBeGreaterThan(0)
    useMetrics.setState({ range: '24h' })
  })

  it('kunjungan ulang langsung berisi telemetri terakhir, tanpa skeleton, sebelum server menjawab', async () => {
    await act(async () => { render(<MonitoringPage />) })
    cleanup()
    render(<MonitoringPage />)
    // Kartu trafik dan tekanan memakai store metrik (tidak diisi di tes ini); kartu Discovery disembunyikan bila tidak aktif
    for (const name of [/^Latency$/, /Availability per gedung/]) expect(screen.getByRole('region', { name }).querySelector('[data-skeleton]')).toBeNull()
    expect(screen.queryByRole('region', { name: /Discovery/ })).toBeNull()
    expect(screen.getByRole('list', { name: 'Availability per gedung' })).toBeTruthy()
  })

  it('filter gedung (?gedung=) menyempitkan hitungan grafik dan garis waktu ke satu gedung', async () => {
    useRoute.setState({ path: '/pemantauan', search: '?gedung=a' })
    await act(async () => { render(<MonitoringPage />) })
    await act(async () => { await Promise.resolve() })
    expect(within(screen.getByRole('region', { name: 'Ping (perangkat merespons)' })).getByText('1/1')).toBeTruthy()
    const tl = screen.getByRole('list', { name: 'Availability per gedung' })
    expect(within(tl).queryByText('SB')).toBeNull()
    expect(within(tl).getByText('LTB')).toBeTruthy()
  })

  it('banner dummy dan pesan kosong grafik memakai istilah availability, latency, packet loss, dan traffic', async () => {
    const emptyHours = hours.map((h) => ({ t: h.t, n: 0, up: 0, avg: null, resp: 0 }))
    const prevFetch = globalThis.fetch
    stubGlobal('fetch', jest.fn((url: string) => Promise.resolve(String(url).includes('/api/twin') ? new Response('{}', { status: 503 }) : new Response(JSON.stringify(String(url).includes('/api/nms/series') ? emptyHours : String(url).includes('/api/nms') ? nms : { enabled: false }), { status: 200 }))))
    useMetrics.setState({ source: 'dummy', summary: { source: 'dummy' } as never })
    try {
      await act(async () => { render(<MonitoringPage />) })
      await act(async () => { await Promise.resolve() })
      expect(screen.getByText('Metrik traffic, latency detail, dan link backbone sedang menggunakan data simulasi.')).toBeTruthy()
      expect(screen.getAllByText('Tren availability akan muncul di sini setelah sampel ping terkumpul.').length).toBeGreaterThan(0)
      expect(screen.getAllByText('Tren latency ping akan muncul di sini setelah sampel ping terkumpul.').length).toBeGreaterThan(0)
      expect(screen.getAllByText('Persentase packet loss akan muncul di sini setelah sampel ping terkumpul.').length).toBeGreaterThan(0)
      expect(screen.getByRole('region', { name: 'Traffic dan kapasitas' })).toBeTruthy()
    } finally {
      useMetrics.setState({ source: null, summary: null })
      stubGlobal('fetch', prevFetch)
    }
  })
})
