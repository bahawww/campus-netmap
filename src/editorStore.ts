import { create } from 'zustand'
import { angleDeg, bbox, center, flipPt, inRing, nearestOnRing, pointInRing, polar, mPerDeg, open, pointBox, rectRing, resizeToM, rotatePt, sizeM, snapBox, snapTol, stripRing, translate, type Box, type Guide, type Pt } from './geo'
import { useDataStore, type NewDevice, type NewRoom } from './dataStore'
import { useMapStore } from './store'
import type { DeviceType, LinkKind } from './types'

export type Tool = 'select' | 'rect' | 'poly' | 'device' | 'link' | 'brect' | 'bpoly' | 'ruler' | 'door' | 'stair' | 'stairp' | 'void' // brect/bpoly = gambar denah gedung baru
export type Mode = 'rooms' | 'building'
export type Arrange = 'left' | 'cx' | 'right' | 'top' | 'cy' | 'bottom' | 'distH' | 'distV'

interface EditorState {
  editing: boolean
  mode: Mode // rooms: edit lantai/ruangan/perangkat, building: edit denah gedung aktif
  notice: string
  tool: Tool
  deviceType: DeviceType // jenis perangkat yang ditaruh oleh alat 'device'
  focus: boolean // mode fokus: peta dasar diganti kanvas gambar (grid + penggaris) untuk satu gedung
  toggleFocus: () => void
  stairWidth: number // lebar tangga belok (m)
  setStairWidth: (w: number) => void
  doorWidth: number // lebar pintu baru (m)
  setDoorWidth: (w: number) => void
  linkKind: LinkKind
  linkFrom: string | null // perangkat asal kabel yang sedang dibuat
  grid: number // ukuran grid dalam meter, 0 = mati
  selectedIds: string[] // id ruangan, perangkat, dan/atau kabel
  draft: Pt[] // titik yang sudah diklik saat menggambar
  cursor: Pt | null // posisi mouse untuk pratinjau
  guides: Guide[] // garis bantu (snap) yang sedang tampil
  clipboard: { rooms: NewRoom[]; devices: NewDevice[] }
  newBuilding: (outline: Pt[]) => void
  snapOn: boolean // snap ke objek/garis bantu/grid (tahan Alt = mati sementara)
  ortho: boolean // arah dikunci kelipatan 45 derajat saat menggambar (Shift = sementara)
  numInput: string // ukuran yang diketik saat menggambar (mis. 5x3 atau 4a90)
  snapLabel: string
  snapMark: Pt | null
  fit: number
  help: boolean
  toggleSnap: () => void
  toggleOrtho: () => void
  setSnap: (label: string, mark: Pt | null) => void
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
}

// Klik di peta sesudah drag handle jangan dianggap klik kosong (membatalkan pilihan)
let lastDragEnd = 0
export const markDragEnd = () => { lastDragEnd = Date.now() }
export const justDragged = () => Date.now() - lastDragEnd < 300

// Titik tengah tampilan peta, dipakai sebagai lokasi gedung baru
export const view = { center: [0, 0] as Pt }

const MIN_GAP = 1e-6 // ~10 cm: klik ganda tidak menambah titik kembar
let pasteN = 0

const here = () => {
  const { buildingId, level } = useMapStore.getState()
  return { bid: buildingId, level }
}
const inHere = (f: { properties: { building: string; level: number } }) => {
  const { bid, level } = here()
  return f.properties.building === bid && f.properties.level === level
}
const roomsHere = () => (useDataStore.getState().data?.rooms.features ?? []).filter(inHere)
const devicesHere = () => (useDataStore.getState().data?.devices.features ?? []).filter(inHere)

const OUT = 'Di luar denah gedung'
export const activeBuilding = () => useDataStore.getState().data?.buildings.find((b) => b.id === useMapStore.getState().buildingId)

