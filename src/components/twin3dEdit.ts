import { MercatorCoordinate } from 'maplibre-gl'
import { create } from 'zustand'
import type { Mode, Tool } from '../editorStore'
import { distM, floorShape, inBuilding, pointInRing, type Guide, type Pt } from '../geo'
import type { Building } from '../types'
import type { Data, DataState } from '../dataStore'
import type { TwinHit } from './twin3dGeom'
import type { Twin3dLayer } from './twin3dScene'

/** Alat editor yang tetap mengizinkan tampilan 3D aktif. */
export const EDIT_3D_TOOLS: ReadonlySet<Tool> = new Set<Tool>(['select', 'device', 'link', 'ruler'])

/** Edit sedang tampil 3D (diisi MapView): dok hanya menampilkan EDIT_3D_TOOLS. */
export const useEdit3d = create<{ on: boolean }>(() => ({ on: false }))

/** Mengizinkan 3D saat tidak mengedit, atau saat mengedit dengan alat select/device/link/pin/ruler di mode ruangan. */
export function canEditIn3d(editing: boolean, tool: Tool, mode: Mode, focus: boolean, planMove: boolean): boolean {
  return !editing || (EDIT_3D_TOOLS.has(tool) && mode !== 'building' && !focus && !planMove)
}

/** Konversi balik dari meter lokal (bingkai `localFrame`) ke `[lng, lat]`. */
export function toLngLatFrame(anchor: Pt): (xy: Pt) => Pt {
  const o = MercatorCoordinate.fromLngLat(anchor, 0)
  const s = o.meterInMercatorCoordinateUnits()
  return ([x, y]) => {
    const ll = new MercatorCoordinate(o.x + x * s, o.y - y * s, 0).toLngLat()
    return [ll.lng, ll.lat]
  }
}

export type Twin3dClickAction =
  | { type: 'none' }
  | { type: 'select'; ids: string[]; toggle: boolean }
  | { type: 'clear' }
  | { type: 'addDevice'; buildingId: string; level: number; pt: Pt }
  | { type: 'linkClick'; deviceId: string }
  | { type: 'selectRoom'; id: string; level: number; toggle: boolean } // pemanggil pindah ke `level` dulu bila beda

type RoomFeat = Pick<Data['rooms']['features'][number], 'properties' | 'geometry'>

/** Pemetaan murni dari hasil pick 3D + alat aktif menjadi aksi editor. */
export function mapTwin3dClick(params: {
  tool: Tool
  hit: TwinHit | null
  cableId?: string | null
  buildingId: string
  shiftKey: boolean
  toLngLat: (xy: Pt) => Pt
  rooms?: RoomFeat[] // ruangan yang boleh dipilih (layer tersembunyi/terkunci sudah disaring pemanggil); kosong = klik pelat mengosongkan pilihan
}): Twin3dClickAction {
  const { tool, hit, cableId, buildingId, shiftKey, toLngLat, rooms } = params
  if (tool === 'link') {
    return hit?.kind === 'device' ? { type: 'linkClick', deviceId: hit.id } : { type: 'none' }
  }
  if (tool === 'device') {
    if (hit && (hit.kind === 'slab' || hit.kind === 'ghost')) {
      return { type: 'addDevice', buildingId, level: hit.level, pt: toLngLat(hit.at) }
    }
    return { type: 'none' }
  }
  if (tool === 'select') {
    if (hit?.kind === 'device') return { type: 'select', ids: [hit.id], toggle: shiftKey }
    if (cableId) return { type: 'select', ids: [cableId], toggle: shiftKey }
    if (hit && rooms?.length) {
      const p = toLngLat(hit.at)
      const r = rooms.find((f) => f.properties.building === buildingId && f.properties.level === hit.level && pointInRing(p, f.geometry.coordinates[0] as Pt[]))
      if (r) return { type: 'selectRoom', id: r.properties.id, level: hit.level, toggle: shiftKey }
    }
    return { type: 'clear' }
  }
  return { type: 'none' }
}

/** Hitung posisi baru perangkat hasil seret di bidang lantai tanpa menulis ke store. */
export function computeDrag3dEntries(
  orig: Record<string, Pt>,
  ids: string[],
  startPt: Pt,
  curPt: Pt,
): [string, Pt][] {
  const dx = curPt[0] - startPt[0]
  const dy = curPt[1] - startPt[1]
  return ids.map((id) => [id, [orig[id][0] + dx, orig[id][1] + dy]])
}

/** Cek apakah seluruh posisi perangkat baru masih berada di dalam `floorShape` lantainya. */
export function canPlaceDevices3d(building: Building, level: number, entries: [string, Pt][]): boolean {
  const shape = floorShape(building, level)
  return entries.every(([, p]) => inBuilding(p, shape))
}

// Seret perangkat di 3D. Modul ini sengaja tanpa impor store (uji properti memuatnya tanpa stub WebSocket): store disuntikkan pemanggil.
// target = lantai tujuan saat kursor di atas pelat lantai lain (undefined/level = lantai asal)
export interface Drag3d { ids: string[]; level: number; orig: Record<string, Pt>; startPt: Pt; lastEntries: [string, Pt][] | null; moved: boolean; target?: number }
type DragLayer = Pick<Twin3dLayer, 'pickPlane' | 'setDragPreview' | 'setEditGuides' | 'slabLevelAt'>
const OUT_3D = 'Perangkat tidak bisa keluar dari bentuk lantai'
const fmtM = (m: number) => m.toFixed(2).replace('.', ',') + ' m'

