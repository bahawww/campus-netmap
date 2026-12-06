import type { Building, DeviceProps, Doors, Rooms } from '../types'
import { center, close, distM, floorShape, mPerDeg, open, pointInRing, rectAround, ringNearRingM, stairRails, subtractPolys, type Pt } from '../geo'
import { elevation, floorH, riseBetween } from '../links'
import { stairInfo, stairParts, stairSpec, type StairInfo } from '../stairs'

// Tampilan 3D per lantai (kopong): pelat berlubang (void + halaman dalam), dinding ruangan, kusen pintu, kolom struktur, fasad kaca, dan atap+parapet
export const SLAB_H = 0.3 // m tebal pelat lantai
// Puncak dinding = pecahan tinggi lantai (offTop 0, fh = WALL_FRAC·H): selalu di bawah alas pelat berikut untuk semua H > 0 dan faktor terurai f > 0
export const WALL_FRAC = 0.72
const MIN_WALL_H = 0.15
const WALL_T = 0.18 // m tebal dinding ruangan
const JAMB_W = 0.07 // m lebar kusen pintu kiri/kanan
const JAMB_T = WALL_T + 0.05 // m tebal kusen lebih menonjol dari dinding ruangan
const DOOR_SWING_RAD = (55 * Math.PI) / 180
export const ROOF_H = 0.22
export const PARAPET_H = 0.55
const PARAPET_T = 0.28
const COL_SIDE = 0.34
const FACADE_T = 0.04

export type StoreyKind = 'slab' | 'wall' | 'mass' | 'cap' | 'step' | 'door' | 'roof' | 'column' | 'facade'
// Untuk animasi slider, style memakai z0/off/offTop/fh:
//   base = z0*f + off,  top = z0*f + offTop + fh*f  (f = explodeFactor(k), lihat twin3d.ts)
export interface StoreyFeature { type: 'Feature'; properties: { id: string; level: number; kind: StoreyKind; z0: number; off: number; offTop: number; fh: number; odd?: boolean; edgeRings?: number }; geometry: GeoJSON.Polygon }
const RIM_T = 0.7 // m: lebar bingkai tutup atap massing
export const CAP_H = 0.9, CAP_UP = 0.3 // m: tutup atap massing (pembawa status kesehatan gedung) menjorok CAP_UP di atas atap supaya tidak z-fight
export const STEP_CLEAR = 0.04 // m celah anak tangga teratas di bawah muka atas pelat lantai di atasnya
const STEP_MAX = 40 // batas kotak per lajur agar render 3D tetap ringan
const RAMP_SLICES_SINGLE = 8, RAMP_SLICES_SPLIT = 3 // landai dibatasi ≤ 8 irisan per tangga
const lerpPt = (a: Pt, b: Pt, t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]

// Segmen a→b jadi persegi panjang tipis (tebal t meter) supaya dinding bisa di-extrude tanpa lubang poligon
export function wallQuad(a: Pt, b: Pt, tM: number): Pt[] | null {
  const k = mPerDeg((a[1] + b[1]) / 2)
  const dx = (b[0] - a[0]) * k.x, dy = (b[1] - a[1]) * k.y
  const len = Math.hypot(dx, dy)
  if (len < 0.05) return null
  const nx = (-dy / len) * (tM / 2) / k.x, ny = (dx / len) * (tM / 2) / k.y
  return [[a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], [a[0] - nx, a[1] - ny]]
}
const ringWalls = (ring: Pt[], tM: number) => ring.flatMap((p, i) => { const q = wallQuad(p, ring[(i + 1) % ring.length], tM); return q ? [q] : [] })

