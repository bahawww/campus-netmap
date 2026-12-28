/** @jest-environment @happy-dom/jest-environment */
import { stubGlobal } from './helpers/jestCompat'
// Putaran 2 redesign (mockup digital-twin/twin-light-1440 dan twin-light-390): aksi halaman di dalam topbar 56 (bukan baris sendiri di
// atas isi), dan halaman memilih judul atau logo di kiri bilah atas ponsel lewat prop phoneHeader.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
stubGlobal('location', Object.assign(window.location, { protocol: 'http:', host: '127.0.0.1:1' }))
const { default: Shell } = require('../src/shell/Shell')
const { useRoute } = require('../src/router')
const { provider } = require('../src/collab')

const phone = () => {
  const real = window.matchMedia.bind(window)
  jest.spyOn(window, 'matchMedia').mockImplementation((q: string) => (q === '(max-width: 1023.98px)' || q === '(max-width: 699.98px)'
    ? { ...real(q), matches: true, media: q, addEventListener: () => {}, removeEventListener: () => {} } as MediaQueryList
    : real(q)))
}
afterEach(() => { cleanup(); jest.restoreAllMocks() })
afterAll(() => provider.disconnect())

describe('desktop: Shell actions di topbar', () => {
  it('aksi dirender di banner sebelum pil cari dan lonceng; tidak ada baris aksi di main', () => {
    render(<Shell crumbs={[{ label: 'Campus NetMap', href: '/' }, { label: 'Digital twin' }]} bleed actions={<button type="button">Edit peta</button>}>isi</Shell>)
    const banner = screen.getByRole('banner')
    const edit = within(banner).getByRole('button', { name: 'Edit peta' })
    const search = within(banner).getByRole('button', { name: /^Cari halaman, perangkat, atau alarm/ })
    const bell = within(banner).getByRole('button', { name: /^Notifikasi/ })
    expect(edit.compareDocumentPosition(search) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(search.compareDocumentPosition(bell) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(screen.getByRole('main')).queryByRole('button', { name: 'Edit peta' })).toBeNull()
    expect(document.querySelector('[data-toprow]')).toBeNull()
    expect(within(banner).getByText('Digital twin')).toBeTruthy() // judul peta penuh di kiri topbar
    expect(within(banner).getByRole('navigation', { name: 'Navigasi utama' }).className).toContain('border-line')
  })

  it('halaman biasa menampilkan breadcrumb Polines > Halaman; garis bawah topbar baru muncul saat bergulir', () => {
    useRoute.setState({ path: '/perangkat' })
    render(<Shell crumbs={[{ label: 'Campus NetMap', href: '/' }, { label: 'Perangkat' }]}>isi</Shell>)
    const banner = screen.getByRole('banner')
    const crumbNav = within(banner).getByRole('navigation', { name: 'Breadcrumb' })
    expect(within(crumbNav).getByRole('link', { name: 'Polines' }).getAttribute('href')).toBe('/')
    expect(within(crumbNav).getByText('Perangkat')).toBeTruthy()
    const topNav = within(banner).getByRole('navigation', { name: 'Navigasi utama' })
    expect(topNav.className).toContain('border-transparent')
    const main = screen.getByRole('main')
    Object.defineProperty(main, 'scrollTop', { value: 40, configurable: true })
    fireEvent.scroll(main)
    expect(topNav.className).toContain('border-line')
    Object.defineProperty(main, 'scrollTop', { value: 0, configurable: true })
    fireEvent.scroll(main)
    expect(topNav.className).toContain('border-transparent')
    useRoute.setState({ path: '/' })
  })
})

describe('ponsel: judul atau logo di bilah atas', () => {
  it('peta penuh (bleed) memakai logo + Campus NetMap di bilah atas ponsel', () => {
    phone()
    render(<Shell crumbs={[{ label: 'Campus NetMap', href: '/' }, { label: 'Digital twin' }]} bleed>isi</Shell>)
    const banner = screen.getByRole('banner')
    const brand = within(banner).getByRole('link', { name: 'Campus NetMap, ke Dashboard' })
    expect(brand).toBeTruthy()
    expect(brand.textContent).toContain('Campus NetMap')
    expect(within(banner).getByRole('button', { name: /^Cari cepat/ })).toBeTruthy()
  })
  it('halaman biasa memakai logo; phoneHeader="title" memaksa judul', () => {
    phone()
    render(<Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Dashboard' }]}>isi</Shell>)
    expect(within(screen.getByRole('banner')).getByRole('link', { name: 'Campus NetMap, ke Dashboard' })).toBeTruthy()
    cleanup()
    render(<Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Pemantauan' }]} phoneHeader="title">isi</Shell>)
    const banner = screen.getByRole('banner')
    expect(within(banner).getByText('Pemantauan')).toBeTruthy()
    expect(within(banner).queryByRole('link', { name: /ke Dashboard/ })).toBeNull()
  })
  it('phoneHeader="logo" pada peta penuh mengembalikan logo', () => {
    phone()
    render(<Shell crumbs={[{ label: 'Digital twin' }]} bleed phoneHeader="logo">isi</Shell>)
    expect(within(screen.getByRole('banner')).getByRole('link', { name: 'Campus NetMap, ke Dashboard' })).toBeTruthy()
  })
  it('ponsel sempit: aksi halaman menggantikan tombol cari (mockup perangkat list-light-390)', () => {
    phone()
    render(<Shell crumbs={[{ label: 'Perangkat' }]} mobileActions={<button type="button">Tambah perangkat</button>}>isi</Shell>)
    const banner = screen.getByRole('banner')
    expect(within(banner).getByRole('button', { name: 'Tambah perangkat' })).toBeTruthy()
    expect(within(banner).queryByRole('button', { name: /^Cari cepat/ })).toBeNull()
  })
})

describe('mode edit di twin: bilah editor menggantikan isi topbar', () => {
  const { useEditRail } = require('../src/shell/editRail')
  const { useEditorBarHost } = require('../src/components/editor/editorHost')
  const { act } = require('@testing-library/react')
  const { useRoute } = require('../src/router')
  const toTwin = () => useRoute.setState({ path: '/digital-twin', search: '' })
  afterEach(() => { act(() => useEditRail.setState({ on: false, phone: false })); useRoute.setState({ path: '/', search: '' }) })
  it('desktop: slot editor di banner, tanpa kapsul cari, lonceng, dan aksi halaman (mockup edit-light-1440)', () => {
    toTwin()
    useEditRail.setState({ on: true, phone: false })
    render(<Shell crumbs={[{ label: 'Digital twin' }]} bleed actions={<button type="button">Edit peta</button>}>isi</Shell>)
    const banner = screen.getByRole('banner')
    const host = banner.querySelector('[data-editor-bar="desk"]')
    expect(host).toBeTruthy()
    expect(useEditorBarHost.getState().desk).toBe(host)
    expect(within(banner).queryByRole('button', { name: /^Cari halaman, perangkat, atau alarm/ })).toBeNull()
    expect(within(banner).queryByRole('button', { name: /^Notifikasi/ })).toBeNull()
    act(() => useEditRail.setState({ on: false }))
    expect(useEditorBarHost.getState().desk).toBeNull()
    expect(within(screen.getByRole('banner')).getByRole('button', { name: /^Notifikasi/ })).toBeTruthy()
  })
  it('ponsel: slot editor menggantikan header (mockup edit-light-390)', () => {
    phone()
    toTwin()
    useEditRail.setState({ on: false, phone: true })
    render(<Shell crumbs={[{ label: 'Digital twin' }]} bleed>isi</Shell>)
    const banner = screen.getByRole('banner')
    expect(useEditorBarHost.getState().phone).toBe(banner.querySelector('[data-editor-bar="phone"]'))
    expect(within(banner).queryByText('Digital twin')).toBeNull()
  })
})

// Keputusan Bahar 19 Des (mockup perangkat/detail-light-390, alarm/alarm-detail-light-390, akses/pengguna-detail-m-light-390,
// terminal/konsol-ro-light-390): di detail ponsel bilah kembali MENGGANTIKAN header aplikasi. Tanpa logo, cari, lonceng, avatar;
// kiri kembali (chevron + label, 44 sentuh), kanan aksi halaman. Toast kritis (slot) dan navbar bawah tetap.
describe('ponsel: bilah kembali di detail', () => {
  const { PhoneBack } = require('../src/shell/Shell')
  const { act, fireEvent } = require('@testing-library/react')
  const { useRoute } = require('../src/router')
  afterEach(() => { useRoute.setState({ path: '/', search: '' }) })
  const crumbs = [{ label: 'Campus NetMap', href: '/' }, { label: 'Perangkat', href: '/perangkat' }, { label: 'Switch 1' }]

  it('prop phoneBack: kembali + aksi menggantikan logo, cari, lonceng, avatar; slot toast dan navbar bawah tetap', () => {
    phone()
    useRoute.setState({ path: '/perangkat/SW-1', search: '' })
    const onBack = jest.fn()
    render(<Shell crumbs={crumbs} bleed="split" phoneBack={{ label: 'Perangkat', href: '/perangkat', onBack, actions: <button type="button">Aksi untuk Switch 1</button> }}>isi</Shell>)
    const banner = screen.getByRole('banner')
    const back = within(banner).getByRole('link', { name: 'Kembali ke Perangkat' })
    expect(back.getAttribute('href')).toBe('/perangkat')
    expect(back.textContent).toBe('Perangkat')
    expect(back.className).toMatch(/\bh-11\b/) // target sentuh 44
    expect(back.querySelector('svg')).toBeTruthy() // chevron
    expect(within(banner).getByRole('button', { name: 'Aksi untuk Switch 1' })).toBeTruthy()
    expect(within(banner).queryByRole('link', { name: /ke Dashboard/ })).toBeNull()
    expect(within(banner).queryByRole('button', { name: /^Cari cepat/ })).toBeNull()
    expect(within(banner).queryByRole('button', { name: /^Notifikasi/ })).toBeNull()
    expect(within(banner).queryByRole('button', { name: /^Menu akun/ })).toBeNull()
    expect(document.querySelector('[data-critical-slot]')).toBeNull()
    expect(screen.getByRole('navigation', { name: 'Navigasi utama ponsel' })).toBeTruthy()
    // tinggi header tetap 52 (+ safe area)
    expect((banner.querySelector('nav[aria-label="Navigasi utama"]') as HTMLElement | null)?.style.height ?? (banner as HTMLElement).style.height).toContain('52px')
    fireEvent.click(back)
    expect(onBack).toHaveBeenCalledTimes(1)
  })

  it('PhoneBack di dalam isi halaman: terpasang = bilah kembali, dilepas = logo kembali', () => {
    phone()
    function Page({ open }: { open: boolean }) {
      return <Shell crumbs={crumbs}>{open && <PhoneBack label="Alarm" href="/alarm" actions={<button type="button">Aksi lain</button>} />}</Shell>
    }
    const { rerender } = render(<Page open />)
    let banner = screen.getByRole('banner')
    expect(within(banner).getByRole('link', { name: 'Kembali ke Alarm' })).toBeTruthy()
    expect(within(banner).getByRole('button', { name: 'Aksi lain' })).toBeTruthy()
    expect(within(banner).queryByRole('link', { name: /ke Dashboard/ })).toBeNull()
    act(() => rerender(<Page open={false} />))
    banner = screen.getByRole('banner')
    expect(within(banner).queryByRole('link', { name: /^Kembali ke/ })).toBeNull()
    expect(within(banner).queryByRole('button', { name: 'Aksi lain' })).toBeNull()
    expect(within(banner).getByRole('link', { name: 'Campus NetMap, ke Dashboard' })).toBeTruthy()
    expect(within(banner).getByRole('button', { name: /^Notifikasi/ })).toBeTruthy()
  })

  it('tanpa onBack: klik memakai navigasi SPA ke href', () => {
    phone()
    render(<Shell crumbs={crumbs} phoneBack={{ label: 'Pengguna', href: '/akses' }}>isi</Shell>)
    fireEvent.click(within(screen.getByRole('banner')).getByRole('link', { name: 'Kembali ke Pengguna' }))
    expect(useRoute.getState().path).toBe('/akses')
  })

  it('desktop: phoneBack tidak mengubah topbar (remah, cari, lonceng tetap)', () => {
    render(<Shell crumbs={crumbs} bleed="split" phoneBack={{ label: 'Perangkat', href: '/perangkat', actions: <button type="button">Aksi untuk Switch 1</button> }}>isi</Shell>)
    const banner = screen.getByRole('banner')
    expect(within(banner).queryByRole('link', { name: /^Kembali ke/ })).toBeNull()
    expect(within(banner).queryByRole('button', { name: 'Aksi untuk Switch 1' })).toBeNull()
    expect(within(banner).getByRole('button', { name: /^Notifikasi/ })).toBeTruthy()
    expect(within(banner).getByRole('button', { name: /^Cari halaman, perangkat, atau alarm/ })).toBeTruthy()
  })
})
