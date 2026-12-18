/** @jest-environment @happy-dom/jest-environment */
// Ringkasan redesign 18 Des: kartu Perlu tindakan memakai alarm asli (akui + catatan, alarm turunan = terdampak, waktu sejak dibuka)
// dan pita KPI (ubin wideOnly tersembunyi di pita 2 kolom; jumlah ganjil = ubin terakhir merentang).
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { readFileSync } from 'node:fs'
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

describe('Ringkasan putaran 2: kaki Perlu tindakan dari alarm selesai', () => {
  const realFetch = globalThis.fetch
  afterEach(() => { globalThis.fetch = realFetch })
  it('Selesai hari ini = alarm penyebab yang pulih sejak tengah malam; rata-rata pulih 7 hari dari dibuka sampai pulih', async () => {
    const now = new Date(2026, 11, 18, 15, 5).getTime()
    const resolved = [
      { ...base, id: 1, device: 'a', name: 'A', opened: now - 30 * 60_000, resolved_at: now - 10 * 60_000, state: 'resolved', ack_by: null, note: null, parent: null },
      { ...base, id: 2, device: 'b', name: 'B', opened: now - 60 * 60_000, resolved_at: now - 20 * 60_000, state: 'resolved', ack_by: null, note: null, parent: null },
      // turunan tidak dihitung; pulih kemarin masuk rata-rata 7 hari, tidak masuk hari ini
      { ...base, id: 3, device: 'c', name: 'C', opened: now - 50 * 60_000, resolved_at: now - 5 * 60_000, state: 'resolved', ack_by: null, note: null, parent: 1 },
      { ...base, id: 4, device: 'd', name: 'D', opened: now - 26 * 3_600_000, resolved_at: now - 26 * 3_600_000 + 30 * 60_000, state: 'resolved', ack_by: null, note: null, parent: null },
    ]
    const calls: string[] = []
    globalThis.fetch = jest.fn(async (url: string) => { calls.push(url); return { ok: true, status: 200, json: async () => resolved } }) as unknown as typeof fetch
    useAlarms.setState({ ok: true, at: now, active: [] })
    render(<AttentionPanel />)
    await waitFor(() => expect(screen.getByText(/Selesai hari ini/).textContent).toBe('Selesai hari ini 2'))
    // (20 + 40 + 30) / 3 = 30 menit
    expect(screen.getByText(/Rata-rata pulih 7 hari/).textContent).toBe('Rata-rata pulih 7 hari 30 menit')
    expect(calls.some((u) => u.includes('state=resolved'))).toBe(true)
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
    expect(screen.getByText('Di atas SLA 99,5%').closest('div')!.className).toContain('@max-3xl:text-success')
    expect(screen.getByRole('img', { name: 'Perangkat online' }).parentElement!.className).toContain('@max-3xl:hidden')
    expect(screen.getByText('/64').className).toContain('text-title')
    expect(container.querySelector('[role="progressbar"] > div')!.className).toContain('bg-cta')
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
