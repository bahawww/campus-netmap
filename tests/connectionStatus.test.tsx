/** @jest-environment @happy-dom/jest-environment */
import { act, cleanup, render, screen } from '@testing-library/react'
import { create } from 'zustand'
import { useSync } from '../src/collab'
import { useOffline, noteOfflineEdit, resetOffline } from '../src/offlineEdits'
import { usePending } from '../src/pending'

jest.mock('../src/collab', () => {
  const { create } = jest.requireActual<typeof import('zustand')>('zustand')
  return { useSync: create<{ status: string; synced: boolean }>(() => ({ status: 'offline', synced: false })) }
})
jest.mock('../src/live', () => ({ useLive: jest.requireActual<typeof import('zustand')>('zustand').create<{ ok: boolean; enabled: boolean; stale: boolean }>(() => ({ ok: true, enabled: false, stale: false })) }))

const { ConnectionStatus } = require('../src/components/ConnectionStatus')
const op = (id: string) => ({ id, kind: 'k', target: id, patch: {}, status: 'pending' as const, at: 0, sent: false, retry: () => {} })

beforeEach(() => { useSync.setState({ status: 'offline' }) })
afterEach(() => { cleanup(); usePending.setState({ ops: [] }); resetOffline() })

describe('ConnectionStatus saat offline', () => {
  it('menghitung 2 aksi HTTP + 1 edit Yjs lokal', () => {
    usePending.setState({ ops: [op('a'), op('b')] })
    noteOfflineEdit(['d1'])
    render(<ConnectionStatus />)
    expect(screen.getByRole('status').textContent).toBe('3 perubahan menunggu koneksi')
  })

  it('tanpa perubahan tertunda tetap memakai teks offline biasa', () => {
    render(<ConnectionStatus />)
    expect(screen.getByRole('status').textContent).toBe('Offline: perubahan belum tersinkron')
  })

  it('hitungan berubah saat edit offline bertambah', () => {
    render(<ConnectionStatus />)
    act(() => noteOfflineEdit(['r1']))
    expect(useOffline.getState().count).toBe(1)
    expect(screen.getByRole('status').textContent).toBe('1 perubahan menunggu koneksi')
  })
})
