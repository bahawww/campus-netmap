import { stubGlobal } from '../helpers/jestCompat'
import {
  clearOfflineUpdates,
  loadOfflineUpdates,
  loadReadOnlySnapshot,
  saveOfflineUpdate,
  saveReadOnlySnapshot,
} from '../../src/offlineDb'

stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { maps, provider, RESTORE_SEQ_KEY, siteMap, undoManager, useSync, ydoc } = require('../../src/collab')
const { resetOffline, useOffline } = require('../../src/offlineEdits')

// Mock IndexedDB minimal di memori untuk menguji roundtrip save/load/clear
function makeMockIndexedDb() {
  const stores = new Map<string, Map<IDBValidKey, unknown>>()
  const autoIds = new Map<string, number>()

  const makeReq = <T,>(run: () => T) => {
    const req: { result?: T; onsuccess: null | (() => void); onerror: null | (() => void) } = {
      onsuccess: null,
      onerror: null,
    }
    queueMicrotask(() => {
      req.result = run()
      req.onsuccess?.()
    })
    return req
  }

  const db = {
    objectStoreNames: { contains: (name: string) => stores.has(name) },
    createObjectStore: (name: string) => {
      stores.set(name, new Map())
      autoIds.set(name, 1)
    },
    close: () => undefined,
    transaction: (storeName: string) => {
      const tx: {
        oncomplete: null | (() => void)
        onerror: null | (() => void)
        onabort: null | (() => void)
        objectStore: (n: string) => unknown
      } = {
        oncomplete: null,
        onerror: null,
        onabort: null,
        objectStore: () => {
          const map = stores.get(storeName)!
          const wrap = <T,>(fn: () => T) => {
            const req = makeReq(fn)
            const orig = req.onsuccess
            void orig
            queueMicrotask(() => {
              tx.oncomplete?.()
            })
            return req
          }
          return {
            add: (val: Record<string, unknown>) =>
              wrap(() => {
                const id = autoIds.get(storeName)!
                autoIds.set(storeName, id + 1)
                map.set(id, { ...val, id })
                return id
              }),
            put: (val: unknown, key: IDBValidKey) =>
              wrap(() => {
                map.set(key, val)
                return key
              }),
            get: (key: IDBValidKey) => wrap(() => map.get(key)),
            getAll: () => wrap(() => [...map.values()]),
            clear: () =>
              wrap(() => {
                map.clear()
                return undefined
              }),
          }
        },
      }
      return tx
    },
  }

  return {
    open: () => {
      const req: {
        result: typeof db
        onupgradeneeded: null | (() => void)
        onsuccess: null | (() => void)
        onerror: null | (() => void)
        onblocked: null | (() => void)
      } = {
        result: db,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
        onblocked: null,
      }
      queueMicrotask(() => {
        if (!stores.size) req.onupgradeneeded?.()
        req.onsuccess?.()
      })
      return req
    },
  } as unknown as IDBFactory
}

provider.disconnect()

describe('offlineDb dan sinkronisasi offline/restore collab', () => {
  const origIdb = (globalThis as { indexedDB?: IDBFactory }).indexedDB

  afterEach(() => {
    if (origIdb === undefined) delete (globalThis as { indexedDB?: IDBFactory }).indexedDB
    else (globalThis as { indexedDB?: IDBFactory }).indexedDB = origIdb
    resetOffline()
  })

  it('no-op dengan aman saat indexedDB tidak tersedia (Node/Jest)', async () => {
    delete (globalThis as { indexedDB?: IDBFactory }).indexedDB
    await expect(saveOfflineUpdate(new Uint8Array([1, 2, 3]))).resolves.toBeUndefined()
    await expect(loadOfflineUpdates()).resolves.toEqual([])
    await expect(clearOfflineUpdates()).resolves.toBeUndefined()
    await expect(saveReadOnlySnapshot({ ok: true })).resolves.toBeUndefined()
    await expect(loadReadOnlySnapshot()).resolves.toBeNull()
  })

  it('roundtrip save/load/clear update offline dan snapshot baca-saja dengan mock IndexedDB', async () => {
    ;(globalThis as { indexedDB?: IDBFactory }).indexedDB = makeMockIndexedDb()

    await saveOfflineUpdate(new Uint8Array([10, 20]))
    await saveOfflineUpdate(new Uint8Array([30, 40, 50]))
    const loaded = await loadOfflineUpdates()
    expect(loaded.map((u) => Array.from(u))).toEqual([[10, 20], [30, 40, 50]])

    await clearOfflineUpdates()
    expect(await loadOfflineUpdates()).toEqual([])

    await saveReadOnlySnapshot({ version: 1, buildings: ['b1'] })
    expect(await loadReadOnlySnapshot<{ version: number; buildings: string[] }>()).toEqual({ version: 1, buildings: ['b1'] })
    expect(await loadReadOnlySnapshot('missing')).toBeNull()
  })

  it('collab mencatat noteOfflineEdit saat !synced meski status online', () => {
    resetOffline()
    useSync.setState({ status: 'online', synced: false })
    ydoc.transact(() => {
      maps.links.set('l-off', { id: 'l-off', a: 'd1', b: 'd2', kind: 'utp' })
    }, 'local')
    expect(useOffline.getState().count).toBe(1)
    expect(useOffline.getState().keys).toContain('l-off')
    useSync.setState({ status: 'online', synced: true })
    resetOffline()
  })

  it('collab membersihkan undoManager saat _restoreSeq di siteMap naik (RESTORE jarak jauh)', () => {
    undoManager.clear()
    ydoc.transact(() => {
      maps.links.set('l-undo', { id: 'l-undo', a: 'd1', b: 'd2', kind: 'utp' })
    }, 'local')
    expect(undoManager.undoStack.length).toBeGreaterThan(0)

    const cur = Number(siteMap.get(RESTORE_SEQ_KEY) ?? 0)
    ydoc.transact(() => {
      siteMap.set(RESTORE_SEQ_KEY, cur + 1)
    }, 'server')
    expect(undoManager.undoStack.length).toBe(0)
  })
})
