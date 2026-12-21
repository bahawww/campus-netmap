import { MercatorCoordinate, type CustomLayerInterface, type Map as MaplibreMap } from 'maplibre-gl'
import { STATUS_LABEL } from '../labels'
import * as THREE from 'three'
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js'
import { center, insideNear, type Pt } from '../geo'
import { EXPLODE_DEFAULT, deviceCube, elevation, explodeFactor } from '../links'
import type { St } from '../live'
import type { MapPalette } from '../mapPalette'
import { SLAB_H } from './storeys3d'
import type { PlaneSpec } from './twin3dSection'

export const LABELS_3D_LAYER_ID = 'labels-3d'
export const LABEL_MIN_ZOOM = 18.5
export const LABEL_Z_OFFSET = 0.4 // m di atas puncak kubus perangkat
export const ROOM_Z_OFFSET = SLAB_H + 0.3 // m di atas dasar lantai: label ruangan menempel di atas pelat
export const ROOM_LABEL_MAX = 60 // batas jumlah label ruangan (lantai aktif didahulukan); sisanya tidak digambar
export const ROOM_TEXT_MAX = 24 // karakter; teks lebih panjang dipotong dengan …

export type Pt3 = [number, number, number]

export interface Label3d {
  id?: string
  text: string
  pos: Pt3
  z0: number // tinggi lantai asli (m); z = z0·f + off, f = explodeFactor(k)
  off: number
  color: string
  halo: string
  // Prioritas tabrakan (kecil menang): 1 perangkat mati, 2 perangkat lain, 3 ruangan di lantai aktif, 4 ruangan di lantai lain.
  // Kartu hover (prioritas 0) bukan Label3d; layer menaruhnya paling dulu.
  rank: number
  room: boolean // label ruangan: lebih kecil dan lebih tenang dari label perangkat
  dim: boolean // ruangan di lantai bukan aktif: lebih samar
}

// Kartu hover perangkat di 3D: menempel di puncak penanda, ikut kamera dan slider terurai
export interface Card3d {
  id?: string
  pt: Pt
  z0: number
  off: number
  name: string
  type: string
  status: 'up' | 'down' | 'warn' | 'none'
  ip: string
  floor: string
}

export interface Label3dSource {
  id?: string
  name: string
  pt: Pt
  building: string
  level: number
  status: St
  active?: boolean
  warn?: boolean
  off?: number
}

export interface RoomLabelSource {
  text: string
  ring: Pt[] // cincin ruangan tanpa titik penutup
  building: string
  level: number
  active: boolean // lantai aktif
  lift?: number // ketinggian tambahan dari dasar lantai (m), mis. agar label tangga tidak tenggelam di anak tangga
}

export interface RulerLabel3d {
  pt: Pt
  z0: number
  off: number
  text: string
}

export interface Labels3dLayer extends CustomLayerInterface {
  update: (labels: Label3d[]) => void
  setExplode: (k: number) => void
  setCard: (card: Card3d | null) => void
  setRulerLabel: (r: RulerLabel3d | null) => void
  setSection?: (planes: readonly PlaneSpec[] | null, anchor?: Pt | null) => void
}

// Posisi label tepat di atas kubus perangkat; lantai basement (level < 0) dilewati sama seperti deviceCube
export function labelPos3d(pt: Pt, building: string, level: number): Pt3 | null {
  const cube = deviceCube(pt, building, level)
  return cube ? [pt[0], pt[1], cube.top + LABEL_Z_OFFSET] : null
}
// Komponen tinggi label: z = z0·f + off
export function labelZParts(building: string, level: number): { z0: number; off: number } | null {
  const cube = deviceCube([0, 0], building, level)
  return cube ? { z0: cube.z0, off: cube.offTop + LABEL_Z_OFFSET } : null
}

