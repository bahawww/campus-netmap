import type { Position } from 'geojson'

export type Pt = [number, number]

const M_PER_DEG_LAT = 110574
const M_PER_DEG_LNG = 111320

// Ring GeoJSON ditutup (titik akhir = titik awal); editor bekerja dengan ring terbuka
export const open = (ring: Position[]) => ring.slice(0, -1) as Pt[]
export const close = (pts: Pt[]): Position[] => [...pts, pts[0]]

export function bbox(pts: Pt[]) {
  const xs = pts.map((p) => p[0])
  const ys = pts.map((p) => p[1])
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) }
}

export function center(pts: Pt[]): Pt {
  const b = bbox(pts)
  return [(b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2]
}

// Ukuran dalam meter (pendekatan lokal, cukup untuk skala gedung)
export function sizeM(pts: Pt[]) {
  const b = bbox(pts)
  const lat = ((b.minY + b.maxY) / 2) * (Math.PI / 180)
  return { w: (b.maxX - b.minX) * M_PER_DEG_LNG * Math.cos(lat), h: (b.maxY - b.minY) * M_PER_DEG_LAT }
}

export const translate = (pts: Pt[], dx: number, dy: number): Pt[] => pts.map(([x, y]) => [x + dx, y + dy])

export function scaleAround(pts: Pt[], anchor: Pt, sx: number, sy: number): Pt[] {
  return pts.map(([x, y]) => [anchor[0] + (x - anchor[0]) * sx, anchor[1] + (y - anchor[1]) * sy])
}

// Ubah ukuran ke w x h meter, titik tengah tetap
export function resizeToM(pts: Pt[], w: number, h: number): Pt[] {
  const cur = sizeM(pts)
  if (cur.w <= 0 || cur.h <= 0 || w <= 0 || h <= 0) return pts
  return scaleAround(pts, center(pts), w / cur.w, h / cur.h)
}

export const rectRing = (a: Pt, b: Pt): Pt[] => [[a[0], a[1]], [b[0], a[1]], [b[0], b[1]], [a[0], b[1]]]

export type Box = ReturnType<typeof bbox>
export interface Guide { line: Pt[]; kind: 'align' | 'size' }

export const pointBox = (p: Pt): Box => ({ minX: p[0], maxX: p[0], minY: p[1], maxY: p[1] })
export const mPerDeg = (lat: number) => ({ x: M_PER_DEG_LNG * Math.cos((lat * Math.PI) / 180), y: M_PER_DEG_LAT })
// Toleransi snap ~8 piksel layar, dalam derajat (tile MapLibre 512px)
export const snapTol = (zoom: number) => (8 * 360) / (512 * 2 ** zoom)

const edges = (lo: number, hi: number) => [lo, (lo + hi) / 2, hi]

// Snap kotak yang sedang digerakkan ke tepi/tengah kotak lain (seperti smart guide draw.io)
export function snapBox(m: Box, others: Box[], tol: number): { dx: number; dy: number; hitX: boolean; hitY: boolean; guides: Guide[] } {
  const best = (mine: number[], theirs: number[][]) => {
    let d = 0, min = tol, hit = false
    for (const a of mine) for (const t of theirs) for (const v of t) if (Math.abs(v - a) <= min) { min = Math.abs(v - a); d = v - a; hit = true }
    return { d, hit }
  }
  const { d: dx, hit: hitX } = best(edges(m.minX, m.maxX), others.map((o) => edges(o.minX, o.maxX)))
  const { d: dy, hit: hitY } = best(edges(m.minY, m.maxY), others.map((o) => edges(o.minY, o.maxY)))
  const s: Box = { minX: m.minX + dx, maxX: m.maxX + dx, minY: m.minY + dy, maxY: m.maxY + dy }
  const eps = tol * 0.01
  const guides: Guide[] = []
  for (const o of others) {
    const y0 = Math.min(s.minY, o.minY), y1 = Math.max(s.maxY, o.maxY)
    const x0 = Math.min(s.minX, o.minX), x1 = Math.max(s.maxX, o.maxX)
    for (const a of edges(s.minX, s.maxX)) if (edges(o.minX, o.maxX).some((v) => Math.abs(v - a) < eps)) guides.push({ kind: 'align', line: [[a, y0], [a, y1]] })
    for (const a of edges(s.minY, s.maxY)) if (edges(o.minY, o.maxY).some((v) => Math.abs(v - a) < eps)) guides.push({ kind: 'align', line: [[x0, a], [x1, a]] })
  }
  return { dx, dy, hitX, hitY, guides }
}

export function pointInRing(p: Pt, ring: Pt[]) {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j]
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

// Putar titik p mengelilingi c sebesar deg derajat (dihitung dalam meter supaya tidak melar)
export function rotatePt(p: Pt, c: Pt, deg: number): Pt {
  const m = mPerDeg(c[1]), a = (deg * Math.PI) / 180
  const x = (p[0] - c[0]) * m.x, y = (p[1] - c[1]) * m.y
  return [c[0] + (x * Math.cos(a) - y * Math.sin(a)) / m.x, c[1] + (x * Math.sin(a) + y * Math.cos(a)) / m.y]
}
export const flipPt = (p: Pt, c: Pt, axis: 'h' | 'v'): Pt => (axis === 'h' ? [2 * c[0] - p[0], p[1]] : [p[0], 2 * c[1] - p[1]])

export function distToRing(p: Pt, ring: Pt[]) {
  let min = Infinity
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length]
    const dx = b[0] - a[0], dy = b[1] - a[1]
    const t = dx || dy ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy))) : 0
    min = Math.min(min, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy))
  }
  return min
}
// Di dalam ring atau menempel di tepinya (toleransi ~2 cm)
export const inRing = (p: Pt, ring: Pt[]) => pointInRing(p, ring) || distToRing(p, ring) < 2e-7

