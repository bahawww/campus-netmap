// @vitest-environment happy-dom
// Navigasi opsi A (desktop): sidebar berkelompok, pemilih kampus, jumlah di menu, rail 56px, cari dan akun di sidebar.
// Opsi C khusus Digital twin: panel gedung, lantai, dan lapisan peta. Ponsel tetap memakai navigasi lama.
import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

vi.stubGlobal('location', Object.assign(window.location, { protocol: 'http:', host: '127.0.0.1:1' }))
const { default: Shell } = await import('../src/shell/Shell')
const { default: TwinNav } = await import('../src/components/TwinNav')
const { useTwinNav } = await import('../src/components/twinNavStore')
const { useRoute } = await import('../src/router')
const { useMe } = await import('../src/collab')
const { useMapStore } = await import('../src/store')
const { useDataStore } = await import('../src/dataStore')
type Data = import('../src/dataStore').Data
const read = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf8')

const dev = (id: string, building: string, level: number, status: 'up' | 'down') => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [0, 0] }, properties: { id, building, level, status, sim: true, type: 'ap', name: id, ip: '', room: '' } })
const DATA = {
  buildings: [
    { id: 'A', name: 'Gedung A', floors: [{ level: 0, name: 'Lantai 1' }, { level: 1, name: 'Lantai 2' }] },
    { id: 'B', name: 'Gedung B', floors: [{ level: 0, name: 'Lantai 1' }] },
  ],
  devices: { type: 'FeatureCollection', features: [dev('a1', 'A', 0, 'up'), dev('a2', 'A', 1, 'down'), dev('a3', 'A', 1, 'down'), dev('b1', 'B', 0, 'up')] },
} as unknown as Data

const open = () => sessionStorage.setItem('fw.rail.narrow', '0')
afterEach(() => {
  cleanup()
  sessionStorage.removeItem('fw.rail.narrow')
  localStorage.removeItem('fw.rail.twin')
  useRoute.setState({ path: '/' })
  vi.restoreAllMocks()
})

describe('opsi A: sidebar berkelompok di desktop', () => {
  it('menu dalam tiga kelompok: Pantau, Insiden, Aset dan laporan', () => {
    open()
    render(<Shell crumbs={[{ label: 'X' }]}>isi</Shell>)
    const nav = document.querySelector('nav[style*="width: 240px"]') as HTMLElement
    expect(nav).not.toBeNull()
    const text = nav.textContent ?? ''
    const at = (s: string) => text.indexOf(s)
    for (const s of ['Pantau', 'Insiden', 'Aset dan laporan']) expect(at(s)).toBeGreaterThan(-1)
    expect(at('Pantau')).toBeLessThan(at('Ringkasan'))
    expect(at('Pemantauan')).toBeLessThan(at('Insiden'))
    expect(at('Insiden')).toBeLessThan(at('Alarm'))
    expect(at('Aset dan laporan')).toBeLessThan(at('Perangkat'))
    expect(at('Perangkat')).toBeLessThan(at('Laporan'))
  })
  it('Perangkat menampilkan jumlah perangkat', () => {
    open()
    useDataStore.setState({ data: DATA })
    render(<Shell crumbs={[{ label: 'X' }]}>isi</Shell>)
    expect(screen.getByRole('link', { name: 'Perangkat, 4' }).textContent).toContain('4')
    useDataStore.setState({ data: null })
  })
  it('pemilih kampus berisi satu kampus, Polines', async () => {
    open()
    render(<Shell crumbs={[{ label: 'X' }]}>isi</Shell>)
    const trigger = screen.getByRole('button', { name: /^Kampus: Politeknik Negeri Semarang/ })
    expect(trigger.textContent).toContain('Polines')
    act(() => { fireEvent.click(trigger) })
    expect(await screen.findByText('Satu-satunya kampus di data saat ini')).toBeTruthy()
  })
  it('cari dan menu akun pindah ke sidebar: satu tombol masing-masing, tidak di topbar', () => {
    open()
    useMe.setState({ name: 'Bahar', username: 'bahar', role: 'admin' })
    render(<Shell crumbs={[{ label: 'X' }]}>isi</Shell>)
    expect(screen.getAllByRole('button', { name: /Menu akun: Bahar/ })).toHaveLength(1)
    expect(screen.getAllByRole('button', { name: /^Cari atau lompat/ })).toHaveLength(1)
    expect(screen.queryByRole('button', { name: /^Cari cepat/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Tema:/ })).toBeNull()
    const nav = document.querySelector('nav[style*="width: 240px"]') as HTMLElement
    expect(within(nav).getByRole('button', { name: /Menu akun: Bahar/ }).textContent).toContain('Bahar')
  })
  it('Digital twin mulai sebagai rail 56px dengan pilihan sendiri (fw.rail.twin)', () => {
    open()
    useRoute.setState({ path: '/digital-twin' })
    render(<Shell crumbs={[{ label: 'X' }]}>isi</Shell>)
    expect(document.querySelector('nav[style*="width: 56px"]')).not.toBeNull()
    cleanup()
    localStorage.setItem('fw.rail.twin', '0')
    render(<Shell crumbs={[{ label: 'X' }]}>isi</Shell>)
    expect(document.querySelector('nav[style*="width: 240px"]')).not.toBeNull()
  })
})

