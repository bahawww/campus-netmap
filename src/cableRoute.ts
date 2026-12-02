import { bbox, center, mPerDeg, pointInRing, type Box, type Pt } from './geo'
import type { EditorAction } from './editorActions'
import { useDataStore } from './dataStore'
import { useEditor } from './editorStore'
import { useMapStore } from './store'
import { toast } from './components/ui/Toast'

export type CableFloorRoom = {
  ring: Pt[]
  kind: 'room' | 'corridor' | 'stair' | 'void'
}

export type CableFloor = {
  outline: Pt[]
  holes?: Pt[][]
  rooms: CableFloorRoom[]
}

export type CableRouteOpts = {
  cellM?: number
  budgetMs?: number
}

type MPt = [number, number]
type PolyM = { ring: MPt[]; box: Box; kind?: CableFloorRoom['kind'] }

const MAX_CELLS = 200_000
const DEFAULT_CELL_M = 0.5
const DEFAULT_BUDGET_MS = 200
const EPS = 1e-6

const inPoly = (x: number, y: number, p: PolyM) =>
  x >= p.box.minX && x <= p.box.maxX && y >= p.box.minY && y <= p.box.maxY && pointInRing([x, y], p.ring)

// Binary min-heap paralel untuk A* agar bebas alokasi objek per simpul
class MinHeap {
  private f: number[] = []
  private id: number[] = []

  get size() {
    return this.id.length
  }

  push(fVal: number, idx: number) {
    const f = this.f
    const id = this.id
    let i = id.length
    f.push(fVal)
    id.push(idx)
    while (i > 0) {
      const p = (i - 1) >> 1
      if (f[p] <= fVal) break
      f[i] = f[p]
      id[i] = id[p]
      i = p
    }
    f[i] = fVal
    id[i] = idx
  }

  pop(): number {
    const f = this.f
    const id = this.id
    const top = id[0]
    const lastF = f.pop()!
    const lastId = id.pop()!
    if (id.length > 0) {
      let i = 0
      const n = id.length
      while (true) {
        const l = (i << 1) + 1
        if (l >= n) break
        const r = l + 1
        const c = r < n && f[r] < f[l] ? r : l
        if (lastF <= f[c]) break
        f[i] = f[c]
        id[i] = id[c]
        i = c
      }
      f[i] = lastF
      id[i] = lastId
    }
    return top
  }
}

function mergeCollinear(pts: MPt[]): MPt[] {
  if (pts.length <= 2) return pts.slice()
  const out: MPt[] = [pts[0]]
  for (let i = 1; i < pts.length - 1; i++) {
    const a = out[out.length - 1]
    const b = pts[i]
    const c = pts[i + 1]
    const sameX = Math.abs(a[0] - b[0]) < EPS && Math.abs(b[0] - c[0]) < EPS
    const sameY = Math.abs(a[1] - b[1]) < EPS && Math.abs(b[1] - c[1]) < EPS
    if (sameX || sameY) continue
    out.push(b)
  }
  out.push(pts[pts.length - 1])
  return out
}

