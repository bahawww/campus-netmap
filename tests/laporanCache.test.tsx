/** @jest-environment @happy-dom/jest-environment */
// Laporan menahan isi: kunjungan ulang tanpa skeleton, ganti periode menahan angka lama dengan label lamanya, gagal = galat tampil.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { stubGlobal, waitFor } from './helpers/jestCompat'
stubGlobal('location', Object.assign(window.location, { protocol: 'http:', host: '127.0.0.1:1' }))

const TO = Date.UTC(2026, 11, 18, 8, 5)
const report = (days: number, incidents: number) => ({
  days, target: 99.5, from: TO - days * 86_400_000, to: TO, tz: 'Asia/Jakarta', prevIncidents: incidents, grid: { A: 'u'.repeat(30) },
  rows: [{ id: 'A', name: 'Gedung A', building: 'A', uptime: 99.9, rtt: 6, incidents, longestDown: 0, coverage: 98, n: 10, devices: [] }],
})
let answer7: (r: { status: number; body: unknown }) => void = () => {}
const kpi = () => {
  const el = document.querySelector('dl[aria-label="Ringkasan SLA kampus"]') as HTMLElement | null
  if (!el) throw new Error('Ringkasan SLA kampus not found')
  return el
}
const slaRegion = () => screen.getByRole('region', { name: 'SLA per gedung' })
const skeletons = () => document.querySelectorAll('[data-skeleton]').length

stubGlobal('fetch', jest.fn(async (url: string) => {
  const { status, body } = url.startsWith('/api/sla?days=7') ? await new Promise<{ status: number; body: unknown }>((f) => { answer7 = f })
    : url.startsWith('/api/sla') ? { status: 200, body: report(30, 41) } : { status: url.startsWith('/api/alarms') ? 200 : 404, body: [] }
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
}))
const { default: Laporan } = require('../src/screens/Laporan')
const { provider } = require('../src/collab')
const { useRoute } = require('../src/router')
beforeEach(() => { history.replaceState(null, '', '/laporan'); useRoute.setState({ path: '/laporan', search: '' }) })
afterEach(cleanup)
afterAll(() => provider.disconnect())
const pick7 = async () => {
  render(<Laporan />)
  fireEvent.click(screen.getAllByRole('radio', { name: '7 hari' })[0])
  await act(async () => {})
}

// Simpanan laporan hidup di tingkat modul, jadi urutan tes di bawah berarti: 30 hari dimuat dulu, 7 hari gagal, lalu berhasil.
it('skeleton hanya pada muat pertama; kunjungan ulang langsung penuh', async () => {
  render(<Laporan />)
  expect(skeletons()).toBeGreaterThan(0)
  await waitFor(() => expect(within(kpi()).getByText('41')).toBeTruthy())
  cleanup()
  render(<Laporan />)
  expect(within(kpi()).getByText('41')).toBeTruthy()
  expect(skeletons()).toBe(0)
})

it('periode baru gagal: galat tampil dan angka lama tidak ditahan', async () => {
  await pick7()
  await act(async () => { answer7({ status: 500, body: {} }) })
  await waitFor(() => expect(screen.getByText('Gagal memuat laporan SLA')).toBeTruthy())
  expect(document.querySelector('dl[aria-label="Ringkasan SLA kampus"]')).toBeNull()
})

it('ganti periode menahan angka dan label 30 hari sampai laporan 7 hari tiba', async () => {
  await pick7()
  expect(within(kpi()).getByText('41')).toBeTruthy()
  expect(within(slaRegion()).getByRole('list', { name: 'SLA per gedung 30 hari terakhir' })).toBeTruthy()
  expect(within(slaRegion()).queryByRole('list', { name: 'SLA per gedung 7 hari terakhir' })).toBeNull()
  expect(skeletons()).toBe(0)
  expect((screen.getAllByRole('button', { name: 'Cetak laporan' })[0] as HTMLButtonElement).disabled).toBe(true)
  await act(async () => { answer7({ status: 200, body: report(7, 5) }) })
  await waitFor(() => expect(within(kpi()).getByText('5')).toBeTruthy())
  expect(within(slaRegion()).getByRole('list', { name: 'SLA per gedung 7 hari terakhir' })).toBeTruthy()
})
