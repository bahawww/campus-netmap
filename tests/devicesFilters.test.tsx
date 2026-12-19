/** @jest-environment @happy-dom/jest-environment */
import { stubGlobal } from './helpers/jestCompat'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
stubGlobal('location', Object.assign(window.location, { protocol: 'http:', host: '127.0.0.1:1' }))
const { default: Devices } = require('../src/screens/Devices')
const { useDataStore } = require('../src/dataStore')
const { useRoute, navigate } = require('../src/router')
const { provider } = require('../src/collab')
const building = (id: string, name: string) => ({ id, name, floors: [{ level: 1, name: 'Lantai 1' }] })
const dev = (id: string, type: string, b: string, status: 'up' | 'down') => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [0, 0] }, properties: { id, name: id, type, building: b, level: 1, ip: '10.0.0.1', status, sim: true } })

beforeEach(() => {
  navigate('/perangkat', { replace: true })
  useDataStore.setState({
    data: {
      buildings: [building('a', 'Gedung A'), building('b', 'Gedung B'), building('c', 'Gedung C')],
      devices: { type: 'FeatureCollection', features: [dev('ap-1', 'ap', 'a', 'down'), dev('ap-2', 'ap', 'b', 'up'), dev('sw-1', 'switch', 'a', 'up'), dev('sw-2', 'switch', 'c', 'up')] },
      links: [],
    } as never,
  })
})
afterEach(cleanup)
// Provider Yjs (port mati 127.0.0.1:1) terus menyambung ulang; tanpa disconnect, teardown happy-dom di Jest menunggu selamanya
afterAll(() => { provider.disconnect() })

const listed = () => within(screen.getByRole('listbox', { name: 'Daftar perangkat' })).getAllByRole('option').map((o) => o.textContent!.match(/(ap|sw)-\d/)![0])
const query = () => new URLSearchParams(useRoute.getState().search)

describe('Dropdown R: filter perangkat', () => {
  it('URL multi-nilai menyaring; segmen status menghitung dari saringan lain', () => {
    navigate('/perangkat?gedung=a,b&jenis=ap', { replace: true })
    render(<Devices />)
    expect(listed()).toEqual(['ap-1', 'ap-2'])
    const seg = screen.getByRole('radiogroup', { name: 'Saring status' })
    // Chip status membawa angkanya sendiri, Semua juga (desain ulang: "Semua 64")
    expect(within(seg).getByRole('radio', { name: /^Semua\s*\d+$/ })).toBeTruthy()
    expect(within(seg).getByRole('radio', { name: /Mati\s*1/ })).toBeTruthy()
  })

  it('popover gedung: centang menambah, "Hanya ini" mengganti, pilihan kosong nonaktif', async () => {
    navigate('/perangkat?jenis=ap', { replace: true })
    render(<Devices />)
    act(() => { fireEvent.click(screen.getByRole('button', { name: /^Gedung/ })) })
    const a = await screen.findByRole('checkbox', { name: /Gedung A/ })
    act(() => { fireEvent.click(a) })
    expect(query().get('gedung')).toBe('a')
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Hanya Gedung B' })) })
    expect(query().get('gedung')).toBe('b')
    expect(listed()).toEqual(['ap-2'])
    // Gedung C tidak punya AP: tidak bisa dipilih
    expect(screen.getByRole('checkbox', { name: /Gedung C/ }).matches(':disabled, [aria-disabled="true"]')).toBe(true)
  })

  it('chip aktif bisa dihapus', () => {
    navigate('/perangkat?gedung=a', { replace: true })
    render(<Devices />)
    act(() => { fireEvent.click(screen.getByRole('button', { name: 'Hapus saringan Gedung' })) })
    expect(query().get('gedung')).toBeNull()
    expect(listed()).toHaveLength(4)
  })

  it('ponsel: satu tombol Filter membuka panel filter di halaman (bukan lembar modal)', async () => {
    const real = window.matchMedia
    window.matchMedia = ((q: string) => ({ ...real(q), matches: q.includes('max-width: 1023.98px'), addEventListener: () => {}, removeEventListener: () => {} })) as never
    try {
      render(<Devices />)
      const toggle = screen.getByRole('button', { name: /^Filter/ })
      expect(toggle.getAttribute('aria-expanded')).toBe('false')
      act(() => { fireEvent.click(toggle) })
      expect(toggle.getAttribute('aria-expanded')).toBe('true')
      expect(screen.getByRole('region', { name: 'Filter perangkat' })).toBeTruthy()
      expect(screen.queryByRole('dialog')).toBeNull()
      act(() => { fireEvent.click(screen.getByRole('button', { name: 'Selesai' })) })
      expect(screen.queryByRole('region', { name: 'Filter perangkat' })).toBeNull()
    } finally { window.matchMedia = real }
  })
})

describe('Perangkat redesign putaran 2: bilah alat dan tabel', () => {
  it('kolom cari memuat "Cari hostname", tiap baris punya menu aksi, kepala Latensi bisa diurutkan', () => {
    render(<Devices />)
    expect(screen.getByPlaceholderText(/Cari hostname/)).toBeTruthy()
    expect(screen.getAllByRole('button', { name: /^Aksi untuk / })).toHaveLength(4)
    // Bawaan mockup: Latensi 24 jam turun (tanpa parameter di URL)
    expect(screen.getByRole('button', { name: 'Urutkan menurut Latensi 24 jam, turun' })).toBeTruthy()
    act(() => { fireEvent.click(screen.getByRole('button', { name: /^Urutkan menurut Nama/ })) })
    expect(query().get('urut')).toBe('name')
    expect(query().get('arah')).toBe('asc')
    act(() => { fireEvent.click(screen.getByRole('button', { name: /^Urutkan menurut Latensi/ })) })
    expect(query().get('urut')).toBeNull()
    expect(query().get('arah')).toBeNull()
  })

  it('"/" memfokuskan kolom cari', () => {
    render(<Devices />)
    act(() => { fireEvent.keyDown(window, { key: '/' }) })
    expect(document.activeElement).toBe(screen.getByPlaceholderText(/Cari hostname/))
  })

  it('Atur kolom menyembunyikan kolom Model', async () => {
    render(<Devices />)
    const head = screen.getByRole('group', { name: 'Kepala tabel' })
    expect(within(head).getByText('Model')).toBeTruthy()
    act(() => { fireEvent.click(screen.getByRole('button', { name: /^Atur kolom/ })) })
    act(() => { fireEvent.click(screen.getByRole('checkbox', { name: 'Model' })) })
    expect(within(screen.getByRole('group', { name: 'Kepala tabel' })).queryByText('Model')).toBeNull()
    localStorage.clear()
  })
})

