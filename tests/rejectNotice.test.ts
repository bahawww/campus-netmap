import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { LogEntry } from '../src/collab'

vi.stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
let logArr: { push: (xs: LogEntry[]) => void }, useSync: { setState: (s: object) => void }, useMe: { setState: (s: object) => void }
let useToastStore: { getState: () => { items: { tone: string; message: string; action?: unknown }[] }; setState: (s: object) => void }
let useMapStore: { getState: () => { rejected: string[] } }

beforeAll(async () => {
  ;({ logArr, useSync, useMe } = await import('../src/collab') as never)
  ;({ useToastStore } = await import('../src/components/ui/Toast') as never)
  ;({ useMapStore } = await import('../src/store') as never)
  await import('../src/rejectNotice')
})

describe('notifikasi penolakan (klien)', () => {
  it('entri lama saat sambung tidak memicu toast; entri baru untuk username sendiri memicu toast + kedip', () => {
    useMe.setState({ username: 'budi' })
    // riwayat saat sambung: masuk sebelum sinkron pertama
    logArr.push([{ t: 1, u: 'server', x: 'menolak 1 perubahan dari Budi: devices (peran viewer)', by: 'budi', k: [['devices', 'd-1']] }])
    expect(useToastStore.getState().items).toHaveLength(0)

    useSync.setState({ synced: true })
    logArr.push([{ t: 2, u: 'server', x: 'menolak 1 perubahan dari Ani: rooms (peran viewer)', by: 'ani', k: [['rooms', 'r-1']] }])
    expect(useToastStore.getState().items).toHaveLength(0)

    logArr.push([{ t: 3, u: 'server', x: 'menolak 1 perubahan dari Budi: devices (lantai tidak ada)', by: 'budi', k: [['devices', 'd-2']] }])
    const items = useToastStore.getState().items
    expect(items).toHaveLength(1)
    expect(items[0]).toMatchObject({ tone: 'error', message: 'menolak 1 perubahan dari Budi: devices (lantai tidak ada)' })
    expect(useMapStore.getState().rejected).toEqual(['d-2'])
  })
})
