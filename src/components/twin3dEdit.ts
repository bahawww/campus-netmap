import { MercatorCoordinate } from 'maplibre-gl'
import type { Mode, Tool } from '../editorStore'
import { floorShape, inBuilding, type Guide, type Pt } from '../geo'
import type { Building } from '../types'
import type { DataState } from '../dataStore'
import type { TwinHit } from './twin3dGeom'
import type { Twin3dLayer } from './twin3dScene'

/** Alat editor yang tetap mengizinkan tampilan 3D aktif. */
export const EDIT_3D_TOOLS: ReadonlySet<Tool> = new Set<Tool>(['select', 'device', 'link', 'pin', 'ruler'])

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

/** Pemetaan murni dari hasil pick 3D + alat aktif menjadi aksi editor. */
export function mapTwin3dClick(params: {
  tool: Tool
  hit: TwinHit | null
  cableId?: string | null
  buildingId: string
  shiftKey: boolean
  toLngLat: (xy: Pt) => Pt
}): Twin3dClickAction {
  const { tool, hit, cableId, buildingId, shiftKey, toLngLat } = params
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
export interface Drag3d { ids: string[]; level: number; orig: Record<string, Pt>; startPt: Pt; lastEntries: [string, Pt][] | null; moved: boolean }
type DragLayer = Pick<Twin3dLayer, 'pickPlane' | 'setDragPreview'>
const OUT_3D = 'Perangkat tidak bisa keluar dari bentuk lantai'

export interface Drag3dFrameParams {
  layer: DragLayer | null | undefined
  point: { x: number; y: number } // piksel relatif kanvas (e.point)
  g: Drag3d
  building: Building
  toLngLat: ((xy: Pt) => Pt) | null | undefined
  setNotice: (n: string) => void
  // Disiapkan untuk snap 3D; belum dipakai (perilaku sama dengan sebelum seam)
  zoom: number
  snap: (raw: Pt, zoom: number, exclude?: string[]) => { p: Pt; guides: Guide[]; label: string } // = devicePt
  setSnapLabel: (label: string) => void
}

/** Satu frame seret: posisi baru + pratinjau, tanpa menulis ke store. null = kursor tidak mengenai bidang lantai. */
export function drag3dFrame(p: Drag3dFrameParams): { entries: [string, Pt][]; valid: boolean; level: number; guides: Guide[] } | null {
  const { layer, point, g, building, toLngLat, setNotice } = p
  const local = layer?.pickPlane(point, g.level)
  if (!layer || !local || !toLngLat) return null
  const entries = computeDrag3dEntries(g.orig, g.ids, g.startPt, toLngLat(local))
  const valid = canPlaceDevices3d(building, g.level, entries)
  g.lastEntries = entries
  layer.setDragPreview({ ids: entries.map(([id]) => id), pts: entries.map(([, q]) => q), valid })
  setNotice(valid ? '' : OUT_3D)
  return { entries, valid, level: g.level, guides: [] }
}

/** Akhir seret: buang pratinjau, satu tulisan ke store bila sudah bergerak. true = tersimpan. */
export function drag3dCommit(g: Drag3d, p: { layer: DragLayer | null | undefined; ds: Pick<DataState, 'moveDevices'>; setNotice: (n: string) => void }): boolean {
  p.layer?.setDragPreview(null)
  if (!g.moved || !g.lastEntries) return false
  const ok = p.ds.moveDevices(g.lastEntries)
  p.setNotice(ok ? '' : OUT_3D)
  return ok
}

/** Pemilih objek 3D (titik dalam piksel relatif kanvas, sama dengan e.point MapLibre). null = 3D tidak aktif. */
export type TwinPicker = (point: { x: number; y: number }, devicesOnly?: boolean) => TwinHit | null
let twinPicker: TwinPicker | null = null
export const setTwinPicker = (fn: TwinPicker | null) => { twinPicker = fn }
export const getTwinPicker = (): TwinPicker | null => twinPicker
