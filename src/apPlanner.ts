import { create } from 'zustand'
import { apSignalRaster, buildCoverageGrid, DEAD_DBM, DEFAULT_TX, WALL_DB } from './coverage'
import { useDataStore } from './dataStore'
import type { EditorAction } from './editorActions'
import { useEditor } from './editorStore'
import { bbox, center, inBuilding, mPerDeg, open, pointInRing, type Pt } from './geo'
import { useMapStore } from './store'
import type { Building, Devices, Rooms } from './types'

const CANDIDATE_STEP_M = 2.5
const DEFAULT_MAX_NEW = 4
const DEFAULT_TARGET_DEAD_PCT = 5
const DEFAULT_BUDGET_MS = 800
const GHOST_RING_RADIUS_M = 0.65
const GHOST_RING_STEPS = 24

export interface PlanApsOptions {
  building: Building
  level: number
  rooms: Rooms
  devices: Devices
  maxNew?: number
  targetDeadPct?: number
  txPower?: number
  wallDb?: number
  budgetMs?: number
}

export interface PlanApsStep {
  pt: Pt
  deadPct: number
}

export interface PlanApsResult {
  points: Pt[]
  deadBefore: number
  deadAfter: number
  steps: PlanApsStep[]
  timedOut: boolean
}

export interface ApPlanItem {
  pt: Pt
  name: string
  room: string
  deadPct: number
}

export interface ApPlanPreview {
  buildingId: string
  level: number
  txPower: number
  result: PlanApsResult
  items: ApPlanItem[]
}

// Kandidat titik AP: grid ~2,5 m di dalam ruang/koridor (bukan tangga/void, bukan lubang gedung)
function candidatePoints(building: Building, level: number, rooms: Rooms, m: { x: number; y: number }): Pt[] {
  const floorRooms = rooms.features.filter((f) => f.properties.building === building.id && f.properties.level === level)
  const validRings = floorRooms
    .filter((f) => f.properties.kind === 'room' || f.properties.kind === 'corridor')
    .map((f) => open(f.geometry.coordinates[0]))
  if (!validRings.length) return []
  const blockedRings = floorRooms
    .filter((f) => f.properties.kind === 'stair' || f.properties.kind === 'void')
    .map((f) => open(f.geometry.coordinates[0]))
  const bPoly = building as { outline: Pt[]; holes?: Pt[][] }
  const allowed = (p: Pt) =>
    inBuilding(p, bPoly)
    && !blockedRings.some((r) => pointInRing(p, r))

  const box = bbox(building.outline as Pt[])
  const dx = CANDIDATE_STEP_M / m.x
  const dy = CANDIDATE_STEP_M / m.y
  const pts: Pt[] = []
  const hitRoom = new Uint8Array(validRings.length)

  for (let y = box.minY + dy / 2; y < box.maxY; y += dy) {
    for (let x = box.minX + dx / 2; x < box.maxX; x += dx) {
      const p: Pt = [x, y]
      if (!allowed(p)) continue
      let insideIdx = -1
      for (let i = 0; i < validRings.length; i++) {
        if (pointInRing(p, validRings[i])) {
          insideIdx = i
          break
        }
      }
      if (insideIdx < 0) continue
      hitRoom[insideIdx] = 1
      pts.push(p)
    }
  }

  // Ruangan kecil yang terlewat grid tetap diberi satu kandidat di pusatnya
  for (let i = 0; i < validRings.length; i++) {
    if (hitRoom[i]) continue
    const c = center(validRings[i])
    if (pointInRing(c, validRings[i]) && allowed(c)) pts.push(c)
  }

  return pts
}

