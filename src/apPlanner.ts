import { create } from 'zustand'
import { apSignalRaster, buildCoverageGrid, DEAD_DBM, DEFAULT_TX, WALL_DB } from './coverage'
import { useDataStore } from './dataStore'
import { roomAt } from './dataUtil'
import { bbox, center, floorShape, inBuilding, mPerDeg, open, pointInRing, type Pt } from './geo'
import { CCI_THRESHOLD_DBM, DEFAULT_BAND, floorDeltaZ, slabLossBetween } from './rf'
import type { Building, Devices, Rooms, WifiBand } from './types'

const CANDIDATE_STEP_M = 2.5
export const DEFAULT_MAX_NEW = 4
export const DEFAULT_TARGET_DEAD_PCT = 5
const DEFAULT_BUDGET_MS = 800
const GHOST_RING_RADIUS_M = 0.65
const GHOST_RING_STEPS = 24

// Kanal non-overlapping standar per pita frekuensi
export const NON_OVERLAPPING_CHANNELS: Record<WifiBand, readonly number[]> = {
  '2.4': [1, 6, 11],
  '5': [36, 40, 44, 48, 149, 153, 157, 161],
  '6': [1, 5, 9, 13, 17, 21, 25, 29, 33, 37, 41, 45, 49, 53, 57, 61, 65, 69, 73, 77, 81, 85, 89, 93],
}

export interface PlanApsOptions {
  building: Building
  level: number
  rooms: Rooms
  devices: Devices
  maxNew?: number
  targetDeadPct?: number
  txPower?: number
  band?: WifiBand
  wallDb?: number
  budgetMs?: number
}

export interface PlanApsStep {
  pt: Pt
  deadPct: number
  band: WifiBand
  channel: number
}

export interface PlanApsResult {
  points: Pt[]
  band: WifiBand
  channels: number[]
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
  band: WifiBand
  channel: number
}

export interface ApPlanPreview {
  buildingId: string
  level: number
  txPower: number
  band: WifiBand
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
  const bPoly = floorShape(building, level)
  const allowed = (p: Pt) =>
    inBuilding(p, bPoly)
    && !blockedRings.some((r) => pointInRing(p, r))

