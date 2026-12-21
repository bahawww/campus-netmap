import { create } from 'zustand'
import { clearUndo } from './collab'
import { useDataStore, type Data } from './dataStore'
import { snapshotToData } from './diff'
import { useEditor } from './editorStore'
import { api, type VersionInfo, type VersionSnapshot } from './live'
import { observe, overlay, runOptimistic, usePending, type PendingOp } from './pending'
import { toast } from './toast'

export interface DiffSession {
  version: VersionInfo
  oldData: Data
}

interface DiffStore {
  active: DiffSession | null
  loadingId: string | null
  error: string | null
  compare: (version: VersionInfo) => Promise<boolean>
  exit: () => void
}

// Mode banding versi: murni tampilan lokal (tidak pernah menulis ke dokumen Yjs).
let compareSeq = 0
export const useDiffStore = create<DiffStore>((set, get) => ({
  active: null,
  loadingId: null,
  error: null,
  compare: async (version) => {
    const mine = ++compareSeq
    set({ loadingId: version.id, error: null })
    const snap = await prefetchVersion(version.id)
    if (compareSeq !== mine || get().loadingId !== version.id) return false
    if (snap) set({ active: { version, oldData: snapshotToData(snap.data) }, loadingId: null, error: null })
    else set({ loadingId: null, error: 'Gagal memuat snapshot versi' })
    return !!snap
  },
  exit: () => {
    compareSeq++
    set({ active: null, loadingId: null, error: null })
  },
}))

// Daftar versi di server; disegarkan setelah tiap aksi versi dan diteruskan ke observe (landed)
export const useVersions = create<{ list: VersionInfo[] | null }>(() => ({ list: null }))
export async function refreshVersions(): Promise<VersionInfo[]> {
  const list = await api.versions()
  useVersions.setState({ list })
  observe(list, 'versions')
  return list
}

export const SAVE_KIND = 'versi.simpan'
export const RESTORE_KIND = 'versi.pulihkan'
const UNDO_LABEL = 'Sebelum dikembalikan' // dibuat server sebelum tiap restore (server/versions.ts)

// Isi versi dicache per id (versi tidak berubah); cache terbatas supaya snapshot besar tidak menumpuk
const pending = new Map<string, Promise<VersionSnapshot | null>>()
const done = new Map<string, VersionSnapshot>()
export function prefetchVersion(id: string): Promise<VersionSnapshot | null> {
  const hit = done.get(id)
  if (hit) return Promise.resolve(hit)
  let p = pending.get(id)
  if (!p) {
    p = api.versionData(id).then((s) => {
      done.set(id, s)
      if (done.size > 5) done.delete(done.keys().next().value as string)
      return s
    }, () => null).finally(() => pending.delete(id))
    pending.set(id, p)
  }
  return p
}

const countsOf = (d: Data | null | undefined) => d ? { buildings: d.buildings.length, rooms: d.rooms.features.length, devices: d.devices.features.length, links: d.links.length } : null
const sameCounts = (a: Data, b: Data | null | undefined) => JSON.stringify(countsOf(a)) === JSON.stringify(countsOf(b))

export interface SavePatch { label: string; counts: Record<string, number> }
export interface RestorePatch { version: VersionInfo }

// Simpan versi: baris baru langsung tampil (id = id op, garis putus). Landed = versi berlabel itu muncul di daftar server yang belum ada sebelum op.
export function saveVersion(label: string) {
  const before = new Set((useVersions.getState().list ?? []).map((v) => v.id))
  const counts = countsOf(useDataStore.getState().data) ?? {}
  runOptimistic<SavePatch, unknown>({
    domain: 'versions',
    kind: SAVE_KIND, target: 'versi', patch: { label, counts },
    send: async (k) => { const r = await api.save(label, k); if (r.ok) later(); return r },
    landed: (s) => Array.isArray(s) && (s as VersionInfo[]).some((v) => v.label === label && !before.has(v.id)),
  })
}

let docEpoch = 0

