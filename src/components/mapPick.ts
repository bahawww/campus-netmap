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
  /** Visibilitas kabel untuk hover 3D (melewati pick kabel saat kabel disembunyikan). */
  showLinks?: boolean
  /** Ketersediaan bingkai koordinat 3D (`toLngLat3d`) untuk jalur edit 3D; bawaan `true`. */
  toLngLat3d?: boolean
  /** Zoom di bawah FLOOR_ZOOM pada mode twin: yang dipilih gedung, bukan kabel/perangkat di atasnya. */
  far?: boolean
}

export type PickTarget =
  | { kind: 'device'; id: string; level: number | null; building: string | null }
  | { kind: 'cable'; id: string; level: number | null; building: string | null }
  | { kind: 'door'; id: string; level: number | null; building: string | null }
  | { kind: 'room'; id: string; level: number | null; building: string | null }
  | { kind: 'riser'; id: string | null; level: number | null; building: string | null }
  | { kind: 'floor'; id: null; level: number; building: string; floorKind: 'slab' | 'stair' | 'ghost'; at: Pt }
  | { kind: 'mass'; id: string; level: number | null; building: string }
  | { kind: 'issue'; id: string; level: number | null; building: string | null }
  | { kind: 'building'; id: string; level: number | null; building: string }
  | { kind: 'none'; id: null; level: null; building: null }

const NONE: PickTarget = { kind: 'none', id: null, level: null, building: null }

const isDev = (x: PickFeature): boolean => x.layer.id === 'devices' || x.layer.id === 'devices-hit'
const isBld = (x: PickFeature): boolean => x.layer.id === 'bld-fill' || x.layer.id === 'bld-fill-near'
const isMass = (x: PickFeature): boolean => x.layer.id.startsWith('bld-3d')
const isIndoorLink = (x: PickFeature): boolean => x.layer.id === 'links-hit' && x.properties?.bb === false

const str = (p: Record<string, unknown> | null | undefined, k: string): string | undefined => {
  const v = p?.[k]
  return typeof v === 'string' ? v : undefined
}

const num = (p: Record<string, unknown> | null | undefined, k: string): number | undefined => {
  const v = p?.[k]
  return typeof v === 'number' ? v : undefined
}

const hasIssueIds = (p: Record<string, unknown> | null | undefined): boolean => {
  const v = p?.ids
  return typeof v === 'string' ? v !== '[]' : Array.isArray(v) && v.length > 0
}

const twinFloorLevel = (twin: TwinHit | null): number | undefined =>
  twin && twin.kind !== 'device' ? twin.level : undefined

const HOVER_2D: ReadonlyArray<{
  match: (x: PickFeature) => boolean
  kind: 'device' | 'door' | 'cable' | 'room'
  scoped: boolean
}> = [
  { match: isDev, kind: 'device', scoped: true },
  { match: (x) => x.layer.id === 'doors-hit', kind: 'door', scoped: true },
  { match: (x) => x.layer.id === 'links-hit', kind: 'cable', scoped: false },
  { match: (x) => x.layer.id === 'rooms-fill', kind: 'room', scoped: true },
]

