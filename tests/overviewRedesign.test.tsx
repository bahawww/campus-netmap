/** @jest-environment @happy-dom/jest-environment */
// Ringkasan redesign 18 Des: kartu Perlu tindakan memakai alarm asli (akui + catatan, alarm turunan = terdampak, waktu sejak dibuka)
// dan pita KPI (ubin wideOnly tersembunyi di pita 2 kolom; jumlah ganjil = ubin terakhir merentang).
import { cleanup, render, screen } from '@testing-library/react'
jest.mock('../src/overviewHooks', () => ({
  useOverview: () => ({
    counts: { up: 1, down: 1, monitored: 2, total: 2 },
    attention: [
      { id: 'sw1', name: 'Switch 1', building: 'LTB', level: 'down', detail: 'Mati', href: '/alarm/7', action: 'Buka alarm' },
      { id: 'ap14', name: 'AP 14', building: 'MST', level: 'latency', detail: 'Latensi 182 ms', href: '/perangkat/ap14', action: 'Buka detail' },
    ],
  }),
}))
const { useAlarms } = require('../src/alarms')
const { AttentionPanel } = require('../src/screens/Overview')
const { KpiTiles } = require('../src/screens/dashUi')
afterEach(cleanup)

const base = { kind: 'down', resolved_at: null, escalations: 0, suppressed: 0, ack_at: null }
const T = 1_800_000_000_000

describe('Ringkasan: Perlu tindakan', () => {
  it('judul baris, aksi baris teratas, terdampak, catatan akui, dan waktu sejak alarm dibuka', () => {
    useAlarms.setState({
      ok: true,
      at: T,
      active: [
        { ...base, id: 7, device: 'sw1', name: 'Switch 1', opened: T - 14 * 60_000, state: 'ack', ack_by: 'Rizky', note: 'Cek uplink', parent: null },
        { ...base, id: 8, device: 'ap1', name: 'AP 1', opened: T - 13 * 60_000, state: 'open', ack_by: null, note: null, parent: 7 },
        { ...base, id: 9, device: 'ap2', name: 'AP 2', opened: T - 13 * 60_000, state: 'open', ack_by: null, note: null, parent: 7 },
      ],
    })
    render(<AttentionPanel />)
    expect(screen.getByRole('heading', { name: 'Perlu tindakan' })).toBeTruthy()
    expect(screen.getByText('Switch 1 mati')).toBeTruthy()
    expect(screen.getByText('AP 14 latensi 182 ms')).toBeTruthy()
    expect(screen.getByText(/2 perangkat terdampak/)).toBeTruthy()
    expect(screen.getByText(/mengakui: "Cek uplink"/)).toBeTruthy()
    expect(screen.getByText('14 mnt')).toBeTruthy()
    // Baris teratas: aksi lengkap di luar tautan baris; tautan baris tetap menyebut aksi + nama
    expect(screen.getByRole('link', { name: 'Buka alarm Switch 1' }).getAttribute('href')).toBe('/alarm/7')
    expect(screen.getByRole('link', { name: 'Lihat di twin' }).getAttribute('href')).toBe('/digital-twin?node=sw1')
    expect(screen.getByRole('link', { name: 'Semua alarm' }).getAttribute('href')).toBe('/alarm')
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
