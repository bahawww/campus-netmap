import { useMemo } from 'react'
import * as Y from 'yjs'
import { WebsocketProvider } from 'y-websocket'
import { create } from 'zustand'
import type { Pt } from './geo'
import { authed } from './live'
import { MAP } from './mapPalette'
import { noteOfflineEdit, resetOffline } from './offlineEdits'
import { clearPersistedDoc, loadPersistedDoc, savePersistedDoc } from './offlineDb'

// Dokumen bersama (CRDT Yjs): satu Y.Map per jenis data, isinya objek JSON per entitas (id -> objek).
// Dua orang mengedit entitas yang berbeda = digabung otomatis; entitas yang sama = yang terakhir menang.
export const ydoc = new Y.Doc()
export const maps = {
  buildings: ydoc.getMap<unknown>('buildings'),
  rooms: ydoc.getMap<unknown>('rooms'),
  devices: ydoc.getMap<unknown>('devices'),
  links: ydoc.getMap<unknown>('links'),
  doors: ydoc.getMap<unknown>('doors'),
  views: ydoc.getMap<unknown>('views'),
}
export const vlansMap = ydoc.getMap<unknown>('vlans')
export const siteMap = ydoc.getMap<unknown>('site')
export const RESTORE_SEQ_KEY = '_restoreSeq'

// Log perubahan (siapa mengubah apa, kapan): Y.Array bersama, tidak ikut undo
// by + k hanya ada di entri penolakan server: username pengirim dan entitas yang direvert
export interface LogEntry { t: number; u: string; x: string; by?: string; k?: [string, string][] }
export const logArr = ydoc.getArray<LogEntry>('log')
export const useLog = create<{ log: LogEntry[] }>(() => ({ log: [] }))

export const LOCAL = 'local' // origin edit lokal: hanya ini yang bisa di-undo (edit orang lain tidak ikut)
export const SEED = 'seed'

const MAX_UNDO = 200
const hasLiveRight = (item: Y.Item) => {
  for (let r = item.right; r; r = r.right) if (!r.deleted) return true
  return false
}
// Cegah Y.UndoManager menghapus entri Y.Map saat undo bila nilai lama gagal dipulihkan akibat sisipan bersamaan klien lain
const canUndoDelete = (item: Y.Item): boolean => {
  if (!undoManager.undoing || item.parentSub === null || hasLiveRight(item)) return true
  for (let cur: Y.Item | null = item; cur && cur.id.client === ydoc.clientID;) {
    const left: Y.Item['left'] = cur.left
    if (!cur.origin) return left === null
    if (!(left instanceof Y.Item)) return false
    if (left.id.client !== cur.origin.client || left.id.clock + left.length - 1 !== cur.origin.clock) return false
    cur = left
  }
  return true
}

export const undoManager = new Y.UndoManager([...Object.values(maps), vlansMap, siteMap], {
  trackedOrigins: new Set([LOCAL]),
  captureTimeout: 500,
  deleteFilter: canUndoDelete,
})

// `dirty` = ada perubahan sejak mode edit dibuka; `base` = tinggi tumpukan undo saat itu
export const useUndo = create<{ canUndo: boolean; canRedo: boolean; dirty: boolean }>(() => ({ canUndo: false, canRedo: false, dirty: false }))
let base = 0
const syncUndo = () => {
  const n = undoManager.undoStack.length
  base = Math.min(base, n)
  useUndo.setState({ canUndo: n > 0, canRedo: undoManager.redoStack.length > 0, dirty: n > base })
}
export const beginEdit = () => { undoManager.stopCapturing(); base = undoManager.undoStack.length; syncUndo() }
undoManager.on('stack-item-added', () => {
  const over = undoManager.undoStack.length - MAX_UNDO
  if (over <= 0) return
  undoManager.undoStack.splice(0, over)
  base = Math.max(0, base - over)
})
;(['stack-item-added', 'stack-item-popped', 'stack-cleared'] as const).forEach((ev) => undoManager.on(ev, syncUndo))
export const undo = () => undoManager.undo()
export const redo = () => undoManager.redo()
export const clearUndo = () => undoManager.clear()
// Urungkan semua perubahan sejak mode edit dibuka (sesi yang sudah ditutup dan perubahan orang lain tetap)
export const undoAll = () => { undoManager.stopCapturing(); while (undoManager.undoStack.length > base) undoManager.undo() }

