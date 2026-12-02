import { create } from 'zustand'
import type { Data } from './dataStore'
import { snapshotToData } from './diff'
import { api, type VersionInfo } from './live'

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
export const useDiffStore = create<DiffStore>((set) => ({
  active: null,
  loadingId: null,
  error: null,
  compare: async (version) => {
    set({ loadingId: version.id, error: null })
    try {
      const snap = await api.versionData(version.id)
      set({ active: { version, oldData: snapshotToData(snap.data) }, loadingId: null, error: null })
      return true
    } catch {
      set({ loadingId: null, error: 'Gagal memuat snapshot versi' })
      return false
    }
  },
  exit: () => set({ active: null, loadingId: null, error: null }),
}))