// Potong segmen dinding [a, b] pada bukaan pintu sejajar yang menempel (jarak <= 0,28 m, sejajar > 0,85)
export function splitWallByDoors(a: Pt, b: Pt, levelDoors: readonly [Pt, Pt][]): [Pt, Pt][] {
  if (!levelDoors.length) return [[a, b]]
  const k = mPerDeg((a[1] + b[1]) / 2)
  const dx = (b[0] - a[0]) * k.x, dy = (b[1] - a[1]) * k.y
  const len = Math.hypot(dx, dy)
  if (len < 0.05) return []
  const ux = dx / len, uy = dy / len
  const cuts: [number, number][] = []
  for (const [p0, p1] of levelDoors) {
    const mx = (p0[0] + p1[0]) / 2, my = (p0[1] + p1[1]) / 2
    const rx = (mx - a[0]) * k.x, ry = (my - a[1]) * k.y
    if (Math.abs(rx * uy - ry * ux) > 0.28) continue
    const pdx = (p1[0] - p0[0]) * k.x, pdy = (p1[1] - p0[1]) * k.y
    const plen = Math.hypot(pdx, pdy)
    if (plen < 0.05) continue
    if (Math.abs((pdx / plen) * ux + (pdy / plen) * uy) <= 0.85) continue
    const t0 = ((p0[0] - a[0]) * k.x * ux + (p0[1] - a[1]) * k.y * uy) / len
    const t1 = ((p1[0] - a[0]) * k.x * ux + (p1[1] - a[1]) * k.y * uy) / len
    const lo = Math.max(0, Math.min(t0, t1)), hi = Math.min(1, Math.max(t0, t1))
    if ((hi - lo) * len > 0.05) cuts.push([lo, hi])
  }
  if (!cuts.length) return [[a, b]]
  cuts.sort((c, d) => c[0] - d[0])
  const merged: [number, number][] = []
  for (const [lo, hi] of cuts) {
    const prev = merged[merged.length - 1]
    if (prev && lo <= prev[1] + 1e-4) prev[1] = Math.max(prev[1], hi)
    else merged.push([lo, hi])
  }
  const out: [Pt, Pt][] = []
  let cur = 0
  for (const [lo, hi] of merged) {
    if (lo > cur && (lo - cur) * len >= 0.05) out.push([lerpPt(a, b, cur), lerpPt(a, b, lo)])
    cur = Math.max(cur, hi)
  }
  if (cur < 1 && (1 - cur) * len >= 0.05) out.push([lerpPt(a, b, cur), b])
  return out
}

// Bangun geometri 3D kusen + daun pintu untuk 1 lantai di dalam tinggi dinding (SLAB_H < leafFh < fh)
export function doorFeatures(
  bid: string,
  level: number,
  z0: number,
  fh: number,
  levelDoors: Doors['features'],
  roomCenters: ReadonlyMap<string, Pt>,
): StoreyFeature[] {
  if (fh <= SLAB_H + MIN_WALL_H || !levelDoors.length) return []
  const leafFh = Math.max(SLAB_H + 0.01, Math.min(fh - 0.01, fh * 0.88))
  const out: StoreyFeature[] = []
  const push = (ring: Pt[] | null, h: number) => {
    if (ring) out.push({ type: 'Feature', properties: { id: bid, level, kind: 'door', z0, off: SLAB_H, offTop: 0, fh: h }, geometry: { type: 'Polygon', coordinates: [close(ring)] } })
  }
  for (const d of levelDoors) {
    const coords = d.geometry.coordinates
    if (coords.length < 2) continue
    const p0 = coords[0] as Pt, p1 = coords[1] as Pt
    const k = mPerDeg((p0[1] + p1[1]) / 2)
    const dx = (p1[0] - p0[0]) * k.x, dy = (p1[1] - p0[1]) * k.y
    const dw = Math.hypot(dx, dy)
    if (dw < 0.15) continue
    const ux = dx / dw, uy = dy / dw
    const jt = Math.min(JAMB_W, dw * 0.18) / dw
    const j0 = lerpPt(p0, p1, jt), j1 = lerpPt(p0, p1, 1 - jt)
    push(wallQuad(p0, j0, JAMB_T), fh)
    push(wallQuad(j1, p1, JAMB_T), fh)
    const lw = Math.max(0.1, dw - 2 * JAMB_W)
    if (!d.properties.open) {
      push(wallQuad(j0, j1, 0.06), leafFh)
      continue
    }
    const flip = !!d.properties.flip
    const h = flip ? j1 : j0
    const tx = flip ? -ux : ux, ty = flip ? -uy : uy
    let nx = -uy, ny = ux
    const rc = roomCenters.get(d.properties.room)
    if (rc) {
      const mid = lerpPt(p0, p1, 0.5)
      if ((rc[0] - mid[0]) * k.x * nx + (rc[1] - mid[1]) * k.y * ny < 0) { nx = -nx; ny = -ny }
    }
    if (d.properties.out) { nx = -nx; ny = -ny }
    const cos = Math.cos(DOOR_SWING_RAD), sin = Math.sin(DOOR_SWING_RAD)
    const tip: Pt = [h[0] + ((tx * cos + nx * sin) * lw) / k.x, h[1] + ((ty * cos + ny * sin) * lw) / k.y]
    push(wallQuad(h, tip, 0.05), leafFh)
  }
  return out
}

