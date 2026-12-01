import { MercatorCoordinate, type CustomLayerInterface, type Map as MaplibreMap } from 'maplibre-gl'
import * as THREE from 'three'
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js'
import type { Pt } from '../geo'
import { deviceCube } from '../links'
import type { St } from '../live'
import type { MapPalette } from '../mapPalette'

export const LABELS_3D_LAYER_ID = 'labels-3d'
export const LABEL_MIN_ZOOM = 18.5
export const LABEL_Z_OFFSET = 0.4 // m di atas puncak kubus perangkat

export type Pt3 = [number, number, number]

export interface Label3d {
  text: string
  pos: Pt3
  color: string
  halo: string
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
}

// Posisi label tepat di atas kubus perangkat; lantai basement (level < 0) dilewati sama seperti deviceCube
export function labelPos3d(pt: Pt, building: string, level: number): Pt3 | null {
  const cube = deviceCube(pt, building, level)
  return cube ? [pt[0], pt[1], cube.top + LABEL_Z_OFFSET] : null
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

export function buildLabels3d(items: readonly Label3dSource[], pal: MapPalette): Label3d[] {
  const out: Label3d[] = []
  for (const item of items) {
    const pos = labelPos3d(item.pt, item.building, item.level)
    if (!pos) continue
    const { color, halo } = labelStyle3d(item.status, pal)
    out.push({ text: item.name, pos, color, halo })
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
  let lastW = 0
  let lastH = 0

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
    renderer?.domElement.replaceChildren()
  }

  const rebuild = (labels: Label3d[]) => {
    clearLabels()
    if (!labels.length) return
    // Koordinat relatif ke titik asal lokal supaya posisi float32 tidak bergetar di zoom dekat
    const first = labels[0].pos
    const o = MercatorCoordinate.fromLngLat([first[0], first[1]], 0)
    origin.makeTranslation(o.x, o.y, 0)
    for (const l of labels) {
      const mc = MercatorCoordinate.fromLngLat([l.pos[0], l.pos[1]], l.pos[2])
      const obj = new CSS2DObject(makeLabelEl(l))
      obj.position.set(mc.x - o.x, mc.y - o.y, mc.z)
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
      if (!group.children.length || zoom < LABEL_MIN_ZOOM) {
        renderer.domElement.style.display = 'none'
        return
      }
      renderer.domElement.style.display = ''
      camera.projectionMatrix.fromArray(args.defaultProjectionData.mainMatrix).multiply(origin)
      for (const child of group.children) {
        tmpVec.copy(child.position).applyMatrix4(camera.projectionMatrix)
        child.visible = isLabelVisible(zoom, tmpVec.x, tmpVec.y, tmpVec.z)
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
    update(labels) {
      pending = labels
      if (renderer) {
        rebuild(labels)
        if (!labels.length) renderer.domElement.style.display = 'none'
      }
      map?.triggerRepaint()
    },
  }
}
