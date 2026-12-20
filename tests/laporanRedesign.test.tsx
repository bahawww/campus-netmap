/** @jest-environment @happy-dom/jest-environment */
// Laporan: kotak hari dan halaman kampus (tabel SLA per gedung + Pusat ekspor, tanpa kirim terjadwal Telegram).
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { stubGlobal, waitFor } from './helpers/jestCompat'
stubGlobal('location', Object.assign(window.location, { protocol: 'http:', host: '127.0.0.1:1' }))
const { DayGrid, DayLegend } = require('../src/components/DayGrid')
const { default: Laporan } = require('../src/screens/Laporan')
const { useMe, provider } = require('../src/collab')
const { useRoute } = require('../src/router')

const WIB = 7 * 3_600_000
const wib = (y: number, m: number, d: number, h: number, min = 0) => Date.UTC(y, m - 1, d, h, min) - WIB
const TO = wib(2026, 12, 18, 15, 5) // Jumat 18 Des 15.05 WIB

const REPORT = {
  days: 30, target: 99.5, from: TO - 30 * 86_400_000, to: TO, tz: 'Asia/Jakarta', prevIncidents: 5,
  grid: { A: 'u'.repeat(28) + 'pd', B: '-'.repeat(29) + 'u' },
  rows: [
    { id: 'A', name: 'Gedung A', building: 'A', uptime: 99.21, rtt: 6.2, incidents: 6, longestDown: 8_040_000, coverage: 98, n: 10, devices: [] },
    { id: 'B', name: 'Gedung B', building: 'B', uptime: 100, rtt: 4.4, incidents: 0, longestDown: 0, coverage: 100, n: 10, devices: [] },
  ],
}

type Reply = { status?: number; body: unknown }
function mockFetch(routes: Record<string, Reply | ((init?: RequestInit) => Reply)>) {
  const calls: { url: string; init?: RequestInit }[] = []
  stubGlobal('fetch', jest.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init })
    const key = Object.keys(routes).find((k) => url.startsWith(k))
    const r = key ? routes[key] : { status: 404, body: {} }
    const { status = 200, body } = typeof r === 'function' ? r(init) : r
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
  }))
  return calls
}

afterEach(() => {
  cleanup()
  useMe.setState({ role: null })
  jest.restoreAllMocks()
})
afterAll(() => provider.disconnect())

describe('DayGrid', () => {
  it('satu kotak per hari, hari ini bergaris, tanpa data = garis putus (tidak dihitung mati)', () => {
    const { container } = render(<DayGrid days="uupd-" end={TO} tz="Asia/Jakarta" />)
    const img = screen.getByRole('img')
    expect(img.getAttribute('aria-label')).toBe('5 hari: 2 tanpa gangguan, 1 gangguan sebagian, 1 gedung mati, 1 tanpa data, tidak dihitung')
    const cells = container.querySelectorAll('[role="img"] > span')
    expect(cells).toHaveLength(5)
    expect(cells[4].className).toContain('outline-fg')
    expect(cells[4].className).toContain('border-dashed')
    expect(cells[4].getAttribute('title')).toBe('Hari ini: Tanpa data, tidak dihitung')
    expect(cells[0].getAttribute('title')).toBe('14 Des: Tanpa gangguan')
    expect(cells[3].className).toContain('bg-status-danger-dot')
  })
  it('legenda menyebut keempat arti', () => {
    render(<DayLegend />)
    const items = within(screen.getByRole('list', { name: 'Arti kotak hari' })).getAllByRole('listitem').map((li) =>
      [...li.childNodes].filter((n) => !(n instanceof Element && n.getAttribute('aria-hidden') === 'true')).map((n) => n.textContent).join(''))
    expect(items).toEqual(['Tanpa gangguan', 'Gangguan sebagian', 'Gedung mati', 'Tanpa data, tidak dihitung'])
  })
})