export function labelStyle3d(status: St, pal: MapPalette, warn = false): { color: string; halo: string } {
  return {
    color: status === 'down' ? pal.sig.down : warn ? pal.sig.warn : pal.surface.fg,
    halo: pal.room.halo,
  }
}

// Sembunyikan di zoom jauh dan pangkas label di luar viewport (margin 15% agar teks di tepi tidak mendadak hilang)
export function isLabelVisible(zoom: number, ndcX: number, ndcY: number, ndcZ: number): boolean {
  return zoom >= LABEL_MIN_ZOOM && ndcZ >= -1 && ndcZ <= 1 && Math.abs(ndcX) <= 1.15 && Math.abs(ndcY) <= 1.15
}

// Kotak label di layar (px), perangkat: teks 11px tebal ≈ 6.5px per karakter; ruangan: 10px ≈ 5.7px. Tinggi baris + jarak 4px
type Box = [number, number, number, number]
const LABEL_CHAR_W = 6.5
const ROOM_CHAR_W = 5.7
const LABEL_BOX_H = 18
const ROOM_BOX_H = 16
export function labelBox(x: number, y: number, w: number, h = LABEL_BOX_H): Box {
  return [x - w / 2 - 2, y - h / 2, x + w / 2 + 2, y + h / 2]
}
// Kartu hover: lebar maks 224px (max-w-56), tinggi ≈ 4 baris, bawahnya 12px di atas titik jangkar (bottom-3)
export const CARD_W = 224
export const CARD_H = 84
export function cardBox(x: number, y: number): Box {
  return [x - CARD_W / 2, y - 12 - CARD_H, x + CARD_W / 2, y - 12]
}
export function overlaps(a: Box, b: Box): boolean {
  return a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]
}

// Label ruangan: di titik tengah ruangan, di atas pelat lantainya. Basement (level < 0) dilewati seperti perangkat.
export function buildRoomLabels3d(rooms: readonly RoomLabelSource[], pal: MapPalette): Label3d[] {
  const out: Label3d[] = []
  for (const r of rooms) {
    if (r.level < 0 || !r.text || r.ring.length < 3) continue
    const c = insideNear(r.ring, center(r.ring), 0)
    const z0 = elevation(r.building, r.level) + (r.lift ?? 0)
    const text = r.text.length > ROOM_TEXT_MAX ? r.text.slice(0, ROOM_TEXT_MAX - 1) + '…' : r.text
    out.push({ text, pos: [c[0], c[1], z0 * explodeFactor(EXPLODE_DEFAULT) + ROOM_Z_OFFSET], z0, off: ROOM_Z_OFFSET, color: pal.surface.muted, halo: pal.room.halo, rank: r.active ? 3 : 4, room: true, dim: !r.active })
  }
  return out
}

// Urutan hasil = prioritas tabrakan: perangkat mati, degradasi, lantai aktif, lantai lain bermasalah/terjejak, ruangan lantai aktif
export function buildLabels3d(items: readonly Label3dSource[], pal: MapPalette, rooms: readonly RoomLabelSource[] = []): Label3d[] {
  const out: Label3d[] = []
  for (const item of items) {
    const zp = labelZParts(item.building, item.level)
    if (!zp) continue
    const { color, halo } = labelStyle3d(item.status, pal, item.warn)
    const off = item.off ?? zp.off
    const pos: Pt3 = [item.pt[0], item.pt[1], zp.z0 * explodeFactor(EXPLODE_DEFAULT) + off]
    const rank = item.status === 'down' ? 1 : item.warn ? 1.5 : item.active !== false ? 2 : 2.5
    const dim = item.status !== 'down' && !item.warn && item.active === false
    out.push({ ...(item.id ? { id: item.id } : {}), text: item.name, pos, z0: zp.z0, off, color, halo, rank, room: false, dim })
  }
  // lantai aktif dulu supaya pemangkasan ke ROOM_LABEL_MAX membuang lantai lain lebih dulu
  const rl = buildRoomLabels3d([...rooms].sort((a, b) => Number(b.active) - Number(a.active)), pal).slice(0, ROOM_LABEL_MAX)
  return [...out, ...rl].sort((a, b) => a.rank - b.rank) // sort stabil: urutan masuk dipertahankan dalam satu prioritas
}

