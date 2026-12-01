import { useMemo, useSyncExternalStore } from 'react'
import * as Y from 'yjs'
import { WebsocketProvider } from 'y-websocket'
import { create } from 'zustand'
import type { Pt } from './geo'
import { authed } from './live'
import { MAP } from './mapPalette'

// Dokumen bersama (CRDT Yjs): satu Y.Map per jenis data, isinya objek JSON per entitas (id -> objek).
// Dua orang mengedit entitas yang berbeda = digabung otomatis; entitas yang sama = yang terakhir menang.
export const ydoc = new Y.Doc()
export const maps = {
  buildings: ydoc.getMap<unknown>('buildings'),
  rooms: ydoc.getMap<unknown>('rooms'),
  devices: ydoc.getMap<unknown>('devices'),
  links: ydoc.getMap<unknown>('links'),
  doors: ydoc.getMap<unknown>('doors'),
}

// Log perubahan (siapa mengubah apa, kapan): Y.Array bersama, tidak ikut undo
export interface LogEntry { t: number; u: string; x: string }
export const logArr = ydoc.getArray<LogEntry>('log')
export const useLog = create<{ log: LogEntry[] }>(() => ({ log: [] }))

export const LOCAL = 'local' // origin edit lokal: hanya ini yang bisa di-undo (edit orang lain tidak ikut)
export const SEED = 'seed'

export const undoManager = new Y.UndoManager(Object.values(maps), { trackedOrigins: new Set([LOCAL]), captureTimeout: 500 })

export const useUndo = create<{ canUndo: boolean; canRedo: boolean }>(() => ({ canUndo: false, canRedo: false }))
const syncUndo = () => useUndo.setState({ canUndo: undoManager.undoStack.length > 0, canRedo: undoManager.redoStack.length > 0 })
;(['stack-item-added', 'stack-item-popped', 'stack-cleared'] as const).forEach((ev) => undoManager.on(ev, syncUndo))
export const undo = () => undoManager.undo()
export const redo = () => undoManager.redo()
// Urungkan semua perubahan yang dibuat di sesi ini (perubahan orang lain tetap)
export const undoAll = () => { undoManager.stopCapturing(); while (undoManager.undoStack.length) undoManager.undo() }

