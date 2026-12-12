// @vitest-environment happy-dom
// Akun saya → Token akses agen: daftar dimuat, token baru tampil sekali dengan tombol salin, cabut butuh klik kedua.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useToastStore } from '../src/toast'

vi.mock('../src/live', () => ({ authed: (r: Response) => r }))
const { AgentTokens } = await import('../src/account/AgentTokens')

const res = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json' } })
const row = { id: 7, name: 'claude', prefix: 'nmt_abcdef', scope: 'write', created: Date.UTC(2026, 11, 1), expires: null, last_used: null }
const kelola = () => fireEvent.click(screen.getByRole('button', { name: 'Kelola' }))
const RAW = `nmt_${'A'.repeat(43)}` // bukan token asli

beforeEach(() => { useToastStore.setState({ items: [] }) })
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('Token akses agen', () => {
  it('membuat token: kirim nama, masa berlaku, baca saja; token mentah tampil sekali', async () => {
    const calls: [string, RequestInit | undefined][] = []
    let listed: unknown[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      calls.push([url, init])
      if (init?.method === 'POST') { listed = [row]; return res({ ok: true, id: 7, token: RAW, name: 'claude', scope: 'read' }) }
      return res(listed)
    }))
    render(<AgentTokens viewer={false} />)
    kelola()
    await screen.findByText('Belum ada token aktif.')
    fireEvent.change(screen.getByLabelText('Nama token'), { target: { value: 'claude' } })
    fireEvent.click(screen.getByLabelText(/Baca saja/))
    fireEvent.click(screen.getByRole('button', { name: 'Buat token' }))
    await waitFor(() => expect(calls.some(([, i]) => i?.method === 'POST')).toBe(true))
    await waitFor(() => expect(document.body.textContent).toContain(RAW))
    const post = calls.find(([, i]) => i?.method === 'POST')!
    expect(JSON.parse(String(post[1]!.body))).toEqual({ name: 'claude', days: 90, readOnly: true })
    expect(screen.getByRole('button', { name: 'Salin' })).toBeTruthy()
    await screen.findByText('nmt_abcdef', { exact: false })
  })

  it('mencabut token butuh dua klik', async () => {
    const del = vi.fn()
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'DELETE') { del(url); return res({ ok: true }) }
      return res(del.mock.calls.length ? [] : [row])
    }))
    render(<AgentTokens viewer={false} />)
    kelola()
    fireEvent.click(await screen.findByRole('button', { name: 'Cabut' }))
    expect(del).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Yakin cabut?' }))
    await waitFor(() => expect(del).toHaveBeenCalledWith('/api/account/tokens/7'))
    await screen.findByText('Belum ada token aktif.')
  })

  it('viewer: tanpa pilihan baca saja, diberi tahu token hanya membaca', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => res([])))
    render(<AgentTokens viewer />)
    kelola()
    await screen.findByText(/token hanya bisa membaca/)
    expect(screen.queryByLabelText(/Baca saja/)).toBeNull()
  })
})