const applyLabelStyle = (el: HTMLDivElement, l: Label3d) => {
  el.textContent = l.text
  el.style.fontFamily = 'var(--font-sans, -apple-system, BlinkMacSystemFont, "Inter Variable", system-ui, sans-serif)'
  el.style.fontSize = l.room ? '10px' : '11px'
  el.style.fontWeight = l.room ? '600' : '700'
  el.style.opacity = l.dim ? '0.55' : ''
  el.style.lineHeight = '1.2'
  el.style.whiteSpace = 'nowrap'
  el.style.userSelect = 'none'
  el.style.pointerEvents = 'none'
  el.style.color = l.color
  el.style.textShadow = `0 0 3px ${l.halo}, -1px -1px 0 ${l.halo}, 1px -1px 0 ${l.halo}, -1px 1px 0 ${l.halo}, 1px 1px 0 ${l.halo}`
}

const makeLabelEl = (l: Label3d): HTMLDivElement => {
  const el = document.createElement('div')
  applyLabelStyle(el, l)
  return el
}

const labelKeyOf = (l: Label3d) =>
  l.id ? `d:${l.id}` : `r:${l.room ? 1 : 0}:${l.text}:${l.pos[0].toFixed(6)},${l.pos[1].toFixed(6)}:${l.z0}`

const labelSigOf = (l: Label3d) => `${l.text}|${l.color}|${l.halo}|${l.room ? 1 : 0}|${l.dim ? 1 : 0}`

const STATUS_ID: Record<Card3d['status'], string> = { up: STATUS_LABEL.up, warn: STATUS_LABEL.warning, down: STATUS_LABEL.down, none: STATUS_LABEL.unknown }
// DOM polos tanpa React: kelas Tailwind sebagai string (dipindai dari src/); bentuk kartu = permukaan padat chrome peta
const CARD_BOX = 'absolute bottom-3 left-1/2 w-max max-w-56 -translate-x-1/2 rounded-card border border-line bg-surface px-3 py-2 font-sans text-caption text-fg shadow-popover'
const CARD_STATUS: Record<Card3d['status'], string> = { up: 'text-status-ok', warn: 'text-status-warn', down: 'text-status-danger', none: 'text-fg-muted' }
const RULER_BOX = '-translate-1/2 rounded-pill border border-line bg-surface px-2 py-1 tabular-nums text-caption whitespace-nowrap text-fg shadow-popover'
// Gaya kartu = permukaan padat chrome peta (FLOAT di mapFloat.ts); semua teks lewat textContent
const makeCardEl = (c: Card3d): HTMLDivElement => {
  const root = document.createElement('div')
  const box = document.createElement('div')
  box.className = CARD_BOX
  const add = (className: string, text: string) => { const d = document.createElement('div'); d.className = className; d.textContent = text; box.appendChild(d) }
  add('truncate font-emphasis', c.name)
  add(`text-caption font-emphasis ${CARD_STATUS[c.status]}`, STATUS_ID[c.status])
  add('text-caption text-fg-muted', `${c.type}, ${c.floor}`)
  add('text-caption tabular-nums text-fg-muted', c.ip || 'Tanpa IP')
  root.appendChild(box)
  return root
}

const makeRulerEl = (r: RulerLabel3d): HTMLDivElement => {
  const box = document.createElement('div')
  box.className = RULER_BOX
  box.textContent = r.text
  return box
}

