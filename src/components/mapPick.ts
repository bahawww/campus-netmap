import type { Tool } from '../editorStore'
import type { Pt } from '../geo'
import type { TwinHit } from './twin3dGeom'

export interface PickFeature {
  layer: { id: string }
  properties?: Record<string, unknown> | null
}

export type PickPurpose = 'click' | 'grab' | 'hover'

export interface PickInput {
  feats: readonly PickFeature[]
  twin: TwinHit | null
  cable: (floorLevel?: number) => string | null
  purpose: PickPurpose
  editing: boolean
  tool: Tool
  sim: boolean
  show3d: boolean
  overview: boolean
  bmode: boolean
  buildingId: string
  level: number
  selectedIds: readonly string[]
  /** A1a: fitur mentah `e.features` untuk hover kabel 3D (diseragamkan ke `feats` di A1b). */
  rawFeats?: readonly PickFeature[]
  /** A1a: visibilitas kabel untuk hover 3D (`onMouseMove` melewati pick kabel saat kabel disembunyikan). */
  showLinks?: boolean
  /** A1a: panggilan `layer.pick` penuh kedua pada hover 3D untuk memperoleh level lantai (dihapus di A1b). */
  twinFloor?: () => TwinHit | null
}

export type PickTarget =
  | { kind: 'device'; id: string; level: number | null; building: string | null }
  | { kind: 'cable'; id: string; level: number | null; building: string | null }
  | { kind: 'door'; id: string; level: number | null; building: string | null }
  | { kind: 'room'; id: string; level: number | null; building: string | null }
  | { kind: 'pin'; id: string; level: number | null; building: string | null }
  | { kind: 'riser'; id: string | null; level: number | null; building: string | null }
  | { kind: 'floor'; id: null; level: number; building: string; floorKind: 'slab' | 'stair' | 'ghost'; at: Pt }
  | { kind: 'mass'; id: string; level: number | null; building: string }
  | { kind: 'building'; id: string; level: number | null; building: string }
  | { kind: 'none'; id: null; level: null; building: null }

const NONE: PickTarget = { kind: 'none', id: null, level: null, building: null }

const isDev = (x: PickFeature): boolean => x.layer.id === 'devices' || x.layer.id === 'devices-hit'
const isBld = (x: PickFeature): boolean => x.layer.id === 'bld-fill' || x.layer.id === 'bld-fill-near'

const str = (p: Record<string, unknown> | null | undefined, k: string): string | undefined => {
  const v = p?.[k]
  return typeof v === 'string' ? v : undefined
}

const num = (p: Record<string, unknown> | null | undefined, k: string): number | undefined => {
  const v = p?.[k]
  return typeof v === 'number' ? v : undefined
}

function resolveHover(input: PickInput): PickTarget {
  const { feats, twin, cable, editing, tool, show3d, buildingId } = input
  if (show3d) {
    if (twin?.kind === 'device') {
      return { kind: 'device', id: twin.id, level: twin.level, building: buildingId }
    }
    const raw = input.rawFeats ?? feats
    // PERILAKU LAMA (perbedaan 2 & 3): hover 3D memakai e.features mentah dan pick kedua untuk level lantai
    if ((input.showLinks ?? true) && !raw.some(isDev)) {
      const floorHit = input.twinFloor ? input.twinFloor() : twin
      const floorLevel = floorHit && floorHit.kind !== 'device' ? floorHit.level : undefined
      const cid = cable(floorLevel)
      if (cid) return { kind: 'cable', id: cid, level: null, building: null }
    }
    return NONE
  }
  // PERILAKU LAMA (perbedaan 4): hover 2D mode edit hanya mengenali perangkat dan ruangan
  if (!editing || tool !== 'select') return NONE
  const dev = feats.find((x) => isDev(x) && str(x.properties, 'building') === buildingId)
  const room = dev ? undefined : feats.find((x) => x.layer.id === 'rooms-fill' && str(x.properties, 'building') === buildingId)
  const hit = dev ?? room
  const id = str(hit?.properties, 'id')
  if (!hit || !id) return NONE
  return {
    kind: dev ? 'device' : 'room',
    id,
    level: num(hit.properties, 'level') ?? null,
    building: buildingId,
  }
}

