/** @jest-environment @happy-dom/jest-environment */
import { stubGlobal, unstubAllGlobals } from './helpers/jestCompat'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useToastStore } from '../src/toast'

jest.mock('../src/shell/Shell', () => ({ __esModule: true, default: ({ children }: { children: unknown }) => children }))
jest.mock('../src/live', () => ({ authed: (r: Response) => r }))
// Token akses agen memuat daftarnya sendiri (diuji di agentTokens.test.tsx); di sini hanya request ganti sandi yang dihitung
jest.mock('../src/account/AgentTokens', () => ({ AgentTokens: () => null }))
jest.mock('../src/collab', () => ({ useMe: () => ({ name: 'Budi', username: 'budi', role: 'editor' }) }))
const { default: Account } = require('../src/screens/Account')
// TextInput src/ui terkontrol: ubah lewat event change seperti pengguna sungguhan
const openPw = () => fireEvent.click(screen.getByRole('button', { name: 'Ganti' }))
const fill = (label: string, value: string) => { fireEvent.change(screen.getByLabelText(label), { target: { value } }) }
const submit = () => fireEvent.submit(screen.getByRole('button', { name: 'Ganti kata sandi' }).closest('form')!)

beforeEach(() => { useToastStore.setState({ items: [] }) })
afterEach(() => { cleanup(); unstubAllGlobals() })

describe('Akun: ganti kata sandi optimistic', () => {
  it('menunggu balasan server: Ganti nonaktif, toast sukses baru tampil setelah 200', async () => {
    let resolveReq: (r: Response) => void = () => {}
    stubGlobal('fetch', jest.fn(() => new Promise<Response>((res) => { resolveReq = res })))
    const { container } = render(<Account />)
    openPw()
    fill('Kata sandi sekarang', 'lama-sekali')
    fill('Kata sandi baru', 'baru-sekali')
    fill('Ulangi kata sandi baru', 'baru-sekali')
    submit()
    const ganti = container.querySelector('[data-pending="pending"] button') as HTMLButtonElement
    expect(ganti).not.toBeNull()
    expect(ganti.disabled).toBe(true)
    expect(ganti.getAttribute('aria-busy')).toBe('true')
    expect(useToastStore.getState().items).toEqual([])
    await act(async () => {
      resolveReq(new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } }))
    })
    await waitFor(() => expect(useToastStore.getState().items.map((t) => t.message)).toEqual(['Kata sandi diganti']))
    const old = screen.getByLabelText('Kata sandi sekarang', { selector: 'input' }) as HTMLInputElement
    expect(old.closest('[hidden]')).not.toBeNull()
    expect(old.value).toBe('')
  })

  it('gagal (sandi lama salah): form terbuka lagi, isian tetap, error di field lama, fokus ke sandi lama', async () => {
    stubGlobal('fetch', jest.fn(async () => new Response(JSON.stringify({ ok: false, message: 'Kata sandi sekarang salah' }), { status: 400, headers: { 'content-type': 'application/json' } })))
    render(<Account />)
    openPw()
    fill('Kata sandi sekarang', 'salah-banget')
    fill('Kata sandi baru', 'baru-sekali')
    fill('Ulangi kata sandi baru', 'baru-sekali')
    submit()
    await waitFor(() => expect(screen.getByText('Kata sandi sekarang salah')).toBeTruthy())
    const old = screen.getByLabelText('Kata sandi sekarang') as HTMLInputElement
    expect(document.getElementById(old.getAttribute('aria-describedby') ?? '')?.textContent).toBe('Kata sandi sekarang salah')
    expect(old.value).toBe('salah-banget')
    expect((screen.getByLabelText('Kata sandi baru') as HTMLInputElement).value).toBe('baru-sekali')
    expect(old.getAttribute('aria-invalid')).toBe('true')
    await act(async () => {})
    expect(document.activeElement).toBe(old)
  })

  it('menunggu server: baris diberi garis putus; gagal: toast Coba lagi mengirim ulang isian yang sama', async () => {
    let n = 0
    let release = () => {}
    const fetchMock = jest.fn(() => { n++; return n === 1 ? new Promise<Response>((res) => { release = () => res(new Response(JSON.stringify({ ok: false, message: 'Server sibuk' }), { status: 500, headers: { 'content-type': 'application/json' } })) }) : new Promise<Response>(() => {}) })
    stubGlobal('fetch', fetchMock)
    const { container } = render(<Account />)
    openPw()
    fill('Kata sandi sekarang', 'lama-sekali')
    fill('Kata sandi baru', 'baru-sekali')
    fill('Ulangi kata sandi baru', 'baru-sekali')
    submit()
    expect(container.querySelector('[data-pending="pending"]')).toBeTruthy()
    await act(async () => { release() })
    await waitFor(() => expect(useToastStore.getState().items.some((t) => t.message === 'Server sibuk' && t.action?.label === 'Coba lagi')).toBe(true))
    expect(container.querySelector('[data-pending="pending"]')).toBeNull()
    act(() => { useToastStore.getState().items.find((t) => t.action)!.action!.onClick() })
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect((fetchMock.mock.calls[1] as unknown as [string, RequestInit])[1].body).toBe((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body)
    expect(container.querySelector('[data-pending="pending"]')).toBeTruthy()
  })

  it('ulangan tidak sama: tidak ada request, form tetap terbuka', () => {
    const fetchMock = jest.fn()
    stubGlobal('fetch', fetchMock)
    render(<Account />)
    openPw()
    fill('Kata sandi baru', 'baru-sekali')
    fill('Ulangi kata sandi baru', 'beda-sekali')
    submit()
    expect(fetchMock).not.toHaveBeenCalled()
    expect(screen.getByLabelText('Kata sandi sekarang')).toBeTruthy()
  })
})