export function createLabels3dLayer(id = LABELS_3D_LAYER_ID): Labels3dLayer {
  const camera = new THREE.Camera()
  const scene = new THREE.Scene()
  const group = new THREE.Group()
  scene.add(group)
  const origin = new THREE.Matrix4()
  const tmpVec = new THREE.Vector3()
  let renderer: CSS2DRenderer | null = null
  let map: MaplibreMap | null = null
  let pending: Label3d[] = []
  let originXY: [number, number] = [0, 0]
  let cardSrc: Card3d | null = null
  let rulerSrc: RulerLabel3d | null = null
  let lastW = 0
  let lastH = 0
  let ro: ResizeObserver | null = null
  let k = EXPLODE_DEFAULT
  let zScale = 0
  let card: { obj: CSS2DObject; z0: number; off: number } | null = null
  let ruler: { obj: CSS2DObject; z0: number; off: number } | null = null
  let sectionPlanes: readonly PlaneSpec[] = []
  let secAnchor: [number, number] | null = null
  let secScale = 0
  const labelMap = new Map<string, { obj: CSS2DObject; el: HTMLDivElement; sig: string }>()
  let orderedLabelObjs: CSS2DObject[] = []
  const placed: Box[] = []
  const zOf = (z0: number, off: number) => (z0 * explodeFactor(k) + off) * zScale
  const insideSection = (obj: CSS2DObject) => {
    if (!sectionPlanes.length) return true
    const ax = secAnchor ? secAnchor[0] : originXY[0]
    const ay = secAnchor ? secAnchor[1] : originXY[1]
    const sc = secAnchor ? secScale : zScale
    if (!sc) return true
    const lx = (originXY[0] + obj.position.x - ax) / sc
    const ly = (ay - (originXY[1] + obj.position.y)) / sc
    const lz = (obj.userData.z0 as number) * explodeFactor(k) + (obj.userData.off as number)
    for (const p of sectionPlanes) if (p.nx * lx + p.ny * ly + p.nz * lz + p.c < -1e-4) return false
    return true
  }

  const syncSize = () => {
    if (!renderer || !map) return
    const canvas = map.getCanvas()
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    if (w > 0 && h > 0 && (w !== lastW || h !== lastH)) {
      lastW = w
      lastH = h
      renderer.setSize(w, h)
    }
  }

  const clearLabels = () => {
    for (const entry of labelMap.values()) { group.remove(entry.obj); entry.el.remove() }
    labelMap.clear()
    orderedLabelObjs = []
    group.clear()
    card = null
    ruler = null
    renderer?.domElement.replaceChildren()
  }

  const reconcile = (labels: Label3d[]) => {
    if (!labels.length) {
      for (const entry of labelMap.values()) { group.remove(entry.obj); entry.el.remove() }
      labelMap.clear()
      orderedLabelObjs = []
      return
    }
    // Koordinat relatif ke titik asal lokal supaya posisi float32 tidak bergetar di zoom dekat
    if (!zScale) {
      const first = labels[0].pos
      const o = MercatorCoordinate.fromLngLat([first[0], first[1]], 0)
      origin.makeTranslation(o.x, o.y, 0)
      originXY = [o.x, o.y]
      zScale = o.meterInMercatorCoordinateUnits()
    }
    const seen = new Map<string, number>()
    const keep = new Set<string>()
    const nextOrder: CSS2DObject[] = []
    for (const l of labels) {
      const base = labelKeyOf(l)
      const n = seen.get(base) ?? 0
      seen.set(base, n + 1)
      const key = n ? `${base}#${n}` : base
      keep.add(key)
      const sig = labelSigOf(l)
      const mc = MercatorCoordinate.fromLngLat([l.pos[0], l.pos[1]], 0)
      const w = l.text.length * (l.room ? ROOM_CHAR_W : LABEL_CHAR_W)
      const h = l.room ? ROOM_BOX_H : LABEL_BOX_H
      const existing = labelMap.get(key)
      if (existing) {
        if (existing.sig !== sig) {
          applyLabelStyle(existing.el, l)
          existing.sig = sig
        }
        existing.obj.position.set(mc.x - originXY[0], mc.y - originXY[1], zOf(l.z0, l.off))
        existing.obj.userData = { id: l.id, z0: l.z0, off: l.off, w, h }
        nextOrder.push(existing.obj)
      } else {
        const el = makeLabelEl(l)
        const obj = new CSS2DObject(el)
        obj.position.set(mc.x - originXY[0], mc.y - originXY[1], zOf(l.z0, l.off))
        obj.userData = { id: l.id, z0: l.z0, off: l.off, w, h }
        group.add(obj)
        labelMap.set(key, { obj, el, sig })
        nextOrder.push(obj)
      }
    }
    for (const [key, entry] of labelMap) {
      if (!keep.has(key)) {
        group.remove(entry.obj)
        entry.el.remove()
        labelMap.delete(key)
      }
    }
    orderedLabelObjs = nextOrder
  }

  return {
    id,
    type: 'custom',
    renderingMode: '3d',
    onAdd(m) {
      map = m
      renderer = new CSS2DRenderer()
      const el = renderer.domElement
      el.setAttribute('aria-hidden', 'true')
      el.style.position = 'absolute'
      el.style.inset = '0'
      el.style.pointerEvents = 'none'
      el.style.overflow = 'hidden'
      el.style.isolation = 'isolate' // CSS2DRenderer memberi z-index per label (1..N); tanpa stacking context sendiri label menembus panel di atas peta
      // Disisipkan tepat sesudah kanvas agar berada di atas kubus 3D tapi di bawah popup & tombol peta
      const container = m.getContainer()
      const canvasContainer = m.getCanvasContainer()
      if (canvasContainer.parentElement === container) container.insertBefore(el, canvasContainer.nextSibling)
      else container.appendChild(el)
      syncSize()
      m.on('resize', syncSize)
      if (typeof ResizeObserver !== 'undefined') {
        ro = new ResizeObserver(() => {
          const c = m.getCanvas()
          if (c.clientWidth !== lastW || c.clientHeight !== lastH) m.triggerRepaint()
        })
        ro.observe(m.getCanvas())
      }
      reconcile(pending)
      if (cardSrc) this.setCard(cardSrc)
      if (rulerSrc) this.setRulerLabel(rulerSrc)
    },
    render(_gl, args) {
      if (!renderer || !map) return
      syncSize()
      const zoom = map.getZoom()
      if (!group.children.length) {
        renderer.domElement.style.display = 'none'
        return
      }
      renderer.domElement.style.display = ''
      camera.projectionMatrix.fromArray(args.defaultProjectionData.mainMatrix).multiply(origin)
      placed.length = 0
      // Prioritas 0: kartu hover & label ukur menempati kotaknya lebih dulu, label lain yang menabraknya disembunyikan
      if (card) {
        tmpVec.copy(card.obj.position).applyMatrix4(camera.projectionMatrix)
        card.obj.visible = isLabelVisible(LABEL_MIN_ZOOM, tmpVec.x, tmpVec.y, tmpVec.z) && insideSection(card.obj)
        if (card.obj.visible) placed.push(cardBox((tmpVec.x * 0.5 + 0.5) * lastW, (0.5 - tmpVec.y * 0.5) * lastH))
      }
      if (ruler && rulerSrc) {
        tmpVec.copy(ruler.obj.position).applyMatrix4(camera.projectionMatrix)
        ruler.obj.visible = isLabelVisible(LABEL_MIN_ZOOM, tmpVec.x, tmpVec.y, tmpVec.z) && insideSection(ruler.obj)
        if (ruler.obj.visible) placed.push(labelBox((tmpVec.x * 0.5 + 0.5) * lastW, (0.5 - tmpVec.y * 0.5) * lastH, rulerSrc.text.length * LABEL_CHAR_W + 16, LABEL_BOX_H + 8))
      }
      // orderedLabelObjs berurutan prioritas (lihat buildLabels3d); yang menabrak label sebelumnya atau di luar potongan disembunyikan
      for (const child of orderedLabelObjs) {
        if (cardSrc?.id && child.userData.id === cardSrc.id) { child.visible = false; continue }
        tmpVec.copy(child.position).applyMatrix4(camera.projectionMatrix)
        child.visible = isLabelVisible(zoom, tmpVec.x, tmpVec.y, tmpVec.z) && insideSection(child)
        if (!child.visible) continue
        const b = labelBox((tmpVec.x * 0.5 + 0.5) * lastW, (0.5 - tmpVec.y * 0.5) * lastH, child.userData.w as number, child.userData.h as number)
        child.visible = !placed.some((p) => overlaps(p, b))
        if (child.visible) placed.push(b)
      }
      renderer.render(scene, camera)
      // CSS2DRenderer menulis ulang z-index tiap frame menurut kedalaman NDC; tegaskan kembali agar kartu & ukur tetap di atas
      if (card) card.obj.element.style.zIndex = '5'
      if (ruler) ruler.obj.element.style.zIndex = '6'
    },
    onRemove() {
      clearLabels()
      ro?.disconnect()
      ro = null
      if (map) map.off('resize', syncSize)
      renderer?.domElement.remove()
      renderer = null
      map = null
      zScale = 0
      lastW = 0
      lastH = 0
    },
    setExplode(nk) {
      k = nk
      for (const c of group.children) c.position.z = zOf(c.userData.z0 as number, c.userData.off as number)
      map?.triggerRepaint()
    },
    setCard(c) {
      cardSrc = c
      if (card) { group.remove(card.obj); card.obj.element.remove(); card = null }
      if (c && renderer) {
        const mc = MercatorCoordinate.fromLngLat([c.pt[0], c.pt[1]], 0)
        if (!zScale) { // belum ada label (label dimatikan): titik asal = titik kartu
          origin.makeTranslation(mc.x, mc.y, 0)
          originXY = [mc.x, mc.y]
          zScale = mc.meterInMercatorCoordinateUnits()
        }
        const obj = new CSS2DObject(makeCardEl(c))
        obj.position.set(mc.x - originXY[0], mc.y - originXY[1], zOf(c.z0, c.off))
        obj.userData = { z0: c.z0, off: c.off }
        obj.element.style.zIndex = '5'
        group.add(obj)
        card = { obj, z0: c.z0, off: c.off }
      }
      map?.triggerRepaint()
    },
    setRulerLabel(r) {
      rulerSrc = r
      if (ruler) { group.remove(ruler.obj); ruler.obj.element.remove(); ruler = null }
      if (r && renderer) {
        const mc = MercatorCoordinate.fromLngLat([r.pt[0], r.pt[1]], 0)
        if (!zScale) {
          origin.makeTranslation(mc.x, mc.y, 0)
          originXY = [mc.x, mc.y]
          zScale = mc.meterInMercatorCoordinateUnits()
        }
        const obj = new CSS2DObject(makeRulerEl(r))
        obj.position.set(mc.x - originXY[0], mc.y - originXY[1], zOf(r.z0, r.off))
        obj.userData = { z0: r.z0, off: r.off }
        obj.element.style.zIndex = '6'
        group.add(obj)
        ruler = { obj, z0: r.z0, off: r.off }
      }
      map?.triggerRepaint()
    },
    setSection(planes, anchor = null) {
      sectionPlanes = planes ? [...planes] : []
      if (anchor) {
        const mc = MercatorCoordinate.fromLngLat(anchor, 0)
        secAnchor = [mc.x, mc.y]
        secScale = mc.meterInMercatorCoordinateUnits()
      } else {
        secAnchor = null
        secScale = 0
      }
      map?.triggerRepaint()
    },
    update(labels) {
      pending = labels
      if (renderer) {
        reconcile(labels)
        if (!labels.length && !cardSrc && !rulerSrc) renderer.domElement.style.display = 'none'
      }
      map?.triggerRepaint()
    },
  }
}
