/** @jest-environment @happy-dom/jest-environment */
import { stubGlobal } from './helpers/jestCompat'
// Navigasi opsi A (desktop), sistem desain 18 Des: sidebar 240 setinggi layar (merek + tombol ciut, menu berkelompok dengan jumlah, kaki status), rail 56px.\n// Topbar: cari, lonceng, tema, avatar.
// Opsi C khusus Digital twin: panel gedung, lantai, dan lapisan peta. Ponsel tetap memakai navigasi lama.
import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
stubGlobal('location', Object.assign(window.location, { protocol: 'http:', host: '127.0.0.1:1' }))
const { default: Shell } = require('../src/shell/Shell')
const { useRoute } = require('../src/router')
const { useMe, provider } = require('../src/collab')
const { useDataStore } = require('../src/dataStore')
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
  localStorage.removeItem('fw.rail')
  useRoute.setState({ path: '/', search: '' })
  jest.restoreAllMocks()
})
// Hentikan sambung ulang WebSocket Yjs (port mati), kalau tidak teardown happy-dom menunggu timer reconnect selamanya.
afterAll(() => provider.disconnect())

describe('opsi A: sidebar berkelompok di desktop', () => {
  it('menu dalam tiga kelompok aksesibel tanpa label seksi terlihat', () => {
    open()
    render(<Shell crumbs={[{ label: 'X' }]}>isi</Shell>)
    const nav = document.querySelector('nav[style*="width: 240px"]') as HTMLElement
    expect(nav).not.toBeNull()
    const groups = within(nav).getAllByRole('group')
    expect(groups.map((g) => g.getAttribute('aria-label'))).toEqual(['Pantau', 'Peta', 'Aset dan laporan'])
    const text = nav.textContent ?? ''
    const at = (s: string) => text.indexOf(s)
    // Label seksi tidak lagi dirender sebagai teks terlihat
    for (const s of ['Pantau', 'Peta', 'Aset dan laporan']) expect(at(s)).toBe(-1)
    expect(at('Ringkasan')).toBeLessThan(at('Pemantauan'))
    expect(at('Pemantauan')).toBeLessThan(at('Alarm'))
    expect(at('Alarm')).toBeLessThan(at('Digital twin'))
    expect(at('Digital twin')).toBeLessThan(at('Topologi'))
    expect(at('Topologi')).toBeLessThan(at('Perangkat'))
    expect(at('Perangkat')).toBeLessThan(at('Laporan'))
  })
  it('Perangkat menampilkan jumlah perangkat', () => {
    open()
    useDataStore.setState({ data: DATA })
    render(<Shell crumbs={[{ label: 'X' }]}>isi</Shell>)
    expect(screen.getByRole('link', { name: 'Perangkat, 4' }).textContent).toContain('4')
    useDataStore.setState({ data: null })
  })
  it('sistem desain 01: kepala sidebar = logo + Campus NetMap + tombol ciut; kaki = Polines dan status sinkron', () => {
    open()
    render(<Shell crumbs={[{ label: 'X' }]}>isi</Shell>)
    expect(screen.queryByRole('button', { name: /^Kampus:/ })).toBeNull()
    expect(screen.queryByText('Satu-satunya kampus di data saat ini')).toBeNull()
    const side = document.querySelector('[data-sidebar]') as HTMLElement
    const brand = within(side).getByRole('link', { name: 'Campus NetMap, ke Ringkasan' })
    expect(brand.textContent).toBe('Campus NetMap')
    expect(brand.querySelector('svg path[d^="M29.6 5.4"]')).not.toBeNull() // logo Cermin Kembar
    const toggle = within(side).getByRole('button', { name: 'Ciutkan sidebar' })
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(side.textContent).toContain('Polines, ')
    // Merek tidak lagi di topbar
    expect(within(screen.getByRole('banner')).queryByRole('link', { name: /ke Ringkasan/ })).toBeNull()
  })
  it('revisi: sidebar hanya berisi menu; cari di tengah topbar, tema lalu avatar di kanan atas', () => {
    open()
    useMe.setState({ name: 'Bahar', username: 'bahar', role: 'admin' })
    render(<Shell crumbs={[{ label: 'X' }]}>isi</Shell>)
    const nav = document.querySelector('nav[style*="width: 240px"]') as HTMLElement
    expect(within(nav).queryAllByRole('button')).toHaveLength(0)
    expect(within(nav).getAllByRole('link').map((l) => l.textContent)).toEqual(['Ringkasan', 'Pemantauan', 'Alarm', 'Digital twin', 'Topologi', 'Perangkat', 'Laporan', 'Akses'])
    const banner = screen.getByRole('banner')
    expect(within(banner).getAllByRole('button', { name: /^Cari halaman, perangkat, atau alarm/ })).toHaveLength(1)
    expect(within(banner).getAllByRole('button', { name: /Menu akun: Bahar/ })).toHaveLength(1)
    expect(screen.queryByRole('button', { name: /^Cari cepat/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Tema:/ })).toBeNull()
    // Urutan kanan atas: tombol tema tepat di kiri avatar
    const btns = within(banner).getAllByRole('button')
    const theme = btns.findIndex((b) => /^Ganti ke mode/.test(b.getAttribute('aria-label') ?? ''))
    expect(btns[theme + 1].getAttribute('aria-label')).toMatch(/^Menu akun: Bahar/)
    expect(theme).toBe(btns.length - 2)
  })
  it('Digital twin dan Topologi mengikuti keadaan sidebar yang sama dengan halaman lain', () => {
    open()
    useRoute.setState({ path: '/digital-twin', search: '' })
    render(<Shell crumbs={[{ label: 'X' }]}>isi</Shell>)
    expect(document.querySelector('nav[style*="width: 240px"]')).not.toBeNull()
    cleanup()
    useRoute.setState({ path: '/digital-twin', search: '?view=topologi' })
    render(<Shell crumbs={[{ label: 'X' }]}>isi</Shell>)
    expect(document.querySelector('nav[style*="width: 240px"]')).not.toBeNull()
  })
})