// Jangan sambung dulu: muat snapshot IndexedDB supaya /collab hanya mengirim selisih (state vector), bukan dokumen penuh.
export const provider = new WebsocketProvider(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`, 'collab', ydoc, { connect: false })
export const useSync = create<{ status: 'connecting' | 'online' | 'offline'; synced: boolean }>(() => ({ status: 'connecting', synced: false }))
provider.on('status', (e: { status: string }) => useSync.setState({ status: e.status === 'connected' ? 'online' : e.status === 'connecting' ? 'connecting' : 'offline' }))
provider.on('sync', (synced: boolean) => { useSync.setState({ synced }); if (synced) resetOffline() })
useSync.subscribe((s, prev) => { if (s.synced && s.status === 'online' && !(prev.synced && prev.status === 'online')) resetOffline() })
// Edit lokal yang terjadi saat belum tersinkron: dihitung untuk ConnectionStatus dan garis putus di peta (origin undoManager = undo lokal)
const trackedMaps = [...Object.values(maps), vlansMap, siteMap]
ydoc.on('afterTransaction', (tr: Y.Transaction) => {
  const st = useSync.getState()
  if ((tr.origin !== LOCAL && tr.origin !== undoManager) || (st.synced && st.status === 'online')) return
  const keys: string[] = []
  for (const [t, subs] of tr.changed) if (trackedMaps.some((m) => m === (t as unknown))) subs.forEach((k) => { if (k) keys.push(k) })
  noteOfflineEdit(keys)
})
// Deteksi RESTORE jarak jauh dari server/doc.ts (_restoreSeq naik di map site) lalu bersihkan riwayat undo semua klien
let lastRestoreSeq = Number(siteMap.get(RESTORE_SEQ_KEY) ?? 0) || 0
siteMap.observe(() => {
  const seq = Number(siteMap.get(RESTORE_SEQ_KEY) ?? 0)
  if (!Number.isFinite(seq) || seq < 0) return
  if (seq > lastRestoreSeq) {
    lastRestoreSeq = seq
    undoManager.clear()
  } else if (seq < lastRestoreSeq) {
    lastRestoreSeq = seq
  }
})

// Kehadiran (awareness): siapa yang online, kursor, dan pilihan masing-masing
const COLORS = MAP.light.peer
export interface PeerView { c: Pt; z: number; b: number } // pusat, zoom, arah peta orang itu
export interface Peer { id: number; user: { name: string; color: string }; cursor: Pt | null; sel: string[]; bid: string; level: number; view: PeerView | null }
// Mode menonton: kamera kita mengikuti orang yang sedang mengedit (id awareness-nya); null = tidak menonton
export const useFollow = create<{ id: number | null }>(() => ({ id: null }))
export const follow = (id: number | null) => useFollow.setState({ id })
export const usePeers = create<{ peers: Peer[] }>(() => ({ peers: [] }))
// Daftar orang online tanpa kursor/kamera: hanya berubah kalau ada yang datang, pergi, atau ganti nama/warna (untuk panel, bukan peta)
export function usePeerList(): Pick<Peer, 'id' | 'user'>[] {
  const key = usePeers((s) => s.peers.map((p) => `${p.id}\t${p.user.name}\t${p.user.color}`).join('\n'))
  return useMemo(() => (key ? key.split('\n').map((l) => { const [id, name, color] = l.split('\t'); return { id: Number(id), user: { name, color } } }) : []), [key])
}
// Nama dan peran dari sesi login (server juga memaksa nama ini di log riwayat). viewer tidak bisa mengedit.
export type Role = 'viewer' | 'editor' | 'admin'
export const me = { name: '…', color: COLORS[ydoc.clientID % COLORS.length] }
export const useMe = create<{ name: string; username: string; role: Role | null }>(() => ({ name: me.name, username: '', role: null }))
export const canEdit = (role: Role | null) => role === 'editor' || role === 'admin'
// Peran terakhir dari /api/me di peramban ini (localStorage: tab baru pun langsung tahu), hanya untuk tata letak awal (mis. slot Akses di rail) sebelum /api/me menjawab; halaman masuk/keluar menghapusnya. Otorisasi tetap di server.
export const ROLE_CACHE_KEY = 'fw.me.role'
const ROLES: readonly Role[] = ['viewer', 'editor', 'admin']
export const cachedRole = (): Role | null => {
  try { const r = localStorage.getItem(ROLE_CACHE_KEY); return ROLES.includes(r as Role) ? r as Role : null } catch { return null }
}
logArr.observe(() => useLog.setState({ log: logArr.toArray().slice(-300).reverse() }))
provider.awareness.setLocalStateField('user', { ...me })
fetch('/api/me').then(authed).then((r) => (r.ok ? r.json() : null)).then((u: { name: string; username: string; role: Role } | null) => {
  if (!u) return
  me.name = u.name
  useMe.setState({ name: u.name, username: u.username, role: u.role })
  try { localStorage.setItem(ROLE_CACHE_KEY, u.role) } catch { /* abaikan */ }
  provider.awareness.setLocalStateField('user', { ...me })
}).catch(() => undefined)
provider.awareness.on('change', ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }) => {
  // perubahan presence diri sendiri (kursor tiap 80 ms) tidak mengubah daftar orang lain: jangan picu render ulang
  if ([...added, ...updated, ...removed].every((id) => id === ydoc.clientID)) return
  const peers: Peer[] = []
  provider.awareness.getStates().forEach((s, id) => { if (id !== ydoc.clientID && s.user) peers.push({ id, user: s.user, cursor: s.cursor ?? null, sel: s.sel ?? [], bid: s.bid ?? '', level: s.level ?? 0, view: s.view ?? null }) })
  usePeers.setState({ peers })
})
export const setPresence = (patch: Partial<Pick<Peer, 'cursor' | 'sel' | 'bid' | 'level' | 'view'>>) =>
  Object.entries(patch).forEach(([k, v]) => provider.awareness.setLocalStateField(k, v))

// Promise: selesai saat sinkron pertama dengan server
export const whenSynced = () => new Promise<void>((resolve) => {
  if (provider.synced) return resolve()
  const h = (s: boolean) => { if (s) { provider.off('sync', h); resolve() } }
  provider.on('sync', h)
})

// y-websocket menutup socket bila tidak ada bingkai masuk selama 30 dtk. Step-2 pertama di tautan lambat
// bisa lebih lama dari itu tanpa bingkai selesai, jadi jam idle disegarkan sampai sinkron pertama.
export const COLLAB_SYNC_IDLE_MS = 20_000
export const COLLAB_SYNC_CONNECTED_MS = 120_000
const FIRST_SYNC_KEEPALIVE_MS = 5_000
const COLLAB_SYNC_POLL_MS = 200

export function keepFirstSyncAlive() {
  const id = setInterval(() => {
    if (provider.synced) return
    if (provider.wsconnected) provider.wsLastMessageReceived = Date.now()
  }, FIRST_SYNC_KEEPALIVE_MS)
  id.unref?.()
  return () => clearInterval(id)
}

/** Tunggu sinkron pertama. Socket yang sudah tersambung boleh lebih lama dari 20 dtk. */
export async function waitForCollabSync() {
  if (provider.synced || maps.buildings.size) return
  const t0 = Date.now()
  while (!provider.synced && !maps.buildings.size) {
    const connected = provider.wsconnected || provider.wsconnecting
    const limit = connected ? COLLAB_SYNC_CONNECTED_MS : COLLAB_SYNC_IDLE_MS
    if (Date.now() - t0 >= limit) throw new Error('Server tidak merespons')
    await new Promise<void>((resolve) => {
      const t = setTimeout(resolve, COLLAB_SYNC_POLL_MS)
      const h = (s: boolean) => { if (!s) return; clearTimeout(t); provider.off('sync', h); resolve() }
      provider.on('sync', h)
    })
  }
}

const IDB_ORIGIN = 'idb'
let persistUser = ''
let persistTimer: ReturnType<typeof setTimeout> | undefined
let applyingPersist = false
let collabStart: Promise<void> | null = null

const asUpdate = (u: Uint8Array) => (u instanceof Uint8Array ? u : new Uint8Array(u))

async function resolveUsername(): Promise<string> {
  const known = useMe.getState().username
  if (known) return known
  try {
    const r = await fetch('/api/me')
    if (!r.ok) return ''
    const u = await r.json() as { name: string; username: string; role: Role }
    me.name = u.name
    useMe.setState({ name: u.name, username: u.username, role: u.role })
    try { localStorage.setItem(ROLE_CACHE_KEY, u.role) } catch { /* abaikan */ }
    provider.awareness.setLocalStateField('user', { ...me })
    return u.username
  } catch {
    return ''
  }
}

async function flushPersist() {
  if (!persistUser) return
  const seq = Number(siteMap.get(RESTORE_SEQ_KEY) ?? 0) || 0
  await savePersistedDoc({ user: persistUser, restoreSeq: seq, update: Y.encodeStateAsUpdate(ydoc) })
}

function schedulePersist() {
  if (!persistUser || applyingPersist) return
  if (persistTimer) clearTimeout(persistTimer)
  persistTimer = setTimeout(() => { void flushPersist() }, 200)
}

/** Muat snapshot IndexedDB ke ydoc bila milik `username`; akun lain dibuang supaya peta tidak menyeberang. */
export async function hydratePersistedDoc(username: string): Promise<boolean> {
  const saved = await loadPersistedDoc()
  if (!saved) return false
  if (!username || saved.user !== username) {
    await clearPersistedDoc()
    return false
  }
  applyingPersist = true
  try {
    Y.applyUpdate(ydoc, asUpdate(saved.update), IDB_ORIGIN)
    const seq = Number(siteMap.get(RESTORE_SEQ_KEY) ?? 0) || 0
    if (seq >= lastRestoreSeq) lastRestoreSeq = seq
  } finally {
    applyingPersist = false
  }
  return maps.buildings.size > 0
}

// Muat persist, baru sambung /collab. Tes yang sudah menandai provider.synced tidak ikut tersambung.
export function startCollab() {
  if (!collabStart) {
    collabStart = (async () => {
      persistUser = await resolveUsername()
      if (persistUser) await hydratePersistedDoc(persistUser)
      ydoc.on('update', schedulePersist)
      if (typeof window !== 'undefined') window.addEventListener('pagehide', () => { void flushPersist() })
      if (!provider.synced) {
        keepFirstSyncAlive()
        provider.connect()
      }
    })()
  }
  return collabStart
}
