import { create } from 'zustand'
import { useShallow } from 'zustand/react/shallow'
import { angleDeg, bbox, center, fitsBuilding, flipPt, floorShape, inBuilding, inRing, isSimpleRing, nearestOnRing, orientStair, pointInRing, polar, mPerDeg, open, pointBox, rectRing, resizeToM, rotatePt, sizeM, snapBox, snapTol, translate, type Box, type Guide, type Pt } from './geo'
import { useApPlanner } from './apPlanner'
import { useDataStore, type NewDevice, type NewRoom } from './dataStore'
import { beginEdit, undo, undoManager } from './collab'
import { toast } from './toast'
import { stairInfo } from './stairs'
import { floorBelow, floorOutlineError } from './dataFloor'
import { cutTargets } from './split'
import { categoryOf, isPickable } from './editorLayers'
import { useMapStore } from './store'
import type { DeviceType, LinkKind } from './types'
import type { StairPref } from '../server/stairCalc.ts'
import { comfortBox, idealStairAt, stairRiseMax } from './dataStairs'

export type Tool = 'select' | 'rect' | 'poly' | 'device' | 'link' | 'brect' | 'bpoly' | 'ruler' | 'door' | 'stair' | 'void' | 'split' // brect/bpoly = gambar denah gedung baru
export type Mode = 'rooms' | 'building'
export type Shape = 'building' | 'floor' // mode building: yang digambar/diubah = denah gedung, atau bentuk lantai aktif (Floor.outline)
export type Arrange = 'left' | 'cx' | 'right' | 'top' | 'cy' | 'bottom' | 'distH' | 'distV'
export type MarqueeMode = 'enclosed' | 'crossing'
// Kabel di papan klip: ujung = indeks ke clipboard.devices
export interface ClipLink { ai: number; bi: number; kind: LinkKind; portA?: string; portB?: string; via?: Pt[] }
// Pintu di papan klip: room = indeks ke clipboard.rooms
export interface ClipDoor { room: number; pt: Pt; width: number; open?: boolean; flip?: boolean; out?: boolean }

interface EditorState {
  editing: boolean
  locked: boolean // pemulihan versi berjalan: mode edit tidak bisa dibuka sampai sync Yjs membawa hasilnya
  setLocked: (v: boolean) => void
  setTwinMounted: (mounted: boolean) => void
  mode: Mode // rooms: edit lantai/ruangan/perangkat, building: edit denah gedung aktif (atau bentuk lantai aktif, lihat shape)
  shape: Shape
  setShape: (s: Shape) => void
  setFloorShape: (pts: Pt[]) => boolean // ganti bentuk lantai aktif (tanpa membawa isi); ditolak = false + notice berisi alasannya
  notice: string
  tool: Tool
  deviceType: DeviceType // jenis perangkat yang ditaruh oleh alat 'device'
  focus: boolean // mode fokus: peta dasar diganti kanvas gambar (grid + penggaris) untuk satu gedung
  toggleFocus: () => void
  gridAuto: boolean // grid dinyalakan otomatis oleh mode fokus (dimatikan lagi saat keluar)
  stairKind: StairPref // bentuk tangga baru; 'auto' = dipilih sendiri dari ukuran jejak
  stairRamp: boolean // tangga baru berupa landai (ramp)
  setStairRamp: (v: boolean) => void
  stairTo: number | null // lantai tujuan tangga baru; null = otomatis (lantai atas, kalau tidak ada lantai bawah)
  setStairTo: (l: number | null) => void
  setStairKind: (k: StairPref) => void
  // Tangga baru dari lantai ini ke lantai tujuan. b kosong = satu klik: jejak ukuran ideal, ujung bawah di a.
  // b ada = kotak a–b (diperbesar sendiri dari a kalau terlalu kecil untuk tangga yang nyaman).
  stairHere: (a: Pt, b?: Pt) => void
  doorWidth: number // lebar pintu baru (m)
  setDoorWidth: (w: number) => void
  linkKind: LinkKind
  linkFrom: string | null // perangkat asal kabel yang sedang dibuat
  grid: number // ukuran grid dalam meter, 0 = mati
  selectedIds: string[] // id ruangan, perangkat, dan/atau kabel
  multiTap: boolean // ketuk peta menambah/mengurangi pilihan seperti Shift+klik (ponsel: tombol Pilih banyak); mati bila pilihan kosong atau keluar mode edit
  setMultiTap: (v: boolean) => void
  draft: Pt[] // titik yang sudah diklik saat menggambar
  cursor: Pt | null // posisi mouse untuk pratinjau
  guides: Guide[] // garis bantu (snap) yang sedang tampil
  clipboard: { rooms: (NewRoom & { span?: [number, number] })[]; devices: NewDevice[]; doors?: ClipDoor[]; links?: ClipLink[]; from?: { bid: string; level: number } } // span: lantai bawah/atas tangga relatif terhadap lantai salinan
  toolLock: boolean // alat gambar tetap aktif sesudah tiap bentuk (Q)
  toggleToolLock: () => void
  newBuilding: (outline: Pt[]) => void
  holeMode: boolean // gambar denah gedung berikutnya = halaman dalam (lubang) gedung aktif, bukan gedung baru
  startHole: (poly: boolean) => void
  wallMagnet: boolean // magnet kabel: titik belok menempel ke tembok ruangan / denah gedung
  toggleWallMagnet: () => void
  snapOn: boolean // snap ke objek/garis bantu/grid (tahan Alt = mati sementara)
  ortho: boolean // arah dikunci kelipatan 45 derajat saat menggambar (Shift = sementara)
  numInput: string // ukuran yang diketik saat menggambar (mis. 5x3 atau 4a90)
  snapLabel: string
  snapMark: Pt | null
  fit: number
  help: boolean
  showDims: boolean // label ukuran & luas ruangan di peta (mode edit, zoom dekat)
  toggleDims: () => void
  toggleSnap: () => void
  toggleOrtho: () => void
  setSnap: (label: string, mark: Pt | null) => void
  setSnapLabel: (label: string) => void // chip snap/Δ di Hud tanpa mengubah snapMark
  setNumInput: (v: string) => void // isi angka yang diketik (chip papan ketik di Hud)
  setNotice: (notice: string) => void // pesan merah di Hud; '' = sembunyi
  typeKey: (k: string) => void
  commitTyped: () => void
  requestFit: () => void
  setHelp: (v: boolean) => void
  toggleLock: () => void
  setMode: (m: Mode) => void
  setGrid: (g: number) => void
  setLinkKind: (k: LinkKind) => void
  linkClick: (deviceId: string) => void
  marquee: (b: Box, mode?: MarqueeMode, op?: 'add' | 'sub') => void
  setEditing: (v: boolean) => void
  setTool: (t: Tool, deviceType?: DeviceType) => void
  select: (ids: string[]) => void
  toggle: (id: string) => void
  selectAll: () => void
  selectNext: (dir: 1 | -1) => void // Tab / Shift+Tab: pilih objek berikutnya di lantai ini (tanpa mouse)
  setCursor: (p: Pt | null) => void
  setGuides: (g: Guide[]) => void
  mapClick: (p: Pt, exact?: boolean) => void
  popDraft: () => void
  cancelDraft: () => void
  finishPoly: () => void
  copy: () => void
  paste: () => void
  pasteInPlace: () => void // tepat di koordinat asal (Ctrl+Shift+V)
  cut: () => void
  duplicate: () => void
  invertSelection: () => void
  selectRoomContents: () => void
  deleteSelected: () => void
  nudge: (dxM: number, dyM: number) => void
  rotate: (deg: number) => void
  flip: (axis: 'h' | 'v') => void
  arrange: (k: Arrange) => void
  matchSize: (dim: 'w' | 'h') => void
  mergeRooms: () => void
  cutRooms: (a: Pt, b: Pt) => void // pisau: potong ruangan terpilih (atau semua yang ditembus) dengan garis a→b
}

