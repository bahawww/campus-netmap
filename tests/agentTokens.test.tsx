/** @jest-environment @happy-dom/jest-environment */
import { stubGlobal, unstubAllGlobals } from './helpers/jestCompat'
// Akun saya → Token akses agen (mockup Profil): ringkasan + daftar selalu tampil, Buat token membuka dialog, token baru tampil sekali
// dengan tombol salin, cabut lewat menu ⋯ lalu konfirmasi kedua.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { useToastStore } from '../src/toast'

jest.mock('../src/live', () => ({ authed: (r: Response) => r }))
const { AgentTokens } = require('../src/account/AgentTokens')
const res = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } })
const row = { id: 7, name: 'claude', prefix: 'nmt_abcdef', scope: 'write', created: Date.UTC(2026, 11, 1), expires: null, last_used: null }
const buatToken = () => fireEvent.click(screen.getByRole('button', { name: 'Buat token' }))
// Menu Radix dibuka lewat papan ketik (Enter pada pemicu), lalu item dipilih
const openMenu = async (name: string) => { const t = await screen.findByRole('button', { name }); act(() => { t.focus(); fireEvent.keyDown(t, { key: 'Enter' }) }) }
const RAW = `nmt_${'A'.repeat(43)}` // bukan token asli

beforeEach(() => { useToastStore.setState({ items: [] }) })
afterEach(() => { cleanup(); unstubAllGlobals() })

describe('Token akses agen', () => {
  it('membuat token: kirim nama, masa berlaku, baca saja; token mentah tampil sekali', async () => {
    const calls: [string, RequestInit | undefined][] = []
    let listed: unknown[] = []
    stubGlobal('fetch', jest.fn(async (url: string, init?: RequestInit) => {
      calls.push([url, init])
      if (init?.method === 'POST') { listed = [row]; return res({ ok: true, id: 7, token: RAW, name: 'claude', scope: 'read' }) }
      return res(listed)
    }))
    render(<AgentTokens viewer={false} />)
    await screen.findByText('Belum ada token aktif')
    buatToken()
    fireEvent.change(screen.getByLabelText('Nama token'), { target: { value: 'claude' } })
    fireEvent.click(screen.getByLabelText(/Baca saja/))
    fireEvent.click(screen.getByRole('button', { name: 'Buat' }))
    await waitFor(() => expect(calls.some(([, i]) => i?.method === 'POST')).toBe(true))
    await waitFor(() => expect(document.body.textContent).toContain(RAW))
    const post = calls.find(([, i]) => i?.method === 'POST')!
    expect(JSON.parse(String(post[1]!.body))).toEqual({ name: 'claude', days: 90, readOnly: true })
    expect(screen.getByRole('button', { name: 'Salin' })).toBeTruthy()
    await screen.findByText('nmt_abcdef', { exact: false })
    await screen.findByText('1 token aktif')
    expect(screen.queryByRole('dialog')).toBeNull() // dialog tertutup setelah token dibuat
  })

  it('mencabut token butuh dua klik', async () => {
    const del = jest.fn()
    stubGlobal('fetch', jest.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'DELETE') { del(url); return res({ ok: true }) }
      return res(del.mock.calls.length ? [] : [row])
    }))
    render(<AgentTokens viewer={false} />)
    await openMenu('Aksi token claude')
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Cabut token' }))
    expect(del).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Yakin cabut?' }))
    await waitFor(() => expect(del).toHaveBeenCalledWith('/api/account/tokens/7'))
    await screen.findByText('Belum ada token aktif')
  })

  it('viewer: tanpa pilihan baca saja, diberi tahu token hanya membaca', async () => {
    stubGlobal('fetch', jest.fn(async () => res([])))
    render(<AgentTokens viewer />)
    buatToken()
    await screen.findByText(/token hanya bisa membaca/)
    expect(screen.queryByLabelText(/Baca saja/)).toBeNull()
  })
})
