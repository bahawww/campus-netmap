import { beforeEach, describe, expect, it } from 'vitest'
import { noteOfflineEdit, resetOffline, useOffline } from '../src/offlineEdits'

beforeEach(() => resetOffline())

describe('offline edits', () => {
  it('menghitung transaksi dan menyimpan kunci unik', () => {
    noteOfflineEdit(['d1', 'r1'])
    noteOfflineEdit(['d1'])
    expect(useOffline.getState().count).toBe(2)
    expect(useOffline.getState().keys).toEqual(['d1', 'r1'])
  })

  it('transaksi tanpa entitas (mis. gedung) tetap terhitung', () => {
    noteOfflineEdit([])
    expect(useOffline.getState()).toEqual({ count: 1, keys: [] })
  })

  it('resync mengosongkan penghitung dan kunci', () => {
    noteOfflineEdit(['d1'])
    resetOffline()
    expect(useOffline.getState()).toEqual({ count: 0, keys: [] })
  })
})
