import { create } from 'zustand'
import { useShallow } from 'zustand/react/shallow'
import { angleDeg, bbox, center, flipPt, floorShape, inBuilding, inRing, nearestOnRing, orientStair, pointInRing, polar, mPerDeg, open, pointBox, rectRing, resizeToM, rotatePt, sizeM, snapBox, snapTol, translate, type Box, type Guide, type Pt } from './geo'
import { useDataStore, type NewDevice, type NewRoom } from './dataStore'
import { undo, undoManager } from './collab'
import { toast } from './components/ui/Toast'
import { stairInfo } from './stairs'
import { floorBelow, floorOutlineError } from './dataFloor'
import { cutTargets } from './split'
import { categoryOf, isPickable } from './editorLayers'
import { useMapStore } from './store'
import type { DeviceType, LinkKind, StairShape } from './types'

export type Tool = 'select' | 'rect' | 'poly' | 'device' | 'link' | 'brect' | 'bpoly' | 'ruler' | 'door' | 'stair' | 'void' | 'split' | 'pin' // brect/bpoly = gambar denah gedung baru
export type Mode = 'rooms' | 'building'
export type Shape = 'building' | 'floor' // mode building: yang digambar/diubah = denah gedung, atau bentuk lantai aktif (Floor.outline)
export type Arrange = 'left' | 'cx' | 'right' | 'top' | 'cy' | 'bottom' | 'distH' | 'distV'