function resolveGrab(input: PickInput): PickTarget {
  const { feats, twin, editing, bmode, tool, show3d, buildingId, level, selectedIds } = input
  if (!editing || bmode || tool !== 'select') return NONE
  // PERILAKU LAMA (perbedaan 5): seret 3D hanya mengenal perangkat
  if (show3d) {
    return twin?.kind === 'device'
      ? { kind: 'device', id: twin.id, level: twin.level, building: buildingId }
      : NONE
  }
  const dev = feats.find((x) => isDev(x) && str(x.properties, 'building') === buildingId && num(x.properties, 'level') === level)
  const devId = str(dev?.properties, 'id')
  if (devId) return { kind: 'device', id: devId, level, building: buildingId }
  if (selectedIds.length === 1 && feats.some((x) => x.layer.id === 'links-hit' && str(x.properties, 'id') === selectedIds[0])) {
    return { kind: 'cable', id: selectedIds[0], level: null, building: null }
  }
  const room = feats.find((x) => {
    if (x.layer.id !== 'rooms-fill') return false
    const rid = str(x.properties, 'id')
    return !!rid && selectedIds.includes(rid)
  })
  const roomId = str(room?.properties, 'id')
  if (roomId) {
    return {
      kind: 'room',
      id: roomId,
      level: num(room?.properties, 'level') ?? null,
      building: str(room?.properties, 'building') ?? null,
    }
  }
  return NONE
}