// Klik di peta sesudah drag handle jangan dianggap klik kosong (membatalkan pilihan)
let lastDragEnd = 0
export const markDragEnd = () => { lastDragEnd = Date.now() }
// Seret terlalu sering (tiap gerakan mouse) membebani dokumen bersama + render peta: gabungkan jadi satu pembaruan per frame
let framePending: (() => void) | null = null
let frameId = 0
export const onFrame = (fn: () => void) => {
  framePending = fn
  if (!frameId) frameId = requestAnimationFrame(() => { frameId = 0; const f = framePending; framePending = null; f?.() })
}
export const flushFrame = () => {
  if (frameId) { cancelAnimationFrame(frameId); frameId = 0 }
  const f = framePending; framePending = null; f?.()
}
export const justDragged = () => Date.now() - lastDragEnd < 300

// Titik tengah tampilan peta, dipakai sebagai lokasi gedung baru
export const view = { center: [0, 0] as Pt, zoom: 0 } // kamera terakhir (presence, tautan peta penuh)

const MIN_GAP = 1e-6 // ~10 cm: klik ganda tidak menambah titik kembar
const pasteN = new Map<string, number>() // jumlah tempel per lantai tujuan sejak salin terakhir

const here = () => {
  const { buildingId, level } = useMapStore.getState()
  return { bid: buildingId, level }
}
const inHere = (f: { properties: { building: string; level: number } }, level?: number) => {
  const h = here()
  return f.properties.building === h.bid && f.properties.level === (level ?? h.level)
}
export const roomsHere = (level?: number) => (useDataStore.getState().data?.rooms.features ?? []).filter((f) => inHere(f, level))
export const devicesHere = (level?: number) => (useDataStore.getState().data?.devices.features ?? []).filter((f) => inHere(f, level))
// Layer tersembunyi/terkunci (src/editorLayers.ts) tidak ikut pilih semua, Tab, dan kotak pilih
const pickableHere = <T extends { properties: object }>(fs: T[]) => fs.filter((f) => isPickable(categoryOf(f)))

const OUT = 'Di luar denah gedung'
const NO_OWN = 'Lantai ini mengikuti denah gedung: buat bentuk sendiri dulu (Struktur, Bentuk lantai)'
export const activeBuilding = () => useDataStore.getState().data?.buildings.find((b) => b.id === useMapStore.getState().buildingId)

// Kotak target snap. Mode gedung / gambar gedung: denah gedung lain. Selain itu: denah gedung aktif + ruangan lain di lantai ini.
// Menggambar/mengubah denah gedung (bukan bentuk lantai): target = gedung lain
const aimsBuildings = () => { const { mode, tool, shape } = useEditor.getState(); return shape !== 'floor' && (mode === 'building' || tool === 'brect' || tool === 'bpoly') }
// Bentuk lantai di bawah lantai aktif (onion skin); undefined = tidak ada
const belowRing = (b: NonNullable<ReturnType<typeof activeBuilding>>, level = here().level) => { const l = floorBelow(b, level); return l === undefined ? undefined : floorShape(b, l).outline }
export const othersBoxes = (exclude: string[], level?: number): Box[] => {
  const data = useDataStore.getState().data
  if (aimsBuildings()) return (data?.buildings ?? []).filter((b) => !exclude.includes(b.id)).map((b) => bbox(b.outline))
  const b = activeBuilding()
  const below = b && belowRing(b, level)
  return [...(b ? [bbox(b.outline)] : []), ...(useEditor.getState().shape === 'floor' && below ? [bbox(below)] : []), ...roomsHere(level).filter((f) => !exclude.includes(f.properties.id)).map((f) => bbox(open(f.geometry.coordinates[0])))]
}

// Penyedia target snap tambahan dari fitur lain (mis. onion skin lantai bawah): push saat aktif, splice saat berhenti.
// Dibaca tiap snap, jadi penyedia sendiri yang memeriksa mode/alat bila perlu.
export interface SnapProvider { boxes(): Box[]; points(): { p: Pt; label: string }[] }
export const snapProviders: SnapProvider[] = []

// Target panduan sejajar: kotak (othersBoxes) + perangkat lantai ini sebagai titik. Perangkat yang ikut bergerak (id terpilih, atau di dalam ruangan terpilih) bukan target.
export const alignTargets = (exclude: string[], level?: number): Box[] => {
  const extra = snapProviders.flatMap((s) => s.boxes())
  if (aimsBuildings()) return [...othersBoxes(exclude, level), ...extra]
  const moving = roomsHere(level).filter((f) => exclude.includes(f.properties.id)).map((f) => open(f.geometry.coordinates[0]))
  const devs = devicesHere(level).filter((f) => !exclude.includes(f.properties.id) && !moving.some((r) => pointInRing(f.geometry.coordinates as Pt, r)))
  return [...othersBoxes(exclude, level), ...devs.map((f) => pointBox(f.geometry.coordinates as Pt)), ...extra]
}

// Tombol pengubah yang sedang ditekan (diisi listener global di EditorPanel)
export const mods = { alt: false, shift: false }
const snapActive = () => useEditor.getState().snapOn && !mods.alt

// Titik di sisi ruangan terdekat dari p (dalam jarak snap), untuk menaruh pintu
export function doorTarget(p: Pt, zoom: number): { pt: Pt; room: string } | null {
  let best: { pt: Pt; room: string; d: number } | null = null
  for (const f of pickableHere(roomsHere())) {
    if (f.properties.locked || f.properties.kind === 'void') continue
    const e = nearestOnRing(p, open(f.geometry.coordinates[0]))
    if (!best || e.d < best.d) best = { pt: e.pt, room: f.properties.id, d: e.d }
  }
  return best && best.d <= snapTol(zoom) * 2 ? best : null
}

// Grid berpangkal di pojok kiri-bawah gedung aktif (sama dengan garis grid & titik nol penggaris di mode fokus),
// skala meter dari lintang tengah gedung, jadi titik snap tepat di garis grid dan tidak bergeser saat peta digeser
function gridFrame() {
  const bid = useMapStore.getState().buildingId
  const o = useDataStore.getState().data?.buildings.find((b) => b.id === bid)?.outline as Pt[] | undefined
  if (!o?.length) return { ox: 0, oy: 0, m: mPerDeg(view.center[1]) }
  const b = bbox(o)
  return { ox: b.minX, oy: b.minY, m: mPerDeg((b.minY + b.maxY) / 2) }
}
const gridV = (v: number, o: number, step: number) => o + Math.round((v - o) / step) * step

// Titik ke grid (kalau grid aktif)
export function gridPt(p: Pt): Pt {
  const g = useEditor.getState().grid
  if (!g || !snapActive()) return p
  const { ox, oy, m } = gridFrame()
  return [gridV(p[0], ox, g / m.x), gridV(p[1], oy, g / m.y)]
}

// Snap kotak: garis bantu ke ruangan lain dulu; sumbu yang tidak kena garis bantu ikut grid (sudut kiri-bawah kotak)
export function snapMove(box: Box, exclude: string[], zoom: number, level?: number) {
  if (!snapActive()) return { dx: 0, dy: 0, guides: [] as Guide[] }
  const s = snapBox(box, alignTargets(exclude, level), snapTol(zoom))
  let { dx, dy } = s
  const g = useEditor.getState().grid
  if (g) {
    const { ox, oy, m } = gridFrame()
    if (!s.hitX) dx = gridV(box.minX, ox, g / m.x) - box.minX
    if (!s.hitY) dy = gridV(box.minY, oy, g / m.y) - box.minY
  }
  return { dx, dy, guides: s.guides }
}

