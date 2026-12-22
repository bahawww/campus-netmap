import { create } from 'zustand'
import type { Building, DeviceProps, DeviceType, Link } from './types'

export type StatusFilter = 'all' | 'down'
const FLASH_MS = 1500
let lastFocus3dSeq = 0

export function deviceMatchesVlan(p: Pick<DeviceProps, 'mgmtVlan' | 'portInfo'>, vid: number | null): boolean {
  if (vid === null) return true
  if (p.mgmtVlan === vid) return true
  const target = String(vid)
  for (const info of Object.values(p.portInfo ?? {})) {
    const raw = info?.vlan?.trim()
    if (!raw) continue
    if (raw === target || raw.split(/[\s,/]+/).some((tok) => tok === target)) return true
  }
  return false
}

export function linkMatchesVlan(l: Pick<Link, 'vlans' | 'a' | 'b'>, vid: number | null, matchedDevIds?: ReadonlySet<string>): boolean {
  if (vid === null) return true
  if (l.vlans && l.vlans.length > 0) return l.vlans.includes(vid)
  return !!matchedDevIds && matchedDevIds.has(l.a) && matchedDevIds.has(l.b)
}

export function buildingMatchesSite(b: Pick<Building, 'site'>, site: string | null): boolean {
  if (site === null || site === '') return true
  return (b.site?.trim() || '') === site.trim()
}

interface MapState {
  view: 'peta' | 'topologi'
  setView: (v: 'peta' | 'topologi') => void
  closeInspector: () => void
  inspecting: boolean
  openInspector: () => void
  statusFilter: StatusFilter
  setStatusFilter: (statusFilter: StatusFilter) => void
  toggleDownOnly: () => void
  vlanFilter: number | null
  setVlanFilter: (vid: number | null) => void
  siteFilter: string | null
  setSiteFilter: (site: string | null) => void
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
  campusSel: string | null // gedung terpilih di level Kampus (kartu status terbuka, belum masuk)
  setCampusSel: (id: string | null) => void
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
  clearFocus3d: () => void
}

export const useMapStore = create<MapState>((set) => ({
  view: 'peta',
  setView: (view) => set({ view }),
  closeInspector: () => set({ inspecting: false }),
  inspecting: false,
  openInspector: () => set({ inspecting: true }),
  statusFilter: 'all',
  setStatusFilter: (statusFilter) => set({ statusFilter }),
  toggleDownOnly: () => set((s) => ({ statusFilter: s.statusFilter === 'down' ? 'all' : 'down' })),
  vlanFilter: null,
  setVlanFilter: (vlanFilter) => set({ vlanFilter }),
  siteFilter: null,
  setSiteFilter: (siteFilter) => set({ siteFilter }),
  searchFocusTick: 0,
  focusSearch: () => set((s) => ({ inspecting: false, searchFocusTick: s.searchFocusTick + 1 })),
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
  campusSel: null,
  setCampusSel: (campusSel) => set({ campusSel }),
  types: { router: true, switch: true, ap: true, server: true, ups: true, patch: true },
  query: '',
  setBuilding: (buildingId) => set((s) => ({ buildingId, campusSel: null, level: s.levels[buildingId] ?? 0, selectedId: null, inspecting: false })),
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
  requestFocus3d: (id) => set((s) => {
    lastFocus3dSeq = Math.max(lastFocus3dSeq, s.focus3d?.seq ?? 0) + 1
    return { focus3d: { id, seq: lastFocus3dSeq } }
  }),
  clearFocus3d: () => set((s) => (s.focus3d === null ? s : { focus3d: null })),
}))