  const box = bbox(bPoly.outline)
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

interface AssignedChannel {
  band: WifiBand
  channel: number
  rssi: Float64Array
}

// Pilih kanal non-overlapping dengan tumpang tindih CCI terkecil terhadap AP se-pita
function pickChannel(band: WifiBand, rssi: Float64Array, assigned: readonly AssignedChannel[]): number {
  const pool = NON_OVERLAPPING_CHANNELS[band]
  let bestCh = pool[0]
  let bestOverlap = Infinity
  let bestPeak = Infinity
  let bestUses = Infinity
  for (const ch of pool) {
    const peers = assigned.filter((a) => a.band === band && a.channel === ch)
    let overlap = 0
    let peak = -Infinity
    if (peers.length) {
      for (let c = 0; c < rssi.length; c++) {
        if (rssi[c] < CCI_THRESHOLD_DBM) continue
        let maxPeer = -Infinity
        for (let p = 0; p < peers.length; p++) {
          if (peers[p].rssi[c] > maxPeer) maxPeer = peers[p].rssi[c]
        }
        if (maxPeer >= CCI_THRESHOLD_DBM) {
          overlap++
          if (maxPeer > peak) peak = maxPeer
        }
      }
    }
    const uses = peers.length
    if (
      overlap < bestOverlap
      || (overlap === bestOverlap && peak < bestPeak)
      || (overlap === bestOverlap && peak === bestPeak && uses < bestUses)
    ) {
      bestCh = ch
      bestOverlap = overlap
      bestPeak = peak
      bestUses = uses
    }
  }
  return bestCh
}

export function planAps(opts: PlanApsOptions): PlanApsResult {
  const t0 = performance.now()
  const { building, level, rooms, devices } = opts
  const maxNew = Math.max(0, Math.floor(opts.maxNew ?? DEFAULT_MAX_NEW))
  const targetDeadPct = opts.targetDeadPct ?? DEFAULT_TARGET_DEAD_PCT
  const txPower = opts.txPower ?? DEFAULT_TX
  const targetBand: WifiBand = opts.band ?? DEFAULT_BAND
  const wallDb = opts.wallDb ?? WALL_DB
  const budgetMs = opts.budgetMs ?? DEFAULT_BUDGET_MS

  const grid = buildCoverageGrid(building, level, rooms)
  const total = grid.cells.length
  if (!total) return { points: [], band: targetBand, channels: [], deadBefore: 0, deadAfter: 0, steps: [], timedOut: false }

  // Ikutkan AP lantai ini dan lantai tetangga (±1) dengan redaman pelat slabDb (selaras src/coverage.ts)
  const existingAps = devices.features.filter(
    (f) => f.properties.building === building.id && Math.abs(f.properties.level - level) <= 1 && f.properties.type === 'ap',
  )
  const best = new Float64Array(total).fill(-Infinity)
  const assigned: AssignedChannel[] = []
  for (const ap of existingAps) {
    const apLevel = ap.properties.level
    const apBand = ap.properties.band ?? DEFAULT_BAND
    const slabDb = apLevel === level ? 0 : slabLossBetween(building, level, apLevel)
    const dzM = apLevel === level ? 0 : floorDeltaZ(building, level, apLevel)
    const r = apSignalRaster(grid, ap.geometry.coordinates as Pt, ap.properties.txPower ?? DEFAULT_TX, wallDb, { band: apBand, slabDb, dzM })
    for (let i = 0; i < total; i++) if (r[i] > best[i]) best[i] = r[i]
    if (ap.properties.channel !== undefined) assigned.push({ band: apBand, channel: ap.properties.channel, rssi: r })
  }

  let deadCount = 0
  for (let i = 0; i < total; i++) if (best[i] < DEAD_DBM) deadCount++
  const deadBefore = (deadCount / total) * 100
  if (deadBefore <= targetDeadPct || maxNew === 0) {
    return { points: [], band: targetBand, channels: [], deadBefore, deadAfter: deadBefore, steps: [], timedOut: false }
  }

  const candidates = candidatePoints(building, level, rooms, grid.m)
  if (!candidates.length) {
    return { points: [], band: targetBand, channels: [], deadBefore, deadAfter: deadBefore, steps: [], timedOut: false }
  }

  // Hitung raster tiap kandidat sekali saja dengan band & wallMat ruangan, lalu gabung secara greedy
  const rasters: { pt: Pt; rssi: Float64Array }[] = []
  let timedOut = false
  for (let i = 0; i < candidates.length; i++) {
    if (i > 0 && performance.now() - t0 >= budgetMs) {
      timedOut = true
      break
    }
    rasters.push({
      pt: candidates[i],
      rssi: apSignalRaster(grid, candidates[i], txPower, wallDb, { band: targetBand, slabDb: 0, dzM: 0 }),
    })
  }

  const points: Pt[] = []
  const channels: number[] = []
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
    const channel = pickChannel(targetBand, chosen.rssi, assigned)
    assigned.push({ band: targetBand, channel, rssi: chosen.rssi })
    let deadNow = 0
    for (let c = 0; c < total; c++) {
      if (chosen.rssi[c] > best[c]) best[c] = chosen.rssi[c]
      if (best[c] < DEAD_DBM) deadNow++
    }
    deadAfter = (deadNow / total) * 100
    points.push(chosen.pt)
    channels.push(channel)
    steps.push({ pt: chosen.pt, deadPct: deadAfter, band: targetBand, channel })
  }

  return { points, band: targetBand, channels, deadBefore, deadAfter, steps, timedOut }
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

export function buildApPlanPreview(opts: PlanApsOptions): ApPlanPreview {
  const txPower = opts.txPower ?? DEFAULT_TX
  const band: WifiBand = opts.band ?? DEFAULT_BAND
  const result = planAps({ ...opts, txPower, band })
  const start = nextApStart(opts.devices, opts.building.id, opts.level)
  const items: ApPlanItem[] = result.steps.map((s, i) => ({
    pt: s.pt,
    name: formatApName(opts.level, start + i),
    room: roomAt(opts.rooms.features, opts.building.id, opts.level, s.pt),
    deadPct: s.deadPct,
    band: s.band,
    channel: s.channel,
  }))
  return { buildingId: opts.building.id, level: opts.level, txPower, band, result, items }
}

// Terapkan seluruh AP rencana dalam satu edit dataStore (satu langkah undo)
export function applyPlannedAps(preview: ApPlanPreview): string[] {
  if (!preview.items.length) return []
  const ds = useDataStore.getState()
  return ds.batch(() => {
    const ids = ds.addDevices(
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
    if (ids.length === preview.items.length) {
      ids.forEach((id, i) => {
        const it = preview.items[i]
        ds.updateDevice(id, { band: it.band, channel: it.channel })
      })
    }
    return ids
  })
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
  setPreview: (p: ApPlanPreview | null) => void
}

export const useApPlanner = create<ApPlannerStore>((set) => ({
  preview: null,
  setPreview: (preview) => set({ preview }),
}))
