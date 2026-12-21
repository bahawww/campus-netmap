import type { ExpressionSpecification } from 'maplibre-gl'
import type Graph from 'graphology'
import { shortestPath } from '../analysis'
import { EXPLODE_DEFAULT, EXPLODE_MAX, Z_EXAG } from '../links'
import type { Pt } from '../geo'
import type { ColorMode, DeviceTelemetryStatus } from '../telemetry'
import type { TraceSel, TwinView, TwinViewState } from '../twinView'
import type { Building, DeviceProps, Devices } from '../types'
import type { SectionState } from './twin3dSection'
export type { TraceSel, TwinView, TwinViewState }

// ── Terurai: slider + preset ────────────────────────────────────────────────
export const EXPLODE_PRESETS = [0, 1, 2, EXPLODE_MAX] as const
export const clampExplode = (k: number) => Math.min(EXPLODE_MAX, Math.max(0, Number.isFinite(k) ? k : EXPLODE_DEFAULT))
// Tombol E: pindah ke preset berikutnya yang lebih besar dari k, kembali ke 0 sesudah yang terbesar
export const nextExplodePreset = (k: number) => EXPLODE_PRESETS.find((p) => p > k + 1e-6) ?? EXPLODE_PRESETS[0]

// Ekspresi style: nilai k dibaca dari global-state 'explode' supaya slider tidak perlu setData tiap frame.
// base = z0·f + off; top = z0·f + offTop + fh·f   (f = 1 + k·(Z_EXAG−1), sama dengan explodeFactor di links.ts)
export const EXPLODE_STATE = 'explode'
const f: ExpressionSpecification = ['+', 1, ['*', Z_EXAG - 1, ['coalesce', ['global-state', EXPLODE_STATE], EXPLODE_DEFAULT]]]
const z0f: ExpressionSpecification = ['*', ['get', 'z0'], f]
export const BASE_EXPR: ExpressionSpecification = ['+', z0f, ['get', 'off']]
export const TOP_EXPR: ExpressionSpecification = ['+', z0f, ['get', 'offTop'], ['*', ['get', 'fh'], f]]

// ── Mode tampilan lantai ────────────────────────────────────────────────────
export type ViewMode = 'terurai' | 'tembus' | 'potong'
export const VIEW_MODES: { value: ViewMode; label: string; title: string }[] = [
  { value: 'terurai', label: 'Terurai', title: 'Lantai di atas lantai aktif samar' },
  { value: 'tembus', label: 'Tembus', title: 'Tembus pandang: semua lantai samar kecuali yang aktif' },
  { value: 'potong', label: 'Potong', title: 'Sembunyikan lantai di atas lantai aktif' },
]
// 0 biasa, 1 aktif, 2 samar (hantu), 3 tersembunyi. Hanya gedung aktif yang dipengaruhi mode; gedung lain tetap biasa.
export type Tier = 0 | 1 | 2 | 3
export function floorTier(mode: ViewMode, activeBuilding: boolean, level: number, curLevel: number): Tier {
  if (!activeBuilding) return 0
  if (level === curLevel) return 1
  if (mode === 'tembus') return 2
  if (level > curLevel) return mode === 'potong' ? 3 : 2
  return 0
}

// ── Jejak jalur kabel ke inti ───────────────────────────────────────────────
export interface TraceStep { link: string; from: string; to: string }
export interface Trace { devices: string[]; links: string[]; steps: TraceStep[] }
type Dev = { properties: { id: string; type?: string } }

// Inti = router; tanpa router, simpul dengan kabel terbanyak (sama dengan impactOf di server/graph.ts)
export function coreIds(g: Graph, devices: { features: Dev[] }): string[] {
  const r = devices.features.filter((d) => d.properties.type === 'router' && g.hasNode(d.properties.id)).map((d) => d.properties.id)
  if (r.length) return r
  const top = [...g.nodes()].sort((a, b) => g.degree(b) - g.degree(a))[0]
  return top ? [top] : []
}

// Jalur terpendek (meter) dari perangkat ke inti terdekat; perangkat tanpa jalur ke inti → hanya dirinya sendiri
export function tracePath(g: Graph, devices: { features: Dev[] }, start: string): Trace | null {
  if (!g.hasNode(start)) return null
  const roots = coreIds(g, devices)
  if (roots.includes(start)) return { devices: [start], links: [], steps: [] }
  let best: ReturnType<typeof shortestPath> = null
  for (const r of roots) { const p = shortestPath(g, start, r); if (p && (!best || p.meters < best.meters)) best = p }
  if (!best) return { devices: [start], links: [], steps: [] }
  const steps = best.links.map((link, i) => ({ link, from: best!.nodes[i], to: best!.nodes[i + 1] }))
  return { devices: best.nodes, links: best.links, steps }
}

// Klik kabel: telusuri dari ujung yang jalurnya melewati kabel itu (ujung hilir); bila tak ada, gabung kedua ujung + kabelnya
export function traceCable(g: Graph, devices: { features: Dev[] }, linkId: string): Trace | null {
  if (!g.hasEdge(linkId)) return null
  const a = g.source(linkId), b = g.target(linkId)
  const ta = tracePath(g, devices, a), tb = tracePath(g, devices, b)
  const via = [ta, tb].find((t) => t?.links.includes(linkId))
  if (via) return via
  const base = [ta, tb].filter((t): t is Trace => !!t).sort((x, y) => y.links.length - x.links.length)[0]
  return { devices: [...new Set([a, b, ...(base?.devices ?? [])])], links: [linkId, ...(base?.links ?? [])], steps: [{ link: linkId, from: a, to: b }, ...(base?.steps ?? [])] }
}

