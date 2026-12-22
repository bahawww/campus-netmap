import { MercatorCoordinate, type CustomLayerInterface, type Map as MaplibreMap } from 'maplibre-gl'
import { STATUS_LABEL } from '../labels'
import * as THREE from 'three'
import { CSS2DObject, CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js'
import { center, distM, insideNear, pointInRing, type Pt } from '../geo'
import { EXPLODE_DEFAULT, deviceCube, elevation, explodeFactor } from '../links'
import type { St } from '../live'
import type { MapPalette } from '../mapPalette'
import { SLAB_H } from './storeys3d'
import type { PlaneSpec } from './twin3dSection'
import { TONE_WORD, clientsTooltip } from '../twinLevel'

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
  pin?: Pin3d // ada = label digambar sebagai pin (chip + batang ke titik perangkat), tidak ada = teks polos
}

export type PinStatus = 'up' | 'warn' | 'down' | 'none'

// Pin perangkat (Digital twin level Gedung): chip "titik status + nama + ikon orang + klien" di atas batang tipis ke titik perangkat
export interface Pin3d {
  status: PinStatus
  clients: number | null
  tip: string // tooltip hover dari clientsTooltip: "33 klien, beban 86%" ('' = tanpa tooltip)
  selected: boolean
  alpha: number // 0..1 dari pinAlpha
  compact: boolean // HP: titik kecil tanpa teks, ketuk untuk nama
  stemOff: number // ujung bawah batang (m di atas dasar lantai): z = z0·f + stemOff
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
  // Medan pin (opsional). Salah satu terisi = label digambar sebagai pin; semua kosong = teks polos seperti dulu.
  telemetryStatus?: PinStatus // titik status; tanpa ini diturunkan dari status/warn
  clients?: number | null // AP dengan data: ikon orang + jumlah klien di chip
  loadPct?: number | null // hanya untuk tooltip
  selected?: boolean // chip terisi warna aksen, prioritas tabrakan tertinggi
  alpha?: number // 0..1 (pinAlpha)
  compact?: boolean // pinCompact(isPhone, status, selected, false); layer menyimpan sendiri pin yang sudah diketuk
  stemOff?: number // ujung bawah batang, bawaan PIN_STEM_OFF (permukaan pelat lantai)
}

export const PIN_STEM_OFF = SLAB_H // m: batang turun sampai permukaan pelat di titik perangkat
const hasPinFields = (i: Label3dSource) =>
  i.telemetryStatus !== undefined || i.clients !== undefined || i.loadPct !== undefined || i.selected !== undefined || i.alpha !== undefined || i.compact !== undefined

export function buildPin3d(i: Label3dSource): Pin3d {
  const status: PinStatus = i.telemetryStatus ?? (i.status === 'down' ? 'down' : i.warn ? 'warn' : i.status === 'up' ? 'up' : 'none')
  const clients = i.clients != null && Number.isFinite(i.clients) ? Math.max(0, Math.round(i.clients)) : null
  const alpha = i.alpha != null && Number.isFinite(i.alpha) ? Math.min(1, Math.max(0, i.alpha)) : 1
  return { status, clients, tip: clientsTooltip(i.clients, i.loadPct), selected: !!i.selected, alpha, compact: !!i.compact && !i.selected, stemOff: i.stemOff ?? PIN_STEM_OFF }
}

export interface RoomLabelSource {
  text: string
  ring: Pt[] // cincin ruangan tanpa titik penutup
  building: string
  level: number
  active: boolean // lantai aktif
  lift?: number // ketinggian tambahan dari dasar lantai (m), mis. agar label tangga tidak tenggelam di anak tangga
  corner?: boolean // label di sudut depan ruang (sisi selatan, dekat kamera bawaan) supaya garis pin AP di tengah ruang tidak menabraknya
}

export const ROOM_CORNER_INSET_M = 1.6 // jarak label dari sudut ke arah tengah ruang (m)