// Anak tangga 3D dari lantai L ke `above`.
// Derivasi terhadap TOP_EXPR = z0·f + offTop + fh·f: pelat atas berakhir di (z0 + totalRise)·f + SLAB_H.
// Dengan off = SLAB_H, offTop = SLAB_H − STEP_CLEAR, dan fh = tinggi anak tangga (0..totalRise],
// puncak anak tangga terakhir (fh = totalRise) = (z0 + totalRise)·f + SLAB_H − STEP_CLEAR: selalu STEP_CLEAR di bawah atas pelat atas di semua nilai f.
function stairStepFeatures(bid: string, r: Rooms['features'][number], it: StairInfo | undefined): StoreyFeature[] {
  const L = r.properties.level
  if (L < 0 || it?.above === undefined) return []
  const totalRise = riseBetween(bid, it.above, L)
  if (totalRise <= 0) return []
  const ring = open(r.geometry.coordinates[0])
  if (ring.length < 3) return []
  const sp = stairSpec(r.properties, r.geometry.coordinates[0], it)
  if (!sp) return []
  const parts = stairParts(ring, r.properties)
  const flights = parts.filter((q) => !q.flat).length
  const z0 = elevation(bid, L), half = totalRise / 2, offTop = SLAB_H - STEP_CLEAR
  const out: StoreyFeature[] = []
  let fi = 0
  for (const q of parts) {
    if (q.flat) {
      out.push({ type: 'Feature', properties: { id: bid, level: L, kind: 'step', z0, off: SLAB_H, offTop, fh: half, odd: false }, geometry: { type: 'Polygon', coordinates: [close(q.pts)] } })
      continue
    }
    const n = r.properties.ramp ? (flights > 1 ? RAMP_SLICES_SPLIT : RAMP_SLICES_SINGLE) : Math.min(STEP_MAX, sp.risers)
    const zFrom = fi === 0 ? 0 : half
    const zTo = flights === 1 || fi === 1 ? totalRise : half
    fi++
    // stairParts sudah memasukkan arah `rev` ke urutan q.pts; jangan terapkan rev kedua kali
    const [[l0, l1], [r0, r1]] = stairRails(q.pts, q.axis)
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n
      const box: Pt[] = [lerpPt(l0, l1, t0), lerpPt(l0, l1, t1), lerpPt(r0, r1, t1), lerpPt(r0, r1, t0)]
      out.push({ type: 'Feature', properties: { id: bid, level: L, kind: 'step', z0, off: SLAB_H, offTop, fh: zFrom + t1 * (zTo - zFrom), odd: i % 2 === 1 }, geometry: { type: 'Polygon', coordinates: [close(box)] } })
    }
  }
  return out
}

export type RoomHealth = 'up' | 'warn' | 'down' | 'unknown'
export interface TwinRoomFloor { level: number; z0: number; ring: Pt[]; health: RoomHealth }

