import { open, type Pt } from '../geo'
import type { StoreyFeature } from './storeys3d'

export type SectionAxis = 'x' | 'y' | 'z'
export interface SectionRange { on: boolean; min: number; max: number }
export interface SectionState {
  active: boolean
  box: boolean
  x: SectionRange
  y: SectionRange
  z: SectionRange
}
export interface SectionBounds {
  minX: number; maxX: number
  minY: number; maxY: number
  minZ: number; maxZ: number
}
// Bidang potong di kerangka lokal RTC gedung (meter): titik (x, y, z) dipertahankan bila nx*x + ny*y + nz*z + c >= 0
export interface PlaneSpec { nx: number; ny: number; nz: number; c: number }

export const DEFAULT_SECTION: SectionState = {
  active: false,
  box: false,
  x: { on: true, min: 0, max: 0.65 },
  y: { on: false, min: 0.15, max: 0.85 },
  z: { on: false, min: 0, max: 0.65 },
}

const PAD_M = 0.05
const MAX_GUIDE_FLOATS = 24 * 3 // 12 sisi kotak × 2 titik × 3 komponen

export const clamp01 = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0)

export function computeSectionBounds(storeys: StoreyFeature[], toLocal: (p: Pt) => Pt, f: number): SectionBounds | null {
  if (!storeys.length) return null
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity
  for (const ft of storeys) {
    const p = ft.properties
    const z0 = p.z0 * f + p.off
    const z1 = p.z0 * f + p.offTop + p.fh * f
    if (z0 < minZ) minZ = z0
    if (z1 > maxZ) maxZ = z1
    for (const r of ft.geometry.coordinates) {
      for (const pt of open(r as Pt[])) {
        const [x, y] = toLocal(pt)
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }
  return Number.isFinite(minX) && Number.isFinite(minZ) ? { minX, maxX, minY, maxY, minZ, maxZ } : null
}

function axisSpan(min: number, max: number, r: SectionRange, box: boolean): [number, number] {
  const lo = min - PAD_M, hi = max + PAD_M
  if (!r.on) return [lo, hi]
  const tMax = clamp01(r.max)
  const cutMax = lo + (hi - lo) * tMax
  if (!box) return [lo, cutMax]
  const tMin = Math.min(clamp01(r.min), tMax)
  return [lo + (hi - lo) * tMin, cutMax]
}

export function sectionRangeBounds(state: SectionState, bounds: SectionBounds): SectionBounds {
  const [minX, maxX] = axisSpan(bounds.minX, bounds.maxX, state.x, state.box)
  const [minY, maxY] = axisSpan(bounds.minY, bounds.maxY, state.y, state.box)
  const [minZ, maxZ] = axisSpan(bounds.minZ, bounds.maxZ, state.z, state.box)
  return { minX, maxX, minY, maxY, minZ, maxZ }
}

export function buildPlanes(state: SectionState, bounds: SectionBounds): PlaneSpec[] {
  if (!state.active) return []
  const out: PlaneSpec[] = []
  const rb = sectionRangeBounds(state, bounds)
  if (state.x.on) {
    out.push({ nx: -1, ny: 0, nz: 0, c: rb.maxX })
    if (state.box) out.push({ nx: 1, ny: 0, nz: 0, c: -rb.minX })
  }
  if (state.y.on) {
    out.push({ nx: 0, ny: -1, nz: 0, c: rb.maxY })
    if (state.box) out.push({ nx: 0, ny: 1, nz: 0, c: -rb.minY })
  }
  if (state.z.on) {
    out.push({ nx: 0, ny: 0, nz: -1, c: rb.maxZ })
    if (state.box) out.push({ nx: 0, ny: 0, nz: 1, c: -rb.minZ })
  }
  return out
}

export function pointInSection(x: number, y: number, z: number, planes: readonly PlaneSpec[], eps = 1e-6): boolean {
  for (const p of planes) {
    if (p.nx * x + p.ny * y + p.nz * z + p.c < -eps) return false
  }
  return true
}

// Potong sinar r(t) = o + t*d (t >= 0) terhadap irisan setengah-ruang planes; kembalikan [tMin, tMax] atau null bila kosong
export function clipRayToPlanes(
  ox: number, oy: number, oz: number,
  dx: number, dy: number, dz: number,
  planes: readonly PlaneSpec[],
  eps = 1e-9,
): [number, number] | null {
  let tMin = 0, tMax = Infinity
  for (const p of planes) {
    const num = p.nx * ox + p.ny * oy + p.nz * oz + p.c
    const den = p.nx * dx + p.ny * dy + p.nz * dz
    if (Math.abs(den) < eps) {
      if (num < -1e-6) return null
    } else {
      const t = -num / den
      if (den > 0) { if (t > tMin) tMin = t }
      else { if (t < tMax) tMax = t }
      if (tMin > tMax + 1e-6) return null
    }
  }
  return tMin <= tMax + 1e-6 ? [tMin, Math.max(tMin, tMax)] : null
}

// Potong segmen 3D [a, b] terhadap himpunan bidang potong (Liang-Barsky)
export function clipSegmentToPlanes(
  a: [number, number, number],
  b: [number, number, number],
  planes: readonly PlaneSpec[],
): [[number, number, number], [number, number, number]] | null {
  if (!planes.length) return [a, b]
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2]
  let t0 = 0, t1 = 1
  for (const p of planes) {
    const num = p.nx * a[0] + p.ny * a[1] + p.nz * a[2] + p.c
    const den = p.nx * dx + p.ny * dy + p.nz * dz
    if (Math.abs(den) < 1e-9) {
      if (num < -1e-6) return null
    } else {
      const t = -num / den
      if (den > 0) { if (t > t0) t0 = t }
      else { if (t < t1) t1 = t }
      if (t0 > t1 + 1e-6) return null
    }
  }
  const c0 = Math.max(0, Math.min(1, t0)), c1 = Math.max(0, Math.min(1, t1))
  if (c0 > c1) return null
  return [
    [a[0] + dx * c0, a[1] + dy * c0, a[2] + dz * c0],
    [a[0] + dx * c1, a[1] + dy * c1, a[2] + dz * c1],
  ]
}

// Garis panduan tipis pada bidang/kotak potong aktif (maksimal 12 segmen = 24 verteks)
export function sectionGuideSegments(
  state: SectionState,
  bounds: SectionBounds,
  out = new Float32Array(MAX_GUIDE_FLOATS),
): { data: Float32Array; count: number } {
  if (!state.active || (!state.x.on && !state.y.on && !state.z.on)) return { data: out, count: 0 }
  const { minX, maxX, minY, maxY, minZ, maxZ } = sectionRangeBounds(state, bounds)
  let i = 0
  const seg = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => {
    out[i++] = x0; out[i++] = y0; out[i++] = z0
    out[i++] = x1; out[i++] = y1; out[i++] = z1
  }
  const rectX = (x: number) => {
    seg(x, minY, minZ, x, maxY, minZ); seg(x, maxY, minZ, x, maxY, maxZ)
    seg(x, maxY, maxZ, x, minY, maxZ); seg(x, minY, maxZ, x, minY, minZ)
  }
  const rectY = (y: number) => {
    seg(minX, y, minZ, maxX, y, minZ); seg(maxX, y, minZ, maxX, y, maxZ)
    seg(maxX, y, maxZ, minX, y, maxZ); seg(minX, y, maxZ, minX, y, minZ)
  }
  const rectZ = (z: number) => {
    seg(minX, minY, z, maxX, minY, z); seg(maxX, minY, z, maxX, maxY, z)
    seg(maxX, maxY, z, minX, maxY, z); seg(minX, maxY, z, minX, minY, z)
  }
  if (state.box) {
    rectZ(minZ); rectZ(maxZ)
    seg(minX, minY, minZ, minX, minY, maxZ); seg(maxX, minY, minZ, maxX, minY, maxZ)
    seg(maxX, maxY, minZ, maxX, maxY, maxZ); seg(minX, maxY, minZ, minX, maxY, maxZ)
  } else {
    if (state.x.on) rectX(maxX)
    if (state.y.on) rectY(maxY)
    if (state.z.on) rectZ(maxZ)
  }
  return { data: out, count: i / 3 }
}