export function planAps(opts: PlanApsOptions): PlanApsResult {
  const t0 = performance.now()
  const { building, level, rooms, devices } = opts
  const maxNew = Math.max(0, Math.floor(opts.maxNew ?? DEFAULT_MAX_NEW))
  const targetDeadPct = opts.targetDeadPct ?? DEFAULT_TARGET_DEAD_PCT
  const txPower = opts.txPower ?? DEFAULT_TX
  const wallDb = opts.wallDb ?? WALL_DB
  const budgetMs = opts.budgetMs ?? DEFAULT_BUDGET_MS

  const grid = buildCoverageGrid(building, level, rooms)
  const total = grid.cells.length
  if (!total) return { points: [], deadBefore: 0, deadAfter: 0, steps: [], timedOut: false }

  const existingAps = devices.features.filter(
    (f) => f.properties.building === building.id && f.properties.level === level && f.properties.type === 'ap',
  )
  const best = new Float64Array(total).fill(-Infinity)
  for (const ap of existingAps) {
    const r = apSignalRaster(grid, ap.geometry.coordinates as Pt, ap.properties.txPower ?? DEFAULT_TX, wallDb)
    for (let i = 0; i < total; i++) if (r[i] > best[i]) best[i] = r[i]
  }

  let deadCount = 0
  for (let i = 0; i < total; i++) if (best[i] < DEAD_DBM) deadCount++
  const deadBefore = (deadCount / total) * 100
  if (deadBefore <= targetDeadPct || maxNew === 0) {
    return { points: [], deadBefore, deadAfter: deadBefore, steps: [], timedOut: false }
  }

  const candidates = candidatePoints(building, level, rooms, grid.m)
  if (!candidates.length) {
    return { points: [], deadBefore, deadAfter: deadBefore, steps: [], timedOut: false }
  }

  // Hitung raster tiap kandidat sekali saja, lalu gabung secara greedy
  const rasters: { pt: Pt; rssi: Float64Array }[] = []
  let timedOut = false
  for (let i = 0; i < candidates.length; i++) {
    if (i > 0 && performance.now() - t0 >= budgetMs) {
      timedOut = true
      break
    }
    rasters.push({ pt: candidates[i], rssi: apSignalRaster(grid, candidates[i], txPower, wallDb) })
  }

  const points: Pt[] = []
  const steps: PlanApsStep[] = []
  const used = new Uint8Array(rasters.length)
  let deadAfter = deadBefore

  for (let step = 0; step < maxNew; step++) {
    if (deadAfter <= targetDeadPct) break
    if (performance.now() - t0 >= budgetMs) {
      timedOut = true
      break
    }
    let bestIdx = -1
    let bestGain = 0
    let bestSum = -Infinity
    for (let i = 0; i < rasters.length; i++) {
      if (used[i]) continue
      const r = rasters[i].rssi
      let gain = 0
      let sum = 0
      for (let c = 0; c < total; c++) {
        if (best[c] < DEAD_DBM && r[c] >= DEAD_DBM) {
          gain++
          sum += r[c]
        }
      }
      if (gain > bestGain || (gain > 0 && gain === bestGain && sum > bestSum)) {
        bestGain = gain
        bestSum = sum
        bestIdx = i
      }
    }
    if (bestIdx < 0) break
    used[bestIdx] = 1
    const chosen = rasters[bestIdx]
    let deadNow = 0
    for (let c = 0; c < total; c++) {
      if (chosen.rssi[c] > best[c]) best[c] = chosen.rssi[c]
      if (best[c] < DEAD_DBM) deadNow++
    }
    deadAfter = (deadNow / total) * 100
    points.push(chosen.pt)
    steps.push({ pt: chosen.pt, deadPct: deadAfter })
  }

  return { points, deadBefore, deadAfter, steps, timedOut }
}

// Lanjutkan nomor tertinggi AP-<lantai+1>-NN di lantai ini
export function nextApStart(devices: Devices, buildingId: string, level: number): number {
  const re = new RegExp(`^AP-${level + 1}-(\\d+)$`, 'i')
  let max = 0
  for (const f of devices.features) {
    if (f.properties.building !== buildingId || f.properties.level !== level) continue
    const m = re.exec(f.properties.name.trim())
    if (m) {
      const n = parseInt(m[1], 10)
      if (n > max) max = n
    }
  }
  return max + 1
}