// Target OSNAP ala CAD: titik sudut, titik tengah sisi, dan perangkat
function osnapTargets(exclude: string[]) {
  const data = useDataStore.getState().data
  const out: { p: Pt; label: string }[] = []
  const ring = (pts: Pt[]) => pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length]
    out.push({ p, label: 'Titik sudut' }, { p: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], label: 'Titik tengah' })
  })
  if (aimsBuildings()) (data?.buildings ?? []).filter((b) => !exclude.includes(b.id)).forEach((b) => { ring(b.outline as Pt[]); b.holes?.forEach((h) => ring(h as Pt[])) })
  else {
    const b = activeBuilding()
    if (b) { const s = floorShape(b, here().level), own = s.outline !== b.outline; if (!(own && useEditor.getState().shape === 'floor')) ring(s.outline); if (own) ring(b.outline as Pt[]); b.holes?.forEach((h) => ring(h as Pt[])); const bl = belowRing(b); if (bl && useEditor.getState().shape === 'floor') ring(bl) }
    roomsHere().filter((f) => !exclude.includes(f.properties.id)).forEach((f) => ring(open(f.geometry.coordinates[0])))
    devicesHere().filter((f) => !exclude.includes(f.properties.id)).forEach((f) => out.push({ p: f.geometry.coordinates as Pt, label: 'Perangkat' }))
  }
  for (const s of snapProviders) out.push(...s.points())
  return out
}

// Snap titik: OSNAP (sudut/tengah/perangkat) didahulukan, lalu garis bantu sejajar, lalu grid
// Magnet tembok: titik terdekat di sisi ruangan / denah gedung (lantai aktif) dalam toleransi tolDeg, digeser gapM ke sisi tempat kursor berada (gapM 0 = tepat di garis tembok)
const WALL_GAP = 0 // m: kabel tepat segaris dengan tembok (tanpa jarak); perangkat memakai jarak sendiri
export function wallSnap(p: Pt, tolDeg: number, gapM = WALL_GAP, level?: number): { pt: Pt; a: Pt; b: Pt } | null {
  const h = here()
  const bid = h.bid, lv = level ?? h.level
  const d = useDataStore.getState().data
  const bd = d?.buildings.find((b) => b.id === bid)
  if (!d || !bd) return null
  const rings: Pt[][] = [floorShape(bd, lv).outline, ...((bd.holes ?? []) as Pt[][]), ...d.rooms.features.filter((f) => f.properties.building === bid && f.properties.level === lv).map((f) => open(f.geometry.coordinates[0]))]
  let best: ReturnType<typeof nearestOnRing> | null = null
  for (const r of rings) { const n = nearestOnRing(p, r); if (n.d <= tolDeg && (!best || n.d < best.d)) best = n }
  if (!best) return null
  const m = mPerDeg(p[1])
  const sx = (best.b[0] - best.a[0]) * m.x, sy = (best.b[1] - best.a[1]) * m.y, l = Math.hypot(sx, sy) || 1
  const nx = -sy / l, ny = sx / l
  const side = Math.sign((p[0] - best.pt[0]) * m.x * nx + (p[1] - best.pt[1]) * m.y * ny) || 1
  return { pt: [best.pt[0] + (nx * side * gapM) / m.x, best.pt[1] + (ny * side * gapM) / m.y], a: best.a, b: best.b }
}

// Posisi perangkat: menempel ke tembok terdekat (magnet, 25 cm dari tembok), selain itu grid. Mengembalikan label/garis untuk HUD.
export function devicePt(raw: Pt, zoom: number, exclude: string[] = [], level?: number): { p: Pt; guides: Guide[]; label: string } {
  // Dipasang di dinding: selalu menyusuri tembok terdekat, sejauh apa pun kursornya
  if (exclude.length && useDataStore.getState().data?.devices.features.find((f) => f.properties.id === exclude[0])?.properties.mount === 'wall') {
    const w = wallSnap(raw, Infinity, 0.25, level)
    if (w) return { p: w.pt, guides: [{ kind: 'size', line: [w.a, w.b] }], label: 'Tembok' }
  }
  if (useEditor.getState().wallMagnet && snapActive()) {
    const w = wallSnap(raw, snapTol(zoom) * 1.5, 0.25, level)
    if (w) return { p: w.pt, guides: [{ kind: 'size', line: [w.a, w.b] }], label: 'Tembok' }
  }
  // Panduan sejajar dengan ruangan/perangkat lain (Alt = lewati); sumbu yang tidak kena ikut grid
  const a = snapMove(pointBox(raw), exclude, zoom, level)
  return { p: [raw[0] + a.dx, raw[1] + a.dy], guides: a.guides, label: a.guides.length ? 'Sejajar' : '' }
}

// Bantu atur kabel: titik belok menempel lurus (horizontal/vertikal) atau 45° terhadap titik sebelum & sesudahnya, dengan garis bantu
export function cableSnap(p: Pt, neighbors: Pt[], zoom: number): { p: Pt; guides: Guide[]; label: string } {
  if (!snapActive()) return { p, guides: [], label: '' }
  const tol = snapTol(zoom), m = mPerDeg(p[1])
  const q: Pt = [...p]
  const guides: Guide[] = []
  let label = ''
  for (const n of neighbors) {
    if (Math.abs(q[0] - n[0]) < tol) { q[0] = n[0]; guides.push({ kind: 'align', line: [n, [n[0], q[1]]] }); label = 'Tegak lurus' }
    if (Math.abs(q[1] - n[1]) < tol) { q[1] = n[1]; guides.push({ kind: 'align', line: [n, [q[0], n[1]]] }); label = label ? 'Siku' : 'Datar' }
  }
  if (!label) for (const n of neighbors) { // tak ada yang lurus: coba diagonal 45°
    const dx = (q[0] - n[0]) * m.x, dy = (q[1] - n[1]) * m.y
    if (Math.abs(Math.abs(dx) - Math.abs(dy)) < tol * m.x) {
      const d = (Math.abs(dx) + Math.abs(dy)) / 2
      q[0] = n[0] + (Math.sign(dx) * d) / m.x; q[1] = n[1] + (Math.sign(dy) * d) / m.y
      guides.push({ kind: 'align', line: [n, q] }); label = '45°'; break
    }
  }
  if (useEditor.getState().wallMagnet) { // magnet tembok menimpa hasil sejajar (sumbu tembok tetap lurus dengan tetangga bila searah)
    const w = wallSnap(q, tol * 1.5)
    if (w) { q[0] = w.pt[0]; q[1] = w.pt[1]; guides.push({ kind: 'size', line: [w.a, w.b] }); label = 'Tembok' }
  }
  return { p: q, guides, label }
}

export function snapPoint(p: Pt, zoom: number, exclude: string[] = []) {
  if (!snapActive()) return { p, guides: [] as Guide[], label: '', mark: null as Pt | null }
  const tol = snapTol(zoom)
  let best: { p: Pt; label: string } | null = null, bd = tol
  for (const t of osnapTargets(exclude)) {
    const d = Math.hypot(t.p[0] - p[0], t.p[1] - p[1])
    if (d <= bd) { bd = d; best = t }
  }
  if (best) return { p: best.p, guides: [] as Guide[], label: best.label, mark: best.p as Pt | null }
  const s = snapMove(pointBox(p), exclude, zoom)
  return { p: [p[0] + s.dx, p[1] + s.dy] as Pt, guides: s.guides, label: s.guides.length ? 'Sejajar' : useEditor.getState().grid ? 'Grid' : '', mark: null as Pt | null }
}

// Langkah panah: grid aktif = satu langkah grid (Shift 10×), tanpa grid 0,5 m (Shift 5 m)
export const nudgeStep = (grid: number, shift: boolean) => (grid || 0.5) * (shift ? 10 : 1)

// Ruas a→c menyentuh kotak (Liang–Barsky)
function segHitsBox(a: Pt, c: Pt, b: Box): boolean {
  let t0 = 0, t1 = 1
  const dx = c[0] - a[0], dy = c[1] - a[1]
  for (const [p, q] of [[-dx, a[0] - b.minX], [dx, b.maxX - a[0]], [-dy, a[1] - b.minY], [dy, b.maxY - a[1]]]) {
    if (p === 0) { if (q < 0) return false; continue }
    const t = q / p
    if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t } else { if (t < t0) return false; if (t < t1) t1 = t }
  }
  return true
}

