import { MercatorCoordinate, type CustomLayerInterface, type Map as MaplibreMap } from 'maplibre-gl'
import * as THREE from 'three'
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js'
import { center, insideNear, type Pt } from '../geo'
import type { MapPalette } from '../mapPalette'
import { buildingChipLabel, toneWords, type StatusCount, type TwinTone } from '../twinLevel'
import type { MassBuilding } from './massing3d'

// Chip gedung di level Kampus Digital twin: chip di atas atap tiap gedung, batang tipis turun ke pusat atap.
// Isi chip: titik status, kode gedung, kata status berwarna nada ("SB  1 mati", "LTT  1 peringatan", "GKS  5").
// Chip = tombol: klik pilih gedung, klik ganda atau Enter masuk gedung. Warna lewat kelas cl3-* di app/globals.css (tanpa literal warna).
export const CAMPUS_LABELS_LAYER_ID = 'campus-labels-3d'
export const CAMPUS_LABEL_MIN_ZOOM = 14
export const CHIP_Z_OFFSET = 1.5 // m di atas atap: melewati tutup atap massing (CAP_H 0.9 + CAP_UP 0.3)
export const CHIP_H = 24 // px: tinggi chip (caption 16 + padding 4 atas/bawah)
export const STEM_PX = 20 // px: panjang batang bawaan dari bawah chip ke pusat atap
export const STEM_STEP = CHIP_H + 4 // px: tambahan batang per langkah geser saat chip bertabrakan
export const STEM_TRIES = 3 // batang STEM_PX, +1 langkah, +2 langkah; sesudah itu chip disembunyikan

export interface CampusLabelSource { id: string; code: string; pt: [number, number] /* lng,lat pusat atap */; topM: number /* tinggi atap (m) di atas tanah */; count: StatusCount }

export interface CampusLabelsLayer extends CustomLayerInterface {
  setItems(items: readonly CampusLabelSource[], pal: MapPalette): void
  setSelected(id: string | null): void
  setVisible(on: boolean): void // disembunyikan di level Gedung
  setHandlers(h: { onSelect: (id: string) => void; onEnter: (id: string) => void }): void
}

/** Prioritas tabrakan (kecil menang): mati, peringatan, terputus, normal, kosong. Chip terpilih selalu menang. */
export const TONE_RANK: Record<TwinTone, number> = { down: 0, warn: 1, offline: 2, ok: 3, empty: 4 }

export interface ChipView { code: string; words: string; tone: TwinTone; selected: boolean; className: string; ariaLabel: string; rank: number }

/** Kelas chip: dasar + nada + terpilih. */
export function chipClasses(tone: TwinTone, selected: boolean): string {
  return `cl3-chip cl3-tone-${tone}${selected ? ' cl3-selected' : ''}`
}

/** Isi chip dari sumber: kode, kata status, nada, kelas, label aksesibel, prioritas tabrakan. */
export function chipView(src: Pick<CampusLabelSource, 'code' | 'count'>, selected = false): ChipView {
  const { text, tone } = toneWords(src.count)
  return {
    code: src.code,
    words: text,
    tone,
    selected,
    className: chipClasses(tone, selected),
    ariaLabel: buildingChipLabel(src.code, src.count),
    rank: selected ? -1 : TONE_RANK[tone],
  }
}

/** Tinggi jangkar chip (m): puncak atap + jarak supaya tidak menembus tutup atap. */
export function chipZ(topM: number): number {
  return Math.max(0, Number.isFinite(topM) ? topM : 0) + CHIP_Z_OFFSET
}

/** Lebar chip (px), perkiraan: padding 8+8, titik 8, jarak 6, kode 500 ≈ 7 px/karakter, kata ≈ 6.2 px/karakter. */
export function chipWidth(code: string, words: string): number {
  return Math.round(16 + 8 + 6 + code.length * 7 + (words ? 6 + words.length * 6.2 : 0))
}

type Box = [number, number, number, number]
/** Kotak chip di layar: (x, y) = proyeksi pusat atap; chip berada stem px di atasnya. */
export function chipBox(x: number, y: number, w: number, stem: number): Box {
  return [x - w / 2, y - stem - CHIP_H, x + w / 2, y - stem]
}
const overlaps = (a: Box, b: Box) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]

export interface ChipPlaceInput { id: string; x: number; y: number; w: number; rank: number }

/**
 * Tabrakan sederhana: urut prioritas (status terburuk dulu, urutan masuk dipertahankan bila seri).
 * Chip yang menabrak chip sebelumnya dicoba dengan batang lebih panjang (digeser ke atas); bila tetap menabrak, disembunyikan (null).
 */
