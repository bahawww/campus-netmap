// Panel layer editor: tampil/kunci per kategori saat mengedit lantai padat (seperti layer Figma/CAD).
// State ini milik tampilan tiap pengguna (localStorage), BUKAN data: beda dengan properti `locked` per ruangan.
import { create } from 'zustand'

export const CATS = ['room', 'corridor', 'stair', 'void', 'door', 'device', 'link', 'label', 'plan'] as const
export type LayerCat = (typeof CATS)[number]
export interface LayerState { visible: boolean; locked: boolean }
export type Layers = Record<LayerCat, LayerState>

export const CAT_LABEL: Record<LayerCat, string> = {
  room: 'Ruangan', corridor: 'Koridor', stair: 'Tangga', void: 'Void', door: 'Pintu', device: 'Perangkat', link: 'Kabel', label: 'Label peta', plan: 'Denah latar',
}

const KEY = 'netmap.editorLayers'
const fresh = (): Layers => Object.fromEntries(CATS.map((c) => [c, { visible: true, locked: false }])) as Layers

function read(): Layers {
  const base = fresh()
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Record<LayerCat, Partial<LayerState>>> | null
    if (raw && typeof raw === 'object') for (const c of CATS) { const r = raw[c]; if (r) base[c] = { visible: r.visible !== false, locked: r.locked === true } }
  } catch { /* storage diblokir/rusak: pakai bawaan */ }
  return base
}
const save = (l: Layers) => { try { localStorage.setItem(KEY, JSON.stringify(l)) } catch { /* abaikan */ } }

interface LayerStore {
  layers: Layers
  set: (c: LayerCat, p: Partial<LayerState>) => void
  reset: () => void
}
export const useEditorLayers = create<LayerStore>((set, get) => ({
  layers: read(),
  set: (c, p) => { const layers = { ...get().layers, [c]: { ...get().layers[c], ...p } }; save(layers); set({ layers }) },
  reset: () => { const layers = fresh(); save(layers); set({ layers }) },
}))

const L = () => useEditorLayers.getState().layers
export const isVisible = (c: LayerCat, l: Layers = L()) => l[c].visible
export const isPickable = (c: LayerCat, l: Layers = L()) => l[c].visible && !l[c].locked

// Kategori objek: ruangan (kind), pintu (punya `room` + `width`), kabel (punya a/b), perangkat (punya `type`)
export function categoryOf(f: { properties?: object } | object): LayerCat {
  const p = ((f as { properties?: object }).properties ?? f) as Record<string, unknown>
  if (p.kind === 'room' || p.kind === 'corridor' || p.kind === 'stair' || p.kind === 'void') return p.kind
  if ('a' in p && 'b' in p) return 'link'
  if ('width' in p && 'room' in p) return 'door'
  return 'device'
}

type RoomLike = { properties: { kind: string; building: string; level: number }; geometry: { coordinates: number[][][] } }
// Void = bukaan di pelat lantai: cincin dalam (berlawanan arah). Layer Void disembunyikan = tanpa lubang
export const voidRingsOf = (rooms: readonly RoomLike[], bid: string, lv: number, voidHidden: boolean) =>
  voidHidden ? [] : rooms.filter((f) => f.properties.kind === 'void' && f.properties.building === bid && f.properties.level === lv).map((f) => [...f.geometry.coordinates[0]].reverse())
// Yang tampak lewat Void lantai ini: isi lantai di bawahnya, kecuali kategori yang disembunyikan; kosong bila Void sendiri disembunyikan atau lantai ini tanpa Void
export const belowRoomsOf = <F extends RoomLike>(rooms: readonly F[], bid: string, lv: number, hid: (c: LayerCat) => boolean): F[] =>
  hid('void') || !rooms.some((f) => f.properties.kind === 'void' && f.properties.building === bid && f.properties.level === lv)
    ? []
    : rooms.filter((f) => f.properties.building === bid && f.properties.level === lv - 1 && f.properties.kind !== 'void' && !hid(categoryOf(f)))

// Lapisan peta yang seluruhnya satu kategori (rooms-fill bergantung jenis fitur: dicek per fitur lewat categoryOf)
const LAYER_CAT: Record<string, LayerCat> = { 'devices-hit': 'device', devices: 'device', 'riser-dot': 'link', 'links-hit': 'link', 'doors-hit': 'door' }
export const pickableLayer = (id: string, l: Layers = L()) => { const c = LAYER_CAT[id]; return !c || isPickable(c, l) }
// Fitur hasil klik peta: lolos kalau lapisannya dan (untuk ruangan) jenisnya masih bisa dipilih
export const pickableHit = (x: { layer: { id: string }; properties?: object | null }, l: Layers = L()) =>
  pickableLayer(x.layer.id, l) && (x.layer.id !== 'rooms-fill' || isPickable(categoryOf({ properties: x.properties ?? {} }), l))
