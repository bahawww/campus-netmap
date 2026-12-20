import { stubGlobal, unstubAllGlobals, waitFor } from './helpers/jestCompat'
import { toast } from '../src/toast'
import { alarmAction, refreshAlarms, useAlarms, isOpen, type Alarm } from '../src/alarms'
import { usePending } from '../src/pending'

// Tanpa WebSocket dan store data asli: cukup status yang dibaca alarms.ts
jest.mock('../src/collab', () => {
  const { create } = jest.requireActual<typeof import('zustand')>('zustand')
  return {
    useSync: create<{ status: string }>(() => ({ status: 'online' })),
    useMe: create<{ name: string; role: string }>(() => ({ name: 'bahar', role: 'editor' })),
  }
})
jest.mock('../src/live', () => ({ __esModule: true, authed: (r: Response) => r }))
jest.mock('../src/toast', () => ({ toast: { success: jest.fn(), error: jest.fn() } }))

const alarm = (over: Partial<Alarm> = {}): Alarm => ({ id: 1, device: 'sw1', name: 'Switch 1', kind: 'down', opened: 1000, state: 'open', ack_by: null, ack_at: null, resolved_at: null, parent: null, ...over })
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status })

// Server palsu: state bisa diubah tes, request bisa ditunda atau digagalkan
let server = { alarms: [alarm()] }
let mutate: (url: string, init: RequestInit) => Promise<Response> | Response
const calls: { url: string; key: string | null }[] = []

beforeEach(() => {
  server = { alarms: [alarm()] }
  mutate = () => json({})
  calls.length = 0
  stubGlobal('fetch', jest.fn(async (url: string, init: RequestInit = {}) => {
    calls.push({ url, key: new Headers(init.headers).get('Idempotency-Key') })
    if (init.method === 'POST' || init.method === 'DELETE') return mutate(url, init)
    return json(server.alarms)
  }))
  jest.mocked(toast.error).mockClear()
})
let release: () => void = () => {}
afterEach(() => {
  release() // request yang ditunda harus selesai, kalau tidak antrean pending.ts macet untuk tes berikutnya
  unstubAllGlobals()
  usePending.setState({ ops: [] })
  useAlarms.setState({ active: [] })
})

describe('alarm: ack optimistic', () => {
  it('baris berstatus ack dan ack_by saya sebelum request selesai', async () => {
    await refreshAlarms()
    mutate = () => new Promise((r) => { release = () => r(json({})) }) // request tertunda
    alarmAction(1, 'ack')
    const a = useAlarms.getState().active[0]
    expect(a).toMatchObject({ state: 'ack', ack_by: 'bahar' })
    expect(isOpen(a)).toBe(false) // badge ikut turun
  })

  it('gagal: kembali open, toast dengan Coba lagi, retry memakai Idempotency-Key yang sama', async () => {
    await refreshAlarms()
    mutate = () => json({ error: 'Hanya editor' }, 403)
    const opId = alarmAction(1, 'ack')
    await waitFor(() => expect(usePending.getState().ops[0].status).toBe('failed'))
    expect(useAlarms.getState().active[0].state).toBe('open')
    expect(jest.mocked(toast.error)).toHaveBeenCalledWith(expect.stringContaining('Hanya editor'), expect.objectContaining({ action: expect.objectContaining({ label: 'Coba lagi' }) }))

    mutate = () => json({})
    const action = jest.mocked(toast.error).mock.calls[0][1]!.action!
    action.onClick()
    await waitFor(() => expect(calls.filter((c) => c.url === '/api/alarms/1/ack')).toHaveLength(2))
    const keys = calls.filter((c) => c.url === '/api/alarms/1/ack').map((c) => c.key)
    expect(keys[0]).toBe(keys[1])
    expect(keys[0]).toBe(opId)
  })

  it('409 sudah ack dihitung sukses', async () => {
    await refreshAlarms()
    mutate = () => json({ error: 'alarm sudah ack' }, 409)
    server.alarms = [alarm({ state: 'ack', ack_by: 'orang lain' })] // server memang sudah ack
    alarmAction(1, 'ack')
    await waitFor(async () => { await refreshAlarms(); expect(usePending.getState().ops).toEqual([]) })
    expect(jest.mocked(toast.error)).not.toHaveBeenCalled()
  })

  it('poll yang masih berisi open tidak membatalkan overlay ack', async () => {
    await refreshAlarms()
    mutate = () => json({})
    alarmAction(1, 'ack')
    await waitFor(() => expect(usePending.getState().ops[0].status).toBe('pending'))
    await refreshAlarms() // server belum memuat ack
    expect(useAlarms.getState().active[0].state).toBe('ack')
  })
})