export function placeChips(items: readonly ChipPlaceInput[]): Map<string, number | null> {
  const out = new Map<string, number | null>()
  const placed: Box[] = []
  const order = items.map((it, i) => ({ it, i })).sort((a, b) => a.it.rank - b.it.rank || a.i - b.i)
  for (const { it } of order) {
    let stem: number | null = null
    for (let t = 0; t < STEM_TRIES; t++) {
      const s = STEM_PX + t * STEM_STEP
      const b = chipBox(it.x, it.y, it.w, s)
      if (!placed.some((p) => overlaps(p, b))) { stem = s; placed.push(b); break }
    }
    out.set(it.id, stem)
  }
  return out
}

/** Pusat atap untuk chip dari massing gedung: titik di dalam denah dekat pusatnya; tinggi = tinggi massing. */
export function campusLabelFromMass(b: MassBuilding, code: string, count: StatusCount): CampusLabelSource | null {
  const ring = b.mass.geometry.coordinates[0] as Pt[] | undefined
  if (!ring || ring.length < 3) return null
  const open = ring.length > 3 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1] ? ring.slice(0, -1) : ring
  const c = insideNear(open, center(open), 0)
  return { id: b.id, code, pt: [c[0], c[1]], topM: b.mass.properties.fh, count }
}

export interface ChipHandlers { onSelect: (id: string) => void; onEnter: (id: string) => void }

const chipSig = (v: ChipView) => `${v.code}|${v.words}|${v.tone}|${v.selected ? 1 : 0}`

/** Isi ulang tombol chip (titik, kode, kata) dan atributnya. Semua teks lewat textContent. */
function fillChip(btn: HTMLButtonElement, v: ChipView) {
  btn.className = v.className
  btn.setAttribute('aria-label', v.ariaLabel)
  btn.setAttribute('aria-pressed', v.selected ? 'true' : 'false')
  btn.dataset.tone = v.tone
  const dot = document.createElement('span')
  dot.className = 'cl3-dot'
  dot.setAttribute('aria-hidden', 'true')
  const code = document.createElement('span')
  code.className = 'cl3-code'
  code.textContent = v.code
  const kids: HTMLElement[] = [dot, code]
  if (v.words) {
    const words = document.createElement('span')
    words.className = 'cl3-words'
    words.textContent = v.words
    kids.push(words)
  }
  btn.replaceChildren(...kids)
}

/**
 * Elemen chip: akar 0x0 di titik jangkar (CSS2DRenderer memusatkannya), batang ke bawah, tombol di atas batang.
 * Klik: onSelect. Klik ganda / Enter: onEnter. Spasi memicu klik bawaan tombol (onSelect). Event tidak diteruskan ke peta.
 */
export function makeChipEl(id: string, v: ChipView, handlers: () => ChipHandlers | null): { root: HTMLDivElement; btn: HTMLButtonElement } {
  const root = document.createElement('div')
  root.className = 'cl3-anchor'
  root.dataset.id = id
  const stem = document.createElement('span')
  stem.className = 'cl3-stem'
  stem.setAttribute('aria-hidden', 'true')
  const btn = document.createElement('button')
  btn.type = 'button'
  fillChip(btn, v)
  const stop = (e: Event) => e.stopPropagation()
  for (const t of ['pointerdown', 'mousedown', 'touchstart', 'wheel'] as const) btn.addEventListener(t, stop, { passive: true })
  btn.addEventListener('click', (e) => { e.stopPropagation(); handlers()?.onSelect(id) })
  btn.addEventListener('dblclick', (e) => { e.preventDefault(); e.stopPropagation(); handlers()?.onEnter(id) })
  btn.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return
    e.preventDefault() // Enter tidak memicu klik bawaan (onSelect) sekaligus
    e.stopPropagation()
    handlers()?.onEnter(id)
  })
  root.append(stem, btn)
  return { root, btn }
}