export interface Drag3dFrameParams {
  layer: DragLayer | null | undefined
  point: { x: number; y: number } // piksel relatif kanvas (e.point)
  g: Drag3d
  building: Building
  toLngLat: ((xy: Pt) => Pt) | null | undefined
  setNotice: (n: string) => void
  zoom: number
  snap: (raw: Pt, zoom: number, exclude?: string[], level?: number) => { p: Pt; guides: Guide[]; label: string } // = devicePt (argumen level meneruskan lantai target eksplisit)
  setSnapLabel: (label: string) => void
}

/** Satu frame seret: posisi baru (snap + pindah lantai) + pratinjau, tanpa menulis ke store. null = kursor tidak mengenai bidang lantai. */
export function drag3dFrame(p: Drag3dFrameParams): { entries: [string, Pt][]; valid: boolean; level: number; guides: Guide[] } | null {
  const { layer, point, g, building, toLngLat, setNotice, zoom, snap, setSnapLabel } = p
  if (!layer || !toLngLat) return null
  const over = layer.slabLevelAt(point, g.level)
  let level = over ?? g.level
  let local = layer.pickPlane(point, level)
  if (!local && level !== g.level) { level = g.level; local = layer.pickPlane(point, level) }
  if (!local) return null
  const cur = toLngLat(local), lead = g.orig[g.ids[0]]
  const raw: Pt = [lead[0] + cur[0] - g.startPt[0], lead[1] + cur[1] - g.startPt[1]]
  // Target snap (tembok, sejajar, grid) menerima lantai target eksplisit agar tidak bergantung pada useMapStore.level
  const s = level === g.level ? snap(raw, zoom, g.ids, level) : { p: raw, guides: [] as Guide[], label: '' }
  const entries = computeDrag3dEntries(g.orig, g.ids, lead, s.p)
  const valid = canPlaceDevices3d(building, level, entries)
  const cross = level !== g.level
  // Tidak muat di lantai tujuan: lepas = tidak ada tulisan (perangkat tetap di tempat asal)
  g.lastEntries = cross && !valid ? null : entries
  g.target = level
  layer.setDragPreview({ ids: g.ids, pts: entries.map(([, q]) => q), valid, level })
  layer.setEditGuides(s.guides, level, cross ? { pt: s.p, from: g.level } : null)
  const where = cross ? 'Ke ' + (building.floors.find((f) => f.level === level)?.name ?? `Lantai ${level + 1}`) : s.label
  setSnapLabel((where ? where + ', ' : '') + 'Δ ' + fmtM(distM(lead, s.p)))
  setNotice(valid ? '' : OUT_3D)
  return { entries, valid, level, guides: s.guides }
}

/** Esc saat menyeret: buang pratinjau tanpa menulis. `moved` tetap supaya pemanggil membereskan label/panduan seperti biasa. */
export function drag3dCancel(g: Drag3d, p: { layer: DragLayer | null | undefined }) {
  g.lastEntries = null
  g.target = undefined
  p.layer?.setDragPreview(null)
  p.layer?.setEditGuides(null, g.level)
}

/** Akhir seret: buang pratinjau, satu tulisan ke store bila sudah bergerak. Lantai lain = moveToLevel lalu pindah lantai aktif. true = tersimpan. */
export function drag3dCommit(g: Drag3d, p: { layer: DragLayer | null | undefined; ds: Pick<DataState, 'moveDevices' | 'moveToLevel'>; setNotice: (n: string) => void; setLevel?: (level: number) => void }): boolean {
  p.layer?.setDragPreview(null)
  p.layer?.setEditGuides(null, g.level)
  if (!g.moved || !g.lastEntries) return false
  if (g.target !== undefined && g.target !== g.level) {
    const r = p.ds.moveToLevel(g.lastEntries.map(([id, pt]) => ({ id, pt })), g.target)
    p.setNotice(r.skipped.length ? `${r.skipped.length} perangkat tidak bisa dipindah ke lantai itu` : '')
    if (r.moved.length) p.setLevel?.(g.target) // urutan aman: moveToLevel → setLevel (pilihan di lantai baru tetap)
    return r.moved.length > 0
  }
  const ok = p.ds.moveDevices(g.lastEntries)
  p.setNotice(ok ? '' : OUT_3D)
  return ok
}

/** Akhir seret 3D dari MapView: Esc = buang pratinjau tanpa tulis (undo tidak disentuh), selain itu simpan. */
export function drag3dEnd(g: Drag3d, cancel: boolean, p: Parameters<typeof drag3dCommit>[1]): boolean {
  if (!cancel) return drag3dCommit(g, p)
  drag3dCancel(g, p)
  p.setNotice('')
  return false
}

/** Pemilih objek 3D (titik dalam piksel relatif kanvas, sama dengan e.point MapLibre). null = 3D tidak aktif. */
export type TwinPicker = (point: { x: number; y: number }, devicesOnly?: boolean) => TwinHit | null
let twinPicker: TwinPicker | null = null
export const setTwinPicker = (fn: TwinPicker | null) => { twinPicker = fn }
export const getTwinPicker = (): TwinPicker | null => twinPicker