// Isi kotak pilih di lantai ini: enclosed = seluruhnya di dalam kotak, crossing = tersentuh kotak. Layer tersembunyi/terkunci dilewati.
export function marqueeIds(b: Box, mode: MarqueeMode): string[] {
  const d = useDataStore.getState().data
  if (!d) return []
  const inB = (p: Pt) => p[0] >= b.minX && p[0] <= b.maxX && p[1] >= b.minY && p[1] <= b.maxY
  const line = (pts: Pt[]) => (mode === 'enclosed' ? pts.every(inB) : inB(pts[0]) || pts.some((p, i) => i > 0 && segHitsBox(pts[i - 1], p, b)))
  // kotak di dalam ruangan tanpa menyentuh sisinya tetap dihitung bersilangan
  const area = (r: Pt[]) => (mode === 'enclosed' ? r.every(inB) : r.some((p, i) => segHitsBox(p, r[(i + 1) % r.length], b)) || pointInRing([b.minX, b.minY], r))
  const devs = pickableHere(devicesHere())
  const at = new Map(devicesHere().map((f) => [f.properties.id, f.geometry.coordinates as Pt]))
  return [
    ...pickableHere(roomsHere()).filter((f) => area(open(f.geometry.coordinates[0]))).map((f) => f.properties.id),
    ...devs.filter((f) => inB(f.geometry.coordinates as Pt)).map((f) => f.properties.id),
    ...pickableHere(d.doors.features.filter(inHere)).filter((f) => line(f.geometry.coordinates as Pt[])).map((f) => f.properties.id),
    ...(isPickable('link') ? d.links.filter((l) => at.has(l.a) && at.has(l.b) && line([at.get(l.a)!, ...(l.via ?? []), at.get(l.b)!])).map((l) => l.id) : []),
  ]
}

// Item susun: ruangan terpilih (kotak) + perangkat terpilih di luar ruangan terpilih (titik); perangkat di dalam ruangan ikut ruangannya
export function arrangeItems(ids: string[]) {
  const sel = new Set(ids)
  const rooms = roomsHere().filter((f) => sel.has(f.properties.id))
  const rings = rooms.map((f) => open(f.geometry.coordinates[0]))
  const devices = devicesHere().filter((f) => sel.has(f.properties.id) && !rings.some((r) => pointInRing(f.geometry.coordinates as Pt, r)))
  return { rooms, devices }
}

// Ctrl+D berulang: sumber duplikat terakhir; bila salinannya digeser lalu Ctrl+D lagi, geseran itu diulang
let dupMemo: { ids: string[]; gc: Pt } | null = null
const clipCenter = (c: EditorState['clipboard']) => center([...c.rooms.flatMap((r) => r.pts), ...c.devices.map((d) => d.pt)])

