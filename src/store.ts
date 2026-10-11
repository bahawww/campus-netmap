import { create } from 'zustand'
import type { DeviceType } from './types'

interface MapState {
  showLinks: boolean
  showLabels: boolean
  toggleView: (k: 'showLinks' | 'showLabels') => void
  buildingId: string
  level: number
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
  showLinks: true,
  showLabels: true,
  toggleView: (k) => set((s) => ({ [k]: !s[k] }) as Pick<MapState, typeof k>),
  buildingId: '',
  level: 0,
  selectedId: null,
  types: { router: true, switch: true, ap: true, server: true },
  query: '',
  setBuilding: (buildingId) => set({ buildingId, level: 0, selectedId: null }),
  setLevel: (level) => set({ level, selectedId: null }),
  // Memilih perangkat dari lantai lain ikut pindah lantai (seperti klik POI di peta bandara)
  select: (selectedId, level, buildingId) => set((s) => ({ selectedId, level: level ?? s.level, buildingId: buildingId ?? s.buildingId })),
  toggleType: (t) => set((s) => ({ types: { ...s.types, [t]: !s.types[t] } })),
  setQuery: (query) => set({ query }),
}))
