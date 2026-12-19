/** @jest-environment @happy-dom/jest-environment */
import { stubGlobal, unstubAllGlobals } from './helpers/jestCompat'
// Validasi sisi klien yang hilang saat pindah ke TextInput: salah isi = error di field, fokus ke field pertama, tanpa request.
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { useToastStore } from '../src/toast'
import { pwErrors, userErrors } from '../src/account/validate'

jest.mock('../src/shell/Shell', () => ({ __esModule: true, default: ({ children }: { children: unknown }) => children }))
jest.mock('../src/live', () => ({ authed: (r: Response) => r }))
// Token akses agen memuat daftarnya sendiri saat tampil (diuji di agentTokens.test.tsx); di sini hanya request ganti sandi yang dihitung
jest.mock('../src/account/AgentTokens', () => ({ AgentTokens: () => null }))
jest.mock('../src/collab', () => ({ ...jest.requireActual<typeof import('../src/collab')>('../src/collab'), useMe: () => ({ name: 'Budi', username: 'budi', role: 'admin' }) }))
const { default: Account } = require('../src/screens/Account')
const { AddUser } = require('../src/screens/Access')
const openPw = () => fireEvent.click(screen.getByRole('button', { name: 'Ganti' }))
const fill = (label: string, value: string) => { fireEvent.change(screen.getByLabelText(label), { target: { value } }) }

beforeEach(() => { useToastStore.setState({ items: [] }) })
afterEach(() => { cleanup(); unstubAllGlobals() })

describe('aturan isian akun (pure)', () => {
  it('username 2–32 dari huruf, angka, titik, garis bawah, minus', () => {
    expect(userErrors({ name: 'Rina', username: 'r', pass: '12345678' }).username).toBeTruthy()
    expect(userErrors({ name: 'Rina', username: 'rina.p_1-x', pass: '12345678' }).username).toBeUndefined()
    expect(userErrors({ name: 'Rina', username: 'rina p', pass: '12345678' }).username).toBeTruthy()
    expect(userErrors({ name: 'Rina', username: 'a'.repeat(33), pass: '12345678' }).username).toBeTruthy()
  })
  it('nama maks 60 dan sandi awal minimal 8', () => {
    expect(userErrors({ name: 'x'.repeat(61), username: 'rina', pass: '12345678' }).name).toBeTruthy()
    expect(userErrors({ name: 'Rina', username: 'rina', pass: 'pendek' }).pass).toBeTruthy()
  })
  it('ulangan harus sama dan sandi baru minimal 8', () => {
    expect(pwErrors({ old: 'lama', pass: 'baru-sekali', confirm: 'beda-sekali' }).confirm).toBeTruthy()
    expect(pwErrors({ old: 'lama', pass: 'baru', confirm: 'baru' }).pass).toBeTruthy()
    expect(pwErrors({ old: 'lama', pass: 'baru-sekali', confirm: 'baru-sekali' })).toEqual({})
  })
})

describe('Akun: validasi ganti sandi sebelum optimistic', () => {
  it('sandi lama kosong: error di field, fokus ke sandi lama, tanpa request dan tanpa toast', () => {
    const fetchMock = jest.fn()
    stubGlobal('fetch', fetchMock)
    render(<Account />)
    openPw()
    fill('Kata sandi baru', 'baru-sekali')
    fill('Ulangi kata sandi baru', 'baru-sekali')
    fireEvent.submit(screen.getByRole('button', { name: 'Ganti kata sandi' }).closest('form')!)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(useToastStore.getState().items).toHaveLength(0)
    const old = screen.getByLabelText('Kata sandi sekarang') as HTMLInputElement
    expect(old.getAttribute('aria-invalid')).toBe('true')
    expect(document.getElementById(old.getAttribute('aria-describedby') ?? '')?.textContent).toBe('Kata sandi sekarang wajib diisi.')
    expect(document.activeElement).toBe(old)
  })

  it('sandi baru terlalu pendek: error minimal 8 di field baru, tanpa request', () => {
    const fetchMock = jest.fn()
    stubGlobal('fetch', fetchMock)
    render(<Account />)
    openPw()
    fill('Kata sandi sekarang', 'lama-sekali')
    fill('Kata sandi baru', 'pendek')
    fill('Ulangi kata sandi baru', 'pendek')
    fireEvent.submit(screen.getByRole('button', { name: 'Ganti kata sandi' }).closest('form')!)
    expect(fetchMock).not.toHaveBeenCalled()
    const baru = screen.getByLabelText('Kata sandi baru') as HTMLInputElement
    expect(document.getElementById(baru.getAttribute('aria-describedby') ?? '')?.textContent).toBe('Minimal 8 karakter.')
    expect(document.activeElement).toBe(baru)
  })
})

describe('Access: validasi tambah pengguna sebelum optimistic', () => {
  it('kosong: error nama, username, dan sandi tampil; fokus ke nama; tanpa request', () => {
    const fetchMock = jest.fn()
    stubGlobal('fetch', fetchMock)
    render(<AddUser onDone={jest.fn()} onCancel={jest.fn()} refresh={jest.fn()} />)
    // Sandi sementara terisi acak saat form dibuka; dikosongkan supaya error wajib-isi teruji
    expect((screen.getByLabelText('Kata sandi sementara') as HTMLInputElement).value.length).toBeGreaterThanOrEqual(8)
    fill('Kata sandi sementara', '')
    fireEvent.submit(screen.getByRole('button', { name: 'Tambah pengguna' }).closest('form')!)
    expect(fetchMock).not.toHaveBeenCalled()
    expect(screen.getByText('Nama tampil wajib diisi.')).toBeTruthy()
    expect(screen.getByText('Kata sandi wajib diisi.')).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByLabelText('Nama tampil'))
  })

  it('username tidak valid: error di field username dan fokus ke sana, tanpa request', () => {
    const fetchMock = jest.fn()
    stubGlobal('fetch', fetchMock)
    render(<AddUser onDone={jest.fn()} onCancel={jest.fn()} refresh={jest.fn()} />)
    fill('Nama tampil', 'Rina Prasetyo')
    fill('Username', 'r')
    fill('Kata sandi sementara', 'sandi-awal-ok')
    fireEvent.submit(screen.getByRole('button', { name: 'Tambah pengguna' }).closest('form')!)
    expect(fetchMock).not.toHaveBeenCalled()
    const u = screen.getByLabelText('Username') as HTMLInputElement
    expect(u.getAttribute('aria-invalid')).toBe('true')
    expect(document.activeElement).toBe(u)
  })
})
