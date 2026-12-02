import { MercatorCoordinate } from 'maplibre-gl'
import type { Mode, Tool } from '../editorStore'
import { floorShape, inBuilding, type Pt } from '../geo'
import type { Building } from '../types'
import type { TwinHit } from './twin3dGeom'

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
