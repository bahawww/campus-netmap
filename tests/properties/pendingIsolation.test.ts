/** @jest-environment @happy-dom/jest-environment */
import { waitFor } from '../helpers/jestCompat'
import { useSync } from '../../src/collab'
import { applyUserOp, type UserRow } from '../../src/account/userOps'
import { alarmAction, useAlarms, type Alarm } from '../../src/alarms'
import { observe, overlay, runOptimistic, usePending, type PendingOp } from '../../src/pending'

jest.mock('../../src/collab', () => {
  const { create } = jest.requireActual<typeof import('zustand')>('zustand')
  return {
    __esModule: true,
    useSync: create<{ status: string }>(() => ({ status: 'online' })),
    useMe: create<{ name: string; role: string }>(() => ({ name: 'bahar', role: 'editor' })),
  }
})
jest.mock('../../src/live', () => ({ __esModule: true, authed: (r: Response) => r }))
jest.mock('../../src/toast', () => ({ toast: { success: jest.fn(), error: jest.fn() } }))

const ok = () => new Response('{}', { status: 200 })
const userRow = (username: string, role: UserRow['role'] = 'viewer'): UserRow => ({
  id: 1,
  username,
  name: username,
  role,
  disabled: 0,
  created: 0,
  last: null,
})

const origFetch = globalThis.fetch

beforeEach(() => {
  useSync.setState({ status: 'online' })
  usePending.setState({ ops: [] })
  useAlarms.setState({ active: [] })
})

afterEach(() => {
  jest.restoreAllMocks()
  globalThis.fetch = origFetch
  usePending.setState({ ops: [] })
  useAlarms.setState({ active: [] })
})

describe('pending domain isolation', () => {
  it('observe(null, doc) dan observe([], versions) tidak memanggil atau menjatuhkan op alarms dan users', async () => {
    const alarmLanded = jest.fn((s: { active: Alarm[] }) => s.active.every((a) => a.state !== 'open'))
    const userLanded = jest.fn((s: { users: UserRow[] }) => s.users.some((u) => u.username === 'rina'))
    const docLanded = jest.fn(() => true)

    runOptimistic({ domain: 'alarms', kind: 'alarm.ack', target: 'alarm:1', patch: { id: 1, by: 'bahar' }, send: async () => ok(), landed: alarmLanded })
    runOptimistic({ domain: 'users', kind: 'tambah', target: 'pengguna', patch: { username: 'rina', role: 'editor' }, send: async () => ok(), landed: userLanded })
    runOptimistic({ domain: 'doc', kind: 'doc.edit', target: 'doc:1', patch: {}, send: async () => ok(), landed: docLanded })

    await waitFor(() => expect(usePending.getState().ops.every((o) => o.sent)).toBe(true))
    await new Promise((r) => setTimeout(r, 0))

    expect(() => observe(null, 'doc')).not.toThrow()
    expect(docLanded).toHaveBeenCalledTimes(1)
    expect(alarmLanded).not.toHaveBeenCalled()
    expect(userLanded).not.toHaveBeenCalled()

    expect(() => observe([], 'versions')).not.toThrow()
    expect(alarmLanded).not.toHaveBeenCalled()
    expect(userLanded).not.toHaveBeenCalled()
    expect(usePending.getState().ops).toHaveLength(2)

    observe({ active: [] }, 'alarms')
    expect(alarmLanded).toHaveBeenCalledTimes(1)
    expect(userLanded).not.toHaveBeenCalled()
    expect(usePending.getState().ops.map((o) => o.domain)).toEqual(['users'])
  })

  it('alarmAction tahan terhadap state non-array dan lintas domain doc/versions', async () => {
    globalThis.fetch = jest.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') return new Response('{}', { status: 200 })
      if (url.startsWith('/api/alarms')) {
        return new Response(JSON.stringify([{ id: 7, device: 'sw1', name: 'SW1', kind: 'down', opened: 1, state: 'open', ack_by: null, ack_at: null, resolved_at: null, parent: null }]), { status: 200 })
      }
      return ok()
    }) as typeof fetch

    const opId = alarmAction(7, 'ack')
    await waitFor(() => expect(usePending.getState().ops[0]?.sent).toBe(true))
    await new Promise((r) => setTimeout(r, 0))

    expect(() => observe(null, 'doc')).not.toThrow()
    expect(() => observe([], 'versions')).not.toThrow()
    expect(() => observe({ active: null }, 'alarms')).not.toThrow()
    expect(usePending.getState().ops.some((o) => o.id === opId)).toBe(true)

    observe({ active: [] }, 'alarms')
    expect(usePending.getState().ops).toEqual([])
  })

  it('callback landed yang melempar error tidak memblokir op lain di domain yang sama', async () => {
    runOptimistic({
      domain: 'alarms',
      kind: 'alarm.ack',
      target: 'alarm:bad',
      patch: {},
      send: async () => ok(),
      landed: () => { throw new Error('rusak') },
    })
    runOptimistic({
      domain: 'alarms',
      kind: 'alarm.ack',
      target: 'alarm:good',
      patch: {},
      send: async () => ok(),
      landed: () => true,
    })

    await waitFor(() => expect(usePending.getState().ops.every((o) => o.sent)).toBe(true))
    await new Promise((r) => setTimeout(r, 0))

    expect(() => observe({ active: [] }, 'alarms')).not.toThrow()
    expect(usePending.getState().ops.map((o) => o.target)).toEqual(['alarm:bad'])
  })

  it('applyUserOp mengabaikan alarm.ack, versi.simpan, versi.pulihkan, dan kind lain', () => {
    const base = [userRow('admin', 'admin')]
    const mkOp = (kind: string, patch: unknown): PendingOp => ({
      id: `op-${kind}`,
      kind,
      target: 't',
      patch,
      status: 'pending',
      at: 100,
      sent: false,
      retry: () => {},
    })

    const afterAlarm = overlay(base, [mkOp('alarm.ack', { id: 1, by: 'bahar' })], applyUserOp)
    const afterSave = overlay(base, [mkOp('versi.simpan', { label: 'v1', counts: {} })], applyUserOp)
    const afterRestore = overlay(base, [mkOp('versi.pulihkan', { version: { id: 'v1' } })], applyUserOp)
    const afterOther = overlay(base, [mkOp('lainnya', { username: 'hantu' })], applyUserOp)

    expect(afterAlarm).toEqual(base)
    expect(afterSave).toEqual(base)
    expect(afterRestore).toEqual(base)
    expect(afterOther).toEqual(base)
  })

  it('flush HTTP tetap berjalan saat status Yjs sync offline selama browser online', async () => {
    useSync.setState({ status: 'offline' })
    const sent: string[] = []
    runOptimistic({
      domain: 'alarms',
      kind: 'alarm.ack',
      target: 'alarm:1',
      patch: { id: 1, by: 'bahar' },
      send: async () => { sent.push('alarm'); return ok() },
      landed: () => false,
    })
    runOptimistic({
      domain: 'users',
      kind: 'tambah',
      target: 'pengguna',
      patch: { username: 'budi', role: 'editor' },
      send: async () => { sent.push('user'); return ok() },
      landed: () => false,
    })

    await waitFor(() => expect(sent).toEqual(['alarm', 'user']))
  })
})