// Kotak target snap. Mode gedung / gambar gedung: denah gedung lain. Selain itu: denah gedung aktif + ruangan lain di lantai ini.
export const othersBoxes = (exclude: string[]): Box[] => {
  const { mode, tool } = useEditor.getState()
  const data = useDataStore.getState().data
  if (mode === 'building' || tool === 'brect' || tool === 'bpoly') return (data?.buildings ?? []).filter((b) => !exclude.includes(b.id)).map((b) => bbox(b.outline))
  const b = activeBuilding()
  return [...(b ? [bbox(b.outline)] : []), ...roomsHere().filter((f) => !exclude.includes(f.properties.id)).map((f) => bbox(open(f.geometry.coordinates[0])))]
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

const gridV = (v: number, step: number) => Math.round(v / step) * step

// Titik ke grid (kalau grid aktif)
export function gridPt(p: Pt): Pt {
  const g = useEditor.getState().grid
  if (!g || !snapActive()) return p
  const m = mPerDeg(view.center[1])
  return [gridV(p[0], g / m.x), gridV(p[1], g / m.y)]
}

// Snap kotak: garis bantu ke ruangan lain dulu; sumbu yang tidak kena garis bantu ikut grid (sudut kiri-bawah kotak)
export function snapMove(box: Box, exclude: string[], zoom: number) {
  if (!snapActive()) return { dx: 0, dy: 0, guides: [] as Guide[] }
  const s = snapBox(box, othersBoxes(exclude), snapTol(zoom))
  let { dx, dy } = s
  const g = useEditor.getState().grid
  if (g) {
    const m = mPerDeg(view.center[1])
    if (!s.hitX) dx = gridV(box.minX, g / m.x) - box.minX
    if (!s.hitY) dy = gridV(box.minY, g / m.y) - box.minY
  }
  return { dx, dy, guides: s.guides }
}

// Target OSNAP ala CAD: titik sudut, titik tengah sisi, dan perangkat
function osnapTargets(exclude: string[]) {
  const { mode, tool } = useEditor.getState()
  const data = useDataStore.getState().data
  const out: { p: Pt; label: string }[] = []
  const ring = (pts: Pt[]) => pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length]
    out.push({ p, label: 'Titik sudut' }, { p: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], label: 'Titik tengah' })
  })
  if (mode === 'building' || tool === 'brect' || tool === 'bpoly') (data?.buildings ?? []).filter((b) => !exclude.includes(b.id)).forEach((b) => ring(b.outline as Pt[]))
  else {
    const b = activeBuilding()
    if (b) ring(b.outline as Pt[])
    roomsHere().filter((f) => !exclude.includes(f.properties.id)).forEach((f) => ring(open(f.geometry.coordinates[0])))
    devicesHere().filter((f) => !exclude.includes(f.properties.id)).forEach((f) => out.push({ p: f.geometry.coordinates as Pt, label: 'Perangkat' }))
  }
  return out
}

