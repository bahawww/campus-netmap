import { create } from 'zustand'
import type { DeviceType } from './types'

export type SideTab = 'jelajah' | 'live' | 'alat'
export type StatusFilter = 'all' | 'down'
const FLASH_MS = 1500

interface MapState {
  view: 'peta' | 'topologi'
  setView: (v: 'peta' | 'topologi') => void
  sideTab: SideTab
  setSideTab: (sideTab: SideTab) => void
  inspecting: boolean
  openInspector: () => void
  statusFilter: StatusFilter
  setStatusFilter: (statusFilter: StatusFilter) => void
  toggleDownOnly: () => void
  searchFocusTick: number
  focusSearch: () => void
  showCoverage: boolean // heatmap sinyal WiFi dari AP di lantai aktif
  wallDb: number // redaman per tembok (dB)
  setCoverage: (on: boolean) => void
  setWallDb: (n: number) => void
  showLinks: boolean
  showLabels: boolean
  toggleView: (k: 'showLinks' | 'showLabels') => void
  buildingId: string
  level: number
  levels: Record<string, number> // lantai terakhir dilihat per gedung (hanya di memori halaman: refresh / login ulang = kembali ke bawaan)
  selectedId: string | null
  types: Record<DeviceType, boolean>
  query: string
  setBuilding: (id: string) => void
  setLevel: (level: number) => void
  select: (id: string | null, level?: number, buildingId?: string) => void
  toggleType: (t: DeviceType) => void
  setQuery: (q: string) => void
  rejected: string[] // id entitas yang baru ditolak server (kedip merah di peta, ~1,5 dtk)
  flashRejected: (ids: string[]) => void
  focus3d: { id: string; seq: number } | null
  requestFocus3d: (id: string) => void
}

export const useMapStore = create<MapState>((set) => ({
  view: 'peta',
  setView: (view) => set({ view }),
  sideTab: 'jelajah',
  setSideTab: (sideTab) => set({ sideTab, inspecting: false }),
  inspecting: false,
  openInspector: () => set({ inspecting: true }),
  statusFilter: 'all',
  setStatusFilter: (statusFilter) => set({ statusFilter }),
  toggleDownOnly: () => set((s) => ({ statusFilter: s.statusFilter === 'down' ? 'all' : 'down' })),
  searchFocusTick: 0,
  focusSearch: () => set((s) => ({ sideTab: 'jelajah', inspecting: false, searchFocusTick: s.searchFocusTick + 1 })),
  showCoverage: false,
  wallDb: 5,
  setCoverage: (showCoverage) => set({ showCoverage }),
  setWallDb: (wallDb) => set({ wallDb }),
  showLinks: true,
  showLabels: true,
  toggleView: (k) => set((s) => ({ [k]: !s[k] }) as Pick<MapState, typeof k>),
  buildingId: '',
  level: 0,
  levels: {},
  selectedId: null,
  types: { router: true, switch: true, ap: true, server: true },
  query: '',
  setBuilding: (buildingId) => set((s) => ({ buildingId, level: s.levels[buildingId] ?? 0, selectedId: null, inspecting: false })),
  setLevel: (level) => set((s) => ({ level, selectedId: null, inspecting: false, levels: s.buildingId ? { ...s.levels, [s.buildingId]: level } : s.levels })),
  // Memilih perangkat dari lantai lain ikut pindah lantai (seperti klik POI di peta bandara)
  select: (selectedId, level, buildingId) => set((s) => {
    const b = buildingId ?? s.buildingId, lv = level ?? (buildingId && buildingId !== s.buildingId ? s.levels[b] ?? 0 : s.level)
    return { selectedId, inspecting: selectedId !== null, level: lv, buildingId: b, levels: b ? { ...s.levels, [b]: lv } : s.levels }
  }),
  toggleType: (t) => set((s) => ({ types: { ...s.types, [t]: !s.types[t] } })),
  setQuery: (query) => set({ query }),
  rejected: [],
  // Hanya menghapus kedipnya sendiri: kedip yang lebih baru tidak dipotong timer yang lama
  flashRejected: (rejected) => {
    set({ rejected })
    setTimeout(() => set((s) => (s.rejected === rejected ? { rejected: [] } : s)), FLASH_MS)
  },
  focus3d: null,
  requestFocus3d: (id) => set((s) => ({ focus3d: { id, seq: (s.focus3d?.seq ?? 0) + 1 } })),
}))