export function rectAround(c: Pt, wM: number, hM: number): Pt[] {
  const m = mPerDeg(c[1]), dx = wM / 2 / m.x, dy = hM / 2 / m.y
  return rectRing([c[0] - dx, c[1] - dy], [c[0] + dx, c[1] + dy])
}

export const distM = (a: Pt, b: Pt) => {
  const m = mPerDeg((a[1] + b[1]) / 2)
  return Math.hypot((a[0] - b[0]) * m.x, (a[1] - b[1]) * m.y)
}
export const pathM = (pts: Pt[]) => pts.slice(1).reduce((s, p, i) => s + distM(pts[i], p), 0)

// Rute siku bentuk Z: horizontal - vertikal - horizontal lewat tengah
export function zRoute(a: Pt, b: Pt): Pt[] {
  if (Math.abs(a[0] - b[0]) < 1e-7 || Math.abs(a[1] - b[1]) < 1e-7) return []
  const mx = (a[0] + b[0]) / 2
  return [[mx, a[1]], [mx, b[1]]]
}

// Jalur kabel: titik belok manual > rute siku otomatis > lurus
export function linkPath(l: { via?: Pt[]; route?: string }, a: Pt, b: Pt): Pt[] {
  const via = l.via?.length ? l.via : l.route === 'orth' ? zRoute(a, b) : []
  return [a, ...via, b]
}

const orient = (a: Pt, b: Pt, c: Pt) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
const cross = (a: Pt, b: Pt, c: Pt, d: Pt) => orient(a, b, c) * orient(a, b, d) < 0 && orient(c, d, a) * orient(c, d, b) < 0

// Dua poligon saling menimpa (sisi berpotongan, atau satu titik sudut di dalam yang lain). Bersentuhan di tepi tidak dihitung.
export function polysOverlap(a: Pt[], b: Pt[]) {
  const strictIn = (p: Pt, r: Pt[]) => pointInRing(p, r) && distToRing(p, r) > 2e-7
  if (a.some((p) => strictIn(p, b)) || b.some((p) => strictIn(p, a))) return true
  for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) if (cross(a[i], a[(i + 1) % a.length], b[j], b[(j + 1) % b.length])) return true
  const c = center(a)
  return strictIn(c, b) || strictIn(center(b), a)
}

// Ortho ala CAD: arah dari `from` ke p dibulatkan ke kelipatan `step` derajat, panjang tetap
export function orthoPt(from: Pt, p: Pt, step = 45): Pt {
  const m = mPerDeg(from[1])
  const dx = (p[0] - from[0]) * m.x, dy = (p[1] - from[1]) * m.y
  const len = Math.hypot(dx, dy)
  if (!len) return p
  const st = (step * Math.PI) / 180
  const a = Math.round(Math.atan2(dy, dx) / st) * st
  return [from[0] + (Math.cos(a) * len) / m.x, from[1] + (Math.sin(a) * len) / m.y]
}
// Persegi dari sudut a ke arah p
export function squarePt(a: Pt, p: Pt): Pt {
  const m = mPerDeg(a[1])
  const dx = (p[0] - a[0]) * m.x, dy = (p[1] - a[1]) * m.y
  const s = Math.max(Math.abs(dx), Math.abs(dy))
  return [a[0] + (Math.sign(dx || 1) * s) / m.x, a[1] + (Math.sign(dy || 1) * s) / m.y]
}
export const angleDeg = (a: Pt, b: Pt) => {
  const m = mPerDeg(a[1])
  return (Math.atan2((b[1] - a[1]) * m.y, (b[0] - a[0]) * m.x) * 180) / Math.PI
}
export function polar(from: Pt, lenM: number, deg: number): Pt {
  const m = mPerDeg(from[1]), a = (deg * Math.PI) / 180
  return [from[0] + (Math.cos(a) * lenM) / m.x, from[1] + (Math.sin(a) * lenM) / m.y]
}

// Titik terdekat pada sisi-sisi ring (ring terbuka) dari p; d dalam derajat
export function nearestOnRing(p: Pt, ring: Pt[]): { pt: Pt; a: Pt; b: Pt; d: number } {
  let best = { pt: ring[0], a: ring[0], b: ring[1] ?? ring[0], d: Infinity }
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length]
    const dx = b[0] - a[0], dy = b[1] - a[1]
    const t = dx || dy ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy))) : 0
    const pt: Pt = [a[0] + t * dx, a[1] + t * dy]
    const d = Math.hypot(p[0] - pt[0], p[1] - pt[1])
    if (d < best.d) best = { pt, a, b, d }
  }
  return best
}
// Segmen pintu selebar widthM, berpusat di pt, searah sisi a-b
export function doorSeg(pt: Pt, a: Pt, b: Pt, widthM: number): [Pt, Pt] {
  const m = mPerDeg(pt[1])
  const dx = (b[0] - a[0]) * m.x, dy = (b[1] - a[1]) * m.y
  const len = Math.hypot(dx, dy) || 1
  const ux = ((dx / len) * widthM) / 2 / m.x, uy = ((dy / len) * widthM) / 2 / m.y
  return [[pt[0] - ux, pt[1] - uy], [pt[0] + ux, pt[1] + uy]]
}
