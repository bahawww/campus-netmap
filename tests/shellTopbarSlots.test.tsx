/** @jest-environment @happy-dom/jest-environment */
import { stubGlobal } from './helpers/jestCompat'
// Putaran 2 redesign (mockup digital-twin/twin-light-1440 dan twin-light-390): aksi halaman di dalam topbar 56 (bukan baris sendiri di
// atas isi), dan halaman memilih judul atau logo di kiri bilah atas ponsel lewat prop phoneHeader.
import { cleanup, render, screen, within } from '@testing-library/react'
stubGlobal('location', Object.assign(window.location, { protocol: 'http:', host: '127.0.0.1:1' }))
const { default: Shell } = require('../src/shell/Shell')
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
  it('aksi dirender di banner, di kanan kapsul cari dan sebelum lonceng; tidak ada baris aksi di main', () => {
    render(<Shell crumbs={[{ label: 'Campus NetMap', href: '/' }, { label: 'Digital twin' }]} bleed actions={<button type="button">Edit peta</button>}>isi</Shell>)
    const banner = screen.getByRole('banner')
    const edit = within(banner).getByRole('button', { name: 'Edit peta' })
    const search = within(banner).getByRole('button', { name: /^Cari halaman, perangkat, atau alarm/ })
    const bell = within(banner).getByRole('button', { name: /^Notifikasi/ })
    expect(search.compareDocumentPosition(edit) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(edit.compareDocumentPosition(bell) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(within(screen.getByRole('main')).queryByRole('button', { name: 'Edit peta' })).toBeNull()
    expect(document.querySelector('[data-toprow]')).toBeNull()
    expect(within(banner).getByText('Digital twin')).toBeTruthy() // judul peta penuh di kiri topbar
  })
})

describe('ponsel: judul atau logo di bilah atas', () => {
  it('peta penuh (bleed) memakai judul halaman dari remah; logo tidak ada', () => {
    phone()
    render(<Shell crumbs={[{ label: 'Campus NetMap', href: '/' }, { label: 'Digital twin' }]} bleed>isi</Shell>)
    const banner = screen.getByRole('banner')
    expect(within(banner).getByText('Digital twin')).toBeTruthy()
    expect(within(banner).queryByRole('link', { name: /ke Ringkasan/ })).toBeNull()
    expect(within(banner).getByRole('button', { name: /^Cari cepat/ })).toBeTruthy()
  })
  it('halaman biasa memakai logo; phoneHeader="title" memaksa judul', () => {
    phone()
    render(<Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Ringkasan' }]}>isi</Shell>)
    expect(within(screen.getByRole('banner')).getByRole('link', { name: 'Campus NetMap, ke Ringkasan' })).toBeTruthy()
    cleanup()
    render(<Shell crumbs={[{ label: 'Jaringan kampus', href: '/' }, { label: 'Pemantauan' }]} phoneHeader="title">isi</Shell>)
    const banner = screen.getByRole('banner')
    expect(within(banner).getByText('Pemantauan')).toBeTruthy()
    expect(within(banner).queryByRole('link', { name: /ke Ringkasan/ })).toBeNull()
  })
  it('phoneHeader="logo" pada peta penuh mengembalikan logo', () => {
    phone()
    render(<Shell crumbs={[{ label: 'Digital twin' }]} bleed phoneHeader="logo">isi</Shell>)
    expect(within(screen.getByRole('banner')).getByRole('link', { name: 'Campus NetMap, ke Ringkasan' })).toBeTruthy()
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