let lockedFromEdit = false
let twinMounted = true
export const useEditor = create<EditorState>((set, get) => {
  const selRooms = () => roomsHere().filter((f) => get().selectedIds.includes(f.properties.id))
  const selDevices = () => devicesHere().filter((f) => get().selectedIds.includes(f.properties.id))
  const ptsOf = (f: ReturnType<typeof selRooms>[number]) => open(f.geometry.coordinates[0])
  // Kunci alat: alat gambar tetap aktif sesudah bentuk selesai
  const done = () => (get().toolLock ? {} : { tool: 'select' as const })

  // Ruangan terpilih yang boleh bergerak; yang terkunci dilewati dan dicatat di notice
  const movable = () => {
    const all = selRooms(), ok = all.filter((f) => !f.properties.locked)
    if (ok.length < all.length) set({ notice: `${all.length - ok.length} ruangan terkunci dilewati (tekan L untuk membuka kunci)` })
    return ok
  }

  // Terapkan transformasi titik ke ruangan terpilih; perangkat di dalamnya ikut
  const transform = (fn: (p: Pt, c: Pt) => Pt) => {
    const b = activeBuilding()
    if (get().mode === 'building' && get().shape === 'floor') { // bentuk lantai saja yang diputar/dibalik; isi lantai tetap di tempat
      const o = b?.floors.find((f) => f.level === here().level)?.outline as Pt[] | undefined
      if (!o) return set({ notice: NO_OWN })
      const c = center(o)
      return void get().setFloorShape(o.map((p) => fn(p, c)))
    }
    if (get().mode === 'building' && b) {
      const c = center(b.outline)
      return useDataStore.getState().setOutline(b.id, b.outline.map((p) => fn(p, c)), (p) => fn(p, c))
    }
    const sel = movable()
    if (!sel.length) return
    const c = center(sel.flatMap(ptsOf))
    useDataStore.getState().setPts(sel.map((f) => [f.properties.id, ptsOf(f).map((p) => fn(p, c))]), (p) => fn(p, c))
  }

  // off = geseran derajat apa adanya (tempel di tempat / duplikat pintar); tanpa off = aturan 2 m per tempel
  const pasteBy = (off?: Pt) => {
    const { clipboard } = get()
    if (!clipboard.rooms.length && !clipboard.devices.length) return
    const { bid, level } = here()
    const data = useDataStore.getState()
    const b = activeBuilding()
    const floors = b?.floors ?? []
    let dx: number, dy: number
    if (off) [dx, dy] = off
    else {
      const m = mPerDeg(view.center[1])
      const key = `${bid}:${level}`, n = (pasteN.get(key) ?? 0) + 1
      pasteN.set(key, n)
      const sameFloor = !clipboard.from || (clipboard.from.bid === bid && clipboard.from.level === level)
      const k = (sameFloor ? n : n - 1) * 2 // meter; lantai/gedung lain: tempel pertama tepat di posisi asal
      // Gedung lain: pindahkan kelompok ke tengah tampilan (kalau di dalam denah) atau tengah gedung; gedung sama: geser k meter
      const gc = clipCenter(clipboard)
      const other = clipboard.from && clipboard.from.bid !== bid
      const target: Pt = b ? (inRing(view.center, b.outline as Pt[]) ? view.center : center(b.outline as Pt[])) : view.center
      dx = other ? target[0] - gc[0] + k / m.x : k / m.x
      dy = other ? target[1] - gc[1] - k / m.y : -k / m.y
    }
    undoManager.stopCapturing() // ruangan + tangga + pintu + perangkat + kabel = satu undo
    const mv = (p: Pt) => translate([p], dx, dy)[0]
    const shape = b && floorShape(b, level)
    const lvls = floors.map((f) => f.level)
    const roomIdOf: (string | undefined)[] = new Array(clipboard.rooms.length)
    const ids: string[] = []
    data.batch(() => {
      const plainEntries = clipboard.rooms.flatMap((c, i) => (c.kind === 'stair' ? [] : [{ c, i, pts: translate(c.pts, dx, dy) }]))
      const plainFit = plainEntries.filter((e) => isSimpleRing(e.pts) && (!shape || fitsBuilding(e.pts, shape)))
      const plainIds = plainFit.length
        ? data.addRooms(bid, level, plainFit.map(({ c, pts }) => ({ ...c, pts, name: `${c.name} (salin)` })))
        : []
      if (plainIds.length === plainFit.length) plainFit.forEach((e, k) => { roomIdOf[e.i] = plainIds[k] })
      ids.push(...plainIds)
      // tangga: jadi tangga baru dengan rentang lantai yang sama relatif terhadap lantai ini (dipotong ke lantai yang ada)
      clipboard.rooms.forEach((raw, i) => {
        if (raw.kind !== 'stair') return
        const { span = [0, 0], name: _n, kind: _k, ...c } = raw
        const lo = Math.max(level + span[0], Math.min(...lvls)), hi = Math.min(level + span[1], Math.max(...lvls))
        const first = data.addStair(bid, lo, hi, { ...c, pts: translate(c.pts, dx, dy) })
        const sid = first && useDataStore.getState().data?.rooms.features.find((f) => f.properties.id === first)?.properties.stair
        const id = sid && useDataStore.getState().data?.rooms.features.find((f) => f.properties.stair === sid && f.properties.level === level)?.properties.id
        if (id) { roomIdOf[i] = id; ids.push(id) }
      })
      for (const door of clipboard.doors ?? []) {
        const rid = roomIdOf[door.room]
        if (!rid) continue
        const did = data.addDoor(bid, level, rid, mv(door.pt), door.width)
        if (did && (door.open !== undefined || door.flip !== undefined || door.out !== undefined)) {
          data.updateDoor(did, {
            ...(door.open !== undefined ? { open: door.open } : {}),
            ...(door.flip !== undefined ? { flip: door.flip } : {}),
            ...(door.out !== undefined ? { out: door.out } : {}),
          })
        }
      }
      const newDevs = clipboard.devices.map((c) => ({ ...c, pt: mv(c.pt), name: `${c.name} (salin)`, ip: undefined, room: undefined })) // IP baru: salinan tidak boleh bentrok dengan aslinya
      const devIds = data.addDevices(bid, level, newDevs)
      ids.push(...devIds)
      // addDevices membuang yang di luar bentuk lantai tanpa jejak: susun ulang indeks → id dengan saringan yang sama
      let j = 0
      const idOf = newDevs.map((c) => (!shape || inBuilding(c.pt, shape) ? devIds[j++] : undefined))
      data.addLinks((clipboard.links ?? []).flatMap((l) => {
        const a = idOf[l.ai], z = idOf[l.bi]
        return a && z ? [{ a, b: z, kind: l.kind, portA: l.portA, portB: l.portB, via: l.via?.map(mv) }] : []
      }))
    })
    const want = clipboard.rooms.length + clipboard.devices.length
    set({ tool: 'select', selectedIds: ids, notice: !ids.length ? 'Hasil tempel di luar denah gedung' : ids.length < want ? `${want - ids.length} dari ${want} item tidak muat di bentuk lantai ini dan dilewati` : '' })
    undoManager.stopCapturing()
  }

  return {
    editing: false,
    locked: false,
    // Selesai/gagal memulihkan: kembali ke mode edit bila tadi sedang mengedit, supaya panel riwayat tidak hilang
    setLocked: (locked) => {
      if (locked) { lockedFromEdit = get().editing; set({ locked }); get().setEditing(false); return }
      set({ locked })
      if (lockedFromEdit && twinMounted) get().setEditing(true)
      lockedFromEdit = false
    },
    setTwinMounted: (mounted) => {
      twinMounted = mounted
      if (!mounted) lockedFromEdit = false
    },
    mode: 'rooms',
    shape: 'building',
    setShape: (shape) => set({ shape, holeMode: false, tool: 'select', selectedIds: [], draft: [], cursor: null, guides: [], notice: '' }),
    setFloorShape: (pts) => {
      const { bid, level } = here()
      const d = useDataStore.getState().data
      const why = d ? floorOutlineError(d, bid, level, pts) : 'Data belum dimuat'
      if (why) { set({ notice: why }); return false }
      useDataStore.getState().setFloorOutline(bid, level, pts)
      set({ notice: '' })
      return true
    },
    notice: '',
    wallMagnet: true,
    toggleWallMagnet: () => set((s) => ({ wallMagnet: !s.wallMagnet, guides: [], snapLabel: '' })),
    snapOn: true,
    ortho: false,
    numInput: '',
    snapLabel: '',
    snapMark: null,
    fit: 0,
    help: false,
    showDims: true,
    toggleDims: () => set((s) => ({ showDims: !s.showDims })),
    tool: 'select',
    deviceType: 'ap',
    focus: false,
    gridAuto: false,
    // Masuk mode fokus dengan grid mati = grid 1 m dinyalakan (sesuai garis grid yang tampil); keluar = dikembalikan
    toggleFocus: () => set((s) => (!s.editing ? s : !s.focus ? { focus: true, ...(s.grid ? {} : { grid: 1, gridAuto: true }) } : { focus: false, gridAuto: false, ...(s.gridAuto && s.grid === 1 ? { grid: 0 } : {}) })),
    stairKind: 'auto',
    stairRamp: false,
    setStairRamp: (stairRamp) => set({ stairRamp }),
    stairTo: null,
    setStairTo: (stairTo) => set({ stairTo }),
    setStairKind: (stairKind) => set({ stairKind }),
    doorWidth: 0.9,
    setDoorWidth: (doorWidth) => set({ doorWidth }),
    linkKind: 'utp',
    linkFrom: null,
    grid: 0,
    selectedIds: [],
    multiTap: false,
    draft: [],
    cursor: null,
    guides: [],
    clipboard: { rooms: [], devices: [] },
    toolLock: false,
    toggleToolLock: () => set((s) => ({ toolLock: !s.toolLock })),

    setGrid: (grid) => set({ grid, gridAuto: false }), // pilihan manual: tidak dikembalikan saat keluar mode fokus
    setLinkKind: (linkKind) => set({ linkKind }),

    // Klik perangkat pertama = asal, klik kedua = tujuan -> buat kabel
    linkClick: (id) => {
      const { linkFrom, linkKind } = get()
      if (!linkFrom) return set({ linkFrom: id })
      if (id === linkFrom) return set({ linkFrom: null })
      const lid = useDataStore.getState().addLink(linkFrom, id, linkKind)
      // Shift+klik = kipas: asal tetap untuk kabel berikutnya
      set({ ...(mods.shift || get().multiTap ? {} : { linkFrom: null, cursor: null }), selectedIds: lid ? [lid] : [] })
    },

    // Seret kotak: tambah (atau kurangi) isi kotak ke pilihan
    marquee: (b, mode = 'enclosed', op = 'add') => {
      const ids = marqueeIds(b, mode)
      set((s) => ({ selectedIds: op === 'sub' ? s.selectedIds.filter((id) => !ids.includes(id)) : [...new Set([...s.selectedIds, ...ids])] }))
    },

    // Buat gedung dari denah yang digambar, jadikan aktif, lanjut ke mode lantai/ruangan
    toggleSnap: () => set((s) => ({ snapOn: !s.snapOn, snapMark: null, snapLabel: '', guides: [] })),
    toggleOrtho: () => set((s) => ({ ortho: !s.ortho })),
    setSnap: (snapLabel, snapMark) => set({ snapLabel, snapMark }),
    setSnapLabel: (snapLabel) => set({ snapLabel }),
    setNumInput: (numInput) => set({ numInput }),
    setNotice: (notice) => set({ notice }),
    requestFit: () => set((s) => ({ fit: s.fit + 1 })),
    setHelp: (help) => set({ help }),

    toggleLock: () => {
      const rooms = selRooms()
      if (!rooms.length) return
      const lock = !rooms.every((f) => f.properties.locked)
      rooms.forEach((f) => useDataStore.getState().updateRoom(f.properties.id, { locked: lock || undefined }))
    },

    // Ketik ukuran saat menggambar: rect "5x3"; poligon/penggaris "4" (panjang) atau "4a90" (panjang + sudut)
    typeKey: (k) => {
      const { draft, tool, numInput } = get()
      if (!draft.length || !['rect', 'brect', 'stair', 'void', 'poly', 'bpoly', 'ruler', 'split'].includes(tool)) return
      if (k === 'Backspace') return set({ numInput: numInput.slice(0, -1) })
      if (/^[0-9.xXa,]$/.test(k)) set({ numInput: numInput + k.toLowerCase().replace(',', 'x') })
    },

    commitTyped: () => {
      const { draft, tool, numInput, cursor } = get()
      if (!numInput || !draft.length) return
      const nums = numInput.split(/[xa]/).map((v) => parseFloat(v))
      const from = draft[draft.length - 1]
      let p: Pt | null = null
      if (tool === 'rect' || tool === 'brect' || tool === 'stair' || tool === 'void') {
        const w = nums[0], h = Number.isFinite(nums[1]) ? nums[1] : nums[0]
        if (w > 0 && h > 0) {
          const m = mPerDeg(from[1])
          p = [from[0] + (cursor && cursor[0] < from[0] ? -1 : 1) * (w / m.x), from[1] + (cursor && cursor[1] < from[1] ? -1 : 1) * (h / m.y)]
        }
      } else if (nums[0] > 0) {
        const ang = Number.isFinite(nums[1]) ? nums[1] : cursor ? angleDeg(from, cursor) : 0
        p = polar(from, nums[0], ang)
      }
      set({ numInput: '' })
      if (p) get().mapClick(p, true)
      else set({ notice: 'Ukuran tidak valid' })
    },

    holeMode: false,
    startHole: (poly) => { get().setTool(poly ? 'bpoly' : 'brect'); set({ holeMode: true }) },

    newBuilding: (outline) => {
      if (get().holeMode) {
        const b = activeBuilding()
        const ok = !!b && useDataStore.getState().addHole(b.id, outline)
        return set(ok ? { draft: [], cursor: null, guides: [], tool: 'select', holeMode: false, selectedIds: [], notice: '' } : { draft: [], cursor: null, guides: [], notice: 'Halaman dalam harus di dalam denah gedung dan tidak menimpa ruangan, perangkat, atau halaman lain' })
      }
      if (get().shape === 'floor') return set(get().setFloorShape(outline) ? { draft: [], cursor: null, guides: [], tool: 'select', selectedIds: [] } : { draft: [], cursor: null, guides: [] })
      const id = useDataStore.getState().addBuilding('', outline)
      if (!id) return set({ draft: [], cursor: null, guides: [], notice: 'Denah gedung menimpa gedung lain' })
      useMapStore.getState().setBuilding(id)
      set({ draft: [], cursor: null, guides: [], tool: 'select', mode: 'rooms', selectedIds: [], notice: '' })
    },

    setMode: (mode) => set({ holeMode: false, shape: 'building', mode, tool: 'select', selectedIds: [], multiTap: false, draft: [], cursor: null, guides: [], linkFrom: null, notice: '' }),

    setEditing: (editing) => {
      if (!editing) useApPlanner.getState().setPreview(null)
      else if (!get().editing && !get().locked && !lockedFromEdit) beginEdit() // kembali dari kunci pemulihan = sesi yang sama
      set((s) => editing && s.locked ? {} : ({ ...(s.gridAuto && s.grid === 1 ? { grid: 0 } : {}), gridAuto: false, holeMode: false, shape: 'building', help: false, editing, focus: false, mode: 'rooms', notice: '', tool: 'select', selectedIds: [], multiTap: false, draft: [], cursor: null, guides: [], linkFrom: null }))
    },
    setTool: (tool, deviceType) => set((s) => ({ holeMode: false, tool, notice: '', numInput: '', snapMark: null, snapLabel: '', mode: tool === 'brect' || tool === 'bpoly' ? 'building' : s.mode, deviceType: deviceType ?? s.deviceType, draft: [], cursor: null, guides: [], selectedIds: [], multiTap: false, linkFrom: null })),
    select: (selectedIds) => set(selectedIds.length ? { selectedIds } : { selectedIds, multiTap: false }), // pilihan kosong = mode pilih banyak mati
    setMultiTap: (multiTap) => set({ multiTap }),
    toggle: (id) => set((s) => ({ selectedIds: s.selectedIds.includes(id) ? s.selectedIds.filter((i) => i !== id) : [...s.selectedIds, id] })),
    selectAll: () => set({ tool: 'select', selectedIds: [...pickableHere(roomsHere()), ...pickableHere(devicesHere())].map((f) => f.properties.id) }),
    selectNext: (dir) => {
      const ids = [...pickableHere(roomsHere()), ...pickableHere(devicesHere())].map((f) => f.properties.id)
      if (!ids.length) return
      const i = ids.indexOf(get().selectedIds[0])
      set({ tool: 'select', selectedIds: [ids[i < 0 ? (dir > 0 ? 0 : ids.length - 1) : (i + dir + ids.length) % ids.length]] })
    },
    setCursor: (cursor) => set({ cursor }),
    setGuides: (guides) => set({ guides }),
    popDraft: () => set((s) => ({ draft: s.draft.slice(0, -1) })),
    cancelDraft: () => set({ draft: [], cursor: null, guides: [], linkFrom: null, numInput: '', snapMark: null, snapLabel: '' }),

    mapClick: (p) => {
      set({ numInput: '' })
      const { tool, draft, deviceType } = get()
      const { bid, level } = here()
      const data = useDataStore.getState()
      const out = activeBuilding()
      const isBld = tool === 'brect' || tool === 'bpoly'
      if (tool === 'ruler') return set({ draft: draft.length === 1 ? [draft[0], p] : [p], notice: '' })
      if (tool === 'split') { // ujung garis boleh di luar denah: pisau harus melewati ruangan sepenuhnya
        if (!draft.length) return set({ draft: [p], notice: '' })
        return Math.hypot(p[0] - draft[0][0], p[1] - draft[0][1]) < MIN_GAP ? undefined : get().cutRooms(draft[0], p)
      }
      if (!isBld && out && !inBuilding(p, floorShape(out, here().level))) return set({ notice: OUT })
      if (tool === 'door') {
        const t = doorTarget(p, 16) // p sudah menempel di sisi (lihat aim di MapView); toleransi longgar
        const id = t && data.addDoor(bid, level, t.room, t.pt, get().doorWidth)
        return set({ selectedIds: id ? [id] : [], notice: id ? '' : 'Klik di dekat sisi ruangan untuk menaruh pintu' })
      }
      if (tool === 'device') {
        const ids = data.addDevices(bid, level, [{ type: deviceType, pt: p }])
        set({ selectedIds: ids, notice: ids.length ? '' : OUT })
      } else if (tool === 'rect' || tool === 'brect' || tool === 'stair' || tool === 'void') {
        if (!draft.length) return set({ draft: [p], notice: '' })
        const [a] = draft
        // Tangga: klik kedua di titik yang sama (klik ganda) = tangga ukuran ideal di titik itu
        if (tool === 'stair' && Math.hypot((p[0] - a[0]) * mPerDeg(a[1]).x, (p[1] - a[1]) * mPerDeg(a[1]).y) < 0.25) return get().stairHere(a)
        if (Math.abs(p[0] - a[0]) < MIN_GAP || Math.abs(p[1] - a[1]) < MIN_GAP) return
        if (isBld) {
          return get().newBuilding(rectRing(a, p))
        }
        if (tool === 'stair') return get().stairHere(a, p)
        const [id] = data.addRooms(bid, level, [{ pts: rectRing(a, p), ...(tool === 'void' ? { kind: 'void' as const, name: 'Void' } : {}) }])
        if (!id) return set({ draft: [], cursor: null, guides: [], notice: OUT })
        set({ draft: [], cursor: null, guides: [], ...done(), selectedIds: [id] })
      } else if (tool === 'poly' || tool === 'bpoly') {
        const last = draft[draft.length - 1]
        if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < MIN_GAP) return
        set({ draft: [...draft, p], notice: '' })
      }
    },

    stairHere: (a, b) => {
      const { bid, level } = here()
      const data = useDataStore.getState()
      const bd = activeBuilding()
      const clear = { draft: [], cursor: null, guides: [] }
      // Lantai tujuan (bawaan: lantai di atas, atau di bawah kalau ini lantai teratas); lantai di antaranya ikut
      const floors = bd?.floors ?? []
      const want = get().stairTo
      const to = want !== null && want !== level && floors.some((f) => f.level === want) ? want : [level + 1, level - 1].find((l) => floors.some((f) => f.level === l))
      if (to === undefined) return set({ ...clear, notice: 'Tambah lantai lain dulu supaya tangga punya tujuan' })
      const levels = floors.map((f) => f.level).filter((l) => l >= Math.min(level, to) && l <= Math.max(level, to)).sort((x, y) => x - y)
      const rise = stairRiseMax(bid, levels), pref = get().stairKind, ramp = get().stairRamp
      let item: { pts: Pt[]; axis?: boolean; rev?: boolean }
      if (!b) {
        const at = idealStairAt(bd, levels, a, rise, pref, ramp)
        if (!at) return set({ ...clear, notice: 'Tangga ukuran nyaman tidak muat di sini. Klik di tempat yang lebih lapang, atau seret kotak sendiri.' })
        // tangga turun dari lantai ini: titik klik = ujung atas (orang turun mulai dari sini)
        item = to > level ? { pts: at.pts, axis: at.axis } : { pts: at.pts, axis: at.axis, rev: true }
      } else {
        const pts = rectRing(a, b), o = orientStair(pts, null, to > level ? a : b) // naik dari klik pertama ke seberang
        item = { pts: comfortBox(bd, levels, pts, o, rise, pref, ramp, a), ...o }
      }
      const sid = data.addStair(bid, level, to, { ...item, shape: pref, ramp })
      set({ ...clear, ...done(), selectedIds: sid ? [sid] : [], notice: sid ? '' : OUT })
    },

    finishPoly: () => {
      const { draft, tool } = get()
      if (tool === 'stair' && draft.length === 1) return get().stairHere(draft[0]) // klik lalu Enter = tangga ukuran ideal
      if (draft.length < 3) return
      if (!isSimpleRing(draft)) {
        const msg = 'Poligon tidak boleh berpotongan sendiri'
        toast.warning(msg)
        set({ notice: msg })
        return
      }
      const { bid, level } = here()
      const data = useDataStore.getState()
      if (tool === 'bpoly') {
        return get().newBuilding(draft)
      }
      const [id] = data.addRooms(bid, level, [{ pts: draft }])
      set({ draft: [], cursor: null, guides: [], ...done(), selectedIds: id ? [id] : [], notice: id ? '' : OUT })
    },

    copy: () => {
      const rooms = selRooms(), devices = selDevices()
      if (!rooms.length && !devices.length) return
      pasteN.clear()
      set({
        clipboard: {
          // Hanya jenis + ukuran/bentuk (+ bentuk/landai/arah & rentang lantai untuk tangga)
          rooms: (() => {
            const info = stairInfo(useDataStore.getState().data?.rooms.features ?? [])
            return rooms.map((f) => {
              const p = f.properties, lv = info.get(p.id)?.levels ?? [p.level]
              return { pts: ptsOf(f), kind: p.kind, name: p.name, ...(p.kind === 'stair' ? { shape: p.shape, ramp: p.ramp, axis: p.axis, rev: p.rev, span: [lv[0] - p.level, lv[lv.length - 1] - p.level] as [number, number] } : {}) }
            })
          })(),
          devices: devices.map((f) => ({ type: f.properties.type, pt: f.geometry.coordinates as Pt, name: f.properties.name, ip: f.properties.ip, status: f.properties.status })),
          doors: (() => {
            const rx = new Map(rooms.map((f, i) => [f.properties.id, i]))
            return (useDataStore.getState().data?.doors.features ?? []).flatMap((f) => {
              if (!inHere(f)) return []
              const room = rx.get(f.properties.room)
              if (room === undefined) return []
              const p = f.properties
              return [{ room, pt: center(f.geometry.coordinates as Pt[]), width: p.width, ...(p.open !== undefined ? { open: p.open } : {}), ...(p.flip !== undefined ? { flip: p.flip } : {}), ...(p.out !== undefined ? { out: p.out } : {}) }]
            })
          })(),
          // kabel yang kedua ujungnya ikut tersalin (route/label tidak ikut: addLinks tidak memuatnya)
          links: (() => {
            const ix = new Map(devices.map((f, i) => [f.properties.id, i]))
            return (useDataStore.getState().data?.links ?? []).flatMap((l) => {
              const ai = ix.get(l.a), bi = ix.get(l.b)
              return ai === undefined || bi === undefined ? [] : [{ ai, bi, kind: l.kind, ...(l.portA ? { portA: l.portA } : {}), ...(l.portB ? { portB: l.portB } : {}), ...(l.via?.length ? { via: l.via } : {}) }]
            })
          })(),
          from: { bid: activeBuilding()?.id ?? '', level: here().level },
        },
      })
    },

    // Tempel ke gedung + lantai aktif (bisa beda dari asal salinan), bergeser 2 m tiap tempel
    paste: () => pasteBy(),
    pasteInPlace: () => pasteBy([0, 0]),

    cut: () => {
      // ruangan terkunci tidak terhapus, jadi jangan ikut tersalin (tempel akan menggandakannya); tetap terpilih
      const locked = selRooms().filter((f) => f.properties.locked).map((f) => f.properties.id)
      if (locked.length) set({ selectedIds: get().selectedIds.filter((id) => !locked.includes(id)) })
      if (selRooms().length || selDevices().length) { get().copy(); get().deleteSelected() }
      if (locked.length) set({ selectedIds: locked, notice: 'Ruangan terkunci tidak dipotong (tekan L untuk membuka kunci)' })
    },

    duplicate: () => {
      const before = get().selectedIds
      if (!selRooms().length && !selDevices().length) return
      get().copy()
      const gc = clipCenter(get().clipboard)
      const memo = dupMemo
      const same = memo && memo.ids.length === before.length && before.every((id) => memo.ids.includes(id))
      pasteBy(same ? [gc[0] - memo.gc[0], gc[1] - memo.gc[1]] : undefined)
      dupMemo = { ids: get().selectedIds, gc }
    },

    invertSelection: () => {
      const sel = new Set(get().selectedIds)
      set({ tool: 'select', selectedIds: [...pickableHere(roomsHere()), ...pickableHere(devicesHere())].map((f) => f.properties.id).filter((id) => !sel.has(id)) })
    },

    // Isi ruangan terpilih: perangkat di dalamnya + pintunya
    selectRoomContents: () => {
      const rooms = selRooms()
      if (!rooms.length) return
      const rings = rooms.map(ptsOf), rid = new Set(rooms.map((f) => f.properties.id))
      const doors = (useDataStore.getState().data?.doors.features ?? []).filter((f) => inHere(f) && rid.has(f.properties.room))
      const ids = [...pickableHere(devicesHere()).filter((f) => rings.some((r) => pointInRing(f.geometry.coordinates as Pt, r))), ...pickableHere(doors)].map((f) => f.properties.id)
      set({ tool: 'select', selectedIds: ids, notice: ids.length ? '' : 'Ruangan terpilih tidak berisi perangkat atau pintu' })
    },

    deleteSelected: () => {
      const locked = selRooms().filter((f) => f.properties.locked).map((f) => f.properties.id)
      // hapus tangga = hapus salinannya di semua lantai
      const rooms = useDataStore.getState().data?.rooms.features ?? []
      const sel = get().selectedIds
      const sids = new Set(sel.flatMap((id) => { const p = rooms.find((f) => f.properties.id === id)?.properties; return p?.kind === 'stair' && !p.locked && p.stair ? [p.stair] : [] }))
      const whole = rooms.filter((f) => f.properties.kind === 'stair' && f.properties.stair && sids.has(f.properties.stair)).map((f) => f.properties.id)
      const extra = [...whole].filter((id) => !sel.includes(id) && !rooms.find((f) => f.properties.id === id)?.properties.locked)
      undoManager.stopCapturing()
      useDataStore.getState().removeItems([...sel, ...extra])
      undoManager.stopCapturing()
      const top = undoManager.undoStack.at(-1)
      // Hapus lewat editor = edit lokal di Yjs (LOCAL), jadi Ctrl+Z / undo aman; yang terkunci tidak ikut terhapus
      const gone = [...sel, ...extra].filter((id) => !locked.includes(id))
      if (gone.length) toast.info(`${gone.length} item dihapus`, { action: { label: 'Urungkan', onClick: () => {
        // hanya urungkan kalau hapus ini masih di puncak stack; kalau sudah ada edit lain, jangan batalkan edit itu
        if (top && undoManager.undoStack.at(-1) === top) undo()
        else toast.info('Tidak bisa diurungkan: sudah ada perubahan setelahnya')
      } } })
      const msg = [locked.length ? 'Ruangan terkunci tidak dihapus (tekan L untuk membuka kunci)' : '', extra.length ? `${extra.length} salinan tangga di lantai lain ikut terhapus (undo: Ctrl+Z)` : ''].filter(Boolean).join(', ')
      set({ selectedIds: locked, notice: msg })
    },

    nudge: (dxM, dyM) => {
      const m = mPerDeg(view.center[1])
      const dx = dxM / m.x, dy = dyM / m.y
      const data = useDataStore.getState()
      const b = activeBuilding()
      if (get().mode === 'building' && get().shape === 'floor') {
        const o = b?.floors.find((f) => f.level === here().level)?.outline as Pt[] | undefined
        return o ? void get().setFloorShape(translate(o, dx, dy)) : set({ notice: NO_OWN })
      }
      if (get().mode === 'building' && b) return data.setOutline(b.id, translate(b.outline, dx, dy), (p) => [p[0] + dx, p[1] + dy])
      const rooms = movable()
      // perangkat terpilih yang tidak ikut ruangan terpilih (yang di dalamnya sudah ikut lewat setPts)
      const dev = selDevices().filter((f) => !rooms.some((r) => pointInRing(f.geometry.coordinates as Pt, ptsOf(r))))
      if (rooms.length) data.setPts(rooms.map((f) => [f.properties.id, translate(ptsOf(f), dx, dy)]), (p) => [p[0] + dx, p[1] + dy])
      if (dev.length && !data.moveDevices(dev.map((f) => [f.properties.id, translate([f.geometry.coordinates as Pt], dx, dy)[0]]))) set({ notice: 'Perangkat tidak bisa keluar dari denah gedung' })
    },

    rotate: (deg) => transform((p, c) => rotatePt(p, c, deg)),
    flip: (axis) => transform((p, c) => flipPt(p, c, axis)),

    // Ruangan (kotak batas) + perangkat lepas (titik); perangkat di dalam ruangan terpilih ikut ruangannya
    arrange: (k) => {
      const { rooms, devices } = arrangeItems(get().selectedIds)
      const items = [...rooms.map((f) => ({ id: f.properties.id, pts: ptsOf(f), dev: false })), ...devices.map((f) => ({ id: f.properties.id, pts: [f.geometry.coordinates as Pt], dev: true }))].map((i) => ({ ...i, b: bbox(i.pts) }))
      if (items.length < (k === 'distH' || k === 'distV' ? 3 : 2)) return
      const d: Record<string, Pt> = {}
      const all = bbox(items.flatMap((i) => i.pts))
      const mid = (a: number, b: number) => (a + b) / 2
      if (k === 'distH' || k === 'distV') {
        const h = k === 'distH'
        const lo = (b: Box) => (h ? b.minX : b.minY), hi = (b: Box) => (h ? b.maxX : b.maxY)
        const sorted = [...items].sort((a, b) => lo(a.b) - lo(b.b))
        const gap = (hi(all) - lo(all) - sorted.reduce((s, i) => s + hi(i.b) - lo(i.b), 0)) / Math.max(1, sorted.length - 1)
        let pos = lo(all)
        for (const i of sorted) { const delta = pos - lo(i.b); d[i.id] = h ? [delta, 0] : [0, delta]; pos += hi(i.b) - lo(i.b) + gap }
      } else {
        for (const i of items) {
          d[i.id] = [
            k === 'left' ? all.minX - i.b.minX : k === 'right' ? all.maxX - i.b.maxX : k === 'cx' ? mid(all.minX, all.maxX) - mid(i.b.minX, i.b.maxX) : 0,
            k === 'bottom' ? all.minY - i.b.minY : k === 'top' ? all.maxY - i.b.maxY : k === 'cy' ? mid(all.minY, all.maxY) - mid(i.b.minY, i.b.maxY) : 0,
          ]
        }
      }
      const data = useDataStore.getState(), rs = items.filter((i) => !i.dev), ds = items.filter((i) => i.dev)
      undoManager.stopCapturing() // ruangan + perangkat = satu undo
      let movedOk = true
      data.batch(() => {
        if (rs.length) data.setPts(rs.map((i) => [i.id, translate(i.pts, d[i.id][0], d[i.id][1])]), (p, id) => [p[0] + d[id][0], p[1] + d[id][1]])
        if (ds.length) movedOk = data.moveDevices(ds.map((i) => [i.id, [i.pts[0][0] + d[i.id][0], i.pts[0][1] + d[i.id][1]]]))
      })
      if (!movedOk) set({ notice: 'Perangkat tidak bisa keluar dari denah gedung' })
      undoManager.stopCapturing()
    },

    // Gabungkan ruangan terpilih (satu lantai, harus bersentuhan/bertumpuk) jadi satu ruangan
    mergeRooms: () => {
      const sel = selRooms()
      if (sel.length < 2) return set({ notice: 'Pilih minimal 2 ruangan untuk digabung' })
      const id = useDataStore.getState().mergeRooms(sel.map((f) => f.properties.id))
      set(id ? { selectedIds: [id], notice: '' } : { notice: 'Tidak bisa digabung: ruangan harus bersentuhan/bertumpuk dan tidak terkunci' })
    },

    cutRooms: (a, b) => {
      const { selectedIds } = get()
      const ids = cutTargets(roomsHere(), a, b, selectedIds)
      if (!ids.length) return set({ draft: [], cursor: null, guides: [], notice: 'Garis potong tidak menembus ruangan mana pun' })
      const res = useDataStore.getState().splitRooms(ids.map((id) => ({ id, a, b })))
      const pieces = res.flatMap((r) => (r.ok ? r.ids : []))
      const bad = res.flatMap((r) => (r.ok ? [] : [r.reason]))
      // terkunci: pilihan dikosongkan, kalau tidak potongan berikutnya hanya boleh mengenai kepingan ini (cutTargets)
      set({ draft: [], cursor: null, guides: [], numInput: '', ...(pieces.length ? (get().toolLock ? { selectedIds: [] } : { tool: 'select' as const, selectedIds: pieces }) : {}), notice: bad.join(', ') })
    },

    // Samakan lebar/tinggi semua ruangan terpilih dengan yang pertama dipilih
    matchSize: (dim) => {
      const sel = selRooms()
      if (sel.length < 2) return
      const ref = sizeM(ptsOf(sel[0]))
      useDataStore.getState().setPts(sel.slice(1).map((f) => {
        const s = sizeM(ptsOf(f))
        return [f.properties.id, resizeToM(ptsOf(f), dim === 'w' ? ref.w : s.w, dim === 'h' ? ref.h : s.h)]
      }))
    },
  }
})