export const provider = new WebsocketProvider(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`, 'collab', ydoc)
export const useSync = create<{ status: 'connecting' | 'online' | 'offline'; synced: boolean }>(() => ({ status: 'connecting', synced: false }))
provider.on('status', (e: { status: string }) => useSync.setState({ status: e.status === 'connected' ? 'online' : e.status === 'connecting' ? 'connecting' : 'offline' }))
provider.on('sync', (synced: boolean) => useSync.setState({ synced }))

// Kehadiran (awareness): siapa yang online, kursor, dan pilihan masing-masing
const COLORS = MAP.light.peer
export interface PeerView { c: Pt; z: number; b: number } // pusat, zoom, arah peta orang itu
export interface Peer { id: number; user: { name: string; color: string }; cursor: Pt | null; sel: string[]; bid: string; level: number; view: PeerView | null }
export type PeerInfo = Pick<Peer, 'id' | 'user'>
// Mode menonton: kamera kita mengikuti orang yang sedang mengedit (id awareness-nya); null = tidak menonton
export const useFollow = create<{ id: number | null }>(() => ({ id: null }))
export const follow = (id: number | null) => useFollow.setState({ id })
export const usePeers = create<{ peers: Peer[] }>(() => ({ peers: [] }))
// Daftar orang online tanpa kursor/kamera: hanya berubah kalau ada yang datang, pergi, atau ganti nama/warna (untuk panel, bukan peta)
export function usePeerList(): PeerInfo[] {
  const key = usePeers((s) => s.peers.map((p) => `${p.id}\t${p.user.name}\t${p.user.color}`).join('\n'))
  return useMemo(() => (key ? key.split('\n').map((l) => { const [id, name, color] = l.split('\t'); return { id: Number(id), user: { name, color } } }) : []), [key])
}
// Peta id entitas -> daftar rekan lain yang sedang memilihnya (fungsi murni dari awareness states)
export function peerSelectionsFromStates(
  states: ReadonlyMap<number, Record<string, unknown>>,
  selfId: number,
): Map<string, PeerInfo[]> {
  const out = new Map<string, PeerInfo[]>()
  states.forEach((s, id) => {
    if (id === selfId || !s || typeof s !== 'object') return
    const u = s.user as { name?: unknown; color?: unknown } | undefined
    if (!u || typeof u.name !== 'string' || typeof u.color !== 'string') return
    if (!Array.isArray(s.sel) || !s.sel.length) return
    const peer: PeerInfo = { id, user: { name: u.name, color: u.color } }
    const seen = new Set<string>()
    for (const item of s.sel) {
      if (typeof item !== 'string' || !item || seen.has(item)) continue
      seen.add(item)
      const list = out.get(item)
      if (list) list.push(peer)
      else out.set(item, [peer])
    }
  })
  return out
}
const selectPeerSelKey = () =>
  JSON.stringify(
    usePeers
      .getState()
      .peers.filter((p) => p.sel.length > 0)
      .map((p) => [p.id, p.user.name, p.user.color, p.sel] as const),
  )

// Peta id entitas -> rekan lain yang sedang memilihnya; hanya berubah saat pilihan/nama/warna rekan berubah (bukan kursor/kamera)
export function usePeerSelections(): Map<string, PeerInfo[]> {
  const key = useSyncExternalStore(usePeers.subscribe, selectPeerSelKey, selectPeerSelKey)
  return useMemo(() => {
    const entries = JSON.parse(key) as [number, string, string, string[]][]
    const states = new Map<number, Record<string, unknown>>()
    for (const [id, name, color, sel] of entries) states.set(id, { user: { name, color }, sel })
    return peerSelectionsFromStates(states, ydoc.clientID)
  }, [key])
}
// Nama dan peran dari sesi login (server juga memaksa nama ini di log riwayat). viewer tidak bisa mengedit.
export type Role = 'viewer' | 'editor' | 'admin'
export const me = { name: '…', color: COLORS[ydoc.clientID % COLORS.length] }
export const useMe = create<{ name: string; username: string; role: Role | null }>(() => ({ name: me.name, username: '', role: null }))
export const canEdit = (role: Role | null) => role === 'editor' || role === 'admin'
logArr.observe(() => useLog.setState({ log: logArr.toArray().slice(-300).reverse() }))
provider.awareness.setLocalStateField('user', { ...me })
fetch('/api/me').then(authed).then((r) => (r.ok ? r.json() : null)).then((u: { name: string; username: string; role: Role } | null) => {
  if (!u) return
  me.name = u.name
  useMe.setState({ name: u.name, username: u.username, role: u.role })
  provider.awareness.setLocalStateField('user', { ...me })
}).catch(() => undefined)
provider.awareness.on('change', ({ added, updated, removed }: { added: number[]; updated: number[]; removed: number[] }) => {
  // perubahan presence diri sendiri (kursor tiap 80 ms) tidak mengubah daftar orang lain: jangan picu render ulang
  if ([...added, ...updated, ...removed].every((id) => id === ydoc.clientID)) return
  const peers: Peer[] = []
  provider.awareness.getStates().forEach((s, id) => { if (id !== ydoc.clientID && s.user) peers.push({ id, user: s.user, cursor: s.cursor ?? null, sel: Array.isArray(s.sel) ? s.sel : [], bid: s.bid ?? '', level: s.level ?? 0, view: s.view ?? null }) })
  usePeers.setState({ peers })
})
const sameIds = (a: unknown, b: unknown) => {
  const x = Array.isArray(a) ? a : []
  const y = Array.isArray(b) ? b : []
  return x.length === y.length && x.every((v, i) => v === y[i])
}
export const setPresence = (patch: Partial<Pick<Peer, 'cursor' | 'sel' | 'bid' | 'level' | 'view'>>) => {
  const local = provider.awareness.getLocalState()
  for (const [k, v] of Object.entries(patch)) {
    if (k === 'sel' && sameIds(local?.sel, v)) continue
    provider.awareness.setLocalStateField(k, v)
  }
}

// Promise: selesai saat sinkron pertama dengan server
export const whenSynced = () => new Promise<void>((resolve) => {
  if (provider.synced) return resolve()
  const h = (s: boolean) => { if (s) { provider.off('sync', h); resolve() } }
  provider.on('sync', h)
})