function resolveClick(input: PickInput): PickTarget {
  const { feats, twin, cable, editing, tool, sim, show3d, overview, bmode, buildingId } = input
  const devFeat = feats.find(isDev)
  const devProp = devFeat?.properties
  const devId = devFeat ? str(devProp, 'id') : (show3d && twin?.kind === 'device' ? twin.id : undefined)
  const devLevel = devFeat ? (num(devProp, 'level') ?? null) : (show3d && twin?.kind === 'device' ? twin.level : null)
  const devBuilding = devFeat ? (str(devProp, 'building') ?? null) : (show3d && twin?.kind === 'device' ? buildingId : null)
  const hasDev = !!devFeat || (show3d && twin?.kind === 'device')

  if (show3d && !hasDev && !editing) {
    const floorLevel = twin && twin.kind !== 'device' ? twin.level : undefined
    const cid = cable(floorLevel)
    if (cid) return { kind: 'cable', id: cid, level: null, building: null }
  }

  const pinHit = feats.find((x) => x.layer.id === 'pins-hit')
  if (pinHit && !sim && (!editing || tool === 'select')) {
    const pid = str(pinHit.properties, 'id')
    if (pid) {
      return {
        kind: 'pin',
        id: pid,
        level: num(pinHit.properties, 'level') ?? null,
        building: str(pinHit.properties, 'building') ?? null,
      }
    }
  }

  const f = feats.find((x) => x.layer.id === 'doors-hit')
    ?? feats.find((x) => x.layer.id === 'links-hit')
    ?? feats.find((x) => x.layer.id === 'rooms-fill')
  const fId = str(f?.properties, 'id')
  const id = devFeat ? devId : (show3d && twin?.kind === 'device' ? twin.id : fId)

  if (sim) {
    if (hasDev && id) return { kind: 'device', id, level: devLevel, building: devBuilding }
    const lk = feats.find((x) => x.layer.id === 'links-hit')
    const lid = str(lk?.properties, 'id')
    if (lid) return { kind: 'cable', id: lid, level: null, building: null }
    return NONE
  }

  const rs = feats.find((x) => x.layer.id === 'riser-dot')
  if (rs && !hasDev && (!editing || tool === 'select')) {
    return {
      kind: 'riser',
      id: str(rs.properties, 'other') ?? null,
      level: num(rs.properties, 'otherLevel') ?? null,
      building: str(rs.properties, 'otherBuilding') ?? null,
    }
  }

  const bf = feats.find(isBld)
  const bfId = str(bf?.properties, 'id')

  if (!editing) {
    if (show3d && twin && twin.kind !== 'device' && !hasDev) {
      return { kind: 'floor', id: null, level: twin.level, building: buildingId, floorKind: twin.kind, at: twin.at }
    }
    const mass = feats.find((x) => x.layer.id.startsWith('bld-3d'))
    if (mass && !hasDev) {
      const mid = str(mass.properties, 'id') ?? ''
      return { kind: 'mass', id: mid, level: num(mass.properties, 'level') ?? null, building: mid }
    }
    if (hasDev && devId) {
      return { kind: 'device', id: devId, level: devLevel, building: devBuilding }
    }
    if (bfId && (overview || bfId !== buildingId)) {
      return { kind: 'building', id: bfId, level: null, building: bfId }
    }
    return NONE
  }

  if (show3d && !overview) {
    if (tool === 'link') {
      return twin?.kind === 'device'
        ? { kind: 'device', id: twin.id, level: twin.level, building: buildingId }
        : NONE
    }
    if (tool === 'device') {
      if (twin?.kind === 'device') {
        return { kind: 'device', id: twin.id, level: twin.level, building: buildingId }
      }
      if (twin) {
        return { kind: 'floor', id: null, level: twin.level, building: buildingId, floorKind: twin.kind, at: twin.at }
      }
      return NONE
    }
    if (tool === 'select') {
      if (twin?.kind === 'device') {
        return { kind: 'device', id: twin.id, level: twin.level, building: buildingId }
      }
      if (!hasDev) {
        // PERILAKU LAMA (perbedaan 1): pick kabel edit 3D tidak mengirim floorLevel
        const cid = cable()
        if (cid) return { kind: 'cable', id: cid, level: null, building: null }
      }
      if (twin) {
        return { kind: 'floor', id: null, level: twin.level, building: buildingId, floorKind: twin.kind, at: twin.at }
      }
      return NONE
    }
    return NONE
  }

  const fb = hasDev ? devBuilding : str(f?.properties, 'building')
  if (fb && fb !== buildingId && tool === 'select') {
    return { kind: 'building', id: fb, level: null, building: fb }
  }
  if (bmode && tool === 'select') {
    return bfId && bfId !== buildingId ? { kind: 'building', id: bfId, level: null, building: bfId } : NONE
  }
  if (tool === 'link') {
    return hasDev && devId ? { kind: 'device', id: devId, level: devLevel, building: devBuilding } : NONE
  }
  if (tool === 'select') {
    if (!id && bfId && bfId !== buildingId) {
      return { kind: 'building', id: bfId, level: null, building: bfId }
    }
    if (hasDev && devId) {
      return { kind: 'device', id: devId, level: devLevel, building: devBuilding }
    }
    if (!hasDev && f && fId) {
      const fLevel = num(f.properties, 'level') ?? null
      const fBuilding = str(f.properties, 'building') ?? null
      if (f.layer.id === 'doors-hit') return { kind: 'door', id: fId, level: fLevel, building: fBuilding }
      if (f.layer.id === 'links-hit') return { kind: 'cable', id: fId, level: null, building: null }
      return { kind: 'room', id: fId, level: fLevel, building: fBuilding }
    }
    return NONE
  }
  return NONE
}

/** Menentukan target klik, seret, atau hover pada peta tanpa efek samping. */
export function resolvePick(input: PickInput): PickTarget {
  switch (input.purpose) {
    case 'click':
      return resolveClick(input)
    case 'grab':
      return resolveGrab(input)
    case 'hover':
      return resolveHover(input)
    default: {
      const _exhaustive: never = input.purpose
      return _exhaustive
    }
  }
}
