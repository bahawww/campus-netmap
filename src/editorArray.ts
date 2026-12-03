// Larik: ulangi pilihan N kali dengan langkah tetap, dan AP berjarak tetap di sepanjang koridor
import { formatApName, nextApStart } from './apPlanner'
import { useDataStore } from './dataStore'
import { center, mPerDeg, open, pointInRing, type Pt } from './geo'
import { placeMany, stampFromSelection, type PlaceResult } from './stamps'

// Titik AP tiap X m di garis tengah sumbu terpanjang (sisi terpanjang), sisa panjang dibagi rata ke kedua ujung (tepi ≥ X/2).
// Hanya titik di dalam poligon; titik yang sudah punya AP dalam X/3 dilewati. Jumlah = floor(L/X) untuk koridor kosong.
export function corridorApPoints(ring: Pt[], xM: number, existing: Pt[]): Pt[] {
  if (!(xM > 0) || ring.length < 3) return []
  const c = center(ring), m = mPerDeg(c[1])
  const loc = ring.map((p) => [(p[0] - c[0]) * m.x, (p[1] - c[1]) * m.y])
  let best = 0, ux = 1, uy = 0
  loc.forEach((a, i) => {
    const b = loc[(i + 1) % loc.length], len = Math.hypot(b[0] - a[0], b[1] - a[1])
    if (len > best) { best = len; ux = (b[0] - a[0]) / len; uy = (b[1] - a[1]) / len }
  })
  const us = loc.map(([x, y]) => x * ux + y * uy), vs = loc.map(([x, y]) => -x * uy + y * ux)
  const minU = Math.min(...us), L = Math.max(...us) - minU, v0 = (Math.min(...vs) + Math.max(...vs)) / 2
  const n = Math.floor(L / xM + 1e-9)
  const ex = existing.map((p) => [(p[0] - c[0]) * m.x, (p[1] - c[1]) * m.y])
  const out: Pt[] = []
  for (let k = 0; k < n; k++) {
    const u = minU + (L - n * xM) / 2 + xM / 2 + k * xM
    const x = u * ux - v0 * uy, y = u * uy + v0 * ux
    const p: Pt = [c[0] + x / m.x, c[1] + y / m.y]
    if (pointInRing(p, ring) && !ex.some(([ax, ay]) => Math.hypot(ax - x, ay - y) < xM / 3)) out.push(p)
  }
  return out
}

// N salinan pilihan, salinan ke-k bergeser k·(dx, dy) meter; semua dalam satu undo, salinan di luar denah dilewati
export function repeatSelection(bid: string, level: number, ids: string[], n: number, dxM: number, dyM: number): PlaceResult {
  const d = useDataStore.getState().data
  const st = d && Number.isInteger(n) && n >= 1 && n <= 100 && Number.isFinite(dxM) && Number.isFinite(dyM) ? stampFromSelection(d, ids, '') : null
  if (!d || !st) return { ids: [], placed: 0, skipped: 0 }
  const sel = new Set(ids)
  const pts = [...d.rooms.features.filter((f) => sel.has(f.properties.id) && f.properties.kind !== 'stair').flatMap((f) => open(f.geometry.coordinates[0] as Pt[])), ...d.devices.features.filter((f) => sel.has(f.properties.id)).map((f) => f.geometry.coordinates as Pt)]
  const c = center(pts), m = mPerDeg(c[1])
  return placeMany(bid, level, Array.from({ length: n }, (_, i) => ({ stamp: st, at: [c[0] + ((i + 1) * dxM) / m.x, c[1] + ((i + 1) * dyM) / m.y] as Pt })), true)
}

// AP tiap X m di satu koridor: satu addDevices = satu undo; nama lanjut pola AP-<lantai>-NN perencana AP
export function addCorridorAps(bid: string, level: number, roomId: string, xM: number): string[] {
  const d = useDataStore.getState().data
  const r = d?.rooms.features.find((f) => f.properties.id === roomId && f.properties.building === bid && f.properties.level === level && f.properties.kind === 'corridor')
  if (!d || !r) return []
  const aps = d.devices.features.filter((f) => f.properties.building === bid && f.properties.level === level && f.properties.type === 'ap').map((f) => f.geometry.coordinates as Pt)
  const pts = corridorApPoints(open(r.geometry.coordinates[0] as Pt[]), xM, aps)
  if (!pts.length) return []
  const start = nextApStart(d.devices, bid, level)
  return useDataStore.getState().addDevices(bid, level, pts.map((pt, i) => ({ type: 'ap' as const, pt, name: formatApName(level, start + i) })))
}