describe('ponsel: navigasi tetap seperti sebelumnya', () => {
  it('di bawah lg topbar tetap punya Cari cepat, tema, dan avatar; navbar bawah tetap ada', () => {
    const real = window.matchMedia.bind(window)
    vi.spyOn(window, 'matchMedia').mockImplementation((q: string) => (q === '(max-width: 1023.98px)' ? { ...real(q), matches: true, media: q, addEventListener: () => {}, removeEventListener: () => {} } as MediaQueryList : real(q)))
    useMe.setState({ name: 'Bahar', username: 'bahar', role: 'admin' })
    render(<Shell crumbs={[{ label: 'X' }]}>isi</Shell>)
    expect(screen.getByRole('button', { name: /^Cari cepat/ })).toBeTruthy()
    expect(screen.getAllByRole('button', { name: /Menu akun: Bahar/ })).toHaveLength(1)
    expect(screen.getByRole('navigation', { name: 'Navigasi utama ponsel' })).toBeTruthy()
  })
  it('BottomNav dan SubSwitch tidak disentuh oleh perubahan ini', () => {
    const src = read('src/shell/BottomNav.tsx')
    expect(src).toContain("{ href: '/', label: 'Ringkasan'")
    expect(src).not.toContain('TwinNav')
  })
})

describe('opsi C di Digital twin: panel gedung, lantai, dan lapisan peta', () => {
  it('pohon gedung dengan jumlah mati, pilih lantai mengubah peta', () => {
    useMapStore.setState({ buildingId: '', level: 0 })
    render(<TwinNav data={DATA} />)
    const panel = screen.getByRole('complementary', { name: 'Gedung dan lapisan peta' })
    expect(within(panel).getByRole('button', { name: /Semua gedung/ }).getAttribute('aria-current')).toBe('true')
    expect(within(panel).getByRole('button', { name: /^Gedung A 2 mati/ })).toBeTruthy()
    expect(within(panel).getByRole('button', { name: /^Semua gedung 2 mati/ })).toBeTruthy()
    act(() => { fireEvent.click(within(panel).getByRole('button', { name: /^Gedung A/ })) })
    expect(useMapStore.getState().buildingId).toBe('A')
    act(() => { fireEvent.click(within(panel).getByRole('button', { name: /^Lantai 2/ })) })
    expect(useMapStore.getState().level).toBe(1)
    expect(within(panel).getByRole('button', { name: /^Lantai 2/ }).getAttribute('aria-current')).toBe('true')
  })
  it('saring gedung dan lapisan peta mengubah store', () => {
    useMapStore.setState({ buildingId: '', view: 'peta', showLinks: true })
    render(<TwinNav data={DATA} />)
    fireEvent.change(screen.getByLabelText('Saring gedung atau lantai'), { target: { value: 'gedung b' } })
    expect(screen.queryByRole('button', { name: /^Gedung A/ })).toBeNull()
    expect(screen.getByRole('button', { name: /^Gedung B/ })).toBeTruthy()
    act(() => { fireEvent.click(screen.getByRole('checkbox', { name: 'Kabel' })) })
    expect(useMapStore.getState().showLinks).toBe(false)
  })
  it('tombol tutup menyembunyikan panel dan diingat per peramban', () => {
    useTwinNav.setState({ hidden: false })
    render(<TwinNav data={DATA} />)
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Tutup panel gedung' })) })
    expect(useTwinNav.getState().hidden).toBe(true)
    expect(localStorage.getItem('twin.nav.hidden')).toBe('1')
    useTwinNav.getState().setHidden(false)
  })
  it('halaman Digital twin memasang panel hanya di desktop mode lihat', () => {
    const src = read('src/pages/DigitalTwin.tsx')
    expect(src).toContain('const twinNav = !phone && !mobile && !editing && !twinNavHidden')
    expect(src).toContain('{twinNav && <TwinNav data={data} />}')
  })
})