describe('ponsel: navigasi tetap seperti sebelumnya', () => {
  it('di bawah lg topbar tetap punya Cari cepat, tema, dan avatar; navbar bawah tetap ada', () => {
    const real = window.matchMedia.bind(window)
    jest.spyOn(window, 'matchMedia').mockImplementation((q: string) => (q === '(max-width: 1023.98px)' ? { ...real(q), matches: true, media: q, addEventListener: () => {}, removeEventListener: () => {} } as MediaQueryList : real(q)))
    useMe.setState({ name: 'Bahar', username: 'bahar', role: 'admin' })
    render(<Shell crumbs={[{ label: 'X' }]}>isi</Shell>)
    expect(screen.getByRole('button', { name: /^Cari cepat/ })).toBeTruthy()
    expect(screen.getAllByRole('button', { name: /Menu akun: Bahar/ })).toHaveLength(1)
    expect(screen.getByRole('navigation', { name: 'Navigasi utama ponsel' })).toBeTruthy()
  })
  it('navbar bawah ponsel empat item tanpa Alarm; panel lonceng punya tautan Lihat semua alarm ke /alarm', async () => {
    const real = window.matchMedia.bind(window)
    jest.spyOn(window, 'matchMedia').mockImplementation((q: string) => (q === '(max-width: 1023.98px)' ? { ...real(q), matches: true, media: q, addEventListener: () => {}, removeEventListener: () => {} } as MediaQueryList : real(q)))
    render(<Shell crumbs={[{ label: 'X' }]}>isi</Shell>)
    const nav = screen.getByRole('navigation', { name: 'Navigasi utama ponsel' })
    expect(within(nav).getAllByRole('link').map((l) => l.textContent)).toEqual(['Ringkasan', 'Pemantauan', 'Digital twin', 'Perangkat'])
    fireEvent.click(screen.getByRole('button', { name: /^Notifikasi/ }))
    const link = await screen.findByRole('link', { name: /^Lihat semua alarm/ })
    expect(link.getAttribute('href')).toBe('/alarm')
    fireEvent.click(link)
    expect(useRoute.getState().path).toBe('/alarm')
  })
  it('BottomNav dan SubSwitch tidak disentuh oleh perubahan ini', () => {
    const src = read('src/shell/BottomNav.tsx')
    expect(src).toContain("{ href: '/', label: 'Ringkasan'")
    expect(src).not.toContain('TwinNav')
  })
})