function resolveHover(input: PickInput): PickTarget {
  const { feats, twin, cable, editing, bmode, tool, show3d, overview, buildingId } = input
  if (show3d) {
    if (twin?.kind === 'device') {
      return { kind: 'device', id: twin.id, level: twin.level, building: buildingId }
    }
    const opaqueOverviewMass = overview && feats.some(isMass)
    if ((input.showLinks ?? true) && !feats.some(isDev) && !opaqueOverviewMass) {
      const cid = cable(twinFloorLevel(twin))
      if (cid) return { kind: 'cable', id: cid, level: null, building: null }
    }
    return NONE
  }
  if (!editing || bmode || tool !== 'select') return NONE
  for (const { match, kind, scoped } of HOVER_2D) {
    if (kind === 'cable' && input.showLinks === false) continue
    const hit = feats.find((x) => match(x) && (!scoped || str(x.properties, 'building') === buildingId))
    const id = str(hit?.properties, 'id')
    if (!hit || !id) continue
    if (kind === 'cable') return { kind: 'cable', id, level: null, building: null }
    return { kind, id, level: num(hit.properties, 'level') ?? null, building: buildingId }
  }
  return NONE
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
  if ((input.showLinks ?? true) && selectedIds.length === 1 && feats.some((x) => x.layer.id === 'links-hit' && str(x.properties, 'id') === selectedIds[0])) {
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

  const linksOn = input.showLinks ?? true
  const opaqueOverviewMass = overview && feats.some(isMass)

  if (show3d && !hasDev && !editing && !opaqueOverviewMass && linksOn) {
    const cid = cable(twinFloorLevel(twin))
    if (cid) return { kind: 'cable', id: cid, level: null, building: null }
  }

  const f = feats.find((x) => x.layer.id === 'doors-hit')
    ?? (linksOn ? feats.find((x) => x.layer.id === 'links-hit') : undefined)
    ?? feats.find((x) => x.layer.id === 'rooms-fill')
  const fId = str(f?.properties, 'id')
  const id = devFeat ? devId : (show3d && twin?.kind === 'device' ? twin.id : fId)

  if (sim) {
    if (hasDev && id) return { kind: 'device', id, level: devLevel, building: devBuilding }
    if (!show3d && linksOn) {
      const lk = feats.find((x) => x.layer.id === 'links-hit')
      const lid = str(lk?.properties, 'id')
      if (lid) return { kind: 'cable', id: lid, level: null, building: null }
    }
    return NONE
  }

  // Penanda isu (hanya edit 2D): di atas perangkat/kabel di bawahnya, di bawah mode khusus (sim, pilih gedung, alat selain pilih)
  // Penanda tanpa ids (bentuk lantai fo-*) tidak memegang klik; MapLibre bisa mengirim array sebagai string JSON "[]"
  const issueHit = feats.find((x) => x.layer.id === 'issues-hit' && hasIssueIds(x.properties))
  const issueId = str(issueHit?.properties, 'id')
  if (issueId && editing && !show3d && !overview && !bmode && tool === 'select') {
    return { kind: 'issue', id: issueId, level: num(issueHit?.properties, 'level') ?? null, building: str(issueHit?.properties, 'bid') ?? null }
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
    const mass = feats.find(isMass)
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

  if (show3d && !overview && (input.toLngLat3d ?? true)) {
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
      if (!hasDev && linksOn) {
        const cid = cable(twinFloorLevel(twin))
        if (cid) return { kind: 'cable', id: cid, level: null, building: null }
      }
      if (twin) {
        return { kind: 'floor', id: null, level: twin.level, building: buildingId, floorKind: twin.kind, at: twin.at }
      }
      // Di luar gedung aktif: balok atau denah gedung lain = pindah ke gedung itu, sama seperti edit 2D
      const other = feats.filter((x) => isMass(x) || isBld(x)).map((x) => str(x.properties, 'id')).find((bid) => bid && bid !== buildingId)
      return other ? { kind: 'building', id: other, level: null, building: other } : NONE
    }
    return NONE
  }
  // Edit 3D tanpa bingkai koordinat: jangan jatuh ke jalur 2D (kabel 2D bisa terpilih lewat links-hit)
  if (show3d && editing && !overview && input.toLngLat3d === false) return NONE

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
export function resolvePick(raw: PickInput): PickTarget {
  const input: PickInput = raw.far && !raw.editing
    ? raw.sim
      ? {
          ...raw,
          feats: raw.feats.filter((x) => !isDev(x) && !isIndoorLink(x)),
          twin: raw.twin?.kind === 'device' ? null : raw.twin,
        }
      : {
          ...raw,
          feats: raw.feats.filter((x) => !isDev(x) && x.layer.id !== 'links-hit'),
          twin: raw.twin?.kind === 'device' ? null : raw.twin,
          cable: () => null,
        }
    : raw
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

// Area ketuk (px). Mouse tetap presisi; layar sentuh memakai area lama yang lebih besar supaya jari kena.
export const hitSizes = (coarse: boolean) => (coarse ? { device: 16, link: 22, cable: 8 } : { device: 10, link: 12, cable: 4 })