// Snap titik: OSNAP (sudut/tengah/perangkat) didahulukan, lalu garis bantu sejajar, lalu grid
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
  const groupCenter = () => center(selRooms().flatMap(ptsOf))

  // Terapkan transformasi titik ke ruangan terpilih; perangkat di dalamnya ikut
  const transform = (fn: (p: Pt, c: Pt) => Pt) => {
    const b = activeBuilding()
    if (get().mode === 'building' && b) {
      const c = center(b.outline)
      return useDataStore.getState().setOutline(b.id, b.outline.map((p) => fn(p, c)), (p) => fn(p, c))
    }
    const sel = selRooms()
    if (!sel.length) return
    const c = groupCenter()
    useDataStore.getState().setPts(sel.map((f) => [f.properties.id, ptsOf(f).map((p) => fn(p, c))]), (p) => fn(p, c))
  }

  return {
    editing: false,
    mode: 'rooms',
    notice: '',
    snapOn: true,
    ortho: false,
    numInput: '',
    snapLabel: '',
    snapMark: null,
    fit: 0,
    help: false,
    tool: 'select',
    deviceType: 'ap',
    focus: false,
    toggleFocus: () => set((s) => (s.editing ? { focus: !s.focus } : s)),
    stairWidth: 1.2,
    setStairWidth: (stairWidth) => set({ stairWidth }),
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

    setGrid: (grid) => set({ grid }),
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
        ...roomsHere().filter((f) => inside(bbox(open(f.geometry.coordinates[0])))).map((f) => f.properties.id),
        ...devicesHere().filter((f) => inside(pointBox(f.geometry.coordinates as Pt))).map((f) => f.properties.id),
      ]
      set((s) => ({ selectedIds: [...new Set([...s.selectedIds, ...ids])] }))
    },

    // Buat gedung dari denah yang digambar, jadikan aktif, lanjut ke mode lantai/ruangan
    toggleSnap: () => set((s) => ({ snapOn: !s.snapOn, snapMark: null, snapLabel: '', guides: [] })),
    toggleOrtho: () => set((s) => ({ ortho: !s.ortho })),
    setSnap: (snapLabel, snapMark) => set({ snapLabel, snapMark }),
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
      if (!draft.length || !['rect', 'brect', 'stair', 'stairp', 'void', 'poly', 'bpoly', 'ruler'].includes(tool)) return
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

    newBuilding: (outline) => {
      const id = useDataStore.getState().addBuilding('', outline)
      if (!id) return set({ draft: [], cursor: null, guides: [], notice: 'Denah gedung menimpa gedung lain' })
      useMapStore.getState().setBuilding(id)
      set({ draft: [], cursor: null, guides: [], tool: 'select', mode: 'rooms', selectedIds: [], notice: '' })
    },

    setMode: (mode) => set({ mode, tool: 'select', selectedIds: [], draft: [], cursor: null, guides: [], linkFrom: null, notice: '' }),

    setEditing: (editing) => set({ editing, focus: false, mode: 'rooms', notice: '', tool: 'select', selectedIds: [], draft: [], cursor: null, guides: [], linkFrom: null }),
    setTool: (tool, deviceType) => set((s) => ({ tool, notice: '', numInput: '', snapMark: null, snapLabel: '', mode: tool === 'brect' || tool === 'bpoly' ? 'building' : s.mode, deviceType: deviceType ?? s.deviceType, draft: [], cursor: null, guides: [], selectedIds: [], linkFrom: null })),
    select: (selectedIds) => set({ selectedIds }),
    toggle: (id) => set((s) => ({ selectedIds: s.selectedIds.includes(id) ? s.selectedIds.filter((i) => i !== id) : [...s.selectedIds, id] })),
    selectAll: () => set({ tool: 'select', selectedIds: [...roomsHere(), ...devicesHere()].map((f) => f.properties.id) }),
    setCursor: (cursor) => set({ cursor }),
    setGuides: (guides) => set({ guides }),
    popDraft: () => set((s) => ({ draft: s.draft.slice(0, -1) })),
    cancelDraft: () => set({ draft: [], cursor: null, guides: [], linkFrom: null, numInput: '', snapMark: null, snapLabel: '' }),

    mapClick: (p) => {
      set({ numInput: '' })
      const { tool, draft, deviceType } = get()
      const { bid, level } = here()
      const data = useDataStore.getState()
      const out = activeBuilding()?.outline
      const isBld = tool === 'brect' || tool === 'bpoly'
      if (tool === 'ruler') return set({ draft: draft.length === 1 ? [draft[0], p] : [p], notice: '' })
      if (!isBld && out && !inRing(p, out)) return set({ notice: OUT })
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
          // Tangga menghubungkan lantai ini ke lantai di atasnya (atau di bawahnya kalau ini lantai teratas)
          const floors = activeBuilding()?.floors ?? []
          const to = [level + 1, level - 1].find((l) => floors.some((f) => f.level === l))
          if (to === undefined) return set({ draft: [], cursor: null, guides: [], notice: 'Tambah lantai lain dulu supaya tangga punya tujuan' })
          const sid = data.addStairPair(bid, level, to, { pts: rectRing(a, p) })
          return set({ draft: [], cursor: null, guides: [], tool: 'select', selectedIds: sid ? [sid] : [], notice: sid ? '' : OUT })
        }
        const [id] = data.addRooms(bid, level, [{ pts: rectRing(a, p), ...(tool === 'void' ? { kind: 'void' as const, name: 'Void' } : {}) }])
        if (!id) return set({ draft: [], cursor: null, guides: [], notice: OUT })
        set({ draft: [], cursor: null, guides: [], tool: 'select', selectedIds: [id] })
      } else if (tool === 'poly' || tool === 'bpoly' || tool === 'stairp') {
        const last = draft[draft.length - 1]
        if (last && Math.hypot(p[0] - last[0], p[1] - last[1]) < MIN_GAP) return
        set({ draft: [...draft, p], notice: '' })
      }
    },

    finishPoly: () => {
      const { draft, tool } = get()
      if (draft.length < (tool === 'stairp' ? 2 : 3)) return
      const { bid, level } = here()
      const data = useDataStore.getState()
      if (tool === 'stairp') {
        // Tangga belok: klik titik jalur tengah, lebar dari stairWidth; tujuan = lantai di atas (atau bawah)
        const floors = activeBuilding()?.floors ?? []
        const to = [level + 1, level - 1].find((l) => floors.some((f) => f.level === l))
        if (to === undefined) return set({ draft: [], cursor: null, guides: [], notice: 'Tambah lantai lain dulu supaya tangga punya tujuan' })
        const { pts, strip } = stripRing(draft, get().stairWidth)
        const sid = data.addStairPair(bid, level, to, { pts, strip })
        return set({ draft: [], cursor: null, guides: [], tool: 'select', selectedIds: sid ? [sid] : [], notice: sid ? '' : OUT })
      }
      if (tool === 'bpoly') {
        return get().newBuilding(draft)
      }
      const [id] = data.addRooms(bid, level, [{ pts: draft }])
      set({ draft: [], cursor: null, guides: [], tool: 'select', selectedIds: id ? [id] : [], notice: id ? '' : OUT })
    },

    copy: () => {
      const rooms = selRooms(), devices = selDevices()
      if (!rooms.length && !devices.length) return
      pasteN = 0
      set({
        clipboard: {
          rooms: rooms.map((f) => ({ pts: ptsOf(f), kind: f.properties.kind, name: f.properties.name })),
          devices: devices.map((f) => ({ type: f.properties.type, pt: f.geometry.coordinates as Pt, name: f.properties.name, ip: f.properties.ip, status: f.properties.status })),
        },
      })
    },

    // Tempel ke gedung + lantai aktif (bisa beda dari asal salinan), bergeser 2 m tiap tempel
    paste: () => {
      const { clipboard } = get()
      if (!clipboard.rooms.length && !clipboard.devices.length) return
      const { bid, level } = here()
      const m = mPerDeg(view.center[1])
      const k = ++pasteN * 2
      const mv = (p: Pt) => translate([p], k / m.x, -k / m.y)[0]
      const data = useDataStore.getState()
      const ids = [
        ...data.addRooms(bid, level, clipboard.rooms.map((c) => ({ ...c, pts: translate(c.pts, k / m.x, -k / m.y), name: `${c.name} (salin)` }))),
        ...data.addDevices(bid, level, clipboard.devices.map((c) => ({ ...c, pt: mv(c.pt), name: `${c.name} (salin)`, room: undefined }))),
      ]
      set({ tool: 'select', selectedIds: ids, notice: ids.length ? '' : 'Hasil tempel di luar denah gedung' })
    },

    duplicate: () => { get().copy(); get().paste() },

    deleteSelected: () => {
      const locked = selRooms().filter((f) => f.properties.locked).map((f) => f.properties.id)
      useDataStore.getState().removeItems(get().selectedIds)
      set({ selectedIds: locked, notice: locked.length ? 'Ruangan terkunci tidak dihapus (tekan L untuk membuka kunci)' : '' })
    },

    nudge: (dxM, dyM) => {
      const m = mPerDeg(view.center[1])
      const dx = dxM / m.x, dy = dyM / m.y
      const data = useDataStore.getState()
      const b = activeBuilding()
      if (get().mode === 'building' && b) return data.setOutline(b.id, translate(b.outline, dx, dy), (p) => [p[0] + dx, p[1] + dy])
      const rooms = selRooms()
      // perangkat terpilih yang tidak ikut ruangan terpilih (yang di dalamnya sudah ikut lewat setPts)
      const dev = selDevices().filter((f) => !rooms.some((r) => pointInRing(f.geometry.coordinates as Pt, ptsOf(r))))
      if (rooms.length) data.setPts(rooms.map((f) => [f.properties.id, translate(ptsOf(f), dx, dy)]), (p) => [p[0] + dx, p[1] + dy])
      if (dev.length) data.moveDevices(dev.map((f) => [f.properties.id, translate([f.geometry.coordinates as Pt], dx, dy)[0]]))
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