// ── Bookmark tampilan (per pengguna, localStorage; kompatibel dengan data kamera lama) ──
export interface CamBookmark {
  id: string
  name: string
  center: [number, number]
  zoom: number
  pitch: number
  bearing: number
  bid?: string
  level?: number
  is3d?: boolean
  mode?: ViewMode
  explode?: number
  showCoverage?: boolean
  showLinks?: boolean
  traceSel?: TraceSel | null
  colorMode?: ColorMode
  section?: SectionState
}
export const BOOKMARK_MAX = 6
const BM_KEY = 'netmap.twin3d.cams'
export function loadBookmarks(): CamBookmark[] {
  try {
    const v = JSON.parse(localStorage.getItem(BM_KEY) ?? '[]') as unknown
    return Array.isArray(v)
      ? v.filter((x): x is CamBookmark =>
          !!x
          && typeof x.id === 'string'
          && typeof x.name === 'string'
          && Array.isArray(x.center)
          && x.center.length === 2
          && Number.isFinite(x.center[0])
          && Number.isFinite(x.center[1])
          && Number.isFinite(x.zoom)
          && Number.isFinite(x.pitch)
          && Number.isFinite(x.bearing)).slice(0, BOOKMARK_MAX)
      : []
  } catch { return [] }
}
export function saveBookmarks(list: CamBookmark[]) { try { localStorage.setItem(BM_KEY, JSON.stringify(list.slice(0, BOOKMARK_MAX))) } catch { /* storage tidak tersedia: abaikan */ } }
// Tambah di depan; melebihi batas → yang terlama dibuang
export const addBookmark = (list: CamBookmark[], b: CamBookmark) => [b, ...list].slice(0, BOOKMARK_MAX)

const prefersReducedMotion = () =>
  typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

// ── Animasi tanpa React state per frame ─────────────────────────────────────
const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2)
export function createTween(initial: number, apply: (v: number) => void, ms = 450) {
  let cur = initial, raf = 0
  const stop = () => { if (raf) cancelAnimationFrame(raf); raf = 0 }
  return {
    get value() { return cur },
    stop,
    to(target: number) {
      stop()
      if (prefersReducedMotion()) { cur = target; apply(target); return }
      const from = cur, t0 = performance.now()
      const step = (now: number) => {
        const t = Math.min(1, (now - t0) / ms)
        cur = from + (target - from) * ease(t)
        apply(cur)
        raf = t < 1 ? requestAnimationFrame(step) : 0
      }
      raf = requestAnimationFrame(step)
    },
    set(v: number) { stop(); cur = v; apply(v) },
  }
}

// ── Tur Insiden NOC (daftar perangkat down/warn) ─────────────────────────────
export interface IncidentStop {
  id: string
  name: string
  status: 'down' | 'warn'
  buildingId: string
  buildingName: string
  level: number
  floorName: string
  pt: Pt
}

export function buildIncidentStops(
  devices: Devices,
  buildings: readonly Building[],
  statusOf: (d: DeviceProps) => DeviceTelemetryStatus,
): IncidentStop[] {
  const bMap = new Map(buildings.map((b) => [b.id, b]))
  const stops: IncidentStop[] = []
  for (const f of devices.features) {
    const p = f.properties
    if (p.level < 0) continue
    const st = statusOf(p)
    if (st !== 'down' && st !== 'warn') continue
    const b = bMap.get(p.building)
    const fl = b?.floors.find((x) => x.level === p.level)
    stops.push({
      id: p.id,
      name: p.name,
      status: st,
      buildingId: p.building,
      buildingName: b?.name ?? p.building,
      level: p.level,
      floorName: fl?.name?.trim() || `Lantai ${p.level + 1}`,
      pt: f.geometry.coordinates as Pt,
    })
  }
  stops.sort((a, b) => {
    if (a.status !== b.status) return a.status === 'down' ? -1 : 1
    return a.buildingName.localeCompare(b.buildingName) || a.level - b.level || a.name.localeCompare(b.name)
  })
  return stops
}

// Putar 360°: satu putaran penuh; berhenti saat pengguna menyentuh peta (pointer/roda/sentuh/tombol)
export function startOrbit(map: { getBearing(): number; setBearing(b: number): unknown; getCanvasContainer(): HTMLElement }, onStop: () => void, ms = 14000) {
  if (prefersReducedMotion()) {
    let dead = false
    queueMicrotask(() => { if (!dead) { dead = true; onStop() } })
    return () => { dead = true }
  }
  const el = map.getCanvasContainer(), b0 = map.getBearing(), t0 = performance.now()
  let raf = 0, dead = false
  const stop = () => {
    if (dead) return
    dead = true
    cancelAnimationFrame(raf)
    for (const ev of EVENTS) el.removeEventListener(ev, stop)
    window.removeEventListener('keydown', stop)
    onStop()
  }
  const EVENTS = ['pointerdown', 'wheel', 'touchstart']
  for (const ev of EVENTS) el.addEventListener(ev, stop, { passive: true })
  window.addEventListener('keydown', stop)
  const step = (now: number) => {
    if (dead) return
    const t = (now - t0) / ms
    map.setBearing(b0 + 360 * Math.min(1, t))
    if (t >= 1) stop()
    else raf = requestAnimationFrame(step)
  }
  raf = requestAnimationFrame(step)
  return stop
}
