import type { Pt } from './geo'
import { FLOOR_H } from './links'
import type { Building, Devices, Rooms, WallMaterial, WifiBand } from './types'

// Model RF multi-band (2.4 / 5 / 6 GHz), redaman material tembok per ruangan, & kebocoran antar lantai (level ± 1).
// Di luar band 2.4 GHz atau saat ada override material/pelat, coverage.ts memakai rumus FSPL per pita + redaman pelat.
export const DEFAULT_BAND: WifiBand = '2.4'
export const DEFAULT_SLAB_DB = 14
export const CCI_THRESHOLD_DBM = -80

// FSPL pada 1 m: 20·log10(4πf/c). 2.4 GHz dibulatkan ke 40 dB agar identik dengan model lama.
export const BAND_FSPL_1M: Record<WifiBand, number> = {
  '2.4': 40,
  '5': 46.4,
  '6': 48.0,
}

export const WALL_MAT_DB: Record<WallMaterial, number> = {
  glass: 2,
  drywall: 3,
  brick: 6,
  concrete: 12,
}

export const WALL_MAT_LABEL: Record<WallMaterial, string> = {
  glass: 'Kaca (2 dB)',
  drywall: 'Partisi / gypsum (3 dB)',
  brick: 'Bata (6 dB)',
  concrete: 'Beton (12 dB)',
}

export const BAND_CHANNELS: Record<WifiBand, readonly number[]> = {
  '2.4': [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
  '5': [36, 40, 44, 48, 52, 56, 60, 64, 100, 104, 108, 112, 116, 120, 124, 128, 132, 136, 140, 144, 149, 153, 157, 161, 165],
  '6': [1, 5, 9, 13, 17, 21, 25, 29, 33, 37, 41, 45, 49, 53, 57, 61, 65, 69, 73, 77, 81, 85, 89, 93],
}

const ccw = (a: Pt, b: Pt, c: Pt) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
const segHit = (a: Pt, b: Pt, c: Pt, d: Pt) => ccw(a, b, c) * ccw(a, b, d) < 0 && ccw(c, d, a) * ccw(c, d, b) < 0

export const fspl1m = (band: WifiBand = DEFAULT_BAND): number => BAND_FSPL_1M[band]

export const wallLossDb = (mat: WallMaterial | undefined, fallback: number): number => (mat ? WALL_MAT_DB[mat] : fallback)

/** Redaman pelat lantai di antara dua level bertetangga (atau DEFAULT_SLAB_DB bila kosong). */
export function slabLossBetween(b: Building, levelA: number, levelB: number): number {
  if (levelA === levelB) return 0
  const hi = Math.max(levelA, levelB)
  const lo = Math.min(levelA, levelB)
  const fHi = b.floors.find((f) => f.level === hi)
  const fLo = b.floors.find((f) => f.level === lo)
  return fHi?.slabDb ?? fLo?.slabDb ?? DEFAULT_SLAB_DB
}

/** Selisih elevasi vertikal (m) antara dua level di gedung b. */
export function floorDeltaZ(b: Building, levelA: number, levelB: number): number {
  if (levelA === levelB) return 0
  const lo = Math.min(levelA, levelB)
  const hi = Math.max(levelA, levelB)
  let dz = 0
  for (let lv = lo; lv < hi; lv++) {
    const h = b.floors.find((f) => f.level === lv)?.height
    dz += h && h > 0 ? h : FLOOR_H
  }
  return dz
}

/** Cek apakah ada field RF baru (band/channel/wallMat/slabDb) yang aktif di lantai ini atau lantai tetangga. */
export function hasRfOverrides(b: Building, level: number, rooms: Rooms, devices: Devices): boolean {
  if (b.floors.some((f) => Math.abs(f.level - level) <= 1 && f.slabDb !== undefined)) return true
  if (rooms.features.some((f) => f.properties.building === b.id && f.properties.level === level && f.properties.wallMat !== undefined)) return true
  return devices.features.some(
    (f) => f.properties.building === b.id && f.properties.type === 'ap' && Math.abs(f.properties.level - level) <= 1
      && (f.properties.band !== undefined || f.properties.channel !== undefined),
  )
}

/** Hitung RSSI (dBm) pada jarak mendatar distM dan beda tinggi dzM. */
export function rfRssiAt(opts: {
  distM: number
  txPower: number
  band?: WifiBand
  wallLosses?: number[]
  slabDb?: number
  dzM?: number
}): number {
  const d = Math.max(Math.hypot(opts.distM, opts.dzM ?? 0), 1)
  let wallLoss = 0
  if (opts.wallLosses) for (let i = 0; i < opts.wallLosses.length; i++) wallLoss += opts.wallLosses[i]
  return opts.txPower - fspl1m(opts.band) - 30 * Math.log10(d) - wallLoss - (opts.slabDb ?? 0)
}

/** Raster sinyal satu AP di seluruh sel grid dengan FSPL per band, redaman material tembok, & redaman pelat antar lantai. */
export function rfSignalRaster(
  cells: { c: Pt }[],
  m: { x: number; y: number },
  walls: [Pt, Pt][],
  wallMats: (WallMaterial | undefined)[] | undefined,
  ap: Pt,
  opts: { txPower: number; band?: WifiBand; defaultWallDb: number; slabDb?: number; dzM?: number },
): Float64Array {
  const out = new Float64Array(cells.length)
  const base = opts.txPower - fspl1m(opts.band) - (opts.slabDb ?? 0)
  const dz = opts.dzM ?? 0
  const useMats = !!wallMats && wallMats.length === walls.length
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i].c
    const d = Math.max(Math.hypot((c[0] - ap[0]) * m.x, (c[1] - ap[1]) * m.y, dz), 1)
    let wallLoss = 0
    for (let j = 0; j < walls.length; j++) {
      if (segHit(ap, c, walls[j][0], walls[j][1])) {
        wallLoss += useMats ? wallLossDb(wallMats[j], opts.defaultWallDb) : opts.defaultWallDb
      }
    }
    out[i] = base - 30 * Math.log10(d) - wallLoss
  }
  return out
}