// Posisi pointer di peta, dipisah dari store editor supaya hanya HUD yang ikut render ulang
export const usePointer = create<{ p: Pt | null }>(() => ({ p: null }))

// Field yang berubah di setiap gerakan mouse. Panel & toolbar memakai useEditorStable supaya tidak ikut render ulang saat kursor bergerak.
const VOLATILE = ['cursor', 'guides', 'snapLabel', 'snapMark'] as const
type Stable = Omit<EditorState, (typeof VOLATILE)[number]>
export const useEditorStable = () => useEditor(useShallow((s): Stable => {
  const { cursor: _c, guides: _g, snapLabel: _l, snapMark: _m, ...rest } = s
  return rest
}))

// "Pilih banyak" (ponsel) mati setiap kali pilihan jadi kosong, dari jalur mana pun (hapus, toggle terakhir, prune di bawah)
useEditor.subscribe((s) => { if (s.multiTap && !s.selectedIds.length) useEditor.setState({ multiTap: false }) })

// Data berubah (undo, hapus oleh orang lain, potong/gabung): buang id terpilih yang objeknya sudah tidak ada
useDataStore.subscribe((s, prev) => {
  const d = s.data, sel = useEditor.getState().selectedIds
  if (!d || d === prev.data || !sel.length) return
  const ids = new Set<string>([...d.rooms.features, ...d.devices.features, ...d.doors.features].map((f) => f.properties.id))
  d.links.forEach((l) => ids.add(l.id))
  const keep = sel.filter((id) => ids.has(id))
  if (keep.length !== sel.length) useEditor.setState({ selectedIds: keep })
})
