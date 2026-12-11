// @vitest-environment happy-dom
// Navigasi opsi A (desktop), revisi: sidebar hanya menu berkelompok dengan jumlah, rail 56px. Logo (tombol ciut), judul, cari, tema, dan avatar di topbar.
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
  it('revisi: satu kampus tanpa pemilih; logo di topbar dengan NetTwin Kampus dan Polines kecil', () => {
    open()
    render(<Shell crumbs={[{ label: 'X' }]}>isi</Shell>)
    expect(screen.queryByRole('button', { name: /^Kampus:/ })).toBeNull()
    expect(screen.queryByText('Satu-satunya kampus di data saat ini')).toBeNull()
    const banner = screen.getByRole('banner')
    const brand = within(banner).getByRole('button', { name: 'NetTwin Kampus Polines, ciutkan sidebar' })
    expect(brand.textContent).toBe('NetTwin KampusPolines')
    expect(brand.getAttribute('aria-expanded')).toBe('true')
    expect(brand.querySelector('svg path[d^="M29.6 5.4"]')).not.toBeNull() // logo Cermin Kembar
  })
  it('revisi: sidebar hanya berisi menu; cari di tengah topbar, tema lalu avatar di kanan atas', () => {
    open()
    useMe.setState({ name: 'Bahar', username: 'bahar', role: 'admin' })
    render(<Shell crumbs={[{ label: 'X' }]}>isi</Shell>)
    const nav = document.querySelector('nav[style*="width: 240px"]') as HTMLElement
    expect(within(nav).queryAllByRole('button')).toHaveLength(0)
    expect(within(nav).getAllByRole('link').map((l) => l.textContent)).toEqual(['Ringkasan', 'Digital twin', 'Pemantauan', 'Alarm', 'Perangkat', 'Laporan', 'Akses'])
    const banner = screen.getByRole('banner')
    expect(within(banner).getAllByRole('button', { name: /^Cari atau lompat/ })).toHaveLength(1)
    expect(within(banner).getAllByRole('button', { name: /Menu akun: Bahar/ })).toHaveLength(1)
    expect(screen.queryByRole('button', { name: /^Cari cepat/ })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Tema:/ })).toBeNull()
    // Urutan kanan atas: tombol tema tepat di kiri avatar
    const btns = within(banner).getAllByRole('button')
    const theme = btns.findIndex((b) => /^Ganti ke mode/.test(b.getAttribute('aria-label') ?? ''))
    expect(btns[theme + 1].getAttribute('aria-label')).toMatch(/^Menu akun: Bahar/)
    expect(theme).toBe(btns.length - 2)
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

describe('revisi topbar dan sidebar (desktop)', () => {
  const brand = () => screen.getByRole('button', { name: /^NetTwin Kampus Polines, (ciutkan|lebarkan) sidebar$/ })
  afterEach(() => { localStorage.removeItem('fw.rail'); useMe.setState({ role: null }) })

  it('logo menciutkan dan melebarkan sidebar; saat ciut hanya logo yang tampil; pilihan diingat', () => {
    open()
    render(<Shell crumbs={[{ label: 'X' }]}>isi</Shell>)
    act(() => { fireEvent.click(brand()) })
    expect(document.querySelector('nav[style*="width: 56px"]')).not.toBeNull()
    expect(brand().getAttribute('aria-label')).toBe('NetTwin Kampus Polines, lebarkan sidebar')
    expect(brand().textContent).toBe('')
    expect(sessionStorage.getItem('fw.rail.narrow')).toBe('1') // jendela tes 1024: pilihan sesi lebar sempit
    act(() => { fireEvent.click(brand()) })
    expect(document.querySelector('nav[style*="width: 240px"]')).not.toBeNull()
    expect(sessionStorage.getItem('fw.rail.narrow')).toBe('0')
  })
  it('Ctrl B mengubah sidebar, tapi tidak saat mengetik di kolom isian', () => {
    open()
    render(<><input aria-label="kolom" /><Shell crumbs={[{ label: 'X' }]}>isi</Shell></>)
    act(() => { fireEvent.keyDown(window, { key: 'b', ctrlKey: true }) })
    expect(document.querySelector('nav[style*="width: 56px"]')).not.toBeNull()
    act(() => { fireEvent.keyDown(screen.getByLabelText('kolom'), { key: 'b', ctrlKey: true }) })
    expect(document.querySelector('nav[style*="width: 56px"]')).not.toBeNull()
    act(() => { fireEvent.keyDown(window, { key: 'B', metaKey: true }) })
    expect(document.querySelector('nav[style*="width: 240px"]')).not.toBeNull()
  })
  it('judul halaman di topbar, di samping logo', () => {
    render(<Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Ringkasan' }]}>isi</Shell>)
    const banner = screen.getByRole('banner')
    expect(within(banner).getByRole('navigation', { name: 'Breadcrumb' }).textContent).toBe('Ringkasan')
  })
  it('status Live ada di baris atas konten, bukan di topbar; aksi halaman ikut di baris itu', () => {
    render(<Shell crumbs={[{ label: 'X' }]} actions={<button type="button">Ekspor</button>}>isi</Shell>)
    const main = screen.getByRole('main')
    expect(within(main).getByRole('button', { name: /Status koneksi/ })).toBeTruthy()
    expect(within(main).getByRole('button', { name: 'Ekspor' })).toBeTruthy()
    expect(within(screen.getByRole('banner')).queryByRole('button', { name: /Status koneksi/ })).toBeNull()
  })
  it('halaman penuh (peta): baris atas tetap ada, isi mengisi sisa tinggi', () => {
    render(<Shell crumbs={[{ label: 'X' }]} bleed>isi peta</Shell>)
    const filler = screen.getByText('isi peta')
    expect(filler.className).toContain('flex-1')
    expect(within(screen.getByRole('main')).getByRole('button', { name: /Status koneksi/ })).toBeTruthy()
  })
  it('tombol tema: bulan di mode terang, matahari di mode gelap; satu klik ganti tema', async () => {
    const { useTheme } = await import('../src/theme')
    act(() => { useTheme.getState().setMode('light') })
    render(<Shell crumbs={[{ label: 'X' }]}>isi</Shell>)
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Ganti ke mode gelap' })) })
    expect(useTheme.getState().mode).toBe('dark')
    expect(screen.getByRole('button', { name: 'Ganti ke mode terang' })).toBeTruthy()
    act(() => { useTheme.getState().setMode('system') })
  })
  it('Akses tepat di bawah Laporan, hanya untuk admin', () => {
    open()
    useMe.setState({ role: 'admin' })
    render(<Shell crumbs={[{ label: 'X' }]}>isi</Shell>)
    const links = within(document.querySelector('nav[style*="width: 240px"]') as HTMLElement).getAllByRole('link').map((l) => l.textContent)
    expect(links.indexOf('Akses')).toBe(links.indexOf('Laporan') + 1)
  })
})
