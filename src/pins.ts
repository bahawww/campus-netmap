import type { FeatureCollection, Point } from 'geojson'
import { create } from 'zustand'
import { elevation } from './links'

export const PIN_TITLE_MAX = 120
export const PIN_NOTE_MAX = 1000
export const PIN_Z_OFFSET = 1.6 // m di atas dasar lantai (SLAB_H 0.3 + 1.3): pin 3D kecil mengambang tipis di atas pelat

export type PinStatus = 'open' | 'resolved'

// Pose kamera 3D/2D saat pin dibuat; dipakai untuk memulihkan sudut pandang saat pin diklik
export interface PinView {
  center: [number, number]
  zoom: number
  pitch: number
  bearing: number
  explode: number
}

export interface SpatialPin {
  id: string
  building: string
  level: number
  pt: [number, number]
  title: string
  note: string
  status: PinStatus
  author: string
  createdAt: number
  view?: PinView
}

export interface NewPin {
  building: string
  level: number
  pt: [number, number]
  title: string
  note?: string
  view?: PinView
}

export type PinPatch = Partial<Pick<SpatialPin, 'title' | 'note' | 'pt' | 'view'>>

export const clampPinTitle = (raw: string, fallback = 'Pin isu'): string => {
  const s = raw.trim().slice(0, PIN_TITLE_MAX)
  return s || fallback
}

export const clampPinNote = (raw: string): string => raw.trim().slice(0, PIN_NOTE_MAX)

// Urutan daftar isu: aktif ('open') dulu, lalu terbaru dulu; seri diurutkan berdasarkan id
export function sortPins(pins: readonly SpatialPin[]): SpatialPin[] {
  return [...pins].sort((a, b) => {
    if (a.status !== b.status) return a.status === 'open' ? -1 : 1
    if (b.createdAt !== a.createdAt) return b.createdAt - a.createdAt
    return a.id.localeCompare(b.id)
  })
}

export function filterPins(pins: readonly SpatialPin[], opts: { status?: 'all' | PinStatus; building?: string } = {}): SpatialPin[] {
  const { status = 'all', building } = opts
  return sortPins(pins.filter((p) => (status === 'all' || p.status === status) && (!building || p.building === building)))
}

export function pinsToGeoJSON(pins: readonly SpatialPin[], keep: (p: SpatialPin) => boolean = () => true): FeatureCollection<Point> {
  return {
    type: 'FeatureCollection',
    features: pins.filter(keep).map((p) => ({
      type: 'Feature',
      properties: {
        id: p.id,
        building: p.building,
        level: p.level,
        title: p.title,
        status: p.status,
      },
      geometry: { type: 'Point', coordinates: p.pt },
    })),
  }
}

// Komponen tinggi pin 3D: z = z0 * explodeFactor(k) + off. Basement (level < 0) dilewati seperti perangkat 3D.
export function pinZParts(building: string, level: number): { z0: number; off: number } | null {
  if (level < 0) return null
  return { z0: elevation(building, level), off: PIN_Z_OFFSET }
}

export interface DraftPin {
  building: string
  level: number
  pt: [number, number]
  view?: PinView
}

interface PinUiState {
  placing: boolean
  showPins: boolean
  selectedPinId: string | null
  draftPin: DraftPin | null
  flyReq: { pin: SpatialPin; seq: number } | null
  setPlacing: (on: boolean) => void
  togglePlacing: () => void
  toggleShowPins: () => void
  selectPin: (id: string | null) => void
  setDraftPin: (draft: DraftPin | null) => void
  flyToPin: (pin: SpatialPin) => void
}

export const usePinUi = create<PinUiState>((set) => ({
  placing: false,
  showPins: true,
  selectedPinId: null,
  draftPin: null,
  flyReq: null,
  setPlacing: (placing) => set((s) => ({ placing, draftPin: placing ? null : s.draftPin })),
  togglePlacing: () => set((s) => ({ placing: !s.placing, draftPin: null, selectedPinId: null })),
  toggleShowPins: () => set((s) => ({ showPins: !s.showPins })),
  selectPin: (selectedPinId) => set({ selectedPinId, ...(selectedPinId ? { draftPin: null } : {}) }),
  setDraftPin: (draftPin) => set({ draftPin, ...(draftPin ? { selectedPinId: null } : {}) }),
  flyToPin: (pin) => set((s) => ({ selectedPinId: pin.id, draftPin: null, placing: false, showPins: true, flyReq: { pin, seq: (s.flyReq?.seq ?? 0) + 1 } })),
}))
