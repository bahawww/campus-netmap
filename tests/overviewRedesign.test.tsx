/** @jest-environment @happy-dom/jest-environment */
// Ringkasan: kartu Perlu perhatian memakai status live perangkat + dampak topologi (tanpa alur alarm)
// dan pita KPI (ubin wideOnly tersembunyi di pita 2 kolom; jumlah ganjil = ubin terakhir merentang).
import { cleanup, render, screen } from '@testing-library/react'
import { readFileSync } from 'node:fs'
jest.mock('../src/overviewHooks', () => ({
  useOverview: () => ({
    counts: { up: 1, down: 1, monitored: 2, total: 2 },
    attention: [
      { id: 'sw1', name: 'Switch 1', building: 'LTB', level: 'down', detail: 'Mati', href: '/perangkat/sw1', action: 'Buka detail' },
      { id: 'ap14', name: 'AP 14', building: 'MST', level: 'latency', detail: 'Latensi 182 ms', href: '/perangkat/ap14', action: 'Buka detail' },
    ],
  }),
}))
const { useLive } = require('../src/live')
const { useDataStore } = require('../src/dataStore')
const { AttentionPanel } = require('../src/screens/Overview')
const { SummaryRow } = require('../src/screens/dashUi')
afterEach(() => {
  cleanup()
  useDataStore.setState({ data: null })
})

const T = 1_800_000_000_000

describe('Ringkasan: Perlu perhatian', () => {
  it('judul baris, aksi Lihat di twin pada baris teratas, dampak topologi, dan durasi mati dari status live', () => {
    useLive.setState({
      ok: true,
      enabled: true,
      at: T,
      stable: { sw1: { status: 'down', since: T - 14 * 60_000, last: T } },
      devices: { sw1: { status: 'down', since: T - 14 * 60_000, last: T } },
    })
    useDataStore.setState({
      data: {
        buildings: [{ id: 'ltb', name: 'LTB', center: [0, 0], outline: [[0, 0], [1, 0], [1, 1]], zoom: 18, floors: [{ level: 0, name: 'Lantai 1' }] }],
        rooms: { type: 'FeatureCollection', features: [] },
        doors: { type: 'FeatureCollection', features: [] },
        devices: {
          type: 'FeatureCollection',
          features: [
            { type: 'Feature', geometry: { type: 'Point', coordinates: [0, 0] }, properties: { id: 'rt1', name: 'RT-1', type: 'router', building: 'ltb', level: 0, ip: '10.0.0.1', status: 'up', room: '' } },
            { type: 'Feature', geometry: { type: 'Point', coordinates: [0, 0] }, properties: { id: 'sw1', name: 'Switch 1', type: 'switch', building: 'ltb', level: 0, ip: '10.0.0.2', status: 'down', room: '' } },
            { type: 'Feature', geometry: { type: 'Point', coordinates: [0, 0] }, properties: { id: 'ap1', name: 'AP 1', type: 'ap', building: 'ltb', level: 0, ip: '10.0.0.3', status: 'down', room: '' } },
            { type: 'Feature', geometry: { type: 'Point', coordinates: [0, 0] }, properties: { id: 'ap2', name: 'AP 2', type: 'ap', building: 'ltb', level: 0, ip: '10.0.0.4', status: 'down', room: '' } },
          ],
        },
        links: [
          { id: 'l0', a: 'rt1', b: 'sw1', kind: 'fiber' },
          { id: 'l1', a: 'sw1', b: 'ap1', kind: 'utp' },
          { id: 'l2', a: 'sw1', b: 'ap2', kind: 'utp' },
        ],
      },
    })
    render(<AttentionPanel />)
    expect(screen.getByRole('heading', { name: 'Perlu perhatian' })).toBeTruthy()
    expect(screen.getByText('Switch 1 mati')).toBeTruthy()
    expect(screen.getByText('AP 14 latensi 182 ms')).toBeTruthy()
    expect(screen.getByText(/2 AP terdampak/)).toBeTruthy()
    expect(screen.getByText('14 mnt')).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Buka detail Switch 1' }).getAttribute('href')).toBe('/perangkat/sw1')
    expect(screen.getByRole('link', { name: 'Lihat di twin' }).getAttribute('href')).toBe('/digital-twin?node=sw1')
    expect(screen.getByRole('link', { name: 'Semua perangkat' }).getAttribute('href')).toBe('/perangkat')
  })
})

describe('Ringkasan sebaris (SummaryRow)', () => {
  it('merender daftar sebaris <dl> tanpa ubin grid dengan warna hanya untuk status bermakna', () => {
    const items = [
      { id: 'on', label: 'Online', value: '62', unit: '/64', tone: 'down' as const, detail: '2 mati' },
      { id: 'sla', label: 'Ketersediaan 24 jam', value: '99,62', unit: '%', tone: 'neutral' as const },
      { id: 'warn', label: 'Peringatan', value: '1', tone: 'warn' as const },
    ]
    const { container } = render(<SummaryRow items={items} label="Ringkasan jaringan" />)
    const dl = container.querySelector('dl[aria-label="Ringkasan jaringan"]')
    expect(dl).toBeTruthy()
    expect(container.querySelector('section')).toBeNull()
    expect(screen.getByText('Online')).toBeTruthy()
    expect(screen.getByText('/64').className).toContain('text-caption')
    expect(screen.getByText('2 mati')).toBeTruthy()
    expect(screen.getByText('62').parentElement!.className).toContain('text-status-danger')
    expect(screen.getByText('99,62').parentElement!.className).toContain('text-fg')
    expect(screen.getByText('1').parentElement!.className).toContain('text-status-warn')
  })

  it('tidak merender apa pun saat items kosong', () => {
    const { container } = render(<SummaryRow items={[]} label="Kosong" />)
    expect(container.firstChild).toBeNull()
  })
})

describe('Peta kampus putaran 2 (kontrak sumber)', () => {
  const mp = readFileSync('src/screens/MapPanel.tsx', 'utf8')
  it('legenda Normal abu, label gedung bernama + online/total, titik pojok, callout perangkat, grid chip tidak tampil di ponsel', () => {
    expect(mp).toContain("const LEGEND_DOT = { up: 'neutral'")
    expect(mp).toContain('data-bld-label={b.id}')
    expect(mp).toMatch(/\{num\(st\.monitored - st\.down\)\}\/\{num\(st\.total\)\}/)
    expect(mp).toContain('data-callout={c.id}')
    expect(mp).toContain('calloutSpot(blds, i, r.width, r.height')
    expect(mp).toContain('flex flex-col gap-2 max-sm:hidden')
  })
})
