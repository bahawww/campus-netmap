import { create } from 'zustand'
import type { DeviceType } from './types'

interface MapState {
  level: number
  selectedId: string | null
  types: Record<DeviceType, boolean>
  query: string
  setLevel: (level: number) => void
  select: (id: string | null, level?: number) => void
  toggleType: (t: DeviceType) => void
  setQuery: (q: string) => void
}

export const useMapStore = create<MapState>((set) => ({
  level: 0,
  selectedId: null,
  types: { router: true, switch: true, ap: true },
  query: '',
  setLevel: (level) => set({ level, selectedId: null }),
  // Memilih perangkat dari lantai lain ikut pindah lantai (seperti klik POI di peta bandara)
  select: (selectedId, level) => set((s) => ({ selectedId, level: level ?? s.level })),
  toggleType: (t) => set((s) => ({ types: { ...s.types, [t]: !s.types[t] } })),
  setQuery: (query) => set({ query }),
}))