// Kembalikan: pratinjau isi versi (baca-saja, lewat mode banding) dan kunci editor sampai sync Yjs membawa hasilnya.
export function restoreVersion(v: VersionInfo) {
  const before = new Set((useVersions.getState().list ?? []).map((x) => x.id))
  const startEpoch = docEpoch
  runOptimistic<RestorePatch, unknown>({
    domain: 'versions',
    kind: RESTORE_KIND, target: v.id, patch: { version: v },
    send: async (k) => { const r = await api.restore(v.id, k); if (r.ok) { clearUndo(); later() } return r },
    landed: (s) => {
      const snap = done.get(v.id)
      const docOk = docEpoch > startEpoch && (!snap || sameCounts(snapshotToData(snap.data), useDataStore.getState().data))
      const undoOk = Array.isArray(s) && (s as VersionInfo[]).some((x) => x.label === UNDO_LABEL && !before.has(x.id))
      if (!docOk && !undoOk) return false
      toast.success('Data dikembalikan', { action: { label: 'Urungkan', onClick: () => void undoRestore() } })
      return true
    },
  })
}

// Urungkan: kembalikan ke versi "Sebelum dikembalikan" yang paling baru
export async function undoRestore() {
  try {
    const list = await refreshVersions()
    const v = list.filter((x) => x.label === UNDO_LABEL).sort((a, b) => b.t - a.t)[0]
    if (v) restoreVersion(v)
    else toast.error('Versi sebelum pengembalian tidak ditemukan')
  } catch (e) {
    toast.error(e instanceof Error && e.message ? `Gagal memuat versi: ${e.message}` : 'Gagal memuat versi')
  }
}

// Dipanggil tiap op 2xx: tunggu sampai acked di-set (setelah send kembali) sebelum observe, supaya op tidak terlewat
const later = () => { setTimeout(() => { void refreshVersions().catch(() => {}) }, 0) }

export const overlayVersions = (list: VersionInfo[] | null, ops: PendingOp[]) =>
  overlay(list ?? [], ops, (rows, op) => op.kind === SAVE_KIND
    ? [{ id: op.id, t: op.at, label: (op.patch as SavePatch).label, auto: false, counts: (op.patch as SavePatch).counts }, ...rows]
    : rows)

// Kunci dan pratinjau pemulihan: dikelola dari store op, jadi ikut saat op dicoba ulang atau gagal
let previewId: string | null = null
const failedToasts = new Set<string>()
function showPreview(v: VersionInfo, snap: VersionSnapshot) {
  previewId = v.id
  useDiffStore.setState({ active: { version: v, oldData: snapshotToData(snap.data) }, loadingId: null, error: null })
}
function lockFor(op: PendingOp<RestorePatch>) {
  // Keluar mode edit mahal (editor dibongkar): biarkan baris bergaris putus tergambar dulu, baru kunci
  if (lockQueued === op.id) return
  lockQueued = op.id
  const frame = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (f: () => void) => setTimeout(f, 16)
  frame(() => frame(() => {
    lockQueued = null
    if (!useEditor.getState().locked && usePending.getState().ops.some((o) => o.id === op.id && o.status === 'pending')) lockNow(op)
  }))
}
let lockQueued: string | null = null
function lockNow(op: PendingOp<RestorePatch>) {
  useEditor.getState().setLocked(true)
  const { version } = op.patch
  const snap = done.get(op.target)
  if (snap) return showPreview(version, snap)
  void prefetchVersion(op.target).then((s) => {
    if (s && usePending.getState().ops.some((o) => o.id === op.id && o.status === 'pending')) showPreview(version, s)
  })
}
function unlock() {
  useEditor.getState().setLocked(false)
  if (previewId && useDiffStore.getState().active?.version.id === previewId) useDiffStore.getState().exit()
  previewId = null
}

usePending.subscribe((s) => {
  const restore = s.ops.find((o): o is PendingOp<RestorePatch> => o.kind === RESTORE_KIND && o.status === 'pending')
  const ed = useEditor.getState()
  if (restore && !ed.locked) lockFor(restore)
  if (!restore && ed.locked) unlock()
  for (const o of s.ops) {
    if (o.kind !== SAVE_KIND && o.kind !== RESTORE_KIND) continue
    if (o.status !== 'failed' || failedToasts.has(o.id)) continue
    failedToasts.add(o.id)
    toast.error(o.error ?? 'Gagal menyimpan perubahan', { action: { label: 'Coba lagi', onClick: o.retry } })
  }
  for (const id of failedToasts) if (!s.ops.some((o) => o.id === id && o.status === 'failed')) failedToasts.delete(id)
})

// Sync Yjs membawa hasil restore: naikkan epoch dokumen lalu beri tahu domain 'doc' (dan re-cek restore bila sedang pending)
useDataStore.subscribe(() => {
  docEpoch++
  observe(null, 'doc')
  if (usePending.getState().ops.some((o) => o.kind === RESTORE_KIND && o.status === 'pending')) {
    observe(useVersions.getState().list, 'versions')
  }
})