export interface RfRasterInput {
  rssi: Float64Array
  band: WifiBand
  channel?: number
}

/** Gabungkan raster multi-AP menjadi sinyal utama, sinyal sekunder, persentase cakupan sekunder, dan persentase CCI (co-channel). */
export function computeRfMetrics(
  rasters: RfRasterInput[],
  cellCount: number,
  deadDbm: number,
): { best: Float64Array; second: Float64Array; secondaryPct: number; cciPct: number } {
  const best = new Float64Array(cellCount).fill(-Infinity)
  const second = new Float64Array(cellCount).fill(-Infinity)
  for (const { rssi } of rasters) {
    for (let i = 0; i < cellCount; i++) {
      const v = rssi[i]
      if (v > best[i]) {
        second[i] = best[i]
        best[i] = v
      } else if (v > second[i]) {
        second[i] = v
      }
    }
  }

  let secondaryCount = 0
  for (let i = 0; i < cellCount; i++) if (second[i] >= deadDbm) secondaryCount++

  // CCI: minimal 2 AP berbeda pada pita dan kanal yang sama saling menjangkau >= CCI_THRESHOLD_DBM di sel tersebut
  const groups = new Map<string, Float64Array[]>()
  for (const r of rasters) {
    if (r.channel === undefined) continue
    const k = `${r.band}:${r.channel}`
    const arr = groups.get(k)
    if (arr) arr.push(r.rssi)
    else groups.set(k, [r.rssi])
  }
  const activeGroups = [...groups.values()].filter((g) => g.length >= 2)
  let cciCount = 0
  if (activeGroups.length > 0) {
    for (let i = 0; i < cellCount; i++) {
      let hit = false
      for (let g = 0; g < activeGroups.length && !hit; g++) {
        const grp = activeGroups[g]
        let n = 0
        for (let a = 0; a < grp.length; a++) {
          if (grp[a][i] >= CCI_THRESHOLD_DBM && ++n >= 2) { hit = true; break }
        }
      }
      if (hit) cciCount++
    }
  }

  return {
    best,
    second,
    secondaryPct: cellCount ? (secondaryCount / cellCount) * 100 : 0,
    cciPct: cellCount ? (cciCount / cellCount) * 100 : 0,
  }
}
