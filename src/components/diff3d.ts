import { MercatorCoordinate, type CustomLayerInterface, type Map as MaplibreMap } from 'maplibre-gl'
import * as THREE from 'three'
import type { Data } from '../dataStore'
import type { DiffLookup } from '../diff'
import { open, type Pt } from '../geo'
import { EXPLODE_DEFAULT, elevation, explodeFactor, floorH } from '../links'
import type { MapPalette } from '../mapPalette'
import { cableParts } from './cables3d'
import { SLAB_H, WALL_FRAC, WALL_T } from './storeys3d'
import { localFrame } from './twin3dGeom'
import { acquireRenderer, beginFrame, releaseRenderer } from './twin3dRenderer'
import type { PlaneSpec } from './twin3dSection'

export const DIFF_3D_LAYER_ID = 'diff-3d'
export const DIFF_ROOM_OFFSET = WALL_T * 0.6

export interface Diff3dInput {
  anchor: Pt
  buildingId: string
  curData: Data
  oldData: Data
  lookup: DiffLookup
  hidden: (building: string, level: number) => boolean
}

export interface Diff3dLayer extends CustomLayerInterface {
  update: (input: Diff3dInput | null) => void
  setExplode: (k: number) => void
  setSection: (planes: readonly PlaneSpec[]) => void
}

const VERT = `
attribute vec3 aExp;
attribute float aDist;
uniform float uF;
varying float vDist;
varying vec3 vLocalPos;
void main() {
  vDist = aDist;
  vec3 p = position;
  p.z = aExp.x * uF + aExp.y + aExp.z * uF;
  vLocalPos = p;
  gl_Position = projectionMatrix * vec4(p, 1.0);
}`

const FRAG = `
uniform vec3 uColor;
uniform float uOpacity;
uniform float uDash;
uniform int uPlaneCount;
uniform vec4 uPlanes[6];
varying float vDist;
varying vec3 vLocalPos;
void main() {
  for (int i = 0; i < 6; i++) {
    if (i >= uPlaneCount) break;
    if (dot(vLocalPos, uPlanes[i].xyz) + uPlanes[i].w < 0.0) discard;
  }
  if (uDash > 0.0 && fract(vDist / uDash) > 0.55) discard;
  gl_FragColor = vec4(uColor, uOpacity);
}`

const rawColor = (hex: string) => new THREE.Color(hex).convertLinearToSRGB()

interface SegBuf {
  pos: number[]
  exp: number[]
  dist: number[]
}

const mkBuf = (): SegBuf => ({ pos: [], exp: [], dist: [] })

function pushSeg(
  buf: SegBuf,
  ax: number, ay: number, az0: number, aoff: number, afh: number,
  bx: number, by: number, bz0: number, boff: number, bfh: number,
  d0 = 0,
): number {
  const len = Math.hypot(bx - ax, by - ay, (bz0 - az0) + (boff - aoff) + (bfh - afh))
  buf.pos.push(ax, ay, 0, bx, by, 0)
  buf.exp.push(az0, aoff, afh, bz0, boff, bfh)
  buf.dist.push(d0, d0 + len)
  return d0 + len
}

export function offsetRingOutward(pts: readonly Pt[], dist: number): Pt[] {
  if (!dist || pts.length < 3) return pts.map((p) => [p[0], p[1]])
  const ring = pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1] ? pts.slice(0, -1) : pts
  const n = ring.length
  if (n < 3) return ring.map((p) => [p[0], p[1]])
  let area2 = 0
  for (let i = 0; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n]
    area2 += a[0] * b[1] - b[0] * a[1]
  }
  if (Math.abs(area2) < 1e-9) return ring.map((p) => [p[0], p[1]])
  const sign = area2 > 0 ? 1 : -1
  const outNormal = (a: Pt, b: Pt): Pt | null => {
    const dx = b[0] - a[0], dy = b[1] - a[1]
    const len = Math.hypot(dx, dy)
    if (len < 1e-9) return null
    return [(sign * dy) / len, (-sign * dx) / len]
  }
  const out: Pt[] = []
  for (let i = 0; i < n; i++) {
    const prev = ring[(i - 1 + n) % n], cur = ring[i], next = ring[(i + 1) % n]
    const nPrev = outNormal(prev, cur)
    const nNext = outNormal(cur, next)
    if (nPrev && nNext) {
      const mx = nPrev[0] + nNext[0], my = nPrev[1] + nNext[1]
      const mLen = Math.hypot(mx, my)
      if (mLen < 1e-6) {
        out.push([cur[0] + nNext[0] * dist, cur[1] + nNext[1] * dist])
      } else {
        const ux = mx / mLen, uy = my / mLen
        const proj = ux * nNext[0] + uy * nNext[1]
        const scale = proj > 0.25 ? Math.min(dist / proj, dist * 3) : dist * 3
        out.push([cur[0] + ux * scale, cur[1] + uy * scale])
      }
    } else {
      const nr = nNext ?? nPrev
      out.push(nr ? [cur[0] + nr[0] * dist, cur[1] + nr[1] * dist] : [cur[0], cur[1]])
    }
  }
  return out
}

