import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useSync } from '../src/collab'
import { applyUserOp, type UserRow } from '../src/account/userOps'
import { observe, overlay, runOptimistic, usePending } from '../src/pending'

// collab.ts membuka WebSocket: cukup store status-nya
vi.mock('../src/collab', async () => {
  const { create } = await import('zustand')
  return { useSync: create<{ status: string }>(() => ({ status: 'online' })) }
})

const row = (username: string, role: UserRow['role'] = 'viewer'): UserRow => ({ id: 1, username, name: username, role, disabled: 0, created: 0, last: null })
const server = (users: UserRow[]) => ({ users })
const ok = () => new Response('{"ok":true}', { status: 200 })
const bad = (status: number, message: string) => new Response(JSON.stringify({ ok: false, message }), { status })

beforeEach(() => { useSync.setState({ status: 'online' }) })
afterEach(() => { usePending.setState({ ops: [] }) })

describe('pengguna: overlay', () => {
  it('baris baru tampil sebelum fetch selesai, tanpa sandi di patch', async () => {
    let finish: (r: Response) => void = () => {}
    const send = vi.fn(() => new Promise<Response>((r) => { finish = r }))
    runOptimistic({ kind: 'tambah', target: 'pengguna', patch: { username: 'rina', name: 'Rina', role: 'editor' }, send, landed: (s: { users: UserRow[] }) => s.users.some((u) => u.username === 'rina') })
    const shown = overlay([row('admin')], usePending.getState().ops, applyUserOp)
    expect(shown.map((u) => u.username)).toEqual(['admin', 'rina'])
    expect(JSON.stringify(usePending.getState().ops)).not.toContain('pass')
    finish(ok())
  })

  it('role baru tampil, lalu gagal kembali ke role server dengan alasan', async () => {
    const send = vi.fn(async () => bad(403, 'Hanya admin'))
    runOptimistic({ kind: 'peran', target: 'pengguna', patch: { username: 'budi', role: 'admin' }, send, landed: () => false })
    expect(overlay([row('budi')], usePending.getState().ops, applyUserOp)[0].role).toBe('admin')
    await vi.waitFor(() => expect(usePending.getState().ops[0].status).toBe('failed'))
    expect(usePending.getState().ops[0].error).toBe('Hanya admin')
    expect(overlay([row('budi')], usePending.getState().ops, applyUserOp)[0].role).toBe('viewer')
  })

  it('retry memakai Idempotency-Key yang sama', async () => {
    const keys: string[] = []
    const send = vi.fn(async (k: string) => { keys.push(k); return keys.length === 1 ? bad(500, 'putus') : ok() })
    const id = runOptimistic({ kind: 'tambah', target: 'pengguna', patch: { username: 'dewi', role: 'viewer' }, send, landed: () => false })
    await vi.waitFor(() => expect(usePending.getState().ops[0].status).toBe('failed'))
    usePending.getState().ops[0].retry()
    await vi.waitFor(() => expect(send).toHaveBeenCalledTimes(2))
    expect(keys).toEqual([id, id])
  })

  it('poll di tengah op tidak membatalkan overlay; op lepas saat server memuat perubahan', async () => {
    runOptimistic({ kind: 'tambah', target: 'pengguna', patch: { username: 'eko', role: 'editor' }, send: async () => ok(), landed: (s: { users: UserRow[] }) => s.users.some((u) => u.username === 'eko') })
    await vi.waitFor(() => expect(usePending.getState().ops[0].sent).toBe(true))
    await new Promise((r) => setTimeout(r, 0)) // respons 2xx sudah diproses (acked)
    observe(server([row('admin')])) // poll lama: belum memuat perubahan
    expect(overlay([row('admin')], usePending.getState().ops, applyUserOp).map((u) => u.username)).toEqual(['admin', 'eko'])
    observe(server([row('admin'), row('eko')])) // poll yang memuat perubahan
    expect(usePending.getState().ops).toEqual([])
  })
})