// Hapus zig-zag pendek (< 1 sel) dan gabungkan segmen segaris
function simplifyPath(raw: MPt[], aM: MPt, bM: MPt, cellM: number, aInCell: boolean, bInCell: boolean): MPt[] {
  let pts = mergeCollinear(raw)
  if (pts.length <= 1) return []

  // Luruskan ujung segmen pertama/terakhir ke titik perangkat jika perangkat berada di dalam sel awal/akhir
  if (pts.length >= 3) {
    if (aInCell) {
      const horiz = Math.abs(pts[1][1] - pts[0][1]) < EPS
      pts[0] = [aM[0], aM[1]]
      if (horiz) pts[1] = [pts[1][0], aM[1]]
      else pts[1] = [aM[0], pts[1][1]]
    }
    if (bInCell) {
      const last = pts.length - 1
      const horiz = Math.abs(pts[last][1] - pts[last - 1][1]) < EPS
      pts[last] = [bM[0], bM[1]]
      if (horiz) pts[last - 1] = [pts[last - 1][0], bM[1]]
      else pts[last - 1] = [bM[0], pts[last - 1][1]]
    }
  } else if (pts.length === 2) {
    if (aInCell) pts[0] = [aM[0], aM[1]]
    if (bInCell) pts[1] = [bM[0], bM[1]]
  }

  // Buang zig-zag interior lebih pendek dari 1 sel lalu rapikan segmen segaris lagi
  let changed = true
  while (changed && pts.length >= 4) {
    changed = false
    pts = mergeCollinear(pts)
    for (let i = 1; i + 2 < pts.length; i++) {
      const p0 = pts[i - 1]
      const p1 = pts[i]
      const p2 = pts[i + 1]
      const p3 = pts[i + 2]
      const len = Math.hypot(p2[0] - p1[0], p2[1] - p1[1])
      if (len >= cellM - EPS) continue
      const horiz1 = Math.abs(p1[1] - p0[1]) < EPS
      const horiz2 = Math.abs(p3[1] - p2[1]) < EPS
      if (horiz1 && horiz2) {
        // Z-jog horizontal-vertikal-horizontal: ratakan y ke p0
        pts[i + 1] = [p2[0], p0[1]]
        pts.splice(i, 1)
        changed = true
        break
      }
      if (!horiz1 && !horiz2 && Math.abs(p1[0] - p0[0]) < EPS && Math.abs(p3[0] - p2[0]) < EPS) {
        // Z-jog vertikal-horizontal-vertikal: ratakan x ke p0
        pts[i + 1] = [p0[0], p2[1]]
        pts.splice(i, 1)
        changed = true
        break
      }
    }
  }

  pts = mergeCollinear(pts)
  return pts.slice(1, -1)
}

/**
 * Cari jalur kabel ortogonal (via points dalam derajat [lng, lat]) melewati koridor menggunakan A* pada grid meter.
 * Mengembalikan `null` jika tidak terjangkau atau melewati batas waktu, dan `[]` jika jalur lurus tanpa belokan.
 */
