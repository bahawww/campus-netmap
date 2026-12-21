// Geometri murni WGS84 equirectangular tanpa DOM dan tanpa dependensi eksternal.
// Koordinat GeoJSON: [bujur/longitude, lintang/latitude].

export type Pt = [number, number]

export const M_PER_DEG_LAT = 110574
export const M_PER_DEG_LNG = 111320
const EPS_SEG = 1e-12
const EDGE_TOL = 2e-7 // ~2 cm pada derajat WGS84

export const mPerDeg = (lat: number): { x: number; y: number } => ({
  x: M_PER_DEG_LNG * Math.cos((lat * Math.PI) / 180),
  y: M_PER_DEG_LAT,
})

export const meterPerDeg = mPerDeg

export function bbox(pts: readonly Pt[]): { minX: number; maxX: number; minY: number; maxY: number } {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const [x, y] of pts) {
    if (x < minX) minX = x
    if (y < minY) minY = y
    if (x > maxX) maxX = x
    if (y > maxY) maxY = y
  }
  return { minX, maxX, minY, maxY }
}

export function center(pts: readonly Pt[]): Pt {
  const b = bbox(pts)
  return [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2]
}

export function openRing(ring: readonly Pt[]): Pt[] {
  if (ring.length > 1) {
    const first = ring[0]
    const last = ring[ring.length - 1]
    if (first[0] === last[0] && first[1] === last[1]) return ring.slice(0, -1)
  }
  return ring.slice()
}

export const closeRing = (pts: readonly Pt[]): Pt[] => (pts.length ? [...pts, pts[0]] : [])

export function distM(a: Pt, b: Pt): number {
  const m = mPerDeg((a[1] + b[1]) / 2)
  return Math.hypot((a[0] - b[0]) * m.x, (a[1] - b[1]) * m.y)
}

export function pathM(pts: readonly Pt[]): number {
  let total = 0
  for (let i = 1; i < pts.length; i++) total += distM(pts[i - 1], pts[i])
  return total
}

export function distToRing(p: Pt, ring: readonly Pt[]): number {
  let min = Infinity
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]
    const b = ring[(i + 1) % ring.length]
    const dx = b[0] - a[0]
    const dy = b[1] - a[1]
    const l2 = dx * dx + dy * dy
    const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0
    const d = Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy)
    if (d < min) min = d
  }
  return min
}

export function pointInRing(p: Pt, ring: readonly Pt[]): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]
    const [xj, yj] = ring[j]
    if ((yi > p[1]) !== (yj > p[1]) && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) {
      inside = !inside
    }
  }
  return inside
}

export const inRing = (p: Pt, ring: readonly Pt[]): boolean =>
  pointInRing(p, ring) || distToRing(p, ring) < EDGE_TOL

export function areaM2(pts: readonly Pt[]): number {
  if (pts.length < 3) return 0
  const m = mPerDeg(pts[0][1])
  let a = 0
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]
    const q = pts[(i + 1) % pts.length]
    a += p[0] * m.x * q[1] * m.y - q[0] * m.x * p[1] * m.y
  }
  return Math.abs(a) / 2
}

export function interiorPoint(ring: readonly Pt[]): Pt {
  const b = bbox(ring)
  const c: Pt = [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2]
  if (pointInRing(c, ring) && distToRing(c, ring) > 1e-6) return c
  let best: Pt = c
  let bestD = -1
  for (let i = 1; i < 20; i++) {
    for (let j = 1; j < 20; j++) {
      const p: Pt = [b.minX + ((b.maxX - b.minX) * i) / 20, b.minY + ((b.maxY - b.minY) * j) / 20]
      if (!pointInRing(p, ring)) continue
      const d = distToRing(p, ring)
      if (d > bestD) {
        bestD = d
        best = p
      }
    }
  }
  return best
}

const orient = (a: Pt, b: Pt, c: Pt): number =>
  (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])

export const segsCross = (a: Pt, b: Pt, c: Pt, d: Pt): boolean =>
  orient(a, b, c) * orient(a, b, d) < 0 && orient(c, d, a) * orient(c, d, b) < 0

