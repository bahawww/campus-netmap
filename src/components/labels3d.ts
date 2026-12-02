import { MercatorCoordinate, type CustomLayerInterface, type Map as MaplibreMap } from 'maplibre-gl'
import * as THREE from 'three'
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js'
import type { Pt } from '../geo'
import { EXPLODE_DEFAULT, deviceCube, explodeFactor } from '../links'
import type { St } from '../live'
import type { MapPalette } from '../mapPalette'

export const LABELS_3D_LAYER_ID = 'labels-3d'
export const LABEL_MIN_ZOOM = 18.5
export const LABEL_Z_OFFSET = 0.4 // m di atas puncak kubus perangkat

export type Pt3 = [number, number, number]

export interface Label3d {
  text: string
  pos: Pt3
  z0: number // tinggi lantai asli (m); z = z0·f + off, f = explodeFactor(k)
  off: number
  color: string
  halo: string
}

// Kartu hover perangkat di 3D: menempel di puncak penanda, ikut kamera dan slider terurai
export interface Card3d {
  pt: Pt
  z0: number
  off: number
  name: string
  type: string
  status: 'up' | 'down' | 'none'
  ip: string
  floor: string
}

export interface Label3dSource {
  name: string
  pt: Pt
  building: string
  level: number
  status: St
}

export interface Labels3dLayer extends CustomLayerInterface {
  update: (labels: Label3d[]) => void
  setExplode: (k: number) => void
  setCard: (card: Card3d | null) => void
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

export function labelStyle3d(status: St, pal: MapPalette): { color: string; halo: string } {
  return {
    color: status === 'down' ? pal.sig.down : pal.surface.fg,
    halo: pal.room.halo,
  }
}

// Sembunyikan di zoom jauh dan pangkas label di luar viewport (margin 15% agar teks di tepi tidak mendadak hilang)
export function isLabelVisible(zoom: number, ndcX: number, ndcY: number, ndcZ: number): boolean {
  return zoom >= LABEL_MIN_ZOOM && ndcZ >= -1 && ndcZ <= 1 && Math.abs(ndcX) <= 1.15 && Math.abs(ndcY) <= 1.15
}

// Kotak label di layar (px), teks 11px tebal ≈ 6.5px per karakter, tinggi baris + jarak 4px
type Box = [number, number, number, number]
const LABEL_CHAR_W = 6.5
const LABEL_BOX_H = 18
export function labelBox(x: number, y: number, w: number): Box {
  return [x - w / 2 - 2, y - LABEL_BOX_H / 2, x + w / 2 + 2, y + LABEL_BOX_H / 2]
}
export function overlaps(a: Box, b: Box): boolean {
  return a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]
}

export function buildLabels3d(items: readonly Label3dSource[], pal: MapPalette): Label3d[] {
  const out: Label3d[] = []
  // perangkat mati dulu: menang saat label bertabrakan
  for (const item of [...items].sort((a, b) => Number(b.status === 'down') - Number(a.status === 'down'))) {
    const pos = labelPos3d(item.pt, item.building, item.level)
    if (!pos) continue
    const { color, halo } = labelStyle3d(item.status, pal)
    const zp = labelZParts(item.building, item.level)!
    out.push({ text: item.name, pos, z0: zp.z0, off: zp.off, color, halo })
  }
  return out
}

const makeLabelEl = (l: Label3d): HTMLDivElement => {
  const el = document.createElement('div')
  el.textContent = l.text
  el.style.fontFamily = 'var(--font-sans, "Plus Jakarta Sans Variable", ui-sans-serif, system-ui, sans-serif)'
  el.style.fontSize = '11px'
  el.style.fontWeight = '700'
  el.style.lineHeight = '1.2'
  el.style.whiteSpace = 'nowrap'
  el.style.userSelect = 'none'
  el.style.pointerEvents = 'none'
  el.style.color = l.color
  el.style.textShadow = `0 0 3px ${l.halo}, -1px -1px 0 ${l.halo}, 1px -1px 0 ${l.halo}, -1px 1px 0 ${l.halo}, 1px 1px 0 ${l.halo}`
  return el
}