export function routeCable(a: Pt, b: Pt, floor: CableFloor, opts?: CableRouteOpts): Pt[] | null {
  if (floor.outline.length < 3) return null
  const t0 = performance.now()
  const budgetMs = opts?.budgetMs ?? DEFAULT_BUDGET_MS

  const origin = center(floor.outline)
  const m = mPerDeg(origin[1])
  const toM = (p: Pt): MPt => [(p[0] - origin[0]) * m.x, (p[1] - origin[1]) * m.y]
  const toDeg = (x: number, y: number): Pt => [origin[0] + x / m.x, origin[1] + y / m.y]

  const outlineM = floor.outline.map(toM)
  const outlinePoly: PolyM = { ring: outlineM, box: bbox(outlineM) }
  const w = outlinePoly.box.maxX - outlinePoly.box.minX
  const h = outlinePoly.box.maxY - outlinePoly.box.minY
  if (w <= 0 || h <= 0) return null

  let cellM = opts?.cellM && opts.cellM > 0 ? opts.cellM : DEFAULT_CELL_M
  let cols = Math.max(1, Math.ceil(w / cellM))
  let rows = Math.max(1, Math.ceil(h / cellM))
  while (cols * rows > MAX_CELLS) {
    cellM *= 1.25
    cols = Math.max(1, Math.ceil(w / cellM))
    rows = Math.max(1, Math.ceil(h / cellM))
  }

  const holesM: PolyM[] = (floor.holes ?? []).filter((r) => r.length >= 3).map((r) => {
    const ring = r.map(toM)
    return { ring, box: bbox(ring) }
  })
  const roomsM: PolyM[] = floor.rooms.filter((r) => r.ring.length >= 3).map((r) => {
    const ring = r.ring.map(toM)
    return { ring, box: bbox(ring), kind: r.kind }
  })

  const n = cols * rows
  const cost = new Uint8Array(n)
  const roomId = new Int32Array(n).fill(-1)
  const { minX, minY } = outlinePoly.box

  for (let r = 0; r < rows; r++) {
    const y = minY + (r + 0.5) * cellM
    for (let c = 0; c < cols; c++) {
      const x = minX + (c + 0.5) * cellM
      if (!inPoly(x, y, outlinePoly)) continue
      if (holesM.some((hole) => inPoly(x, y, hole))) continue

      let isVoid = false
      let hitIdx = -1
      let hitCost = 2
      for (let ri = 0; ri < roomsM.length; ri++) {
        const rm = roomsM[ri]
        if (!inPoly(x, y, rm)) continue
        if (rm.kind === 'void') {
          isVoid = true
          break
        }
        if (rm.kind === 'corridor') {
          hitIdx = ri
          hitCost = 1
        } else if (hitIdx === -1) {
          hitIdx = ri
          hitCost = 4
        }
      }
      if (isVoid) continue
      const idx = r * cols + c
      cost[idx] = hitCost
      roomId[idx] = hitIdx
    }
  }

  const snapPassable = (px: number, py: number): number => {
    const c0 = Math.max(0, Math.min(cols - 1, Math.floor((px - minX) / cellM)))
    const r0 = Math.max(0, Math.min(rows - 1, Math.floor((py - minY) / cellM)))
    const i0 = r0 * cols + c0
    if (cost[i0] > 0) return i0

    let bestIdx = -1
    let bestD2 = Infinity
    const maxRad = Math.max(cols, rows)
    for (let rad = 1; rad <= maxRad; rad++) {
      const rLo = Math.max(0, r0 - rad)
      const rHi = Math.min(rows - 1, r0 + rad)
      const cLo = Math.max(0, c0 - rad)
      const cHi = Math.min(cols - 1, c0 + rad)
      for (let r = rLo; r <= rHi; r++) {
        for (let c = cLo; c <= cHi; c++) {
          if (r !== r0 - rad && r !== r0 + rad && c !== c0 - rad && c !== c0 + rad) continue
          const idx = r * cols + c
          if (cost[idx] === 0) continue
          const cx = minX + (c + 0.5) * cellM
          const cy = minY + (r + 0.5) * cellM
          const d2 = (cx - px) * (cx - px) + (cy - py) * (cy - py)
          if (d2 < bestD2) {
            bestD2 = d2
            bestIdx = idx
          }
        }
      }
      if (bestIdx !== -1 && rad * cellM > Math.sqrt(bestD2) + cellM) break
    }
    return bestIdx
  }

  const aM = toM(a)
  const bM = toM(b)
  const startIdx = snapPassable(aM[0], aM[1])
  const goalIdx = snapPassable(bM[0], bM[1])
  if (startIdx === -1 || goalIdx === -1) return null
  if (startIdx === goalIdx) return []

  const gc = goalIdx % cols
  const gr = (goalIdx / cols) | 0
  const gScore = new Float64Array(n).fill(Infinity)
  const parent = new Int32Array(n).fill(-1)
  const closed = new Uint8Array(n)
  const heap = new MinHeap()

  gScore[startIdx] = 0
  const sc = startIdx % cols
  const sr = (startIdx / cols) | 0
  heap.push(Math.abs(sc - gc) + Math.abs(sr - gr), startIdx)

  const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const
  let iters = 0
  let found = false

  while (heap.size > 0) {
    if ((++iters & 255) === 0 && performance.now() - t0 > budgetMs) return null
    const u = heap.pop()
    if (closed[u]) continue
    closed[u] = 1
    if (u === goalIdx) {
      found = true
      break
    }

    const uc = u % cols
    const ur = (u / cols) | 0
    const pu = parent[u]
    const prevDx = pu !== -1 ? uc - (pu % cols) : 0
    const prevDy = pu !== -1 ? ur - ((pu / cols) | 0) : 0
    const uRoom = roomId[u]
    const ug = gScore[u]

    for (let d = 0; d < 4; d++) {
      const dx = DIRS[d][0]
      const dy = DIRS[d][1]
      const vc = uc + dx
      const vr = ur + dy
      if (vc < 0 || vc >= cols || vr < 0 || vr >= rows) continue
      const v = vr * cols + vc
      if (cost[v] === 0 || closed[v]) continue
      const turnPenalty = pu !== -1 && (dx !== prevDx || dy !== prevDy) ? 0.01 : 0
      const step = cost[v] + (uRoom !== roomId[v] ? 15 : 0) + turnPenalty
      const ng = ug + step
      if (ng < gScore[v]) {
        gScore[v] = ng
        parent[v] = u
        heap.push(ng + Math.abs(vc - gc) + Math.abs(vr - gr), v)
      }
    }
  }

  if (!found) return null

  const raw: MPt[] = []
  let cur = goalIdx
  while (cur !== -1) {
    const c = cur % cols
    const r = (cur / cols) | 0
    raw.push([minX + (c + 0.5) * cellM, minY + (r + 0.5) * cellM])
    cur = parent[cur]
  }
  raw.reverse()

  const sCenter = raw[0]
  const gCenter = raw[raw.length - 1]
  const half = 0.5 * cellM + EPS
  const aInCell = Math.abs(aM[0] - sCenter[0]) <= half && Math.abs(aM[1] - sCenter[1]) <= half
  const bInCell = Math.abs(bM[0] - gCenter[0]) <= half && Math.abs(bM[1] - gCenter[1]) <= half

  const viaM = simplifyPath(raw, aM, bM, cellM, aInCell, bInCell)
  return viaM.map(([x, y]) => toDeg(x, y))
}