/** Titik label di sudut depan ruang: titik paling selatan (seri: paling barat), digeser ke arah tengah ruang. */
export function roomCornerPt(ring: readonly Pt[]): Pt {
  const c = center(ring as Pt[])
  let k = ring[0]
  for (const p of ring) if (p[1] < k[1] - 1e-9 || (Math.abs(p[1] - k[1]) <= 1e-9 && p[0] < k[0])) k = p
  const d = distM(k, c)
  if (!(d > 0)) return c
  const t = Math.min(0.45, ROOM_CORNER_INSET_M / d)
  const p: Pt = [k[0] + (c[0] - k[0]) * t, k[1] + (c[1] - k[1]) * t]
  return pointInRing(p, ring as Pt[]) ? p : insideNear(ring as Pt[], c, 0)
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
  // Ketuk/klik chip atau titik pin. Pin ringkas (compact) juga dibuka namanya oleh layer sendiri (ketuk lagi = tutup).
  setPinTap?: (cb: ((id: string) => void) | null) => void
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
    const c = r.corner ? roomCornerPt(r.ring) : insideNear(r.ring, center(r.ring), 0)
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
    const rank = item.selected ? 0.5 : item.status === 'down' ? 1 : item.warn ? 1.5 : item.active !== false ? 2 : 2.5
    const dim = item.status !== 'down' && !item.warn && item.active === false
    const pin = hasPinFields(item) ? { pin: buildPin3d(item) } : {}
    out.push({ ...(item.id ? { id: item.id } : {}), text: item.name, pos, z0: zp.z0, off, color, halo, rank, room: false, dim, ...pin })
  }
  // lantai aktif dulu supaya pemangkasan ke ROOM_LABEL_MAX membuang lantai lain lebih dulu
  const rl = buildRoomLabels3d([...rooms].sort((a, b) => Number(b.active) - Number(a.active)), pal).slice(0, ROOM_LABEL_MAX)
  return [...out, ...rl].sort((a, b) => a.rank - b.rank) // sort stabil: urutan masuk dipertahankan dalam satu prioritas
}

const applyLabelStyle = (el: HTMLDivElement, l: Label3d) => {
  el.className = ''
  delete el.dataset.pinId
  delete el.dataset.pinStatus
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

// Pin: DOM polos dengan kelas Tailwind (dipindai dari src/). Akar 0×0 di titik jangkar; chip di atasnya, batang turun ke titik perangkat.
export const PIN_DOT: Record<PinStatus, string> = {
  up: 'bg-status-ok-dot',
  warn: 'bg-status-warn-dot',
  down: 'bg-status-danger-dot',
  none: 'border border-dashed border-fg-subtle', // tanpa data = cincin abu putus-putus = Terputus
}
const PIN_STATUS_WORD: Record<PinStatus, string> = { up: TONE_WORD.ok, warn: TONE_WORD.warn, down: TONE_WORD.down, none: TONE_WORD.offline }
const PIN_CHIP = 'pointer-events-auto absolute bottom-0 left-0 flex -translate-x-1/2 cursor-pointer items-center gap-1 whitespace-nowrap rounded-pill border px-2 py-1 font-sans text-caption font-emphasis shadow-popover'
const PIN_CHIP_IDLE = 'border-line bg-surface text-fg'
const PIN_CHIP_SEL = 'border-brand bg-brand text-on-action'
const PIN_DOT_BOX = 'block size-2 shrink-0 rounded-full'
// HP: titik 12px, area ketuk 28px (44px di layar sentuh) lewat padding transparan
const PIN_COMPACT = 'pointer-events-auto absolute bottom-0 left-0 -translate-x-1/2 translate-y-1/2 cursor-pointer p-2 coarse:p-4'
const PIN_COMPACT_DOT = 'block size-3 rounded-full border border-surface shadow-popover'
const PIN_TIP = 'pointer-events-none absolute bottom-full left-1/2 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-pill border border-line bg-surface px-2 py-1 font-sans text-caption text-fg shadow-popover group-hover:block'
const PIN_STEM = 'pointer-events-none absolute left-0 top-0 w-px origin-top bg-fg-subtle'
const SVG_NS = 'http://www.w3.org/2000/svg'
const personIcon = (): SVGSVGElement => {
  const svg = document.createElementNS(SVG_NS, 'svg')
  svg.setAttribute('viewBox', '0 0 16 16')
  svg.setAttribute('width', '12')
  svg.setAttribute('height', '12')
  svg.setAttribute('fill', 'none')
  svg.setAttribute('stroke', 'currentColor')
  svg.setAttribute('stroke-width', '1.5')
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('data-pin-person', '')
  const head = document.createElementNS(SVG_NS, 'circle')
  head.setAttribute('cx', '8'); head.setAttribute('cy', '5'); head.setAttribute('r', '2.75')
  const body = document.createElementNS(SVG_NS, 'path')
  body.setAttribute('d', 'M2.75 14c0-2.9 2.35-4.75 5.25-4.75S13.25 11.1 13.25 14')
  body.setAttribute('stroke-linecap', 'round')
  svg.append(head, body)
  return svg
}

/** Teks aksesibel pin: "AP 6, Normal, 17 klien, beban 40%". */
export function pinAriaLabel(name: string, p: Pin3d): string {
  return [name, PIN_STATUS_WORD[p.status], p.tip].filter(Boolean).join(', ')
}

/** Ukuran kotak tabrakan pin (px): chip = padding 8+8, titik 8, celah 4, teks caption ≈ 6.6px per karakter (+ ikon 12 + angka). */
export function pinSize(text: string, p: Pin3d, compact = p.compact): { w: number; h: number } {
  if (compact) return { w: 12, h: 12 }
  let w = 16 + 2 + 8 + 4 + text.length * 6.6
  if (p.clients != null) w += 4 + 12 + 4 + String(p.clients).length * 7
  return { w, h: 26 }
}

/** Isi elemen pin. revealed = pin ringkas yang sudah diketuk: tampil sebagai chip penuh. Batang ada di [data-pin-stem]. */
export function applyPinEl(el: HTMLDivElement, l: Label3d & { pin: Pin3d }, revealed = false): void {
  const p = l.pin
  const compact = p.compact && !revealed
  el.replaceChildren()
  for (const k of ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'whiteSpace', 'color', 'textShadow'] as const) el.style[k] = ''
  el.style.pointerEvents = 'none'
  el.className = 'size-0'
  el.dataset.pinStatus = p.status
  if (l.id) el.dataset.pinId = l.id
  else delete el.dataset.pinId
  const a = p.alpha * (l.dim ? 0.55 : 1)
  el.style.opacity = a < 1 ? String(Math.round(a * 100) / 100) : ''
  const stem = document.createElement('div')
  stem.className = PIN_STEM
  stem.dataset.pinStem = ''
  stem.style.height = '0px'
  el.appendChild(stem)
  const label = pinAriaLabel(l.text, p)
  if (compact) {
    const hit = document.createElement('div')
    hit.className = PIN_COMPACT
    hit.dataset.pinCompact = ''
    hit.setAttribute('role', 'img')
    hit.setAttribute('aria-label', label)
    const dot = document.createElement('span')
    dot.className = `${PIN_COMPACT_DOT} ${PIN_DOT[p.status]}`
    hit.appendChild(dot)
    el.appendChild(hit)
    return
  }
  const chip = document.createElement('div')
  chip.className = `group ${PIN_CHIP} ${p.selected ? PIN_CHIP_SEL : PIN_CHIP_IDLE}`
  chip.dataset.pinChip = ''
  if (p.selected) chip.dataset.selected = ''
  chip.setAttribute('role', 'img')
  chip.setAttribute('aria-label', label)
  const dot = document.createElement('span')
  dot.className = `${PIN_DOT_BOX} ${PIN_DOT[p.status]}`
  dot.dataset.pinDot = p.status
  const name = document.createElement('span')
  name.textContent = l.text
  chip.append(dot, name)
  if (p.clients != null) {
    const n = document.createElement('span')
    n.className = 'tabular-nums'
    n.dataset.pinClients = ''
    n.textContent = String(p.clients)
    chip.append(personIcon(), n)
  }
  if (p.tip) {
    const tip = document.createElement('span')
    tip.className = PIN_TIP
    tip.dataset.pinTip = ''
    tip.textContent = p.tip
    chip.appendChild(tip)
  }
  el.appendChild(chip)
}

