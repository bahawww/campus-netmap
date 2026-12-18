/** @jest-environment @happy-dom/jest-environment */
// Redesign Profil (mockup img/profil): kepala identitas, kartu Keamanan/Profil/Tampilan, Keluar di baris Sesi.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'

jest.mock('../src/shell/Shell', () => ({ __esModule: true, default: ({ children }: { children: unknown }) => children }))
jest.mock('../src/live', () => ({ authed: (r: Response) => r }))
jest.mock('../src/account/AgentTokens', () => ({ AgentTokens: () => null }))
jest.mock('../src/collab', () => ({ useMe: () => ({ name: 'Budi Santoso', username: 'budi', role: 'editor' }) }))
const { default: Account } = require('../src/screens/Account')

afterEach(cleanup)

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
})