// Lantai ruangan non-void yang berisi perangkat, diwarnai menurut status perangkat di dalamnya (via DeviceProps.room)
export function buildTwinRoomFloors(
  rooms: Rooms['features'],
  devices: readonly DeviceProps[],
  buildingId: string,
  healthOf: (devs: readonly DeviceProps[]) => RoomHealth | 'empty',
): TwinRoomFloor[] {
  const byKey = new Map<string, DeviceProps[]>()
  for (const d of devices) {
    if (d.building !== buildingId || d.level < 0 || !d.room) continue
    const k = `${d.level}\0${d.room}`
    const arr = byKey.get(k)
    if (arr) arr.push(d)
    else byKey.set(k, [d])
  }
  const out: TwinRoomFloor[] = []
  for (const r of rooms) {
    const p = r.properties
    if (p.building !== buildingId || p.level < 0 || (p.kind !== 'room' && p.kind !== 'corridor') || !p.name) continue
    const ds = byKey.get(`${p.level}\0${p.name}`)
    if (!ds?.length) continue
    const health = healthOf(ds)
    if (health === 'empty') continue
    const ring = open(r.geometry.coordinates[0] as Pt[])
    if (ring.length < 3) continue
    out.push({ level: p.level, z0: elevation(buildingId, p.level), ring, health })
  }
  return out
}

// Kolom struktur di sudut dan rentang panjang pelat luar (menghindari mulut pintu dan jarak terlalu rapat)
function columnFeatures(
  bid: string,
  level: number,
  z0: number,
  H: number,
  outer: readonly Pt[],
  doorSegs: readonly [Pt, Pt][],
): StoreyFeature[] {
  if (H * WALL_FRAC <= SLAB_H + MIN_WALL_H || outer.length < 3) return []
  const doorMids = doorSegs.map(([a, b]): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2])
  const placed: Pt[] = []
  const out: StoreyFeature[] = []
  const tryAdd = (pt: Pt) => {
    if (doorMids.some((dm) => distM(pt, dm) < 1.2)) return
    if (placed.some((p) => distM(pt, p) < 2.6)) return
    placed.push(pt)
    out.push({
      type: 'Feature',
      properties: { id: bid, level, kind: 'column', z0, off: SLAB_H, offTop: 0, fh: H },
      geometry: { type: 'Polygon', coordinates: [close(rectAround(pt, COL_SIDE, COL_SIDE))] },
    })
  }
  for (let i = 0; i < outer.length; i++) {
    const a = outer[i], b = outer[(i + 1) % outer.length]
    const len = distM(a, b)
    if (len < 0.5) continue
    tryAdd(a)
    if (len > 12) {
      const n = Math.ceil(len / 11)
      for (let j = 1; j < n; j++) tryAdd(lerpPt(a, b, j / n))
    }
  }
  return out
}

// Kaca fasad eksterior tipis sepanjang perimeter luar pelat lantai
function facadeFeatures(bid: string, level: number, z0: number, H: number, outer: readonly Pt[]): StoreyFeature[] {
  if (H * WALL_FRAC <= SLAB_H + MIN_WALL_H || outer.length < 3) return []
  const out: StoreyFeature[] = []
  for (let i = 0; i < outer.length; i++) {
    const q = wallQuad(outer[i], outer[(i + 1) % outer.length], FACADE_T)
    if (q) out.push({ type: 'Feature', properties: { id: bid, level, kind: 'facade', z0, off: SLAB_H, offTop: 0, fh: H }, geometry: { type: 'Polygon', coordinates: [close(q)] } })
  }
  return out
}