const isPin = (l: Label3d): l is Label3d & { pin: Pin3d } => !!l.pin

const makeLabelEl = (l: Label3d, revealed = false): HTMLDivElement => {
  const el = document.createElement('div')
  if (isPin(l)) applyPinEl(el, l, revealed)
  else applyLabelStyle(el, l)
  return el
}

/** Elemen pin mandiri (untuk uji dan pratinjau). */
export function makePinEl(l: Label3d & { pin: Pin3d }, revealed = false): HTMLDivElement {
  return makeLabelEl(l, revealed)
}

const labelKeyOf = (l: Label3d) =>
  l.id ? `d:${l.id}` : `r:${l.room ? 1 : 0}:${l.text}:${l.pos[0].toFixed(6)},${l.pos[1].toFixed(6)}:${l.z0}`

const pinSigOf = (p?: Pin3d) => (p ? `${p.status}|${p.clients ?? ''}|${p.tip}|${p.selected ? 1 : 0}|${p.alpha}|${p.compact ? 1 : 0}` : '-')
const labelSigOf = (l: Label3d) => `${l.text}|${l.color}|${l.halo}|${l.room ? 1 : 0}|${l.dim ? 1 : 0}|${pinSigOf(l.pin)}`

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
  const labelMap = new Map<string, { obj: CSS2DObject; el: HTMLDivElement; sig: string; l: Label3d }>()
  const revealed = new Set<string>() // pin ringkas yang sudah diketuk (nama tampil)
  let pinTap: ((id: string) => void) | null = null
  const stemVec = new THREE.Vector3()
  const stemBoxes: Box[] = []
  // Satu pendengar per elemen: id dibaca dari data-pin-id saat diketuk, jadi tetap benar setelah elemen dipakai ulang
  const onPinClick = (ev: MouseEvent) => {
    const el = ev.currentTarget as HTMLDivElement
    const id = el.dataset.pinId
    if (!id) return
    ev.stopPropagation()
    const entry = labelMap.get(`d:${id}`)
    if (entry && isPin(entry.l) && entry.l.pin.compact) {
      if (revealed.has(id)) revealed.delete(id)
      else revealed.add(id)
      applyPinEl(entry.el, entry.l, revealed.has(id))
      const small = entry.l.pin.compact && !revealed.has(id)
      const sz = pinSize(entry.l.text, entry.l.pin, small)
      entry.obj.userData = { ...entry.obj.userData, w: sz.w, h: sz.h, dy: small ? 0 : sz.h / 2, stem: entry.el.querySelector('[data-pin-stem]') }
      map?.triggerRepaint()
    }
    pinTap?.(id)
  }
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
      const open = !!l.id && revealed.has(l.id)
      if (l.id && revealed.has(l.id) && !l.pin?.compact) revealed.delete(l.id) // terpilih/bermasalah: tidak ringkas lagi, lupakan ketukan
      const psz = l.pin ? pinSize(l.text, l.pin, l.pin.compact && !open) : null
      const w = psz ? psz.w : l.text.length * (l.room ? ROOM_CHAR_W : LABEL_CHAR_W)
      const h = psz ? psz.h : l.room ? ROOM_BOX_H : LABEL_BOX_H
      const dy = psz && !(l.pin?.compact && !open) ? h / 2 : 0 // chip pin di atas titik jangkar; titik ringkas berpusat di jangkar
      const existing = labelMap.get(key)
      let el: HTMLDivElement
      let obj: CSS2DObject
      if (existing) {
        if (existing.sig !== sig) {
          if (isPin(l)) applyPinEl(existing.el, l, open)
          else applyLabelStyle(existing.el, l)
          existing.sig = sig
        }
        existing.l = l
        el = existing.el
        obj = existing.obj
      } else {
        el = makeLabelEl(l, open)
        el.addEventListener('click', onPinClick)
        obj = new CSS2DObject(el)
        group.add(obj)
        labelMap.set(key, { obj, el, sig, l })
      }
      obj.position.set(mc.x - originXY[0], mc.y - originXY[1], zOf(l.z0, l.off))
      obj.userData = { id: l.id, z0: l.z0, off: l.off, w, h, dy, room: l.room, ...(l.pin ? { stemOff: l.pin.stemOff, stem: el.querySelector('[data-pin-stem]') } : {}) }
      nextOrder.push(obj)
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
      el.setAttribute('aria-hidden', 'true') // dikunci tests/render.test.tsx; daftar perangkat = jalur aksesibel. aria-label pin tetap ada untuk alat uji/inspeksi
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
      stemBoxes.length = 0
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
        const sx = (tmpVec.x * 0.5 + 0.5) * lastW
        const sy = (0.5 - tmpVec.y * 0.5) * lastH
        const b = labelBox(sx, sy - ((child.userData.dy as number) || 0), child.userData.w as number, child.userData.h as number)
        child.visible = !placed.some((p) => overlaps(p, b)) && !(child.userData.room && stemBoxes.some((p) => overlaps(p, b)))
        if (!child.visible) continue
        placed.push(b)
        const stem = child.userData.stem as HTMLDivElement | null | undefined
        if (stem) {
          // Batang: dari titik jangkar chip ke titik perangkat (stemOff) di layar; panjang & sudut dihitung tiap bingkai
          stemVec.set(child.position.x, child.position.y, zOf(child.userData.z0 as number, child.userData.stemOff as number)).applyMatrix4(camera.projectionMatrix)
          const dx = (stemVec.x * 0.5 + 0.5) * lastW - sx
          const dyS = (0.5 - stemVec.y * 0.5) * lastH - sy
          const len = Math.hypot(dx, dyS)
          const ok = stemVec.z >= -1 && stemVec.z <= 1 && len >= 2 && len < lastH
          stem.style.height = ok ? `${Math.round(len)}px` : '0px'
          stem.style.transform = ok ? `rotate(${Math.atan2(-dx, dyS).toFixed(4)}rad)` : ''
          // Label ruangan (diproses sesudah pin) tidak ditaruh di bawah batang
          if (ok) stemBoxes.push([Math.min(sx, sx + dx) - 3, Math.min(sy, sy + dyS), Math.max(sx, sx + dx) + 3, Math.max(sy, sy + dyS)])
        }
      }
      renderer.render(scene, camera)
      // CSS2DRenderer menulis ulang z-index tiap frame menurut kedalaman NDC; tegaskan kembali agar kartu & ukur tetap di atas
      if (card) card.obj.element.style.zIndex = '5'
      if (ruler) ruler.obj.element.style.zIndex = '6'
    },
    onRemove() {
      clearLabels()
      revealed.clear()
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
    setPinTap(cb) {
      pinTap = cb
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
