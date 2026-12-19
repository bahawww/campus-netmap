/** @jest-environment @happy-dom/jest-environment */
// Redesign Profil (mockup img/profil): kepala identitas, kartu Keamanan/Profil/Tampilan, Keluar di baris Sesi.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'

jest.mock('../src/shell/Shell', () => ({ __esModule: true, default: ({ children }: { children: unknown }) => children }))
jest.mock('../src/live', () => ({ authed: (r: Response) => r }))
jest.mock('../src/account/AgentTokens', () => ({ AgentTokens: () => null }))
jest.mock('../src/collab', () => ({ useMe: () => ({ name: 'Budi Santoso', username: 'budi', role: 'editor' }) }))
let phone = false
jest.mock('../src/shell/phone', () => ({ ...jest.requireActual('../src/shell/phone'), usePhone: () => phone }))
const { default: Account } = require('../src/screens/Account')

afterEach(() => { cleanup(); phone = false })

describe('Profil: tata letak mockup', () => {
  it('h1 = nama tampil, username dan peran di bawahnya', () => {
    render(<Account />)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Budi Santoso')
    expect(screen.getAllByText('@budi').length).toBe(2) // kepala dan baris Username
    expect(screen.getAllByText('Editor').length).toBeGreaterThan(0)
  })

  it('tiga kelompok berjudul: Keamanan, Profil, Tampilan', () => {
    render(<Account />)
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Keamanan', 'Profil', 'Tampilan'])
  })

  it('Keluar ada di baris Sesi kartu Keamanan dan menuju /logout', () => {
    render(<Account />)
    const keamanan = screen.getByRole('region', { name: 'Keamanan' })
    expect(within(keamanan).getByRole('link', { name: 'Keluar' }).getAttribute('href')).toBe('/logout')
  })

  it('peran dan izin: jumlah izin di nilai, daftar dibuka di tempat', () => {
    render(<Account />)
    expect(screen.getByText('Editor, 3 dari 6 izin')).toBeTruthy()
    const btn = screen.getByRole('button', { name: 'Lihat izin' })
    expect(btn.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(btn)
    expect(screen.getByRole('button', { name: 'Sembunyikan' }).getAttribute('aria-expanded')).toBe('true')
    expect(screen.getAllByText('(diizinkan)')).toHaveLength(3)
    expect(screen.getAllByText('(tidak diizinkan)')).toHaveLength(3)
  })

  it('tema: Terang, Gelap, Ikuti sistem', () => {
    render(<Account />)
    const tema = screen.getByRole('radiogroup', { name: 'Tema' })
    expect(within(tema).getAllByRole('radio').map((r) => r.textContent)).toEqual(['Terang', 'Gelap', 'Ikuti sistem'])
  })

  it('Ganti membuka dialog Ganti kata sandi (Akun @username, Batal); Batal menutup dan form tetap terpasang tersembunyi', () => {
    render(<Account />)
    fireEvent.click(screen.getByRole('button', { name: 'Ganti' }))
    const dlg = screen.getByRole('dialog', { name: 'Ganti kata sandi' })
    expect(within(dlg).getByText('@budi')).toBeTruthy()
    expect(within(dlg).getByText(/termasuk perangkat ini/)).toBeTruthy()
    fireEvent.click(within(dlg).getByRole('button', { name: 'Batal' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    expect((screen.getByLabelText('Kata sandi sekarang', { selector: 'input' }) as HTMLInputElement).closest('[hidden]')).not.toBeNull()
  })

  it('catatan kaki: peran selain admin menghubungi admin', () => {
    render(<Account />)
    expect(screen.getByText('Untuk ganti peran atau hapus akun, hubungi admin.')).toBeTruthy()
    expect(screen.getByText('Diubah oleh admin di halaman Akses.')).toBeTruthy()
  })
})

describe('Profil: ponsel', () => {
  it('judul kelompok Keamanan, Profil, Tema; Keluar dari perangkat ini selebar penuh; baris Kata sandi membuka halaman dengan Kembali', () => {
    phone = true
    render(<Account />)
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['Keamanan', 'Profil', 'Tema'])
    expect(screen.getByRole('link', { name: 'Keluar dari perangkat ini' }).getAttribute('href')).toBe('/logout')
    const tema = screen.getByRole('radiogroup', { name: 'Tema' })
    expect(within(tema).getAllByRole('radio').map((r) => r.textContent)).toEqual(['Terang', 'Gelap', 'Sistem'])
    fireEvent.click(screen.getByRole('button', { name: /Kata sandi/ }))
    const page = screen.getByRole('dialog', { name: 'Ganti kata sandi' })
    expect(within(page).queryByRole('button', { name: 'Batal' })).toBeNull()
    fireEvent.click(within(page).getByRole('button', { name: 'Kembali' }))
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('peran dan izin dibuka di tempat dari baris', () => {
    phone = true
    render(<Account />)
    const row = screen.getByRole('button', { name: /Peran dan izin/ })
    expect(row.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(row)
    expect(screen.getAllByText('(diizinkan)')).toHaveLength(3)
  })
})