export function createCampusLabelsLayer(id = CAMPUS_LABELS_LAYER_ID): CampusLabelsLayer {
  const camera = new THREE.Camera()
  const scene = new THREE.Scene()
  const group = new THREE.Group()
  scene.add(group)
  const origin = new THREE.Matrix4()
  const tmpVec = new THREE.Vector3()
  let renderer: CSS2DRenderer | null = null
  let map: MaplibreMap | null = null
  let items: readonly CampusLabelSource[] = []
  let pal: MapPalette | null = null
  let selected: string | null = null
  let visible = true
  let handlers: ChipHandlers | null = null
  let originXY: [number, number] = [0, 0]
  let zScale = 0
  let lastW = 0
  let lastH = 0
  let ro: ResizeObserver | null = null
  const chips = new Map<string, { obj: CSS2DObject; root: HTMLDivElement; btn: HTMLButtonElement; sig: string; w: number; rank: number; stem: number }>()
  let order: string[] = []
  const getHandlers = () => handlers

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
  const applyPalette = () => {
    if (renderer && pal) renderer.domElement.style.setProperty('--cl3-select', pal.sig.select)
  }
  const clearAll = () => {
    for (const c of chips.values()) { group.remove(c.obj); c.root.remove() }
    chips.clear()
    order = []
  }

  const reconcile = () => {
    if (!renderer) return
    if (!items.length) { clearAll(); return }
    // Koordinat relatif ke titik asal lokal (chip pertama) supaya float32 tidak bergetar di zoom dekat
    const o = MercatorCoordinate.fromLngLat(items[0].pt, 0)
    origin.makeTranslation(o.x, o.y, 0)
    originXY = [o.x, o.y]
    zScale = o.meterInMercatorCoordinateUnits()
    const keep = new Set<string>()
    const next: string[] = []
    for (const it of items) {
      if (keep.has(it.id)) continue
      keep.add(it.id)
      next.push(it.id)
      const v = chipView(it, it.id === selected)
      const sig = chipSig(v)
      const mc = MercatorCoordinate.fromLngLat(it.pt, 0)
      const w = chipWidth(v.code, v.words)
      let c = chips.get(it.id)
      if (!c) {
        const { root, btn } = makeChipEl(it.id, v, getHandlers)
        const obj = new CSS2DObject(root)
        group.add(obj)
        c = { obj, root, btn, sig, w, rank: v.rank, stem: STEM_PX }
        chips.set(it.id, c)
      } else if (c.sig !== sig) {
        fillChip(c.btn, v)
        c.sig = sig
      }
      c.w = w
      c.rank = v.rank
      c.obj.position.set(mc.x - originXY[0], mc.y - originXY[1], chipZ(it.topM) * zScale)
    }
    for (const [cid, c] of chips) if (!keep.has(cid)) { group.remove(c.obj); c.root.remove(); chips.delete(cid) }
    order = next
  }

  return {
    id,
    type: 'custom',
    renderingMode: '3d',
    onAdd(m) {
      map = m
      renderer = new CSS2DRenderer()
      const el = renderer.domElement
      el.classList.add('cl3-layer')
      el.setAttribute('role', 'group')
      el.setAttribute('aria-label', 'Gedung kampus')
      el.style.position = 'absolute'
      el.style.inset = '0'
      el.style.pointerEvents = 'none' // hanya tombol chip yang menerima pointer (lihat .cl3-chip)
      el.style.overflow = 'hidden'
      el.style.isolation = 'isolate'
      // Sesudah kanvas: di atas gedung 3D, di bawah popup dan tombol peta
      const container = m.getContainer()
      const canvasContainer = m.getCanvasContainer()
      if (canvasContainer.parentElement === container) container.insertBefore(el, canvasContainer.nextSibling)
      else container.appendChild(el)
      applyPalette()
      syncSize()
      m.on('resize', syncSize)
      if (typeof ResizeObserver !== 'undefined') {
        ro = new ResizeObserver(() => {
          const c = m.getCanvas()
          if (c.clientWidth !== lastW || c.clientHeight !== lastH) m.triggerRepaint()
        })
        ro.observe(m.getCanvas())
      }
      reconcile()
    },
    render(_gl, args) {
      if (!renderer || !map) return
      syncSize()
      const zoom = map.getZoom()
      if (!visible || !chips.size || zoom < CAMPUS_LABEL_MIN_ZOOM) {
        renderer.domElement.style.display = 'none'
        return
      }
      renderer.domElement.style.display = ''
      camera.projectionMatrix.fromArray(args.defaultProjectionData.mainMatrix).multiply(origin)
      const inputs: ChipPlaceInput[] = []
      for (const cid of order) {
        const c = chips.get(cid)
        if (!c) continue
        tmpVec.copy(c.obj.position).applyMatrix4(camera.projectionMatrix)
        const inView = tmpVec.z >= -1 && tmpVec.z <= 1 && Math.abs(tmpVec.x) <= 1.15 && Math.abs(tmpVec.y) <= 1.15
        c.obj.visible = inView
        if (inView) inputs.push({ id: cid, x: (tmpVec.x * 0.5 + 0.5) * lastW, y: (0.5 - tmpVec.y * 0.5) * lastH, w: c.w, rank: c.rank })
      }
      const stems = placeChips(inputs)
      for (const [cid, stem] of stems) {
        const c = chips.get(cid)
        if (!c) continue
        c.obj.visible = stem != null
        if (stem != null && stem !== c.stem) { c.stem = stem; c.root.style.setProperty('--cl3-stem', `${stem}px`) }
      }
      renderer.render(scene, camera)
      // CSS2DRenderer menulis z-index menurut kedalaman; chip terpilih tetap paling atas
      if (selected) { const c = chips.get(selected); if (c) c.root.style.zIndex = String(chips.size + 1) }
    },
    onRemove() {
      clearAll()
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
    setItems(next, p) {
      items = next
      pal = p
      applyPalette()
      reconcile()
      map?.triggerRepaint()
    },
    setSelected(sel) {
      if (sel === selected) return
      selected = sel
      reconcile()
      map?.triggerRepaint()
    },
    setVisible(on) {
      visible = on
      if (renderer && !on) renderer.domElement.style.display = 'none'
      map?.triggerRepaint()
    },
    setHandlers(h) {
      handlers = h
    },
  }
}