describe('Laporan: halaman kampus', () => {
  it('tabel SLA per gedung terburuk di atas, kotak hari, uptime di bawah target, dan Pusat ekspor', async () => {
    useRoute.setState({ path: '/laporan', search: '' })
    mockFetch({ '/api/sla': { body: REPORT } })
    render(<Laporan />)
    expect(screen.getByRole('heading', { level: 1, name: 'Laporan' })).toBeTruthy()
    const card = (await screen.findByRole('region', { name: 'SLA per gedung' }))
    await waitFor(() => expect(within(card).getAllByRole('link', { name: 'Gedung A' }).length).toBeGreaterThan(0))
    const links = within(card).getAllByRole('link').filter((a) => !a.hasAttribute('aria-hidden')).map((a) => a.getAttribute('href'))
    expect(links.indexOf('/laporan/A')).toBeLessThan(links.indexOf('/laporan/B'))
    expect(within(card).getAllByText('0,29 di bawah').length).toBeGreaterThan(0)
    expect(within(card).getAllByText('memenuhi').length).toBeGreaterThan(0)
    expect(within(card).getAllByText('Hari ini').length).toBeGreaterThan(0)
    expect(within(card).getAllByRole('img', { name: /^30 hari: 28 tanpa gangguan, 1 gangguan sebagian, 1 gedung mati/ }).length).toBeGreaterThan(0)
    const kpi = screen.getByRole('region', { name: 'Ringkasan SLA kampus' })
    expect(within(kpi).getByText('/2 gedung')).toBeTruthy()
    expect(within(kpi).getByText('Di atas target 99,5%').textContent).toBe('Di atas target 99,5%')
    expect(within(kpi).getAllByText('Gedung A')).toHaveLength(2)
    expect(within(kpi).getByText('Naik 1 dari 30 hari sebelumnya')).toBeTruthy()
    const ekspor = screen.getByRole('region', { name: 'Pusat ekspor' })
    for (const [group, buttons] of [['SLA per gedung', ['CSV', 'Excel']], ['Daftar perangkat', ['CSV', 'Excel']], ['Denah lantai', ['PDF']], ['Label QR perangkat', ['PDF']], ['Riwayat alarm', ['CSV']]] as const) {
      expect(within(within(ekspor).getByRole('group', { name: group })).getAllByRole('button').map((b) => b.textContent)).toEqual(buttons)
    }
    expect(screen.queryByRole('region', { name: 'Kirim terjadwal' })).toBeNull()
    expect(within(card).getAllByText('2 j 14 mnt').length).toBeGreaterThan(0)
    expect(within(kpi).getByText('2 j 14')).toBeTruthy()
  })

  it('aksi kepala di luar <header>: tinggi kepala sama dengan Pemantauan (sub-menu ponsel tidak melompat)', async () => {
    useRoute.setState({ path: '/laporan', search: '' })
    mockFetch({ '/api/sla': { body: REPORT } })
    render(<Laporan />)
    const header = screen.getByRole('heading', { level: 1, name: 'Laporan' }).closest('header')!
    expect(header.querySelectorAll('button, [role="radiogroup"], [role="radio"]')).toHaveLength(0)
    expect(screen.getAllByRole('button', { name: 'Cetak laporan' }).length).toBeGreaterThan(0)
    expect(screen.getAllByRole('radiogroup', { name: 'Periode laporan' }).length).toBe(3)
    await screen.findByRole('region', { name: 'SLA per gedung' })
  })

  it('Riwayat alarm CSV mengambil alarm semua status lalu mengunduh berkas', async () => {
    useRoute.setState({ path: '/laporan', search: '' })
    const calls = mockFetch({
      '/api/sla': { body: REPORT },
      '/api/alarms': { body: [{ id: 1, device: 'sw1', name: 'Switch 1', kind: 'down', opened: TO - 3_600_000, state: 'resolved', ack_by: 'bahar', ack_at: TO - 3_000_000, resolved_at: TO - 1_800_000, parent: null }] },
    })
    const created = jest.fn(() => 'blob:x')
    stubGlobal('URL', Object.assign(URL, { createObjectURL: created, revokeObjectURL: () => {} }))
    const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    render(<Laporan />)
    const ekspor = screen.getByRole('region', { name: 'Pusat ekspor' })
    await waitFor(() => expect(screen.getAllByRole('link', { name: 'Gedung A' }).length).toBeGreaterThan(0))
    fireEvent.click(within(within(ekspor).getByRole('group', { name: 'Riwayat alarm' })).getByRole('button', { name: 'CSV' }))
    await waitFor(() => expect(click).toHaveBeenCalled())
    expect(calls.some((c) => c.url.startsWith('/api/alarms?state=open,ack,resolved'))).toBe(true)
    expect(created).toHaveBeenCalled()
  })
})
