import { create } from 'zustand'
import { undoManager } from './collab'
import { floorAbove, floorBelow } from './dataFloor'
import { useDataStore } from './dataStore'
import { activeBuilding, snapProviders, useEditor, type SnapProvider } from './editorStore'
import { bbox, floorShape, inBuilding, open, type Pt } from './geo'
import { useMapStore } from './store'
import { getTwinPicker } from './components/twin3dEdit'

// Alur kerja antar lantai: pindah lantai (PageUp/PageDown), pindahkan pilihan ke lantai lain, salin ke banyak lantai, onion skin.
const ed = () => useEditor.getState()
const level = () => useMapStore.getState().level

// Lantai tetangga gedung aktif: dir 1 = atas, -1 = bawah; undefined = tidak ada
export const neighborLevel = (dir: 1 | -1): number | undefined => {
  const b = activeBuilding()
  return b && (dir > 0 ? floorAbove(b, level()) : floorBelow(b, level()))
}

// Ganti lantai tanpa ganti alat; gambar setengah jadi dibuang (titiknya milik lantai lama)
export function stepFloor(dir: 1 | -1): boolean {
  const to = neighborLevel(dir)
  if (to === undefined) return false
  ed().cancelDraft()
  useMapStore.getState().setLevel(to)
  return true
}

// Ruangan + perangkat terpilih di lantai aktif gedung aktif (pintu/kabel tidak dipindah sendiri)
export function selectedItems() {
  const d = useDataStore.getState().data, b = activeBuilding()
  if (!d || !b) return { rooms: [], devices: [] }
  const ids = new Set(ed().selectedIds), lv = level()
  const mine = <F extends { properties: { id: string; building: string; level: number } }>(f: F) => ids.has(f.properties.id) && f.properties.building === b.id && f.properties.level === lv
  return { rooms: d.rooms.features.filter(mine), devices: d.devices.features.filter(mine) }
}

const skipReason = (id: string): string => {
  const r = useDataStore.getState().data?.rooms.features.find((f) => f.properties.id === id)?.properties
  return r?.kind === 'stair' ? 'tangga' : r?.locked ? 'terkunci' : 'di luar bentuk lantai'
}
const nameOf = (id: string) => {
  const d = useDataStore.getState().data
  return (d?.rooms.features.find((f) => f.properties.id === id) ?? d?.devices.features.find((f) => f.properties.id === id))?.properties.name || id
}

// Urutan aman: moveToLevel → setLevel → select (setLevel memangkas pilihan ke lantai baru)
export const moveSelectionFloor = (dir: 1 | -1) => moveSelectionTo(neighborLevel(dir))

export function moveSelectionTo(to: number | undefined): { moved: string[]; skipped: string[] } | null {
  const { rooms, devices } = selectedItems()
  if (to === undefined || !(rooms.length + devices.length)) return null
  const items = [...rooms, ...devices].map((f) => ({ id: f.properties.id }))
  const why = new Map(items.map((i) => [i.id, `${nameOf(i.id)} (${skipReason(i.id)})`])) // alasan dihitung sebelum data berubah
  const r = useDataStore.getState().moveToLevel(items, to)
  if (r.moved.length) {
    ed().cancelDraft()
    useMapStore.getState().setLevel(to)
    ed().select(r.moved)
  }
  ed().setNotice(r.skipped.length ? `${r.skipped.length} dilewati: ${r.skipped.map((id) => why.get(id)).join(', ')}` : '')
  return r
}