const STATUS_ID: Record<Card3d['status'], string> = { up: 'Normal', down: 'Mati', none: 'Tak diketahui' }
const STATUS_CLS: Record<Card3d['status'], string> = { up: 'text-(--color-success)', down: 'text-(--color-error)', none: 'text-(--color-muted)' }
// Gaya kartu = popup peta (map-float); semua teks lewat textContent
const makeCardEl = (c: Card3d): HTMLDivElement => {
  const root = document.createElement('div')
  const box = document.createElement('div')
  box.className = 'map-float absolute bottom-3 left-1/2 w-max max-w-56 -translate-x-1/2 px-3 py-2 font-sans text-caption text-(--color-fg)'
  const add = (cls: string, text: string) => { const d = document.createElement('div'); d.className = cls; d.textContent = text; box.appendChild(d) }
  add('truncate font-title', c.name)
  add(`text-micro font-title ${STATUS_CLS[c.status]}`, STATUS_ID[c.status])
  add('text-micro text-(--color-muted)', `${c.type}, ${c.floor}`)
  add('font-mono text-micro text-(--color-muted)', c.ip || 'Tanpa IP')
  root.appendChild(box)
  return root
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
  let lastW = 0
  let lastH = 0
  let k = EXPLODE_DEFAULT
  let zScale = 0
  let card: { obj: CSS2DObject; z0: number; off: number } | null = null
  const placed: Box[] = []
  const zOf = (z0: number, off: number) => (z0 * explodeFactor(k) + off) * zScale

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
    group.clear()
    card = null
    renderer?.domElement.replaceChildren()
  }

  const rebuild = (labels: Label3d[]) => {
    clearLabels()
    if (!labels.length) return
    // Koordinat relatif ke titik asal lokal supaya posisi float32 tidak bergetar di zoom dekat
    const first = labels[0].pos
    const o = MercatorCoordinate.fromLngLat([first[0], first[1]], 0)
    origin.makeTranslation(o.x, o.y, 0)
    originXY = [o.x, o.y]
    zScale = o.meterInMercatorCoordinateUnits()
    for (const l of labels) {
      const mc = MercatorCoordinate.fromLngLat([l.pos[0], l.pos[1]], 0)
      const obj = new CSS2DObject(makeLabelEl(l))
      obj.position.set(mc.x - o.x, mc.y - o.y, zOf(l.z0, l.off))
      obj.userData = { z0: l.z0, off: l.off, w: l.text.length * LABEL_CHAR_W }
      group.add(obj)
    }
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
      rebuild(pending)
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
      for (const child of group.children) {
        tmpVec.copy(child.position).applyMatrix4(camera.projectionMatrix)
        // kartu hover tidak ikut batas zoom; label biasa ya
        const isCard = child === card?.obj
        child.visible = isLabelVisible(isCard ? LABEL_MIN_ZOOM : zoom, tmpVec.x, tmpVec.y, tmpVec.z)
        if (!child.visible || isCard) continue
        // Label yang menabrak label sebelumnya disembunyikan (urutan = prioritas, perangkat mati dulu)
        const b = labelBox((tmpVec.x * 0.5 + 0.5) * lastW, (0.5 - tmpVec.y * 0.5) * lastH, (child.userData.w as number))
        child.visible = !placed.some((p) => overlaps(p, b))
        if (child.visible) placed.push(b)
      }
      renderer.render(scene, camera)
    },
    onRemove() {
      clearLabels()
      if (map) map.off('resize', syncSize)
      renderer?.domElement.remove()
      renderer = null
      map = null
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
    update(labels) {
      pending = labels
      if (renderer) {
        zScale = 0
        rebuild(labels)
        if (cardSrc) this.setCard(cardSrc)
        if (!labels.length) renderer.domElement.style.display = 'none'
      }
      map?.triggerRepaint()
    },
  }
}
