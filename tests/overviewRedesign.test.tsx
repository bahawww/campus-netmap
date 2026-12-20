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
const { KpiTiles } = require('../src/screens/dashUi')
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

describe('Pita KPI', () => {
  it('ubin wideOnly diberi kelas sembunyi di pita sempit; ganjil = ubin terakhir merentang 2 kolom', () => {
    const items = [
      { id: 'a', label: 'A', value: '1' },
      { id: 'b', label: 'B', value: '2' },
      { id: 'c', label: 'C', value: '3', unit: 'ms', note: 'catatan' },
      { id: 'd', label: 'D', value: '4', wideOnly: true },
    ]
    const { container } = render(<KpiTiles items={items} label="KPI" />)
    const tiles = container.querySelectorAll('section > div')
    expect(tiles).toHaveLength(4)
    expect(tiles[3].className).toContain('@max-3xl:hidden')
    expect(tiles[2].className).toContain('@max-3xl:col-span-2')
    expect(container.querySelector('section')!.className).toContain('@3xl:grid-cols-4')
    expect(screen.getByText('ms')).toBeTruthy()
  })
})

describe('Pita KPI putaran 2 (mockup 390 dan 1440)', () => {
  it('label dan catatan pendek hanya di pita 2x2; titik hilang di pita sempit bila warna pindah ke teks; batang utilisasi bertinta', () => {
    const items = [
      { id: 'on', label: 'Perangkat online', short: 'Online', value: '62', unit: '/64', tone: 'down' as const, noteTone: 'down' as const, note: '2 switch mati' },
      { id: 'sla', label: 'Ketersediaan 24 jam', value: '99,62', unit: '%', noteTone: 'up' as const, note: 'Di atas SLA 99,5%', shortNote: 'Di atas SLA' },
      { id: 'up', label: 'Uplink', value: '612', unit: 'Mbps', note: '61% dari 1 Gbps', bar: { value: 61, label: 'Utilisasi' } },
    ]
    const { container } = render(<KpiTiles items={items} label="KPI" />)
    expect(screen.getByText('Perangkat online').className).toContain('@max-3xl:hidden')
    expect(screen.getByText('Online').className).toContain('@3xl:hidden')
    expect(screen.getByText('Di atas SLA').className).toContain('@3xl:hidden')
    expect(screen.getByText('Di atas SLA 99,5%').className).toContain('@max-3xl:hidden')
    // Catatan "up": teks abu di pita lebar, hijau di pita 2x2
    expect(screen.getByText('Di atas SLA 99,5%').closest('div')!.className).toContain('@max-3xl:text-status-ok')
    expect(screen.getByRole('img', { name: 'Perangkat online' }).parentElement!.className).toContain('@max-3xl:hidden')
    expect(screen.getByText('/64').className).toContain('text-body')
    expect(container.querySelector('[role="progressbar"] > div')!.className).toContain('bg-action')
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