function pushRoomWire(buf: SegBuf, ring: Pt[], toLocal: (p: Pt) => Pt, bid: string, level: number, outwardOffset = 0) {
  if (level < 0) return
  const rawPts = ring.map(toLocal)
  if (rawPts.length < 3) return
  const pts = outwardOffset > 0 ? offsetRingOutward(rawPts, outwardOffset) : rawPts
  const z0 = elevation(bid, level)
  const fh = floorH(bid, level) * WALL_FRAC
  const hasWall = fh > SLAB_H
  let d = 0
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[(i + 1) % pts.length]
    d = pushSeg(buf, a[0], a[1], z0, SLAB_H + 0.03, 0, b[0], b[1], z0, SLAB_H + 0.03, 0, d)
    if (hasWall) {
      pushSeg(buf, a[0], a[1], z0, 0, fh, b[0], b[1], z0, 0, fh, d)
      pushSeg(buf, a[0], a[1], z0, SLAB_H, 0, a[0], a[1], z0, 0, fh, 0)
    }
  }
}

function pushDeviceGhost(buf: SegBuf, pt: Pt, toLocal: (p: Pt) => Pt, bid: string, level: number) {
  if (level < 0) return
  const [cx, cy] = toLocal(pt)
  const z0 = elevation(bid, level)
  const r = 0.45, bot = SLAB_H + 0.04, top = SLAB_H + 0.72
  const c: [number, number][] = [[cx - r, cy - r], [cx + r, cy - r], [cx + r, cy + r], [cx - r, cy + r]]
  let d = 0
  for (let i = 0; i < 4; i++) {
    const a = c[i], b = c[(i + 1) % 4]
    d = pushSeg(buf, a[0], a[1], z0, bot, 0, b[0], b[1], z0, bot, 0, d)
    pushSeg(buf, a[0], a[1], z0, top, 0, b[0], b[1], z0, top, 0, d)
    pushSeg(buf, a[0], a[1], z0, bot, 0, a[0], a[1], z0, top, 0, 0)
  }
}

function buildGeometry(buf: SegBuf): THREE.BufferGeometry | null {
  if (!buf.pos.length) return null
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(buf.pos, 3))
  g.setAttribute('aExp', new THREE.Float32BufferAttribute(buf.exp, 3))
  g.setAttribute('aDist', new THREE.Float32BufferAttribute(buf.dist, 1))
  return g
}

