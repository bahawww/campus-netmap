import { create } from 'zustand'
import type { DeviceType } from './types'

interface MapState {
  view: 'peta' | 'topologi' | 'monitoring'
  setView: (v: 'peta' | 'topologi' | 'monitoring') => void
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
}

export const useMapStore = create<MapState>((set) => ({
  view: 'peta',
  setView: (view) => set({ view }),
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
  setBuilding: (buildingId) => set((s) => ({ buildingId, level: s.levels[buildingId] ?? 0, selectedId: null })),
  setLevel: (level) => set((s) => ({ level, selectedId: null, levels: s.buildingId ? { ...s.levels, [s.buildingId]: level } : s.levels })),
  // Memilih perangkat dari lantai lain ikut pindah lantai (seperti klik POI di peta bandara)
  select: (selectedId, level, buildingId) => set((s) => {
    const b = buildingId ?? s.buildingId, lv = level ?? (buildingId && buildingId !== s.buildingId ? s.levels[b] ?? 0 : s.level)
    return { selectedId, level: lv, buildingId: b, levels: b ? { ...s.levels, [b]: lv } : s.levels }
  }),
  toggleType: (t) => set((s) => ({ types: { ...s.types, [t]: !s.types[t] } })),
  setQuery: (query) => set({ query }),
}))
