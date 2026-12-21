/** @jest-environment @happy-dom/jest-environment */
import { waitFor } from './helpers/jestCompat'
import { useSync } from '../src/collab'
import { observe, overlay, pendingCount, runOptimistic, usePending, type PendingOp } from '../src/pending'

// collab.ts membuka WebSocket dan memakai location: cukup store status-nya
jest.mock('../src/collab', () => {
  const { create } = jest.requireActual<typeof import('zustand')>('zustand')
  return { __esModule: true, useSync: create<{ status: string }>(() => ({ status: 'online' })) }
})

type Item = { id: string }
const add = (list: Item[], op: PendingOp) => [...list, { id: (op.patch as Item).id }]
const ok = () => new Response('{}', { status: 200 })
const bad = (status: number, message: string) => new Response(JSON.stringify({ message }), { status })
const server = (ids: string[]) => ({ items: ids.map((id) => ({ id })) })

beforeEach(() => { useSync.setState({ status: 'online' }) })
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); usePending.setState({ ops: [] }) })

describe('pending: overlay', () => {
  it('poll yang datang di tengah op tidak membatalkan overlay', async () => {
    const id = 'x1'
    runOptimistic({ kind: 'buat', target: 'm', patch: { id }, send: async () => ok(), landed: (s: { items: Item[] }) => s.items.some((i) => i.id === id) })
    await waitFor(() => expect(usePending.getState().ops[0].sent).toBe(true))
    await new Promise((r) => setTimeout(r, 0)) // respons 2xx sudah diproses (acked)
    observe(server([])) // poll lama: belum memuat perubahan
    expect(overlay([], usePending.getState().ops, add)).toEqual([{ id }])
    observe(server([id])) // poll yang memuat perubahan: overlay dilepas
    expect(usePending.getState().ops).toEqual([])
  })

  it('respons gagal menyimpan error dan melepas patch dari overlay', async () => {
    runOptimistic({ kind: 'buat', target: 'm', patch: { id: 'x2' }, send: async () => bad(403, 'Hanya admin'), landed: () => true })
    await waitFor(() => expect(usePending.getState().ops[0].status).toBe('failed'))
    expect(usePending.getState().ops[0].error).toBe('Hanya admin')
    expect(overlay([], usePending.getState().ops, add)).toEqual([])
    expect(pendingCount()).toBe(0)
  })

  it('retry memakai Idempotency-Key yang sama', async () => {
    const keys: string[] = []
    const send = jest.fn(async (k: string) => { keys.push(k); return keys.length === 1 ? bad(500, 'putus') : ok() })
    const id = runOptimistic({ kind: 'buat', target: 'm', patch: { id: 'x3' }, send, landed: () => false })
    await waitFor(() => expect(usePending.getState().ops[0].status).toBe('failed'))
    usePending.getState().ops[0].retry()
    await waitFor(() => expect(send).toHaveBeenCalledTimes(2))
    expect(keys).toEqual([id, id])
  })

  it('op macet hilang setelah 60 detik', async () => {
    jest.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    runOptimistic({ kind: 'hapus', target: 'm', patch: { id: 'x4' }, send: async () => ok(), landed: () => false })
    await jest.advanceTimersByTimeAsync(59_999)
    expect(pendingCount()).toBe(1)
    await jest.advanceTimersByTimeAsync(1)
    expect(usePending.getState().ops).toEqual([])
  })

  it('antrean offline terkirim berurutan setelah tersambung lagi', async () => {
    let net = false
    jest.spyOn(navigator, 'onLine', 'get').mockImplementation(() => net)
    useSync.setState({ status: 'offline' })
    const sent: string[] = []
    const send = (name: string) => async () => { sent.push(name); return ok() }
    runOptimistic({ kind: 'a', target: 'm', patch: {}, send: send('a'), landed: () => false })
    runOptimistic({ kind: 'b', target: 'm', patch: {}, send: send('b'), landed: () => false })
    expect(sent).toEqual([])
    expect(pendingCount()).toBe(2)
    net = true
    window.dispatchEvent(new Event('online'))
    await waitFor(() => expect(sent).toEqual(['a', 'b']))
  })

  it('koneksi putus di tengah request: op kembali ke antrean, terkirim ulang dengan key sama saat online', async () => {
    const keys: string[] = []
    let net = true
    jest.spyOn(navigator, 'onLine', 'get').mockImplementation(() => net)
    runOptimistic({ kind: 'ack', target: 'm', patch: {}, send: async (k) => { keys.push(k); if (keys.length === 1) { net = false; throw new TypeError('Failed to fetch') } return ok() }, landed: () => false })
    await waitFor(() => expect(keys.length).toBe(1))
    await new Promise((r) => setTimeout(r, 0)) // penolakan jaringan sudah diproses
    expect(usePending.getState().ops[0]).toMatchObject({ status: 'pending', sent: false })
    net = true
    window.dispatchEvent(new Event('online'))
    await waitFor(() => expect(keys.length).toBe(2))
    expect(keys[0]).toBe(keys[1])
    expect(usePending.getState().ops[0].status).toBe('pending')
  })
})

describe('pending: request macet', () => {
  it('fetch yang tak pernah selesai tidak menahan op berikutnya', async () => {
    jest.useFakeTimers()
    const { runOptimistic, usePending } = await import('../src/pending')
    const hang = jest.fn(() => new Promise<Response>(() => {}))
    const ok = jest.fn(async () => new Response('{}', { status: 200 }))
    runOptimistic({ kind: 'x', target: 'a', patch: 1, send: hang, landed: () => false })
    runOptimistic({ kind: 'x', target: 'b', patch: 2, send: ok, landed: () => false })
    await jest.advanceTimersByTimeAsync(61_000)
    expect(ok).toHaveBeenCalledTimes(1)
    expect(usePending.getState().ops.find((o) => o.target === 'a')).toBeUndefined()
    jest.useRealTimers()
  })
})
