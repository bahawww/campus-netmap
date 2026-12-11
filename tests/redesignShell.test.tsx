// @vitest-environment happy-dom
// Redesign 2026-12: shell (sidebar berkelompok, badge, lonceng, kartu kesehatan) dan navbar ponsel 5 item + sheet Lainnya.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.stubGlobal('location', Object.assign(window.location, { protocol: 'http:', host: '127.0.0.1:1' }))
const { default: Shell } = await import('../src/shell/Shell')
const { BottomNav, MoreSheet, criticalOpen, isMoreActive } = await import('../src/shell/BottomNav')
const { healthSegments } = await import('../src/shell/HealthCard')
const { useAlarms } = await import('../src/alarms')
const { useMetrics } = await import('../src/metrics/client')
const { useMe } = await import('../src/collab')
const { useRoute } = await import('../src/router')
type Alarm = import('../src/alarms').Alarm

const alarm = (over: Partial<Alarm> = {}): Alarm => ({ id: 7, device: 'sw1', name: 'SW-1', kind: 'down', opened: 1_000, state: 'open', ack_by: null, ack_at: null, resolved_at: null, note: null, suppressed: 0, parent: null, escalations: 0, ...over })

afterEach(() => {
  cleanup()
  useAlarms.setState({ active: [] })
  useMetrics.setState({ anomalies: undefined })
  useMe.setState({ role: null })
  useRoute.setState({ path: '/' })
  sessionStorage.removeItem('fw.rail.narrow')
})

describe('sidebar berkelompok', () => {
  it('grup Operasi, Inventaris, Pelaporan; Laporan bernama Laporan SLA; Admin hanya untuk admin', () => {
    sessionStorage.setItem('fw.rail.narrow', '0')
    useMe.setState({ role: 'admin' })
    render(<Shell crumbs={[{ label: 'X' }]}>isi</Shell>)
    for (const g of ['Operasi', 'Inventaris', 'Pelaporan', 'Admin']) expect(screen.getAllByText(g).length).toBeGreaterThan(0)
    expect(screen.queryByText('Data')).toBeNull()
    expect(screen.getAllByRole('link', { name: /^Laporan SLA/ }).length).toBeGreaterThan(0)
    cleanup()
    useMe.setState({ role: 'viewer' })
    render(<Shell crumbs={[{ label: 'X' }]}>isi</Shell>)
    expect(screen.queryByText('Admin')).toBeNull()
  })
  it('badge Anomali AI netral dengan jumlah anomali aktif', () => {
    sessionStorage.setItem('fw.rail.narrow', '0')
    const an = { id: 'a', device: 'd', deviceName: 'D', title: 't', detail: '', score: 0.9, threshold: 0.8, severity: 'warning' as const, t: 0 }
    useMetrics.setState({ anomalies: [an, { ...an, id: 'b' }] })
    render(<Shell crumbs={[{ label: 'X' }]}>isi</Shell>)
    expect(screen.getAllByRole('link', { name: 'Anomali AI, 2 aktif' })[0].textContent).toContain('2')
  })
  it('lonceng: label menyebut alarm yang belum ditangani', () => {
    useAlarms.setState({ active: [alarm({ id: 1 }), alarm({ id: 2, state: 'ack' })] })
    render(<Shell crumbs={[{ label: 'X' }]}>isi</Shell>)
    const bell = screen.getByRole('link', { name: /^Notifikasi/ })
    expect(bell.getAttribute('aria-label')).toBe('Notifikasi: 1 alarm belum ditangani')
    expect(bell.querySelector('[data-dot]')).not.toBeNull()
  })
  it('lonceng tanpa alarm: tanpa titik', () => {
    render(<Shell crumbs={[{ label: 'X' }]}>isi</Shell>)
    const bell = screen.getByRole('link', { name: 'Notifikasi: tidak ada alarm baru' })
    expect(bell.querySelector('[data-dot]')).toBeNull()
  })
  it('kotak cari topbar memakai teks spesifikasi', () => {
    render(<Shell crumbs={[{ label: 'X' }]}>isi</Shell>)
    expect(screen.getByText('Cari perangkat, gedung, halaman')).toBeTruthy()
  })
})