interface EditorState {
  editing: boolean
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
  stairKind: StairShape // bentuk tangga baru
  stairRamp: boolean // tangga baru berupa landai (ramp)
  setStairRamp: (v: boolean) => void
  stairTo: number | null // lantai tujuan tangga baru; null = otomatis (lantai atas, kalau tidak ada lantai bawah)
  setStairTo: (l: number | null) => void
  setStairKind: (k: StairShape) => void
  doorWidth: number // lebar pintu baru (m)
  setDoorWidth: (w: number) => void
  linkKind: LinkKind
  linkFrom: string | null // perangkat asal kabel yang sedang dibuat
  grid: number // ukuran grid dalam meter, 0 = mati
  selectedIds: string[] // id ruangan, perangkat, dan/atau kabel
  draft: Pt[] // titik yang sudah diklik saat menggambar
  cursor: Pt | null // posisi mouse untuk pratinjau
  guides: Guide[] // garis bantu (snap) yang sedang tampil
  clipboard: { rooms: (NewRoom & { span?: [number, number] })[]; devices: NewDevice[]; from?: { bid: string; level: number } } // span: lantai bawah/atas tangga relatif terhadap lantai salinan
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
  marquee: (b: Box) => void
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
  duplicate: () => void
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
const inHere = (f: { properties: { building: string; level: number } }) => {
  const { bid, level } = here()
  return f.properties.building === bid && f.properties.level === level
}
export const roomsHere = () => (useDataStore.getState().data?.rooms.features ?? []).filter(inHere)
export const devicesHere = () => (useDataStore.getState().data?.devices.features ?? []).filter(inHere)
// Layer tersembunyi/terkunci (src/editorLayers.ts) tidak ikut pilih semua, Tab, dan kotak pilih
const pickableHere = <T extends { properties: object }>(fs: T[]) => fs.filter((f) => isPickable(categoryOf(f)))

const OUT = 'Di luar denah gedung'
const NO_OWN = 'Lantai ini mengikuti denah gedung: buat bentuk sendiri dulu (Struktur → Bentuk lantai)'
export const activeBuilding = () => useDataStore.getState().data?.buildings.find((b) => b.id === useMapStore.getState().buildingId)

// Kotak target snap. Mode gedung / gambar gedung: denah gedung lain. Selain itu: denah gedung aktif + ruangan lain di lantai ini.
// Menggambar/mengubah denah gedung (bukan bentuk lantai): target = gedung lain
const aimsBuildings = () => { const { mode, tool, shape } = useEditor.getState(); return shape !== 'floor' && (mode === 'building' || tool === 'brect' || tool === 'bpoly') }
// Bentuk lantai di bawah lantai aktif (onion skin); undefined = tidak ada
const belowRing = (b: NonNullable<ReturnType<typeof activeBuilding>>) => { const l = floorBelow(b, here().level); return l === undefined ? undefined : floorShape(b, l).outline }
export const othersBoxes = (exclude: string[]): Box[] => {
  const data = useDataStore.getState().data
  if (aimsBuildings()) return (data?.buildings ?? []).filter((b) => !exclude.includes(b.id)).map((b) => bbox(b.outline))
  const b = activeBuilding()
  const below = b && belowRing(b)
  return [...(b ? [bbox(b.outline)] : []), ...(useEditor.getState().shape === 'floor' && below ? [bbox(below)] : []), ...roomsHere().filter((f) => !exclude.includes(f.properties.id)).map((f) => bbox(open(f.geometry.coordinates[0])))]
}

// Penyedia target snap tambahan dari fitur lain (mis. onion skin lantai bawah): push saat aktif, splice saat berhenti.
// Dibaca tiap snap, jadi penyedia sendiri yang memeriksa mode/alat bila perlu.
export interface SnapProvider { boxes(): Box[]; points(): { p: Pt; label: string }[] }
export const snapProviders: SnapProvider[] = []

// Target panduan sejajar: kotak (othersBoxes) + perangkat lantai ini sebagai titik. Perangkat yang ikut bergerak (id terpilih, atau di dalam ruangan terpilih) bukan target.
export const alignTargets = (exclude: string[]): Box[] => {
  const extra = snapProviders.flatMap((s) => s.boxes())
  if (aimsBuildings()) return [...othersBoxes(exclude), ...extra]
  const moving = roomsHere().filter((f) => exclude.includes(f.properties.id)).map((f) => open(f.geometry.coordinates[0]))
  const devs = devicesHere().filter((f) => !exclude.includes(f.properties.id) && !moving.some((r) => pointInRing(f.geometry.coordinates as Pt, r)))
  return [...othersBoxes(exclude), ...devs.map((f) => pointBox(f.geometry.coordinates as Pt)), ...extra]
}

// Tombol pengubah yang sedang ditekan (diisi listener global di EditorPanel)
export const mods = { alt: false, shift: false }
const snapActive = () => useEditor.getState().snapOn && !mods.alt

// Titik di sisi ruangan terdekat dari p (dalam jarak snap), untuk menaruh pintu
export function doorTarget(p: Pt, zoom: number): { pt: Pt; room: string } | null {
  let best: { pt: Pt; room: string; d: number } | null = null
  for (const f of roomsHere()) {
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
export function snapMove(box: Box, exclude: string[], zoom: number) {
  if (!snapActive()) return { dx: 0, dy: 0, guides: [] as Guide[] }
  const s = snapBox(box, alignTargets(exclude), snapTol(zoom))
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
export function wallSnap(p: Pt, tolDeg: number, gapM = WALL_GAP): { pt: Pt; a: Pt; b: Pt } | null {
  const { bid, level } = here()
  const d = useDataStore.getState().data
  const bd = d?.buildings.find((b) => b.id === bid)
  if (!d || !bd) return null
  const rings: Pt[][] = [floorShape(bd, level).outline, ...((bd.holes ?? []) as Pt[][]), ...d.rooms.features.filter((f) => f.properties.building === bid && f.properties.level === level).map((f) => open(f.geometry.coordinates[0]))]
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
export function devicePt(raw: Pt, zoom: number, exclude: string[] = []): { p: Pt; guides: Guide[]; label: string } {
  if (useEditor.getState().wallMagnet && snapActive()) {
    const w = wallSnap(raw, snapTol(zoom) * 1.5, 0.25)
    if (w) return { p: w.pt, guides: [{ kind: 'size', line: [w.a, w.b] }], label: 'Tembok' }
  }
  // Panduan sejajar dengan ruangan/perangkat lain (Alt = lewati); sumbu yang tidak kena ikut grid
  const a = snapMove(pointBox(raw), exclude, zoom)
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

export const useEditor = create<EditorState>((set, get) => {
  const selRooms = () => roomsHere().filter((f) => get().selectedIds.includes(f.properties.id))
  const selDevices = () => devicesHere().filter((f) => get().selectedIds.includes(f.properties.id))
  const ptsOf = (f: ReturnType<typeof selRooms>[number]) => open(f.geometry.coordinates[0])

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

  return {
    editing: false,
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
    stairKind: 'straight',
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
    draft: [],
    cursor: null,
    guides: [],
    clipboard: { rooms: [], devices: [] },

    setGrid: (grid) => set({ grid, gridAuto: false }), // pilihan manual: tidak dikembalikan saat keluar mode fokus
    setLinkKind: (linkKind) => set({ linkKind }),

    // Klik perangkat pertama = asal, klik kedua = tujuan -> buat kabel
    linkClick: (id) => {
      const { linkFrom, linkKind } = get()
      if (!linkFrom) return set({ linkFrom: id })
      if (id === linkFrom) return set({ linkFrom: null })
      const lid = useDataStore.getState().addLink(linkFrom, id, linkKind)
      set({ linkFrom: null, cursor: null, selectedIds: lid ? [lid] : [] })
    },

    // Seret kotak: tambahkan ruangan yang terlingkup penuh dan perangkat di dalam kotak
    marquee: (b) => {
      const inside = (x: Box) => x.minX >= b.minX && x.maxX <= b.maxX && x.minY >= b.minY && x.maxY <= b.maxY
      const ids = [
        ...pickableHere(roomsHere()).filter((f) => inside(bbox(open(f.geometry.coordinates[0])))).map((f) => f.properties.id),
        ...pickableHere(devicesHere()).filter((f) => inside(pointBox(f.geometry.coordinates as Pt))).map((f) => f.properties.id),
      ]
      set((s) => ({ selectedIds: [...new Set([...s.selectedIds, ...ids])] }))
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

    setMode: (mode) => set({ holeMode: false, shape: 'building', mode, tool: 'select', selectedIds: [], draft: [], cursor: null, guides: [], linkFrom: null, notice: '' }),

    setEditing: (editing) => set((s) => ({ ...(s.gridAuto && s.grid === 1 ? { grid: 0 } : {}), gridAuto: false, holeMode: false, shape: 'building', help: false, editing, focus: false, mode: 'rooms', notice: '', tool: 'select', selectedIds: [], draft: [], cursor: null, guides: [], linkFrom: null })),
    setTool: (tool, deviceType) => set((s) => ({ holeMode: false, tool, notice: '', numInput: '', snapMark: null, snapLabel: '', mode: tool === 'brect' || tool === 'bpoly' ? 'building' : s.mode, deviceType: deviceType ?? s.deviceType, draft: [], cursor: null, guides: [], selectedIds: [], linkFrom: null })),
    select: (selectedIds) => set({ selectedIds }),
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
        const t = doorTarget(p, 30) // p sudah menempel di sisi (lihat aim di MapView); toleransi longgar
        const id = t && data.addDoor(bid, level, t.room, t.pt, get().doorWidth)
        return set({ selectedIds: id ? [id] : [], notice: id ? '' : 'Klik di dekat sisi ruangan untuk menaruh pintu' })
      }
      if (tool === 'device') {
        const ids = data.addDevices(bid, level, [{ type: deviceType, pt: p }])
        set({ selectedIds: ids, notice: ids.length ? '' : OUT })
      } else if (tool === 'rect' || tool === 'brect' || tool === 'stair' || tool === 'void') {
        if (!draft.length) return set({ draft: [p], notice: '' })
        const [a] = draft
        if (Math.abs(p[0] - a[0]) < MIN_GAP || Math.abs(p[1] - a[1]) < MIN_GAP) return
        if (isBld) {
          return get().newBuilding(rectRing(a, p))
        }
        if (tool === 'stair') {
          // Tangga dari lantai ini sampai lantai tujuan (bawaan: lantai di atas, atau di bawah kalau ini lantai teratas); lantai di antaranya ikut
          const floors = activeBuilding()?.floors ?? []
          const want = get().stairTo
          const to = want !== null && want !== level && floors.some((f) => f.level === want) ? want : [level + 1, level - 1].find((l) => floors.some((f) => f.level === l))
          if (to === undefined) return set({ draft: [], cursor: null, guides: [], notice: 'Tambah lantai lain dulu supaya tangga punya tujuan' })
          const pts = rectRing(a, p)
          const sid = data.addStair(bid, level, to, { pts, shape: get().stairKind, ramp: get().stairRamp, ...orientStair(pts, null, to > level ? a : p) }) // naik dari klik pertama ke seberang
          return set({ draft: [], cursor: null, guides: [], tool: 'select', selectedIds: sid ? [sid] : [], notice: sid ? '' : OUT })
        }
        const [id] = data.addRooms(bid, level, [{ pts: rectRing(a, p), ...(tool === 'void' ? { kind: 'void' as const, name: 'Void' } : {}) }])
        if (!id) return set({ draft: [], cursor: null, guides: [], notice: OUT })
        set({ draft: [], cursor: null, guides: [], tool: 'select', selectedIds: [id] })
      } else if (tool === 'poly' || tool === 'bpoly') {
        const last = draft[draft.length - 1]
        if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < MIN_GAP) return
        set({ draft: [...draft, p], notice: '' })
      }
    },

    finishPoly: () => {
      const { draft, tool } = get()
      if (draft.length < 3) return
      const { bid, level } = here()
      const data = useDataStore.getState()
      if (tool === 'bpoly') {
        return get().newBuilding(draft)
      }
      const [id] = data.addRooms(bid, level, [{ pts: draft }])
      set({ draft: [], cursor: null, guides: [], tool: 'select', selectedIds: id ? [id] : [], notice: id ? '' : OUT })
    },

    copy: () => {
      const rooms = selRooms(), devices = selDevices()
      if (!rooms.length && !devices.length) return
      pasteN.clear()
      set({
        clipboard: {
          // Hanya jenis + ukuran/bentuk (+ bentuk/landai/arah & rentang lantai untuk tangga); hubungan logika (links) tidak ikut disalin
          rooms: (() => {
            const info = stairInfo(useDataStore.getState().data?.rooms.features ?? [])
            return rooms.map((f) => {
              const p = f.properties, lv = info.get(p.id)?.levels ?? [p.level]
              return { pts: ptsOf(f), kind: p.kind, name: p.name, ...(p.kind === 'stair' ? { shape: p.shape, ramp: p.ramp, axis: p.axis, rev: p.rev, span: [lv[0] - p.level, lv[lv.length - 1] - p.level] as [number, number] } : {}) }
            })
          })(),
          devices: devices.map((f) => ({ type: f.properties.type, pt: f.geometry.coordinates as Pt, name: f.properties.name, ip: f.properties.ip, status: f.properties.status })),
          from: { bid: activeBuilding()?.id ?? '', level: here().level },
        },
      })
    },

    // Tempel ke gedung + lantai aktif (bisa beda dari asal salinan), bergeser 2 m tiap tempel
    paste: () => {
      const { clipboard } = get()
      if (!clipboard.rooms.length && !clipboard.devices.length) return
      const { bid, level } = here()
      const m = mPerDeg(view.center[1])
      const key = `${bid}:${level}`, n = (pasteN.get(key) ?? 0) + 1
      pasteN.set(key, n)
      const sameFloor = !clipboard.from || (clipboard.from.bid === bid && clipboard.from.level === level)
      const k = (sameFloor ? n : n - 1) * 2 // meter; lantai/gedung lain: tempel pertama tepat di posisi asal
      const data = useDataStore.getState()
      const b = activeBuilding()
      const floors = b?.floors ?? []
      // Gedung lain: pindahkan kelompok ke tengah tampilan (kalau di dalam denah) atau tengah gedung; gedung sama: geser k meter
      const all = [...clipboard.rooms.flatMap((c) => c.pts), ...clipboard.devices.map((c) => c.pt)]
      const gc = center(all)
      const other = clipboard.from && clipboard.from.bid !== bid
      const target: Pt = b ? (inRing(view.center, b.outline as Pt[]) ? view.center : center(b.outline as Pt[])) : view.center
      const dx = other ? target[0] - gc[0] + k / m.x : k / m.x, dy = other ? target[1] - gc[1] - k / m.y : -k / m.y
      const mv = (p: Pt) => translate([p], dx, dy)[0]
      // tangga: jadi tangga baru dengan rentang lantai yang sama relatif terhadap lantai ini (dipotong ke lantai yang ada)
      const stairs = clipboard.rooms.filter((c) => c.kind === 'stair')
      const lvls = floors.map((f) => f.level)
      const ids = [
        ...data.addRooms(bid, level, clipboard.rooms.filter((c) => c.kind !== 'stair').map((c) => ({ ...c, pts: translate(c.pts, dx, dy), name: `${c.name} (salin)` }))),
        ...stairs.flatMap(({ span = [0, 0], name: _n, kind: _k, ...c }) => {
          const lo = Math.max(level + span[0], Math.min(...lvls)), hi = Math.min(level + span[1], Math.max(...lvls))
          const first = data.addStair(bid, lo, hi, { ...c, pts: translate(c.pts, dx, dy) })
          const sid = first && useDataStore.getState().data?.rooms.features.find((f) => f.properties.id === first)?.properties.stair
          const id = sid && useDataStore.getState().data?.rooms.features.find((f) => f.properties.stair === sid && f.properties.level === level)?.properties.id
          return id ? [id] : []
        }),
        ...data.addDevices(bid, level, clipboard.devices.map((c) => ({ ...c, pt: mv(c.pt), name: `${c.name} (salin)`, ip: undefined, room: undefined }))), // IP baru: salinan tidak boleh bentrok dengan aslinya
      ]
      const want = clipboard.rooms.length + clipboard.devices.length
      set({ tool: 'select', selectedIds: ids, notice: !ids.length ? 'Hasil tempel di luar denah gedung' : ids.length < want ? `${want - ids.length} dari ${want} item tidak muat di bentuk lantai ini dan dilewati` : '' })
    },

    duplicate: () => { get().copy(); get().paste() },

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
      const msg = [locked.length ? 'Ruangan terkunci tidak dihapus (tekan L untuk membuka kunci)' : '', extra.length ? `${extra.length} salinan tangga di lantai lain ikut terhapus (undo: Ctrl+Z)` : ''].filter(Boolean).join(' · ')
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

    arrange: (k) => {
      const sel = selRooms()
      if (sel.length < 2) return
      const items = sel.map((f) => ({ id: f.properties.id, pts: ptsOf(f), b: bbox(ptsOf(f)) }))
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
      useDataStore.getState().setPts(items.map((i) => [i.id, translate(i.pts, d[i.id][0], d[i.id][1])]), (p, id) => [p[0] + d[id][0], p[1] + d[id][1]])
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
      set({ draft: [], cursor: null, guides: [], numInput: '', ...(pieces.length ? { tool: 'select' as const, selectedIds: pieces } : {}), notice: bad.join(' · ') })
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

// Data berubah (undo, hapus oleh orang lain, potong/gabung): buang id terpilih yang objeknya sudah tidak ada
useDataStore.subscribe((s, prev) => {
  const d = s.data, sel = useEditor.getState().selectedIds
  if (!d || d === prev.data || !sel.length) return
  const ids = new Set<string>([...d.rooms.features, ...d.devices.features, ...d.doors.features].map((f) => f.properties.id))
  d.links.forEach((l) => ids.add(l.id))
  const keep = sel.filter((id) => ids.has(id))
  if (keep.length !== sel.length) useEditor.setState({ selectedIds: keep })
})
