import { create } from 'zustand'
import type { MapRef } from 'react-map-gl/maplibre'

// Slot bilah atas editor. Shell boleh mendaftarkan elemen di topbar 56 px (desk) atau
// pengganti header ponsel (phone); tanpa slot, bilah tampil di dalam area peta.
export const useEditorBarHost = create<{ desk: HTMLElement | null; phone: HTMLElement | null }>(() => ({ desk: null, phone: null }))

// Instans peta aktif untuk kontrol zoom editor (diisi ContextMenu, yang hidup di dalam MapView)
type MapInst = ReturnType<MapRef['getMap']>
export const useEditorMap = create<{ map: MapInst | null }>(() => ({ map: null }))