function segProj(p: Pt, a: Pt, b: Pt): { t: number; d: number } {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const l2 = dx * dx + dy * dy
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2)) : 0
  return { t, d: Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy) }
}

function inwardPts(r: readonly Pt[]): Pt[] {
  let s = 0
  for (let i = 0; i < r.length; i++) {
    const p = r[i]
    const q = r[(i + 1) % r.length]
    s += p[0] * q[1] - q[0] * p[1]
  }
  const sign = s > 0 ? 1 : -1
  const d = 5e-7
  const out: Pt[] = []
  for (let i = 0; i < r.length; i++) {
    const p = r[i]
    const q = r[(i + 1) % r.length]
    const dx = q[0] - p[0]
    const dy = q[1] - p[1]
    const len = Math.hypot(dx, dy)
    if (!len) continue
    const pt: Pt = [(p[0] + q[0]) / 2 - (sign * dy * d) / len, (p[1] + q[1]) / 2 + (sign * dx * d) / len]
    if (pointInRing(pt, r)) out.push(pt)
  }
  return out
}

export function polysOverlap(a: readonly Pt[], b: readonly Pt[]): boolean {
  const strictIn = (p: Pt, r: readonly Pt[]) => pointInRing(p, r) && distToRing(p, r) > EDGE_TOL
  if (a.some((p) => strictIn(p, b)) || b.some((p) => strictIn(p, a))) return true
  for (let i = 0; i < a.length; i++) {
    for (let j = 0; j < b.length; j++) {
      if (segsCross(a[i], a[(i + 1) % a.length], b[j], b[(j + 1) % b.length])) return true
    }
  }
  const c = center(a)
  const cb = center(b)
  if ((pointInRing(c, a) && strictIn(c, b)) || (pointInRing(cb, b) && strictIn(cb, a))) return true
  return inwardPts(a).some((p) => strictIn(p, b)) || inwardPts(b).some((p) => strictIn(p, a))
}

export function ringInRing(inner: readonly Pt[], outer: readonly Pt[]): boolean {
  if (!inner.length || outer.length < 3) return false
  for (let i = 0; i < inner.length; i++) {
    const p = inner[i]
    const q = inner[(i + 1) % inner.length]
    if (!inRing(p, outer)) return false
    const ts = [0, 1]
    for (let j = 0; j < outer.length; j++) {
      const c = outer[j]
      const d = outer[(j + 1) % outer.length]
      if (
        segsCross(p, q, c, d) &&
        segProj(p, c, d).d > EDGE_TOL &&
        segProj(q, c, d).d > EDGE_TOL &&
        segProj(c, p, q).d > EDGE_TOL &&
        segProj(d, p, q).d > EDGE_TOL
      ) {
        return false
      }
      const s = segProj(c, p, q)
      if (s.t > 0 && s.t < 1 && s.d <= EDGE_TOL) ts.push(s.t)
    }
    ts.sort((x, y) => x - y)
    for (let k = 0; k + 1 < ts.length; k++) {
      if (ts[k + 1] - ts[k] <= EPS_SEG) continue
      const m = (ts[k] + ts[k + 1]) / 2
      if (!inRing([p[0] + (q[0] - p[0]) * m, p[1] + (q[1] - p[1]) * m], outer)) return false
    }
  }
  return true
}

export function simpleRing(r: readonly Pt[]): boolean {
  const n = r.length
  if (n < 3) return false
  for (let i = 0; i < n; i++) {
    const a = r[i]
    const b = r[(i + 1) % n]
    const c = r[(i + 2) % n]
    if (segProj(c, a, b).d <= EPS_SEG || segProj(a, b, c).d <= EPS_SEG) return false
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue
      const u = r[j]
      const v = r[(j + 1) % n]
      if (
        segsCross(a, b, u, v) ||
        segProj(u, a, b).d <= EPS_SEG ||
        segProj(v, a, b).d <= EPS_SEG ||
        segProj(a, u, v).d <= EPS_SEG ||
        segProj(b, u, v).d <= EPS_SEG
      ) {
        return false
      }
    }
  }
  return true
}