describe('kartu Kesehatan jaringan', () => {
  it('peringatan = perangkat hidup di daftar perhatian, dikurangi dari normal', () => {
    const segs = healthSegments({ up: 10, down: 2, none: 3 }, [{ level: 'down' }, { level: 'down' }, { level: 'anomaly' }, { level: 'latency' }])
    expect(segs.map((s) => [s.id, s.n])).toEqual([['up', 8], ['warning', 2], ['none', 3], ['down', 2]])
  })
  it('peringatan tidak melebihi jumlah perangkat hidup', () => {
    expect(healthSegments({ up: 1, down: 0, none: 0 }, [{ level: 'anomaly' }, { level: 'latency' }])[1].n).toBe(1)
  })
})

describe('navbar ponsel', () => {
  it('lima item: Ringkasan, Peta, Alarm, Perangkat, Lainnya', () => {
    render(<BottomNav />)
    const nav = screen.getByRole('navigation', { name: 'Navigasi utama ponsel' })
    const names = within(nav).getAllByRole('listitem').map((li) => li.textContent)
    expect(names).toEqual(['Ringkasan', 'Peta', 'Alarm', 'Perangkat', 'Lainnya'])
  })
  it('badge Alarm hanya untuk insiden Kritis', () => {
    // Akar mati dengan satu perangkat terdampak = Kritis; flap = Sedang (tanpa badge)
    useAlarms.setState({ active: [alarm({ id: 1 }), alarm({ id: 2, device: 'ap', parent: 1 }), alarm({ id: 3, device: 'x', kind: 'flap' })] })
    render(<BottomNav />)
    expect(screen.getByRole('link', { name: 'Alarm, 1 kritis' }).textContent).toContain('1')
    cleanup()
    useAlarms.setState({ active: [alarm({ id: 3, kind: 'flap' })] })
    render(<BottomNav />)
    expect(screen.getByRole('link', { name: 'Alarm' })).toBeTruthy()
  })
  it('criticalOpen mengabaikan alarm yang sudah ditangani', () => {
    expect(criticalOpen([alarm({ id: 1, state: 'ack', escalations: 1 })])).toBe(0)
    expect(criticalOpen([alarm({ id: 1, escalations: 1 })])).toBe(1)
  })
  it('Lainnya tampil aktif untuk halaman di dalam sheet', () => {
    expect(isMoreActive('/laporan')).toBe(true)
    expect(isMoreActive('/akses')).toBe(true)
    expect(isMoreActive('/alarm')).toBe(false)
    useRoute.setState({ path: '/pemantauan' })
    render(<BottomNav />)
    expect(screen.getByRole('button', { name: 'Lainnya' }).getAttribute('aria-current')).toBe('page')
  })
  it('sheet Lainnya: Akses hanya untuk admin, lalu Tema dan Keluar', () => {
    useMe.setState({ role: 'viewer' })
    render(<MoreSheet path="/laporan" onClose={() => {}} />)
    expect(screen.queryByRole('link', { name: 'Akses' })).toBeNull()
    expect(screen.getByRole('link', { name: 'Laporan SLA' }).getAttribute('aria-current')).toBe('page')
    expect(screen.getByRole('group', { name: 'Tema' })).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Keluar' }).getAttribute('href')).toBe('/logout')
    cleanup()
    useMe.setState({ role: 'admin' })
    render(<MoreSheet path="/" onClose={() => {}} />)
    expect(screen.getByRole('link', { name: 'Akses' })).toBeTruthy()
  })
  it('memilih halaman di sheet menutup sheet', () => {
    const onClose = vi.fn()
    render(<MoreSheet path="/" onClose={onClose} />)
    act(() => { fireEvent.click(screen.getByRole('link', { name: 'Anomali AI' })) })
    expect(onClose).toHaveBeenCalled()
  })
  it('tombol Lainnya membuka sheet berlabel Lainnya', () => {
    render(<BottomNav />)
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Lainnya' })) })
    expect(screen.getByRole('link', { name: 'Pemantauan' })).toBeTruthy()
  })
})