// Salin pilihan ke lantai lain gedung yang sama: posisi XY sama, tangga tidak ikut, kabel antar perangkat tersalin ikut dibuat ulang.
// Nama & IP baru dari bawaan addRooms/addDevices (inv 26). Satu undo untuk semua lantai.
export function copyToFloors(levels: number[]): { made: string[]; total: number; skipped: number } {
  const b = activeBuilding(), ds = useDataStore.getState()
  const { rooms, devices } = selectedItems()
  const targets = [...new Set(levels)].filter((l) => l !== level() && b?.floors.some((f) => f.level === l))
  const total = (rooms.length + devices.length) * targets.length
  if (!b || !total) return { made: [], total, skipped: total }
  const plain = rooms.filter((f) => f.properties.kind !== 'stair')
  const devIds = new Set(devices.map((f) => f.properties.id))
  const cables = (ds.data?.links ?? []).filter((l) => devIds.has(l.a) && devIds.has(l.b))
  const made: string[] = [], links: Parameters<typeof ds.addLinks>[0] = []
  undoManager.stopCapturing()
  ds.batch(() => {
    for (const lv of targets) {
      made.push(...ds.addRooms(b.id, lv, plain.map((f) => ({ pts: open(f.geometry.coordinates[0]), kind: f.properties.kind, name: f.properties.kind === 'room' ? undefined : f.properties.name }))))
      // saring muat di sini (predikat sama dengan addDevices) supaya id baru bisa dipetakan ke aslinya
      const shape = floorShape(b, lv)
      const fit = devices.filter((f) => inBuilding(f.geometry.coordinates as Pt, shape))
      const ids = ds.addDevices(b.id, lv, fit.map((f) => ({ type: f.properties.type, pt: f.geometry.coordinates as Pt, status: f.properties.status, ...(f.properties.txPower !== undefined ? { txPower: f.properties.txPower } : {}) })))
      made.push(...ids)
      if (ids.length !== fit.length) continue
      const map = new Map(fit.map((f, i) => [f.properties.id, ids[i]]))
      for (const l of cables) {
        const a = map.get(l.a), c = map.get(l.b)
        if (a && c) links.push({ a, b: c, kind: l.kind, ...(l.portA ? { portA: l.portA } : {}), ...(l.portB ? { portB: l.portB } : {}), ...(l.via?.length ? { via: l.via } : {}) })
      }
    }
    if (links.length) ds.addLinks(links)
  })
  undoManager.stopCapturing()
  return { made, total, skipped: total - made.length }
}

// Onion skin: ruangan + bentuk lantai di bawah sebagai garis putus-putus (2D, mode ruangan) dan target snap
const KEY = 'netmap.editor.onion.v1'
const load = () => { try { return localStorage.getItem(KEY) === '1' } catch { return false } }
export const useOnion = create<{ on: boolean; toggle: () => void }>((set, get) => ({
  on: load(),
  toggle: () => {
    const on = !get().on
    try { localStorage.setItem(KEY, on ? '1' : '0') } catch { /* mode privat: cukup di memori */ }
    set({ on })
  },
}))

// Lantai di bawah lantai aktif yang dibayangkan; undefined bila onion mati, bukan edit ruangan 2D, atau tidak ada lantai bawah
const onionFloor = () => {
  const { editing, mode } = ed()
  if (!useOnion.getState().on || !editing || mode !== 'rooms' || getTwinPicker()) return undefined
  const b = activeBuilding(), lo = b && floorBelow(b, level())
  return b && lo !== undefined ? { b, lo } : undefined
}
export function onionRooms(): Pt[][] {
  const o = onionFloor()
  return o ? (useDataStore.getState().data?.rooms.features ?? []).filter((f) => f.properties.building === o.b.id && f.properties.level === o.lo).map((f) => open(f.geometry.coordinates[0])) : []
}
export const onionOutline = (): Pt[] | null => { const o = onionFloor(); return o ? floorShape(o.b, o.lo).outline : null }

export const onionSnap: SnapProvider = {
  boxes: () => onionRooms().map(bbox),
  points: () => onionRooms().flatMap((r) => r.map((p) => ({ p, label: 'Sudut lantai bawah' }))),
}
// Terdaftar hanya selama onion menyala
const sync = (on: boolean) => {
  const i = snapProviders.indexOf(onionSnap)
  if (on && i < 0) snapProviders.push(onionSnap)
  else if (!on && i >= 0) snapProviders.splice(i, 1)
}
sync(useOnion.getState().on)
useOnion.subscribe((s) => sync(s.on))