// Geometri saja (tanpa status): dihitung ulang hanya bila gedung/ruangan/pintu/tinggi lantai berubah
export function buildStoreys3d(buildings: Building[], rooms: Rooms, doors?: Doors): StoreyFeature[] {
  const out: StoreyFeature[] = []
  const sInfo = stairInfo(rooms.features)
  const byLevelDoors = new Map<string, Doors['features']>()
  for (const d of doors?.features ?? []) {
    if (d.properties.level < 0) continue
    const k = `${d.properties.building}\0${d.properties.level}`
    const arr = byLevelDoors.get(k)
    if (arr) arr.push(d)
    else byLevelDoors.set(k, [d])
  }
  const roomCenters = new Map<string, Pt>()
  for (const r of rooms.features) {
    const ring = open(r.geometry.coordinates[0] as Pt[])
    if (ring.length >= 3) roomCenters.set(r.properties.id, center(ring))
  }
  // Dinding setinggi c·H·f − SLAB_H; lantai sangat pendek (c·H ≤ SLAB_H + MIN_WALL_H) tidak berdinding agar prisma tidak terbalik
  const wall = (id: string, level: number, ring: Pt[]) => { const fh = floorH(id, level) * WALL_FRAC; if (fh > SLAB_H + MIN_WALL_H) out.push({ type: 'Feature', properties: { id, level, kind: 'wall', z0: elevation(id, level), off: SLAB_H, offTop: 0, fh }, geometry: { type: 'Polygon', coordinates: [close(ring)] } }) }
  for (const b of buildings) {
    const bRooms = rooms.features.filter((r) => r.properties.building === b.id && (r.properties.kind === 'room' || r.properties.kind === 'corridor'))
    const bStairs = rooms.features.filter((r) => r.properties.building === b.id && r.properties.kind === 'stair')
    const bVoids = rooms.features.filter((r) => r.properties.building === b.id && r.properties.kind === 'void')
    const levels = b.floors.filter((f) => f.level >= 0).map((f) => f.level)
    const topLv = levels.length ? Math.max(...levels) : -1
    const topSlabs: { outer: Pt[]; courtyards: Pt[][]; voidHoles: Pt[][] }[] = []
    if (levels.length) {
      // LOD jauh: satu balok utuh dari tanah ke atap. Tinggi lewat z0/fh yang sama dengan lantai, jadi ikut slider terurai (top = fh·f).
      const top = topLv, h = elevation(b.id, top) + floorH(b.id, top)
      const geometry: GeoJSON.Polygon = { type: 'Polygon', coordinates: [close(b.outline as Pt[]), ...(b.holes ?? []).map((x) => close(x as Pt[]))] }
      out.push({ type: 'Feature', properties: { id: b.id, level: 0, kind: 'mass', z0: 0, off: 0, offTop: 0, fh: h }, geometry })
      // tutup atap = bingkai tipis di tepi atap (bukan seluruh balok), pembawa status kesehatan gedung
      for (const q of ringWalls(b.outline as Pt[], RIM_T)) out.push({ type: 'Feature', properties: { id: b.id, level: 0, kind: 'cap', z0: h, off: -CAP_H, offTop: CAP_UP, fh: 0 }, geometry: { type: 'Polygon', coordinates: [close(q)] } })
    }
    for (const f of b.floors) {
      if (f.level < 0) continue // basement dilewati karena elevation() mulai dari 0
      const z0 = elevation(b.id, f.level), fs = floorShape(b, f.level) // bentuk lantai ini (bisa lebih kecil dari denah gedung)
      const H = floorH(b.id, f.level)
      const lDoors = byLevelDoors.get(`${b.id}\0${f.level}`) ?? []
      const doorSegs = lDoors.map((d) => d.geometry.coordinates as [Pt, Pt]).filter((c) => c.length >= 2)
      // Lubang pelat: halaman dalam gedung + void lantai ini (tembus, tanpa dinding).
      // Void yang menyentuh/melampaui tepi pelat dipotong langsung dari kontur luar pelat agar tepinya terbuka bersih di 3D.
      const baseCourtyards = (fs.holes ?? []).filter((h) => h.length >= 3) as Pt[][]
      const fVoids = bVoids.filter((v) => v.properties.level === f.level).map((v) => open(v.geometry.coordinates[0] as Pt[])).filter((r) => r.length >= 3)
      const slabPieces: { outer: Pt[]; courtyards: Pt[][]; voidHoles: Pt[][] }[] = []
      if (!fVoids.length) {
        slabPieces.push({ outer: fs.outline as Pt[], courtyards: baseCourtyards, voidHoles: [] })
      } else {
        const boundaryVoids: Pt[][] = []
        let remaining = [...fVoids]
        let pieces: { outer: Pt[]; holes: Pt[][] }[] = [{ outer: fs.outline as Pt[], holes: [] }]
        for (let iter = 0; iter <= fVoids.length; iter++) {
          const nextRemaining: Pt[][] = []
          let moved = false
          for (const v of remaining) {
            if (pieces.some((p) => ringNearRingM(v, p.outer, 0.15)) || !pieces.some((p) => pointInRing(v[0], p.outer))) {
              boundaryVoids.push(v)
              moved = true
            } else {
              nextRemaining.push(v)
            }
          }
          if (!moved) break
          remaining = nextRemaining
          pieces = subtractPolys(fs.outline as Pt[], boundaryVoids, 0.15)
        }
        const carved = pieces.length > 1 || boundaryVoids.length > 0
        for (const piece of pieces) {
          const courtyards = carved ? baseCourtyards.filter((h) => h.every((pt) => pointInRing(pt, piece.outer))) : baseCourtyards
          const voidHoles = [...piece.holes, ...(carved ? remaining.filter((v) => v.every((pt) => pointInRing(pt, piece.outer))) : remaining)]
          slabPieces.push({ outer: piece.outer, courtyards, voidHoles })
        }
      }
      for (const sp of slabPieces) {
        out.push({
          type: 'Feature',
          properties: { id: b.id, level: f.level, kind: 'slab', z0, off: 0, offTop: SLAB_H, fh: 0, edgeRings: 1 + sp.courtyards.length },
          geometry: { type: 'Polygon', coordinates: [close(sp.outer), ...sp.courtyards.map(close), ...sp.voidHoles.map(close)] },
        })
        out.push(...columnFeatures(b.id, f.level, z0, H, sp.outer, doorSegs))
        out.push(...facadeFeatures(b.id, f.level, z0, H, sp.outer))
        if (f.level === topLv) topSlabs.push(sp)
      }
      for (const r of bRooms) if (r.properties.level === f.level) {
        const rr = open(r.geometry.coordinates[0] as Pt[])
        for (let i = 0; i < rr.length; i++) {
          for (const [sa, sb] of splitWallByDoors(rr[i], rr[(i + 1) % rr.length], doorSegs)) {
            const q = wallQuad(sa, sb, WALL_T)
            if (q) wall(b.id, f.level, q)
          }
        }
      }
      const fh = H * WALL_FRAC
      if (lDoors.length && fh > SLAB_H + MIN_WALL_H) out.push(...doorFeatures(b.id, f.level, z0, fh, lDoors, roomCenters))
      for (const s of bStairs) if (s.properties.level === f.level) out.push(...stairStepFeatures(b.id, s, sInfo.get(s.properties.id)))
    }
    if (topLv >= 0 && topSlabs.length) {
      const zRoof = elevation(b.id, topLv) + floorH(b.id, topLv), roofLv = topLv + 1
      for (const ts of topSlabs) {
        out.push({
          type: 'Feature',
          properties: { id: b.id, level: roofLv, kind: 'roof', z0: zRoof, off: 0, offTop: ROOF_H, fh: 0, edgeRings: 1 + ts.courtyards.length },
          geometry: { type: 'Polygon', coordinates: [close(ts.outer), ...ts.courtyards.map(close), ...ts.voidHoles.map(close)] },
        })
        for (const q of ringWalls(ts.outer, PARAPET_T)) {
          out.push({
            type: 'Feature',
            properties: { id: b.id, level: roofLv, kind: 'roof', z0: zRoof, off: ROOF_H, offTop: ROOF_H + PARAPET_H, fh: 0 },
            geometry: { type: 'Polygon', coordinates: [close(q)] },
          })
        }
      }
    }
  }
  return out
}