export const formatApName = (level: number, seq: number) => `AP-${level + 1}-${String(seq).padStart(2, '0')}`

export function roomNameAt(rooms: Rooms, buildingId: string, level: number, pt: Pt): string {
  const hit = rooms.features.filter(
    (f) => f.properties.building === buildingId && f.properties.level === level && pointInRing(pt, open(f.geometry.coordinates[0])),
  )
  return (hit.find((f) => f.properties.kind === 'room') ?? hit[0])?.properties.name ?? ''
}

export function buildApPlanPreview(opts: PlanApsOptions): ApPlanPreview {
  const txPower = opts.txPower ?? DEFAULT_TX
  const result = planAps({ ...opts, txPower })
  const start = nextApStart(opts.devices, opts.building.id, opts.level)
  const items: ApPlanItem[] = result.steps.map((s, i) => ({
    pt: s.pt,
    name: formatApName(opts.level, start + i),
    room: roomNameAt(opts.rooms, opts.building.id, opts.level, s.pt),
    deadPct: s.deadPct,
  }))
  return { buildingId: opts.building.id, level: opts.level, txPower, result, items }
}

// Terapkan seluruh AP rencana dalam satu edit dataStore (satu langkah undo)
export function applyPlannedAps(preview: ApPlanPreview): string[] {
  if (!preview.items.length) return []
  return useDataStore.getState().addDevices(
    preview.buildingId,
    preview.level,
    preview.items.map((it) => ({
      type: 'ap' as const,
      pt: it.pt,
      name: it.name,
      room: it.room,
      txPower: preview.txPower,
    })),
  )
}

export function apPlanPreviewGeoJson(items: ApPlanItem[]): GeoJSON.FeatureCollection {
  const features: GeoJSON.Feature[] = []
  items.forEach((it, idx) => {
    const n = idx + 1
    const [lng, lat] = it.pt
    const m = mPerDeg(lat)
    const rx = GHOST_RING_RADIUS_M / m.x
    const ry = GHOST_RING_RADIUS_M / m.y
    const ring: Pt[] = []
    for (let i = 0; i <= GHOST_RING_STEPS; i++) {
      const a = (i / GHOST_RING_STEPS) * Math.PI * 2
      ring.push([lng + Math.cos(a) * rx, lat + Math.sin(a) * ry])
    }
    features.push(
      { type: 'Feature', properties: { k: 'ring', n }, geometry: { type: 'LineString', coordinates: ring } },
      { type: 'Feature', properties: { k: 'pt', n, name: it.name, room: it.room }, geometry: { type: 'Point', coordinates: it.pt } },
    )
  })
  return { type: 'FeatureCollection', features }
}

interface ApPlannerStore {
  preview: ApPlanPreview | null
  focusTick: number
  setPreview: (p: ApPlanPreview | null) => void
  clear: () => void
  requestOpen: () => void
}

export const useApPlanner = create<ApPlannerStore>((set) => ({
  preview: null,
  focusTick: 0,
  setPreview: (preview) => set({ preview }),
  clear: () => set({ preview: null }),
  requestOpen: () => set((s) => ({ focusTick: s.focusTick + 1 })),
}))

export const apPlannerActions: EditorAction[] = [
  {
    id: 'ap-plan',
    label: 'Rencanakan AP otomatis',
    group: 'Jaringan',
    keywords: 'wifi ap planner otomatis coverage sinyal',
    enabled: () => {
      const { buildingId, level } = useMapStore.getState()
      const b = useDataStore.getState().data?.buildings.find((x) => x.id === buildingId)
      return Boolean(b && b.floors.some((f) => f.level === level))
    },
    run: () => {
      if (!useEditor.getState().editing) useEditor.getState().setEditing(true)
      useApPlanner.getState().requestOpen()
    },
  },
]