export function createDiff3dLayer(pal: MapPalette, minZoom: number, id = DIFF_3D_LAYER_ID): Diff3dLayer {
  const camera = new THREE.Camera()
  const scene = new THREE.Scene()
  const group = new THREE.Group()
  scene.add(group)
  const origin = new THREE.Matrix4()
  const uF = { value: explodeFactor(EXPLODE_DEFAULT) }
  const uPlaneCount = { value: 0 }
  const uPlanes = { value: Array.from({ length: 6 }, () => new THREE.Vector4()) }

  const makeMat = (hex: string, dash: number, opacity: number) =>
    new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      depthWrite: false,
      uniforms: {
        uF,
        uColor: { value: rawColor(hex) },
        uOpacity: { value: opacity },
        uDash: { value: dash },
        uPlaneCount,
        uPlanes,
      },
    })

  const mats = {
    added: makeMat(pal.diff.added, 0, 0.95),
    modified: makeMat(pal.diff.modified, 0, 0.95),
    removed: makeMat(pal.diff.removed, 0.9, 0.92),
  }

  let renderer: THREE.WebGLRenderer | null = null
  let gl0: WebGLRenderingContext | WebGL2RenderingContext | null = null
  let map: MaplibreMap | null = null
  let pending: Diff3dInput | null = null
  let hasData = false

  const clear = () => {
    for (const o of group.children) (o as THREE.LineSegments).geometry?.dispose()
    group.clear()
    hasData = false
  }

  const rebuild = () => {
    clear()
    if (!pending) return
    const { anchor, buildingId, curData, oldData, lookup, hidden } = pending
    const o = MercatorCoordinate.fromLngLat(anchor, 0)
    const s = o.meterInMercatorCoordinateUnits()
    origin.makeTranslation(o.x, o.y, 0).multiply(new THREE.Matrix4().makeScale(s, -s, s))
    const toLocal = localFrame(anchor)

    const added = mkBuf(), modified = mkBuf(), removed = mkBuf()

    for (const r of curData.rooms.features) {
      const p = r.properties
      if (p.building !== buildingId || hidden(p.building, p.level)) continue
      const st = lookup.rooms.get(p.id)
      if (st === 'added') pushRoomWire(added, open(r.geometry.coordinates[0] as Pt[]), toLocal, p.building, p.level, DIFF_ROOM_OFFSET)
      else if (st === 'modified') pushRoomWire(modified, open(r.geometry.coordinates[0] as Pt[]), toLocal, p.building, p.level, DIFF_ROOM_OFFSET)
    }
    for (const r of oldData.rooms.features) {
      const p = r.properties
      if (p.building !== buildingId || hidden(p.building, p.level)) continue
      if (lookup.rooms.get(p.id) === 'removed') {
        pushRoomWire(removed, open(r.geometry.coordinates[0] as Pt[]), toLocal, p.building, p.level)
      }
    }

    for (const door of curData.doors.features) {
      const p = door.properties
      if (p.building !== buildingId || hidden(p.building, p.level) || p.level < 0) continue
      const st = lookup.doors.get(p.id)
      if (st !== 'added' && st !== 'modified') continue
      const [a, b] = door.geometry.coordinates as Pt[]
      if (!a || !b) continue
      const [ax, ay] = toLocal(a), [bx, by] = toLocal(b)
      pushSeg(st === 'added' ? added : modified, ax, ay, elevation(p.building, p.level), SLAB_H + 0.06, 0, bx, by, elevation(p.building, p.level), SLAB_H + 0.06, 0)
    }
    for (const door of oldData.doors.features) {
      const p = door.properties
      if (p.building !== buildingId || hidden(p.building, p.level) || p.level < 0) continue
      if (lookup.doors.get(p.id) !== 'removed') continue
      const [a, b] = door.geometry.coordinates as Pt[]
      if (!a || !b) continue
      const [ax, ay] = toLocal(a), [bx, by] = toLocal(b)
      pushSeg(removed, ax, ay, elevation(p.building, p.level), SLAB_H + 0.06, 0, bx, by, elevation(p.building, p.level), SLAB_H + 0.06, 0)
    }

    const oldDevById = new Map(oldData.devices.features.map((f) => [f.properties.id, f]))
    for (const d of oldData.devices.features) {
      const p = d.properties
      if (p.building !== buildingId || hidden(p.building, p.level)) continue
      if (lookup.devices.get(p.id) === 'removed') {
        pushDeviceGhost(removed, d.geometry.coordinates as Pt, toLocal, p.building, p.level)
      }
    }

    for (const l of oldData.links) {
      if (lookup.links.get(l.id) !== 'removed') continue
      const a = oldDevById.get(l.a), b = oldDevById.get(l.b)
      if (!a || !b) continue
      if (hidden(a.properties.building, a.properties.level) || hidden(b.properties.building, b.properties.level)) continue
      if (a.properties.building !== buildingId && b.properties.building !== buildingId) continue
      const parts = cableParts(l, a, b)
      if (!parts || parts.xy.length < 2) continue
      let dist = 0
      for (let i = 0; i < parts.xy.length - 1; i++) {
        const [ax, ay] = toLocal(parts.xy[i]), [bx, by] = toLocal(parts.xy[i + 1])
        dist = pushSeg(removed, ax, ay, parts.z0[i], parts.off[i], 0, bx, by, parts.z0[i + 1], parts.off[i + 1], 0, dist)
      }
    }

    for (const [buf, mat] of [[added, mats.added], [modified, mats.modified], [removed, mats.removed]] as const) {
      const geo = buildGeometry(buf)
      if (!geo) continue
      const segs = new THREE.LineSegments(geo, mat)
      segs.frustumCulled = false
      segs.renderOrder = 6
      group.add(segs)
      hasData = true
    }
  }

  return {
    id,
    type: 'custom',
    renderingMode: '3d',
    onAdd(m, gl) {
      map = m
      gl0 = gl
      renderer = acquireRenderer(m.getCanvas(), gl)
      rebuild()
    },
    render(gl, args) {
      if (!renderer || !map || !hasData || map.getZoom() < minZoom) return
      camera.projectionMatrix.fromArray(args.defaultProjectionData.mainMatrix).multiply(origin)
      beginFrame(renderer, gl)
      renderer.render(scene, camera)
    },
    onRemove() {
      clear()
      mats.added.dispose()
      mats.modified.dispose()
      mats.removed.dispose()
      if (gl0) releaseRenderer(gl0)
      renderer = null; map = null; gl0 = null
    },
    update(input) {
      pending = input
      if (renderer) rebuild()
      map?.triggerRepaint()
    },
    setExplode(k) {
      uF.value = explodeFactor(k)
      map?.triggerRepaint()
    },
    setSection(planes) {
      const n = Math.min(planes.length, 6)
      uPlaneCount.value = n
      for (let i = 0; i < n; i++) uPlanes.value[i].set(planes[i].nx, planes[i].ny, planes[i].nz, planes[i].c)
      map?.triggerRepaint()
    },
  }
}
