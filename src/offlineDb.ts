// Persistensi IndexedDB tanpa dependensi untuk update Yjs offline dan snapshot baca-saja.
// Aman di lingkungan tanpa indexedDB (Node/Jest): semua fungsi kembali tanpa error.

export const OFFLINE_DB_NAME = 'netmap-offline'
const DB_NAME = OFFLINE_DB_NAME
const DB_VERSION = 2
const UPDATES_STORE = 'updates'
const SNAPSHOTS_STORE = 'snapshots'
const DOCS_STORE = 'docs'
const DOC_KEY = 'ydoc'
const DEFAULT_SNAPSHOT_KEY = 'readonly'

export interface PersistedDoc {
  user: string
  restoreSeq: number
  update: Uint8Array
  ts: number
}

interface StoredUpdate {
  id?: number
  update: Uint8Array
  ts: number
}

interface StoredSnapshot<T = unknown> {
  data: T
  ts: number
}

function getIdb(): IDBFactory | null {
  try {
    return typeof globalThis !== 'undefined' && globalThis.indexedDB ? globalThis.indexedDB : null
  } catch {
    return null
  }
}

function openDb(): Promise<IDBDatabase | null> {
  const idb = getIdb()
  if (!idb) return Promise.resolve(null)
  return new Promise((resolve) => {
    try {
      const req = idb.open(DB_NAME, DB_VERSION)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(UPDATES_STORE)) {
          db.createObjectStore(UPDATES_STORE, { keyPath: 'id', autoIncrement: true })
        }
        if (!db.objectStoreNames.contains(SNAPSHOTS_STORE)) {
          db.createObjectStore(SNAPSHOTS_STORE)
        }
        if (!db.objectStoreNames.contains(DOCS_STORE)) {
          db.createObjectStore(DOCS_STORE)
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
      req.onblocked = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
}

function runTx<T>(
  storeName: string,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>,
  fallback: T,
): Promise<T> {
  return openDb().then((db) => {
    if (!db) return fallback
    return new Promise<T>((resolve) => {
      let settled = false
      const done = (val: T) => {
        if (settled) return
        settled = true
        try {
          db.close()
        } catch {
          /* abaikan */
        }
        resolve(val)
      }
      try {
        const tx = db.transaction(storeName, mode)
        const req = fn(tx.objectStore(storeName))
        let result = fallback
        req.onsuccess = () => {
          result = req.result
        }
        req.onerror = () => done(fallback)
        tx.oncomplete = () => done(result)
        tx.onerror = () => done(fallback)
        tx.onabort = () => done(fallback)
      } catch {
        done(fallback)
      }
    })
  })
}

export async function saveOfflineUpdate(update: Uint8Array): Promise<void> {
  const row: StoredUpdate = { update: new Uint8Array(update), ts: Date.now() }
  await runTx<IDBValidKey>(UPDATES_STORE, 'readwrite', (s) => s.add(row), 0)
}

export async function loadOfflineUpdates(): Promise<Uint8Array[]> {
  const rows = await runTx<StoredUpdate[]>(
    UPDATES_STORE,
    'readonly',
    (s) => s.getAll() as IDBRequest<StoredUpdate[]>,
    [],
  )
  if (!Array.isArray(rows)) return []
  return rows
    .filter((r): r is StoredUpdate => !!r && r.update != null)
    .map((r) => (r.update instanceof Uint8Array ? r.update : new Uint8Array(r.update)))
}

export async function clearOfflineUpdates(): Promise<void> {
  await runTx<undefined>(UPDATES_STORE, 'readwrite', (s) => s.clear(), undefined)
}

export async function saveReadOnlySnapshot<T>(data: T, key = DEFAULT_SNAPSHOT_KEY): Promise<void> {
  const row: StoredSnapshot<T> = { data, ts: Date.now() }
  await runTx<IDBValidKey>(SNAPSHOTS_STORE, 'readwrite', (s) => s.put(row, key), key)
}

export async function loadReadOnlySnapshot<T>(key = DEFAULT_SNAPSHOT_KEY): Promise<T | null> {
  const row = await runTx<StoredSnapshot<T> | undefined>(
    SNAPSHOTS_STORE,
    'readonly',
    (s) => s.get(key) as IDBRequest<StoredSnapshot<T> | undefined>,
    undefined,
  )
  if (!row || typeof row !== 'object' || !('data' in row)) return null
  return row.data
}

const asBytes = (u: unknown): Uint8Array | null => {
  if (u instanceof Uint8Array) return u
  if (u instanceof ArrayBuffer) return new Uint8Array(u)
  if (ArrayBuffer.isView(u)) return new Uint8Array(u.buffer, u.byteOffset, u.byteLength)
  return null
}

export async function savePersistedDoc(row: { user: string; restoreSeq: number; update: Uint8Array }): Promise<void> {
  const stored: PersistedDoc = { user: row.user, restoreSeq: row.restoreSeq, update: new Uint8Array(row.update), ts: Date.now() }
  await runTx<IDBValidKey>(DOCS_STORE, 'readwrite', (s) => s.put(stored, DOC_KEY), DOC_KEY)
}

export async function loadPersistedDoc(): Promise<PersistedDoc | null> {
  const row = await runTx<PersistedDoc | undefined>(
    DOCS_STORE,
    'readonly',
    (s) => s.get(DOC_KEY) as IDBRequest<PersistedDoc | undefined>,
    undefined,
  )
  if (!row || typeof row !== 'object') return null
  const update = asBytes(row.update)
  if (!update || typeof row.user !== 'string') return null
  return { user: row.user, restoreSeq: Number(row.restoreSeq) || 0, update, ts: Number(row.ts) || 0 }
}

export async function clearPersistedDoc(): Promise<void> {
  await runTx<undefined>(DOCS_STORE, 'readwrite', (s) => s.clear(), undefined)
}