export function runAutoRoute(ids: string[]) {
  if (!ids.length) return
  const { routed, skipped } = useDataStore.getState().autoRouteLinks(ids)
  if (routed > 0 && skipped > 0) {
    toast.info(`${routed} kabel dirutekan, ${skipped} dilewati (antar lantai/gedung)`)
  } else if (routed > 0) {
    toast.success(`${routed} kabel dirutekan`)
  } else if (skipped > 0) {
    toast.warning(`0 kabel dirutekan, ${skipped} dilewati (antar lantai/gedung)`)
  }
}

export function runAutoRouteFloor() {
  const data = useDataStore.getState().data
  if (!data) return
  const { buildingId, level } = useMapStore.getState()
  const bid = buildingId || data.buildings[0]?.id
  const devIds = new Set(
    data.devices.features.filter((f) => f.properties.building === bid && f.properties.level === level).map((f) => f.properties.id),
  )
  const ids = data.links.filter((l) => devIds.has(l.a) && devIds.has(l.b)).map((l) => l.id)
  if (!ids.length) {
    toast.info('Tidak ada kabel di lantai ini')
    return
  }
  runAutoRoute(ids)
}

export const cableRouteActions: EditorAction[] = [
  {
    id: 'link-autoroute',
    label: 'Rute kabel lewat koridor',
    group: 'Jaringan',
    keywords: 'kabel rute koridor otomatis autoroute',
    menu: true,
    enabled: () => {
      const data = useDataStore.getState().data
      const sel = useEditor.getState().selectedIds
      return !!data && sel.some((id) => data.links.some((l) => l.id === id))
    },
    run: () => {
      const data = useDataStore.getState().data
      if (!data) return
      const sel = new Set(useEditor.getState().selectedIds)
      const ids = data.links.filter((l) => sel.has(l.id)).map((l) => l.id)
      runAutoRoute(ids)
    },
  },
  {
    id: 'link-autoroute-floor',
    label: 'Rutekan semua kabel di lantai ini',
    group: 'Jaringan',
    keywords: 'kabel rute koridor semua lantai autoroute',
    enabled: () => {
      const data = useDataStore.getState().data
      if (!data) return false
      const { buildingId, level } = useMapStore.getState()
      const bid = buildingId || data.buildings[0]?.id
      const devIds = new Set(
        data.devices.features.filter((f) => f.properties.building === bid && f.properties.level === level).map((f) => f.properties.id),
      )
      return data.links.some((l) => devIds.has(l.a) && devIds.has(l.b))
    },
    run: runAutoRouteFloor,
  },
]
