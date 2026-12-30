import { create } from 'zustand'
import type { Building, Doors, Floor, FloorPlan, Link, LinkKind, DeviceProps, DeviceType, Devices, Rooms, RoomProps, SiteConfig, VlanDef } from './types'
import { angleDeg, bbox, center, distToRing, doorSeg, fitsBuilding, floorShape, inBuilding, inRing, isSimpleRing, unionPolys, polysOverlap, mPerDeg, ringInRing, nearestOnRing, open, pointInRing, rectAround, rectRing, type Pt } from './geo'
import { migrateStairs, needsStairMigration, newStairId, syncStairs } from './stairs'
import { useMapStore } from './store'
import { setFloorHeights } from './links'
import { deviceId, freeIp, newId, poly, roomAt, syncDeviceRooms } from './dataUtil'
import { fixStairs, stairOps, type NewStair } from './dataStairs'
import { floorOutlineError } from './dataFloor'
import { splitOps, type SplitCut, type SplitResult } from './dataSplit'
import { fitServer } from './serverFit'
import { bulkOps, type DevicePatch, type MoveItem, type MoveResult, type NewLink } from './dataBulk'
import { cableGrid, routeOnGrid, type CableGrid } from './cableRoute'
import { authed } from './live'
import { LOCAL, RESTORE_SEQ_KEY, SEED, logArr, maps, me, provider, siteMap, startCollab, undoManager, vlansMap, whenSynced, ydoc } from './collab'
import { uid } from './uid'
import { VIEW_NAME_MAX, normalizeTwinView, type TwinView, type TwinViewState } from './twinView'

export interface Data {
  buildings: Building[]
  rooms: Rooms
  devices: Devices
  links: Link[]
  doors: Doors
  views?: TwinView[]
  vlans?: VlanDef[]
  site?: SiteConfig
}
type Room = Rooms['features'][number]
type Device = Devices['features'][number]
export interface NewDevice { type: DeviceType; pt: Pt; name?: string; ip?: string; status?: DeviceProps['status']; room?: string; txPower?: number; mgmtVlan?: number; vendor?: DeviceProps['vendor']; poweredBy?: string; capacityVa?: number; runtimeMin?: number }
const PREFIX: Record<DeviceType, string> = { router: 'RT', switch: 'SW', ap: 'AP', server: 'SRV', ups: 'UPS', patch: 'PP' }
const LABEL: Record<DeviceType, string> = { router: 'Router', switch: 'Switch', ap: 'AP', server: 'Server', ups: 'UPS', patch: 'Patch panel' }
export interface NewRoom { pts: Pt[]; kind?: RoomProps['kind']; name?: string; shape?: RoomProps['shape']; ramp?: boolean; axis?: boolean; rev?: boolean; stair?: string }

export interface DataState {
  data: Data | null
  error: string | null // gagal memuat (server tak merespons / berkas awal rusak); load() bisa dipanggil lagi
  load: () => Promise<void>
  addBuilding: (name: string, outline: Pt[]) => string | null // null = menimpa gedung lain
  addHole: (bid: string, ring: Pt[]) => boolean // halaman dalam (gedung donat); false = di luar denah / menimpa ruangan, perangkat, atau lubang lain
  removeHole: (bid: string, index: number) => void
  setOutline: (bid: string, pts: Pt[], carry?: (p: Pt) => Pt) => boolean
  canPlace: (entries: [string, Pt[]][]) => boolean
  renameBuilding: (id: string, name: string) => void
  removeBuilding: (id: string) => void
  // at = sisipkan di level ini (lantai di atasnya naik satu); kosong = paling atas. at = 0 → lantai paling bawah (mis. basement)
  // shapeFrom = salin bentuk (Floor.outline) lantai itu ke lantai baru; kosong = ikut denah gedung. null = ditolak (tangga tidak muat)
  addFloor: (bid: string, name: string, copyLevel?: number, at?: number, shapeFrom?: number) => number | null
  // Bentuk lantai sendiri (harus di dalam denah gedung dan memuat isi lantai itu); null = kembali ikut denah gedung. false = ditolak
  setFloorOutline: (bid: string, level: number, pts: Pt[] | null) => boolean
  swapFloors: (bid: string, a: number, b: number) => boolean // tukar urutan dua lantai beserta isinya; false = ditolak
  renameFloor: (bid: string, level: number, name: string) => void
  removeFloor: (bid: string, level: number) => void
  addRooms: (bid: string, level: number, items: NewRoom[]) => string[]
  // Tangga baru: satu jejak di setiap lantai dari `level` sampai `to` (lihat src/stairs.ts). Hasil = id salinan di lantai `level`.
  batch: <T>(fn: () => T) => T // jalankan semua mutasi di dalam satu transaksi Yjs lokal, satu notifikasi Zustand, satu langkah undo
  addStair: (bid: string, level: number, to: number, item: NewStair) => string | null
  setStairRange: (stair: string, lo: number, hi: number) => boolean // ubah lantai yang dilalui: salinan ditambah / dihapus; false = ditolak tanpa mutasi sebagian
  // Gabung: ruangan (satu lantai, bentuk jadi gabungan, null kalau tidak bersambung), lantai (isi pindah ke lantai terendah yang dipilih), gedung (denah digabung, lantai selevel disatukan)
  mergeRooms: (ids: string[]) => string | null
  splitRooms: (cuts: SplitCut[]) => SplitResult[] // potong ruangan dengan garis a→b, banyak ruangan = satu undo
  mergeFloors: (bid: string, levels: number[]) => number | null
  mergeBuildings: (target: string, others: string[]) => boolean
  updateRoom: (id: string, patch: Partial<RoomProps>) => void
  // carry: perangkat di dalam ruangan (sebelum diubah) ikut dipindah lewat fungsi ini
  setPts: (entries: [string, Pt[]][], carry?: (p: Pt, roomId: string) => Pt) => void
  addDevices: (bid: string, level: number, items: NewDevice[]) => string[]
  updateDevice: (id: string, patch: Partial<DeviceProps>) => void
  renameMany: (entries: { id: string; field: 'name' | 'code'; value: string }[]) => void // satu edit = satu undo; ruangan terkunci dilewati
  moveDevices: (entries: [string, Pt][]) => boolean
  removeItems: (ids: string[]) => void
  addLink: (a: string, b: string, kind: LinkKind) => string | null
  // Operasi massal (src/dataBulk.ts), masing-masing satu undo
  moveToLevel: (items: MoveItem[], level: number) => MoveResult // perangkat + ruangan non-tangga satu gedung ke lantai lain; pintu ikut ruangannya
  updateDevices: (entries: [string, DevicePatch][]) => void
  addLinks: (items: NewLink[]) => string[] // id kabel yang dibuat, urut masukan; yang dilewati tidak ada
  updateLink: (id: string, patch: Partial<Link>) => void
  straightenLink: (id: string) => void // titik belok yang nyaris lurus (<1,5 m) diluruskan ke sumbu
  routeLinks: (ids: string[], route: 'straight' | 'orth') => void
  autoRouteLinks: (ids: string[]) => { routed: number; crossFloor: number; failed: number } // crossFloor: antar lantai/gedung; failed: tak terjangkau
  updateBuilding: (id: string, patch: Partial<Building>) => void
  updateFloor: (bid: string, level: number, patch: Partial<Floor>) => void
  addDoor: (bid: string, level: number, roomId: string, pt: Pt, widthM: number) => string | null
  moveDoor: (id: string, pt: Pt) => void // geser sepanjang sisi ruangan induk
  setDoorWidth: (id: string, widthM: number) => void
  updateDoor: (id: string, patch: Partial<Doors['features'][number]['properties']>) => void
  saveView: (name: string, state: TwinViewState) => string
  removeView: (id: string) => void
  addVlan: (v: Omit<VlanDef, 'id'> & { id?: string }) => string | null
  updateVlan: (id: string, patch: Partial<Omit<VlanDef, 'id'>>) => void
  removeVlan: (id: string) => void
  updateSite: (patch: Partial<SiteConfig>) => void
  importAll: (d: Data) => void
}

// Preset tampilan milik gedung `bid` dipindah ke level baru (operasi lantai); preset gedung lain tidak disentuh
const viewsAt = (views: TwinView[] | undefined, bid: string, to: (l: number) => number): TwinView[] | undefined =>
  views?.map((v) => (v.bid === bid && to(v.level) !== v.level ? { ...v, level: to(v.level) } : v))

const url = (f: string) => `/data/${f}`
// Buang kabel yang salah satu ujungnya sudah tidak ada atau menunjuk ke dirinya sendiri
const prune = (d: Data): Data => {
  const ids = new Set(d.devices.features.map((f) => f.properties.id))
  return { ...d, links: d.links.filter((l) => l.a !== l.b && ids.has(l.a) && ids.has(l.b)) }
}

const readSiteFromMap = (): SiteConfig | undefined => {
  if (!siteMap.size) return undefined
  const out: Record<string, unknown> = {}
  siteMap.forEach((v, k) => { if (k !== RESTORE_SEQ_KEY) out[k] = v })
  return Object.keys(out).length ? (out as unknown as SiteConfig) : undefined
}

const vlanCidrFor = (vlans: VlanDef[] | undefined, bid: string, vid: number | undefined): string | undefined => {
  if (vid === undefined || !vlans?.length) return undefined
  const match = vlans.find((v) => (v.vid === vid || String(v.id) === String(vid)) && v.building === bid)
    ?? vlans.find((v) => (v.vid === vid || String(v.id) === String(vid)) && !v.building)
  return match?.cidr ?? (match as { subnet?: string } | undefined)?.subnet
}

const isValidVlan = (v: unknown): v is VlanDef =>
  !!v && typeof v === 'object' && !Array.isArray(v)
  && typeof (v as VlanDef).id === 'string' && (v as VlanDef).id.trim().length > 0
  && Number.isInteger((v as VlanDef).vid) && (v as VlanDef).vid >= 1 && (v as VlanDef).vid <= 4094
  && typeof (v as VlanDef).name === 'string'

const transformPlan = (plan: FloorPlan, carry: (p: Pt) => Pt): FloorPlan => {
  const p0 = plan.center as Pt
  const m = mPerDeg(p0[1])
  const p1: Pt = [p0[0] + 1 / m.x, p0[1]]
  const q0 = carry(p0)
  const q1 = carry(p1)
  const dDeg = angleDeg(q0, q1) - angleDeg(p0, p1)
  let rot = plan.rot - dDeg // plan.rot searah jarum jam; angleDeg berlawanan jarum jam
  while (rot > 180) rot -= 360
  while (rot < -180) rot += 360
  const corners = plan.corners
    ? (plan.corners.map((c) => carry(c as Pt)) as FloorPlan['corners'])
    : undefined
  return {
    ...plan,
    center: q0,
    rot: Math.abs(dDeg) > 1e-6 ? rot : plan.rot,
    ...(corners ? { corners } : {}),
  }
}

// Susun Data dari dokumen bersama. Jenis yang tidak berubah di transaksi ini dipakai ulang (referensi sama),
// jadi geser satu perangkat tidak membuat peta menghitung ulang ruangan, tangga, coverage, dan pemeriksaan denah.
let built: Data | null = null
const build = (changed?: { has: (t: never) => boolean }): Data => {
  const ch = (m: unknown) => !built || !changed || changed.has(m as never)
  built = {
    buildings: ch(maps.buildings) ? [...maps.buildings.values()] as Building[] : built!.buildings,
    rooms: ch(maps.rooms) ? { type: 'FeatureCollection', features: [...maps.rooms.values()] as Rooms['features'] } : built!.rooms,
    devices: ch(maps.devices) ? { type: 'FeatureCollection', features: [...maps.devices.values()] as Devices['features'] } : built!.devices,
    links: ch(maps.links) ? [...maps.links.values()] as Link[] : built!.links,
    doors: ch(maps.doors) ? { type: 'FeatureCollection', features: [...maps.doors.values()] as Doors['features'] } : built!.doors,
    views: ch(maps.views) ? [...maps.views.values()] as TwinView[] : (built!.views ?? []),
    vlans: ch(vlansMap) ? [...vlansMap.values()] as VlanDef[] : (built!.vlans ?? []),
    site: ch(siteMap) ? readSiteFromMap() : built!.site,
  }
  return built
}

// Tulis selisih prev -> next ke dokumen bersama: hanya entitas yang berubah (referensi beda) yang dikirim
// kind/name dipakai untuk log perubahan ("ubah ruangan Lab 1"); changes dikumpulkan per edit lalu diringkas
const changes: { op: 'tambah' | 'ubah' | 'hapus'; kind: string; name: string }[] = []
function pushDiff<T>(m: (typeof maps)['rooms'], prev: T[], next: T[], key: (x: T) => string, kind: string, name: (x: T) => string) {
  const before = new Map(prev.map((x) => [key(x), x]))
  const seen = new Set<string>()
  for (const x of next) {
    const k = key(x)
    seen.add(k)
    const old = before.get(k)
    if (old !== x) { m.set(k, fitServer(kind, x)); changes.push({ op: old === undefined ? 'tambah' : 'ubah', kind, name: name(x) }) }
  }
  before.forEach((x, k) => { if (!seen.has(k)) { m.delete(k); changes.push({ op: 'hapus', kind, name: name(x) }) } })
}
function pushDiffSite(prev: SiteConfig | undefined, next: SiteConfig | undefined) {
  if (prev === next) return
  const p = (prev ?? {}) as unknown as Record<string, unknown>
  const n = (next ?? {}) as unknown as Record<string, unknown>
  let touched = false
  for (const [k, v] of Object.entries(n)) {
    if (k === RESTORE_SEQ_KEY) continue
    if (v === undefined) {
      if (siteMap.has(k)) { siteMap.delete(k); touched = true }
    } else if (p[k] !== v && JSON.stringify(siteMap.get(k)) !== JSON.stringify(v)) {
      siteMap.set(k, v)
      touched = true
    }
  }
  for (const k of [...siteMap.keys()]) {
    if (k === RESTORE_SEQ_KEY) continue
    if (!(k in n) || n[k] === undefined) { siteMap.delete(k); touched = true }
  }
  if (touched) changes.push({ op: 'ubah', kind: 'situs', name: String(n.name ?? 'situs') })
}
// Ringkas kumpulan perubahan jadi baris log: satu baris per (aksi, jenis); nama kalau cuma satu
function logChanges() {
  const groups = new Map<string, string[]>()
  for (const c of changes) groups.set(`${c.op} ${c.kind}`, [...(groups.get(`${c.op} ${c.kind}`) ?? []), c.name])
  changes.length = 0
  const t = Date.now(), u = me.name
  groups.forEach((names, k) => {
    const x = names.length === 1 ? `${k} "${names[0]}"` : `${k} ${names.length} item`
    const last = logArr.get(logArr.length - 1)
    if (last && last.u === u && last.x === x && t - last.t < 30_000) return // seret/geser beruntun = satu baris (log hanya bisa ditambah; server yang memangkas)
    logArr.push([{ t, u, x }])
  })
}

// Data lama belum punya id ruangan/gedung atau denah gedung: lengkapi sebelum disemai ke dokumen bersama
function normalize(b: unknown, rooms: Rooms, devices: Devices, links: Link[], doors: Doors): Data {
  const buildings: Building[] = Array.isArray(b) ? b : [b as Building] // format lama: satu gedung
  const first = buildings[0]?.id // kampus kosong (impor/seed tanpa gedung): tidak ada gedung bawaan
  rooms.features.forEach((f) => { f.properties.id ??= newId(); f.properties.building ??= first })
  devices.features.forEach((f) => { f.properties.building ??= first })
  // Level lantai berkas lama/manual bisa berlubang (0,2) atau tak urut: server menolak gedung yang levelnya bukan 0..n-1 (invarian 1),
  // dan karena revert per entitas, ruangan/perangkat/pintunya akan yatim. Rapatkan per gedung (urut level lama) dan petakan isinya
  for (const bl of buildings) {
    const fl = [...(bl.floors ?? [])].sort((x, y) => x.level - y.level)
    if ((bl.floors ?? []).every((f, i) => f.level === i)) continue
    const to = new Map(fl.map((f, i) => [f.level, i]))
    bl.floors = fl.map((f, i) => ({ ...f, level: i }))
    for (const c of [rooms.features, devices.features, doors.features] as { properties: { building: string; level: number } }[][])
      for (const f of c) if (f.properties.building === bl.id && to.has(f.properties.level)) f.properties.level = to.get(f.properties.level)!
  }
  for (const bl of buildings) {
    if (bl.outline) continue
    const pts = rooms.features.filter((f) => f.properties.building === bl.id).flatMap((f) => open(f.geometry.coordinates[0]))
    const m = mPerDeg(bl.center[1])
    const bb = pts.length ? bbox(pts) : null
    bl.outline = bb ? rectRing([bb.minX - 2 / m.x, bb.minY - 2 / m.y], [bb.maxX + 2 / m.x, bb.maxY + 2 / m.y]) : rectAround(bl.center, 40, 30)
    bl.center = center(bl.outline)
  }
  return { buildings, rooms: needsStairMigration(rooms.features) ? { ...rooms, features: migrateStairs(rooms.features, buildings) } : rooms, devices, links, doors }
}

// Dokumen bersama masih berisi tangga format lama (dokumen lama, atau versi lama dipulihkan): migrasi di tempat.
// Asal SEED: tidak masuk undo pengguna. Hasil migrasi deterministik, jadi aman kalau beberapa klien menjalankannya bersamaan.
function migrateDoc() {
  const d = build()
  if (!needsStairMigration(d.rooms.features)) return
  const next = migrateStairs(d.rooms.features, d.buildings)
  ydoc.transact(() => pushDiff(maps.rooms, d.rooms.features, next, (x) => x.properties.id, 'ruangan', (x) => x.properties.name), SEED)
  changes.length = 0 // migrasi tidak dicatat di log perubahan
}

let started = false
let isEditorEditing = () => false

// Bentuk ruangan berubah tanpa carry (dorong dinding, panjang sisi, seret titik, atau sinkron tangga): pintu di sisi yang bergeser
// ditempel ulang ke sisi yang sama (indeks sisi tetap bila jumlah simpul sama, atau proyeksi ke sisi terdekat bila jumlah simpul berubah).
function reseatDoors(d: { rooms: Rooms; doors: Doors }, m: Map<string, Pt[]>): Doors {
  const olds = new Map(d.rooms.features.filter((f) => m.has(f.properties.id)).map((f) => [f.properties.id, open(f.geometry.coordinates[0] as Pt[])]))
  let changed = false
  const features = d.doors.features.map((f) => {
    const old = olds.get(f.properties.room), next = m.get(f.properties.room)
    if (!old || !next || next.length < 2) return f
    const [p, q] = f.geometry.coordinates as Pt[], c: Pt = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]
    let e: { pt: Pt; a: Pt; b: Pt; d: number }
    if (old.length !== next.length) {
      e = nearestOnRing(c, next)
    } else {
      const k = nearestOnRing(c, old).i, a = next[k], b = next[(k + 1) % next.length]
      const proj = nearestOnRing(c, [a, b])
      e = { pt: proj.pt, a, b, d: proj.d }
    }
    if (e.d < 1e-10) return f // masih di sisinya (sisi tetap atau hanya memanjang/memendek searah)
    changed = true
    return { ...f, geometry: { type: 'LineString' as const, coordinates: doorSeg(e.pt, e.a, e.b, f.properties.width) } }
  })
  return changed ? { ...d.doors, features } : d.doors
}

// State batch: mutasi di dalam batch() dikumpulkan di memori lalu ditulis sekali ke Yjs agar atomik dan satu langkah undo
let batchDepth = 0
let batchDraft: Data | null = null

export const useDataStore = create<DataState>()((set, get) => {
  const ctxGet = (): DataState => (batchDepth > 0 && batchDraft ? { ...get(), data: batchDraft } : get())
  const curData = (): Data | null => (batchDepth > 0 ? batchDraft : get().data)
  const commitDiff = (d: Data, n: Data) => {
    ydoc.transact(() => {
      pushDiff(maps.buildings, d.buildings, n.buildings, (x) => x.id, 'gedung', (x) => x.name)
      pushDiff(maps.rooms, d.rooms.features, n.rooms.features, (x) => x.properties.id, 'ruangan', (x) => x.properties.name)
      pushDiff(maps.devices, d.devices.features, n.devices.features, (x) => x.properties.id, 'perangkat', (x) => x.properties.name)
      pushDiff(maps.links, d.links, n.links, (x) => x.id, 'kabel', (x) => x.label || x.id)
      pushDiff(maps.doors, d.doors.features, n.doors.features, (x) => x.properties.id, 'pintu', (x) => x.properties.id)
      pushDiff(maps.views, d.views ?? [], n.views ?? [], (x) => x.id, 'tampilan', (x) => x.name)
      pushDiff(vlansMap, d.vlans ?? [], n.vlans ?? [], (x) => x.id, 'vlan', (x) => x.name)
      pushDiffSite(d.site, n.site)
      logChanges()
    }, LOCAL)
  }
  const applyStairs = (d: Data, f: Data): Data => {
    if (f.rooms === d.rooms) return f
    const synced = syncStairs(d.rooms.features, f.rooms.features)
    if (synced === f.rooms.features) return f
    const stairMoved = new Map<string, Pt[]>()
    for (let i = 0; i < synced.length; i++) {
      if (synced[i] !== f.rooms.features[i] && synced[i].geometry !== f.rooms.features[i].geometry) {
        stairMoved.set(synced[i].properties.id, open(synced[i].geometry.coordinates[0] as Pt[]))
      }
    }
    const nextDoors = stairMoved.size ? reseatDoors({ rooms: d.rooms, doors: f.doors }, stairMoved) : f.doors
    return { ...f, rooms: { ...f.rooms, features: synced }, doors: nextDoors }
  }
  const edit = (fn: (d: Data) => Data) => {
    const d = curData()
    if (!d) return
    const f = fn(d)
    if (f === d) return
    const n = applyStairs(d, f)
    if (batchDepth > 0) {
      batchDraft = n
      return
    }
    commitDiff(d, n)
  }
  const bld = (d: Data, id: string, fn: (b: Building) => Building) => d.buildings.map((b) => (b.id === id ? fn(b) : b))

  return {
    data: null,
    error: null,

    batch: <T,>(fn: () => T): T => {
      if (batchDepth > 0) return fn()
      const start = get().data
      batchDepth = 1
      batchDraft = start
      let result!: T
      let finalDraft: Data | null = null
      try {
        result = fn()
        finalDraft = batchDraft
      } finally {
        batchDepth = 0
        batchDraft = null
      }
      if (start && finalDraft && finalDraft !== start) {
        undoManager.stopCapturing()
        commitDiff(start, finalDraft)
        undoManager.stopCapturing()
      }
      return result
    },

    // Sambung ke server, tunggu sinkron pertama. Dokumen kosong (server baru hidup) = disemai dari file di public/data.
    load: async () => {
      if (started) return
      started = true
      set({ error: null })
      try {
      await startCollab()
      // whenSynced menggantung kalau server mati: beri batas waktu supaya layar tidak menunggu selamanya
      let t: ReturnType<typeof setTimeout> | undefined
      try {
        await Promise.race([whenSynced(), new Promise<never>((_, rej) => { t = setTimeout(() => rej(new Error('Server tidak merespons')), 20_000) })]).finally(() => clearTimeout(t))
      } catch (e) {
        // Snapshot persist sudah mengisi peta: tampilkan data lokal, sambungan ulang menyusul
        if (!maps.buildings.size) throw e
      }
      if (!maps.buildings.size) {
        const get1 = (f: string) => fetch(url(f)).then((r) => { if (!authed(r).ok) throw new Error(`${f}: ${r.status}`); return r.json() })
        const [b, rooms, devices, links, doors] = await Promise.all([get1('building.json'), get1('rooms.geojson'), get1('devices.geojson'), fetch(url('links.json')).then((r) => (r.ok ? r.json() : [])).catch(() => []), fetch(url('doors.geojson')).then((r) => (r.ok ? r.json() : { type: 'FeatureCollection', features: [] })).catch(() => ({ type: 'FeatureCollection', features: [] }))])
        const d = normalize(b, rooms, devices, links, doors)
        if (!maps.buildings.size) ydoc.transact(() => {
          d.buildings.forEach((x) => maps.buildings.set(x.id, x))
          d.rooms.features.forEach((x) => maps.rooms.set(x.properties.id, x))
          d.devices.features.forEach((x) => maps.devices.set(x.properties.id, x))
          d.links.forEach((x) => maps.links.set(x.id, x))
          d.doors.features.forEach((x) => maps.doors.set(x.properties.id, x))
        }, SEED)
      }
      } catch (e) {
        started = false // izinkan coba lagi
        set({ error: e instanceof Error ? e.message : String(e) })
        return
      }
      migrateDoc()
      try {
        const mod = await import('./editorStore')
        isEditorEditing = () => mod.useEditor.getState().editing
      } catch {
        /* abaikan bila editorStore tidak tersedia */
      }
      // Setiap perubahan (lokal, orang lain, undo) lewat sini: dokumen bersama = sumber kebenaran
      ydoc.on('afterTransaction', (tr) => {
        if (!tr.changed.size) return
        if (tr.origin !== SEED && tr.changed.has(maps.rooms as unknown as Parameters<typeof tr.changed.has>[0])) queueMicrotask(migrateDoc)
        if (![maps.buildings, maps.rooms, maps.devices, maps.links, maps.doors, maps.views, vlansMap, siteMap].some((m) => tr.changed.has(m as never))) return // mis. hanya log
        const prev = built
        const data = build(tr.changed)
        if (data.buildings !== prev?.buildings) setFloorHeights(data.buildings)
        set({ data })
        // Gedung/lantai yang sedang dibuka dihapus orang lain: saat mengedit pindah ke gedung pertama yang tersisa bila ada
        const ms = useMapStore.getState()
        const cur = data.buildings.find((x) => x.id === ms.buildingId)
        if (!cur && ms.buildingId) {
          const nextBid = isEditorEditing() && data.buildings[0] ? data.buildings[0].id : ''
          useMapStore.setState({ buildingId: nextBid, level: 0 })
        } else if (cur && !cur.floors.some((f) => f.level === ms.level)) useMapStore.setState({ level: 0 })
      })
      const data = build()
      setFloorHeights(data.buildings)
      set({ data, error: null })
      useMapStore.setState({ buildingId: '', level: 0 }) // mulai dari ringkasan semua gedung
      undoManager.clear()
    },

    addBuilding: (name, outline) => {
      if (!isSimpleRing(outline) || curData()?.buildings.some((b) => polysOverlap(b.outline as Pt[], outline))) return null
      const id = newId()
      edit((d) => ({ ...d, buildings: [...d.buildings, { id, name: name.trim() || `Gedung ${d.buildings.length + 1}`, center: center(outline), outline, zoom: 19, floors: [{ level: 0, name: 'Lantai 1' }] }] }))
      return id
    },

    canPlace: (entries) => {
      const d = curData()
      if (!d) return false
      return entries.every(([id, pts]) => {
        if (!isSimpleRing(pts)) return false
        const r = d.rooms.features.find((f) => f.properties.id === id)
        if (!r) return true
        if (r.properties.locked) return false
        const b = d.buildings.find((x) => x.id === r.properties.building)
        if (!b) return true
        // syncStairs menyebarkan jejak ke semua salinan tangga: setiap lantai yang dilalui harus muat (invarian 3 & 20)
        if (r.properties.kind === 'stair' && r.properties.stair) {
          return d.rooms.features
            .filter((f) => f.properties.kind === 'stair' && f.properties.stair === r.properties.stair)
            .every((seg) => {
              if (seg.properties.locked) return false
              const sb = d.buildings.find((x) => x.id === seg.properties.building)
              return !sb || fitsBuilding(pts, floorShape(sb, seg.properties.level))
            })
        }
        return fitsBuilding(pts, floorShape(b, r.properties.level))
      })
    },

    // Ubah denah gedung. Dengan carry: seluruh isi gedung (semua lantai, plan, dan via kabel internal) ikut. Tanpa carry: isi harus tetap muat.
    setOutline: (bid, pts, carry) => {
      const d = curData()
      if (!d || !isSimpleRing(pts)) return false
      if (d.buildings.some((b) => b.id !== bid && polysOverlap(b.outline as Pt[], pts))) return false
      const mine = (f: { properties: { building: string } }) => f.properties.building === bid
      if (!carry) {
        const target = d.buildings.find((b) => b.id === bid)
        const holes = (target?.holes ?? []) as Pt[][]
        const fits = d.rooms.features.filter(mine).every((f) => ringInRing(open(f.geometry.coordinates[0]), pts))
          && d.devices.features.filter(mine).every((f) => inRing(f.geometry.coordinates as Pt, pts))
          && holes.every((h) => ringInRing(h, pts))
          && (target?.floors ?? []).every((f) => !f.outline || ringInRing(f.outline as Pt[], pts))
        if (!fits) return false
      }
      edit((x) => {
        const devBids = carry ? new Map(x.devices.features.map((f) => [f.properties.id, f.properties.building])) : null
        return {
          ...x,
          buildings: bld(x, bid, (b) => ({
            ...b,
            outline: pts,
            center: center(pts),
            ...(carry && b.holes ? { holes: b.holes.map((h) => h.map((p) => carry(p as Pt))) } : {}),
            ...(carry ? { floors: b.floors.map((f) => ({
              ...f,
              ...(f.outline ? { outline: f.outline.map((p) => carry(p as Pt)) } : {}),
              ...(f.plan ? { plan: transformPlan(f.plan, carry) } : {}),
            })) } : {}),
          })),
          rooms: carry ? { ...x.rooms, features: x.rooms.features.map((f) => (mine(f) ? { ...f, geometry: poly(open(f.geometry.coordinates[0]).map((p) => carry(p))) } : f)) } : x.rooms,
          devices: carry ? { ...x.devices, features: x.devices.features.map((f) => (mine(f) ? { ...f, geometry: { type: 'Point', coordinates: carry(f.geometry.coordinates as Pt) } } : f)) } : x.devices,
          doors: carry ? { ...x.doors, features: x.doors.features.map((f) => (mine(f) ? { ...f, geometry: { type: 'LineString', coordinates: (f.geometry.coordinates as Pt[]).map((p) => carry(p)) } } : f)) } : x.doors,
          links: carry && devBids ? x.links.map((l) => (l.via?.length && devBids.get(l.a) === bid && devBids.get(l.b) === bid ? { ...l, via: l.via.map((p) => carry(p as Pt)) } : l)) : x.links,
        }
      })
      return true
    },

    addHole: (bid, ring) => {
      const d = curData()
      const b = d?.buildings.find((x) => x.id === bid)
      if (!d || !b || !isSimpleRing(ring)) return false
      const holes = (b.holes ?? []) as Pt[][]
      const inside = ringInRing(ring, b.outline as Pt[])
      const clear = !holes.some((h) => polysOverlap(h, ring))
        && !d.rooms.features.some((f) => f.properties.building === bid && polysOverlap(open(f.geometry.coordinates[0]), ring))
        && !d.devices.features.some((f) => f.properties.building === bid && pointInRing(f.geometry.coordinates as Pt, ring))
      if (!inside || !clear) return false
      edit((x) => ({ ...x, buildings: bld(x, bid, (bb) => ({ ...bb, holes: [...(bb.holes ?? []), ring] })) }))
      return true
    },

    removeHole: (bid, index) => edit((d) => ({ ...d, buildings: bld(d, bid, (b) => { const holes = (b.holes ?? []).filter((_, i) => i !== index); return { ...b, holes: holes.length ? holes : undefined } }) })),

    renameBuilding: (id, name) => edit((d) => ({ ...d, buildings: bld(d, id, (b) => ({ ...b, name })) })),

    removeBuilding: (id) =>
      edit((d) => prune({
        links: d.links,
        buildings: d.buildings.filter((b) => b.id !== id),
        rooms: { ...d.rooms, features: d.rooms.features.filter((f) => f.properties.building !== id) },
        devices: { ...d.devices, features: d.devices.features.filter((f) => f.properties.building !== id) },
        doors: { ...d.doors, features: d.doors.features.filter((f) => f.properties.building !== id) },
        views: (d.views ?? []).filter((v) => v.bid !== id),
      })),

    // copyLevel: salin ruangan dari lantai itu ke lantai baru (perangkat tidak ikut). Salinan yang tidak muat di bentuk lantai baru dibuang.
    // Tangga yang disalin menyambung ke tangga asalnya kalau lantai baru bersebelahan dengan salinan tangga itu; tangga yang melintasi lantai sisipan ikut mendapat salinan (fixStairs).
    addFloor: (bid, name, copyLevel, at, shapeFrom) => {
      const floors = curData()?.buildings.find((b) => b.id === bid)?.floors ?? []
      const top = floors.length ? Math.max(...floors.map((f) => f.level)) + 1 : 0
      const level = at === undefined || at >= top ? top : Math.max(0, at)
      const src = copyLevel === undefined ? undefined : copyLevel >= level ? copyLevel + 1 : copyLevel // lantai sumber ikut naik kalau di atas sisipan
      const shape = shapeFrom === undefined ? undefined : floors.find((f) => f.level === shapeFrom)?.outline // dibaca sebelum level bergeser
      const up = <T extends { properties: { building: string; level: number } }>(f: T): T => (f.properties.building === bid && f.properties.level >= level ? { ...f, properties: { ...f.properties, level: f.properties.level + 1 } } : f)
      let ok = false
      edit((d) => {
        const rooms = d.rooms.features.map(up)
        const holes = d.buildings.find((b) => b.id === bid)?.holes as Pt[][] | undefined
        const outline = shape ?? (d.buildings.find((b) => b.id === bid)?.outline as Pt[] | undefined)
        const sids = new Map<string, string>()
        const copies: Room[] = src === undefined ? [] : rooms
          .filter((f) => f.properties.building === bid && f.properties.level === src && (!outline || fitsBuilding(open(f.geometry.coordinates[0]), { outline, holes })))
          .map((f) => {
            const sid = f.properties.stair
            if (sid && !sids.has(sid)) {
              const lv = new Set(rooms.filter((r) => r.properties.building === bid && r.properties.stair === sid).map((r) => r.properties.level))
              sids.set(sid, lv.has(level - 1) || lv.has(level + 1) ? sid : newStairId()) // bersebelahan: tangga yang sama; kalau tidak, tangga baru
            }
            return { ...f, properties: { ...f.properties, id: newId(), level, ...(sid ? { stair: sids.get(sid) } : {}) } }
          })
        const next = fixStairs({
          ...d,
          buildings: bld(d, bid, (b) => ({ ...b, floors: [...b.floors.map((f) => (f.level >= level ? { ...f, level: f.level + 1 } : f)), { level, name: name.trim() || `Lantai ${floors.length + 1}`, ...(shape ? { outline: shape } : {}) }].sort((x, y) => x.level - y.level) })),
          rooms: { ...d.rooms, features: [...rooms, ...copies] },
          devices: { ...d.devices, features: d.devices.features.map(up) },
          doors: { ...d.doors, features: d.doors.features.map(up) },
          views: viewsAt(d.views, bid, (l) => (l >= level ? l + 1 : l)),
        }, bid)
        if (!next) return d
        ok = true
        return next
      })
      return ok ? level : null
    },

    swapFloors: (bid, a, b) => {
      const fl = curData()?.buildings.find((x) => x.id === bid)?.floors
      if (a === b || !fl?.some((f) => f.level === a) || !fl.some((f) => f.level === b)) return false
      const sw = (l: number) => (l === a ? b : l === b ? a : l)
      const mv = <T extends { properties: { building: string; level: number } }>(f: T): T => (f.properties.building === bid && (f.properties.level === a || f.properties.level === b) ? { ...f, properties: { ...f.properties, level: sw(f.properties.level) } } : f)
      let ok = false
      edit((d) => {
        const next = fixStairs({
          ...d,
          buildings: bld(d, bid, (x) => ({ ...x, floors: x.floors.map((f) => ({ ...f, level: sw(f.level) })).sort((p, q) => p.level - q.level) })), // bentuk lantai (Floor.outline) ikut lantainya
          rooms: { ...d.rooms, features: d.rooms.features.map(mv) },
          devices: { ...d.devices, features: d.devices.features.map(mv) },
          doors: { ...d.doors, features: d.doors.features.map(mv) },
          views: viewsAt(d.views, bid, sw),
        }, bid)
        if (!next) return d
        ok = true
        return next
      })
      return ok
    },

    renameFloor: (bid, level, name) =>
      edit((d) => ({ ...d, buildings: bld(d, bid, (b) => ({ ...b, floors: b.floors.map((f) => (f.level === level ? { ...f, name } : f)) })) })),

    // Hapus lantai beserta ruangan dan perangkatnya; lantai di atasnya turun satu level. Lantai terakhir / lantai yang tidak ada: tidak terjadi apa-apa.
    removeFloor: (bid, level) => {
      const fl = curData()?.buildings.find((x) => x.id === bid)?.floors
      if (!fl || fl.length < 2 || !fl.some((f) => f.level === level)) return
      edit((d) => {
        const mine = (f: { properties: { building: string; level: number } }) => f.properties.building === bid
        const down = <T extends { properties: { building: string; level: number } }>(f: T): T =>
          mine(f) && f.properties.level > level ? { ...f, properties: { ...f.properties, level: f.properties.level - 1 } } : f
        const keep = (f: { properties: { building: string; level: number } }) => !(mine(f) && f.properties.level === level)
        return fixStairs(prune({
          links: d.links,
          buildings: bld(d, bid, (b) => ({ ...b, floors: b.floors.filter((f) => f.level !== level).map((f) => (f.level > level ? { ...f, level: f.level - 1 } : f)) })),
          // salinan tangga di lantai yang dihapus ikut hilang; tangga tetap menyambung lantai salinan yang tersisa
          rooms: { ...d.rooms, features: d.rooms.features.filter(keep).map(down) },
          devices: { ...d.devices, features: d.devices.features.filter(keep).map(down) },
          doors: { ...d.doors, features: d.doors.features.filter(keep).map(down) },
          // preset di lantai yang dihapus pindah ke lantai di bawahnya (lantai 0: tetap 0), di atasnya turun satu
          views: viewsAt(d.views, bid, (l) => (l > level ? l - 1 : l === level ? Math.max(0, l - 1) : l)),
        }), bid) ?? d
      })
    },

    addRooms: (bid, level, items) => {
      const d0 = curData()
      const n = d0?.rooms.features.filter((f) => f.properties.building === bid && f.properties.level === level).length ?? 0
      const b0 = d0?.buildings.find((b) => b.id === bid), bd = b0 && floorShape(b0, level)
      if (b0 && !b0.floors.some((f) => f.level === level)) return [] // lantai harus ada di gedung
      const fitting = bd ? items.filter((it) => isSimpleRing(it.pts) && fitsBuilding(it.pts, bd)) : items.filter((it) => isSimpleRing(it.pts))
      if (!fitting.length) return []
      const added: Room[] = fitting.map((it, i) => ({
        type: 'Feature',
        properties: { id: newId() + i, building: bid, level, kind: it.kind ?? 'room', name: it.name ?? `Ruang ${level + 1}.${n + i + 1}`, ...((it.kind ?? 'room') === 'stair' ? { stair: it.stair ?? newStairId(), ...(it.shape ? { shape: it.shape } : {}) } : {}), ...(it.ramp ? { ramp: true } : {}), ...(it.axis ? { axis: true } : {}), ...(it.rev ? { rev: true } : {}) },
        geometry: poly(it.pts),
      }))
      edit((d) => ({ ...d, rooms: { ...d.rooms, features: [...d.rooms.features, ...added] } }))
      return added.map((f) => f.properties.id)
    },

    ...stairOps({ get: ctxGet, edit }),
    ...splitOps({ get: ctxGet, edit }),
    ...bulkOps({ get: ctxGet, edit }),

    mergeRooms: (ids) => {
      const d0 = curData()
      if (!d0) return null
      const sel = d0.rooms.features.filter((f) => ids.includes(f.properties.id))
      if (sel.length < 2 || sel.some((f) => f.properties.locked || f.properties.kind === 'stair')) return null
      const { building, level } = sel[0].properties
      if (sel.some((f) => f.properties.building !== building || f.properties.level !== level)) return null
      const ring = unionPolys(sel.map((f) => open(f.geometry.coordinates[0])))
      const b = d0.buildings.find((x) => x.id === building)
      if (!ring || (b && !fitsBuilding(ring, floorShape(b, level)))) return null
      const keep = sel[0], keepId = keep.properties.id
      const gone = new Set(sel.slice(1).map((f) => f.properties.id))
      const names = new Set(sel.slice(1).map((f) => f.properties.name))
      edit((d) => ({
        ...d,
        rooms: { ...d.rooms, features: d.rooms.features.filter((f) => !gone.has(f.properties.id)).map((f) => {
          return f === keep ? { ...f, geometry: poly(ring) } : f // segmen tangga yang tergabung hilang dari urutan dengan sendirinya
        }) },
        // pintu di dinding bersama (kini di dalam ruangan) dibuang; lainnya ikut ruangan hasil
        doors: { ...d.doors, features: d.doors.features.filter((f) => {
          if (f.properties.room !== keepId && !gone.has(f.properties.room)) return true
          const [a, b] = f.geometry.coordinates as Pt[]
          return distToRing([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], ring) < 2e-7
        }).map((f) => (gone.has(f.properties.room) ? { ...f, properties: { ...f.properties, room: keepId } } : f)) },
        devices: { ...d.devices, features: d.devices.features.map((f) => (f.properties.building === building && f.properties.level === level && names.has(f.properties.room) ? { ...f, properties: { ...f.properties, room: keep.properties.name } } : f)) },
      }))
      return keepId
    },

    mergeFloors: (bid, levels) => {
      const d0 = curData()
      const b0 = d0?.buildings.find((x) => x.id === bid)
      const ls = [...new Set(levels)].filter((l) => b0?.floors.some((f) => f.level === l)).sort((a, c) => a - c)
      if (!d0 || !b0 || ls.length < 2) return null
      const target = ls[0], gone = new Set(ls.slice(1))
      const map = (l: number) => (gone.has(l) ? target : l - ls.slice(1).filter((g) => g < l).length) // lantai yang digabung → target; lantai di atasnya turun
      const mine = (f: { properties: { building: string } }) => f.properties.building === bid
      const lv = <T extends { properties: { building: string; level: number } }>(f: T): T => (mine(f) ? { ...f, properties: { ...f.properties, level: map(f.properties.level) } } : f)
      // Bentuk lantai hasil gabungan: gabungan bentuk semua lantai yang disatukan; satu saja ikut denah gedung (atau gabungan tak bersambung) → ikut denah gedung
      const shapes = ls.map((l) => b0.floors.find((f) => f.level === l)?.outline as Pt[] | undefined)
      const merged = shapes.every((s): s is Pt[] => !!s) ? unionPolys(shapes) ?? undefined : undefined
      let ok = false
      edit((d) => {
        const next = fixStairs({
          ...d,
          buildings: bld(d, bid, (b) => ({ ...b, floors: b.floors.filter((f) => !gone.has(f.level)).map((f) => { const { outline: _o, ...rest } = f; return f.level === target ? { ...rest, level: map(f.level), ...(merged ? { outline: merged } : {}) } : { ...f, level: map(f.level) } }) })),
          rooms: { ...d.rooms, features: d.rooms.features.map(lv) }, // salinan tangga yang jatuh di lantai yang sama dirapikan fixStairs (satu salinan, pintu dipindah)
          devices: { ...d.devices, features: d.devices.features.map(lv) },
          doors: { ...d.doors, features: d.doors.features.map(lv) },
          views: viewsAt(d.views, bid, map),
        }, bid)
        if (!next) return d
        ok = true
        return next
      })
      return ok ? map(target) : null
    },

    mergeBuildings: (tid, oids) => {
      const d0 = curData()
      const t = d0?.buildings.find((b) => b.id === tid)
      const others = (d0?.buildings ?? []).filter((b) => b.id !== tid && oids.includes(b.id))
      if (!d0 || !t || !others.length) return false
      const ring = unionPolys([t.outline as Pt[], ...others.map((o) => o.outline as Pt[])])
      if (!ring) return false
      if (d0.buildings.some((b) => b.id !== tid && !oids.includes(b.id) && polysOverlap(b.outline as Pt[], ring))) return false
      const gone = new Set(others.map((o) => o.id))
      const holesAll = [t, ...others].flatMap((b) => (b.holes ?? []) as Pt[][]).filter((h) => h.every((p) => inRing(p, ring)))
      // Lantai selevel disatukan. Bentuk lantai hasil = gabungan bentuk lantai itu di tiap gedung yang punya level itu, kalau salah satu punya bentuk sendiri
      // atau tidak semua gedung punya lantainya (jejak lantai tidak ikut melebar ke seluruh denah gabungan); gabungan tak bersambung → ikut denah.
      const parts = [t, ...others]
      const floors = [...new Set(parts.flatMap((b) => b.floors.map((f) => f.level)))].sort((a, c) => a - c).map((l) => {
        const have = parts.filter((b) => b.floors.some((f) => f.level === l))
        const { outline: _o, ...base } = have[0].floors.find((f) => f.level === l)!
        const own = have.some((b) => b.floors.find((f) => f.level === l)?.outline) || have.length < parts.length
        const shape = own ? unionPolys(have.map((b) => floorShape(b, l).outline)) : null
        return shape ? { ...base, outline: shape } : base
      })
      const mv = <T extends { properties: { building: string } }>(f: T): T => (gone.has(f.properties.building) ? { ...f, properties: { ...f.properties, building: tid } } : f)
      let ok = false
      edit((d) => {
        const next = fixStairs({
          ...d,
          buildings: d.buildings.filter((b) => !gone.has(b.id)).map((b) => (b.id === tid ? { ...b, outline: ring, center: center(ring), floors, ...(holesAll.length ? { holes: holesAll } : {}) } : b)),
          rooms: { ...d.rooms, features: d.rooms.features.map(mv) },
          devices: { ...d.devices, features: d.devices.features.map(mv) },
          doors: { ...d.doors, features: d.doors.features.map(mv) },
          views: (d.views ?? []).map((v) => (gone.has(v.bid) ? { ...v, bid: tid } : v)),
        }, tid)
        if (!next) return d
        ok = true
        return next
      })
      return ok
    },

    updateRoom: (id, patch) => {
      // ruangan terkunci tidak bisa diubah; hanya `locked` itu sendiri yang boleh diganti
      if (curData()?.rooms.features.find((f) => f.properties.id === id)?.properties.locked && Object.keys(patch).some((k) => k !== 'locked')) return
      edit((d) => {
        const cur = d.rooms.features.find((f) => f.properties.id === id)?.properties
        // tangga → ruang/koridor/void: buang semua sifat tangga (salinan di lantai lain tetap jadi tangga); ruang → tangga: tangga satu lantai baru
        const unstair = cur?.kind === 'stair' && patch.kind !== undefined && patch.kind !== 'stair'
        const tostair = cur !== undefined && cur.kind !== 'stair' && patch.kind === 'stair'
        const clear = { stair: undefined, shape: undefined, ramp: undefined, axis: undefined, rev: undefined }
        const nextRooms = d.rooms.features.map((f) => (f.properties.id === id ? { ...f, properties: { ...f.properties, ...(unstair ? clear : {}), ...(tostair ? { stair: newStairId() } : {}), ...patch } } : f))
        const devices = cur && (patch.name !== undefined || patch.kind !== undefined)
          ? syncDeviceRooms(d.devices, nextRooms, new Set([`${cur.building}:${cur.level}`]))
          : d.devices
        return { ...d, rooms: { ...d.rooms, features: nextRooms }, devices }
      })
    },

    setPts: (entries, carry) =>
      get().canPlace(entries) && edit((d) => {
        const m = new Map(entries)
        const olds = d.rooms.features.filter((f) => m.has(f.properties.id))
        const nextRooms = d.rooms.features.map((f) => (m.has(f.properties.id) ? { ...f, geometry: poly(m.get(f.properties.id)!) } : f))
        const devices = carry
          ? { ...d.devices, features: d.devices.features.map((f) => {
            const p = f.geometry.coordinates as Pt
            const r = olds.find((o) => o.properties.building === f.properties.building && o.properties.level === f.properties.level && pointInRing(p, open(o.geometry.coordinates[0])))
            return r ? { ...f, geometry: { type: 'Point' as const, coordinates: carry(p, r.properties.id) } } : f
          }) }
          : syncDeviceRooms(d.devices, nextRooms, new Set(olds.map((o) => `${o.properties.building}:${o.properties.level}`)))
        return {
          ...d,
          rooms: { ...d.rooms, features: nextRooms },
          devices,
          doors: carry ? { ...d.doors, features: d.doors.features.map((f) => (m.has(f.properties.room) ? { ...f, geometry: { type: 'LineString', coordinates: (f.geometry.coordinates as Pt[]).map((p) => carry(p, f.properties.room)) } } : f)) } : reseatDoors(d, m),
        }
      }),

    addDevices: (bid, level, items) => {
      const d0 = curData()
      const used = new Set(d0?.devices.features.map((f) => f.properties.id))
      const rooms = d0?.rooms.features ?? []
      const ips = new Set((d0?.devices.features ?? []).map((f) => f.properties.ip.trim()).filter(Boolean))
      const vlans = d0?.vlans ?? ([...vlansMap.values()] as VlanDef[])
      const b0 = d0?.buildings.find((b) => b.id === bid), bd = b0 && floorShape(b0, level)
      if (b0 && !b0.floors.some((f) => f.level === level)) return []
      const fitting = bd ? items.filter((it) => inBuilding(it.pt, bd)) : items
      // catat IP eksplisit di batch ini terlebih dulu agar auto-IP tidak mencuri IP item berikutnya
      for (const it of fitting) {
        const explicit = it.ip?.trim()
        if (explicit) ips.add(explicit)
      }
      const added: Device[] = fitting.map((it) => {
        let n = 1
        while ([...used].some((u) => u === `${PREFIX[it.type]}-${n}` || u.startsWith(`${PREFIX[it.type]}-${n}-`))) n++
        const id = deviceId(PREFIX[it.type], n)
        used.add(id)
        const explicit = it.ip?.trim()
        const cidr = vlanCidrFor(vlans, bid, it.mgmtVlan)
        const ip = explicit || freeIp(ips, level, cidr ? { cidr } : undefined)
        return {
          type: 'Feature',
          properties: {
            id,
            building: bid,
            level,
            type: it.type,
            name: it.name ?? `${LABEL[it.type]} ${n}`,
            ip,
            status: it.status ?? 'up',
            room: it.room ?? roomAt(rooms, bid, level, it.pt),
            ...(it.txPower !== undefined ? { txPower: it.txPower } : {}),
            ...(it.mgmtVlan !== undefined ? { mgmtVlan: it.mgmtVlan } : {}),
            ...(it.vendor !== undefined ? { vendor: it.vendor } : {}),
            ...(it.poweredBy !== undefined ? { poweredBy: it.poweredBy } : {}),
            ...(it.capacityVa !== undefined ? { capacityVa: it.capacityVa } : {}),
            ...(it.runtimeMin !== undefined ? { runtimeMin: it.runtimeMin } : {}),
          },
          geometry: { type: 'Point', coordinates: it.pt },
        }
      })
      edit((d) => ({ ...d, devices: { ...d.devices, features: [...d.devices.features, ...added] } }))
      return added.map((f) => f.properties.id)
    },

    updateDevice: (id, patch) =>
      edit((d) => ({ ...d, devices: { ...d.devices, features: d.devices.features.map((f) => (f.properties.id === id ? { ...f, properties: { ...f.properties, ...patch } } : f)) } })),

    renameMany: (entries) => {
      const patch = new Map<string, Partial<RoomProps>>()
      for (const e of entries) patch.set(e.id, { ...patch.get(e.id), [e.field]: e.value })
      const changed = (f: { properties: Partial<RoomProps> }, p: Partial<RoomProps>) => Object.keys(p).some((k) => f.properties[k as keyof RoomProps] !== p[k as keyof RoomProps])
      edit((d) => {
        const roomScope = new Set<string>()
        const nextRooms = d.rooms.features.map((f) => {
          const p = patch.get(f.properties.id)
          if (p && !f.properties.locked && changed(f, p)) {
            if (p.name !== undefined && p.name !== f.properties.name) roomScope.add(`${f.properties.building}:${f.properties.level}`)
            return { ...f, properties: { ...f.properties, ...p } }
          }
          return f
        })
        const renamedDevs = { ...d.devices, features: d.devices.features.map((f) => {
          const p = patch.get(f.properties.id)
          return p?.name !== undefined && p.name !== f.properties.name ? { ...f, properties: { ...f.properties, name: p.name } } : f
        }) }
        return {
          ...d,
          rooms: { ...d.rooms, features: nextRooms },
          devices: roomScope.size ? syncDeviceRooms(renamedDevs, nextRooms, roomScope) : renamedDevs,
        }
      })
    },

    // Pindah perangkat; nama ruang ikut diperbarui sesuai ruangan yang ditempati
    // Semua atau tidak sama sekali: kalau satu perangkat keluar gedung, seluruh gerakan ditolak (grup tidak boleh berubah bentuk)
    moveDevices: (entries) => {
      const m = new Map(entries)
      const d0 = curData()
      if (!d0 || entries.some(([id, p]) => { const f = d0.devices.features.find((x) => x.properties.id === id); const bdg = f && d0.buildings.find((b) => b.id === f.properties.building); return bdg && !inBuilding(p, floorShape(bdg, f.properties.level)) })) return false
      edit((d) => ({
        ...d,
        devices: { ...d.devices, features: d.devices.features.map((f) => {
          const p = m.get(f.properties.id)
          return p ? { ...f, geometry: { type: 'Point', coordinates: p }, properties: { ...f.properties, room: roomAt(d.rooms.features, f.properties.building, f.properties.level, p) } } : f
        }) },
      }))
      return true
    },

    removeItems: (ids) =>
      edit((d) => {
        const goneRooms = d.rooms.features.filter((f) => !f.properties.locked && ids.includes(f.properties.id))
        const gone = new Set(goneRooms.map((f) => f.properties.id))
        const nextRooms = d.rooms.features.filter((f) => !gone.has(f.properties.id))
        const keptDevs = { ...d.devices, features: d.devices.features.filter((f) => !ids.includes(f.properties.id)) }
        const devices = goneRooms.length
          ? syncDeviceRooms(keptDevs, nextRooms, new Set(goneRooms.map((f) => `${f.properties.building}:${f.properties.level}`)))
          : keptDevs
        return prune({
          ...d,
          links: d.links.filter((l) => !ids.includes(l.id)),
          rooms: { ...d.rooms, features: nextRooms },
          devices,
          doors: { ...d.doors, features: d.doors.features.filter((f) => !ids.includes(f.properties.id) && !gone.has(f.properties.room)) }, // pintu ikut hilang bersama ruangan induknya
        })
      }),

    addLink: (a, b, kind) => {
      if (a === b || curData()?.links.some((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a))) return null
      const id = uid('l')
      edit((d) => ({ ...d, links: [...d.links, { id, a, b, kind }] }))
      return id
    },

    straightenLink: (id) => edit((d) => {
      const l = d.links.find((x) => x.id === id)
      const at = (i: string) => d.devices.features.find((f) => f.properties.id === i)?.geometry.coordinates as Pt | undefined
      const a = at(l?.a ?? ''), b = at(l?.b ?? '')
      if (!l || !a || !b || !l.via?.length) return d
      const m = mPerDeg(a[1]), tol = 1.5
      const via: Pt[] = []
      let prev: Pt = a
      for (const p of l.via) {
        const q: Pt = [...p]
        const dx = Math.abs(p[0] - prev[0]) * m.x, dy = Math.abs(p[1] - prev[1]) * m.y
        if (dx < tol && dx <= dy) q[0] = prev[0]; else if (dy < tol) q[1] = prev[1]
        via.push(q); prev = q
      }
      return { ...d, links: d.links.map((x) => (x.id === id ? { ...x, via } : x)) }
    }),

    updateLink: (id, patch) => edit((d) => ({ ...d, links: d.links.map((l) => (l.id === id ? { ...l, ...patch } : l)) })),

    // Atur ulang jalur kabel: buang titik belok manual, pakai lurus atau siku otomatis
    routeLinks: (ids, route) => edit((d) => ({ ...d, links: d.links.map((l) => (ids.includes(l.id) ? { ...l, route, via: undefined } : l)) })),

    // Rutekan kabel otomatis lewat koridor dalam satu transaksi (satu langkah undo); kabel antar lantai/gedung dilewati
    autoRouteLinks: (ids) => {
      let routed = 0, crossFloor = 0, failed = 0
      const target = new Set(ids)
      edit((d) => {
        const devMap = new Map(d.devices.features.map((f) => [f.properties.id, f]))
        const bldMap = new Map(d.buildings.map((b) => [b.id, b]))
        const floorCache = new Map<string, CableGrid | null>()
        const getFloor = (bid: string, level: number) => {
          const key = `${bid}:${level}`
          if (floorCache.has(key)) return floorCache.get(key)!
          const b = bldMap.get(bid)
          if (!b) return null
          const rooms = d.rooms.features
            .filter((r) => r.properties.building === bid && r.properties.level === level)
            .map((r) => ({ ring: open(r.geometry.coordinates[0]), kind: r.properties.kind }))
          const g = cableGrid({ ...floorShape(b, level), rooms })
          floorCache.set(key, g)
          return g
        }
        const links = d.links.map((l) => {
          if (!target.has(l.id)) return l
          const da = devMap.get(l.a), db = devMap.get(l.b)
          if (!da || !db || da.properties.building !== db.properties.building || da.properties.level !== db.properties.level) {
            crossFloor++
            return l
          }
          const grid = getFloor(da.properties.building, da.properties.level)
          const via = grid && routeOnGrid(grid, da.geometry.coordinates as Pt, db.geometry.coordinates as Pt)
          if (!via) { failed++; return l }
          routed++
          return { ...l, via: via.length ? via : undefined, route: 'straight' as const }
        })
        return routed > 0 ? { ...d, links } : d
      })
      return { routed, crossFloor, failed }
    },

    updateBuilding: (id, patch) => edit((d) => ({ ...d, buildings: bld(d, id, (b) => ({ ...b, ...patch })) })),

    setFloorOutline: (bid, level, pts) => {
      const d = curData()
      const b = d?.buildings.find((x) => x.id === bid)
      if (!d || !b || !b.floors.some((f) => f.level === level)) return false
      if (pts && floorOutlineError(d, bid, level, pts)) return false // alasan: floorOutlineError (src/dataFloor.ts)
      edit((x) => ({ ...x, buildings: bld(x, bid, (bb) => ({ ...bb, floors: bb.floors.map((f) => { if (f.level !== level) return f; const { outline: _o, ...rest } = f; return pts ? { ...rest, outline: pts } : rest }) })) }))
      return true
    },

    updateFloor: (bid, level, patch) =>
      edit((d) => ({ ...d, buildings: bld(d, bid, (b) => ({ ...b, floors: b.floors.map((f) => (f.level === level ? { ...f, ...patch } : f)) })) })),

    // Pintu di titik terdekat pada sisi ruangan induk
    addDoor: (bid, level, roomId, pt, widthM) => {
      const room = curData()?.rooms.features.find((f) => f.properties.id === roomId)
      if (!room) return null
      const e = nearestOnRing(pt, open(room.geometry.coordinates[0]))
      const id = uid('d')
      edit((d) => ({ ...d, doors: { ...d.doors, features: [...d.doors.features, { type: 'Feature', properties: { id, building: bid, level, room: roomId, width: widthM }, geometry: { type: 'LineString', coordinates: doorSeg(e.pt, e.a, e.b, widthM) } }] } }))
      return id
    },

    moveDoor: (id, pt) =>
      edit((d) => {
        const door = d.doors.features.find((f) => f.properties.id === id)
        const room = door && d.rooms.features.find((f) => f.properties.id === door.properties.room)
        if (!door || !room) return d
        const e = nearestOnRing(pt, open(room.geometry.coordinates[0]))
        return { ...d, doors: { ...d.doors, features: d.doors.features.map((f) => (f === door ? { ...f, geometry: { type: 'LineString', coordinates: doorSeg(e.pt, e.a, e.b, door.properties.width) } } : f)) } }
      }),

    updateDoor: (id, patch) => edit((d) => ({ ...d, doors: { ...d.doors, features: d.doors.features.map((f) => (f.properties.id === id ? { ...f, properties: { ...f.properties, ...patch } } : f)) } })),

    setDoorWidth: (id, widthM) =>
      edit((d) => ({
        ...d,
        doors: { ...d.doors, features: d.doors.features.map((f) => {
          if (f.properties.id !== id || widthM <= 0) return f
          const [a, b] = f.geometry.coordinates as Pt[]
          return { ...f, properties: { ...f.properties, width: widthM }, geometry: { type: 'LineString', coordinates: doorSeg([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], a, b, widthM) } }
        }) },
      })),

    saveView: (name, state) => {
      const id = uid('v')
      const clean = name.trim().slice(0, VIEW_NAME_MAX) || `Preset ${(curData()?.views?.length ?? 0) + 1}`
      const norm = normalizeTwinView(state)
      edit((d) => ({ ...d, views: [...(d.views ?? []), { id, name: clean, ...norm }] }))
      return id
    },

    removeView: (id) => edit((d) => ({ ...d, views: (d.views ?? []).filter((v) => v.id !== id) })),

    addVlan: (v) => {
      const d0 = curData()
      if (!d0 || !Number.isInteger(v.vid) || v.vid < 1 || v.vid > 4094) return null
      const id = v.id?.trim() || String(v.vid)
      const list = d0.vlans ?? []
      if (list.some((x) => x.id === id || x.vid === v.vid)) return null
      const next: VlanDef = { ...v, id, name: v.name.trim() || `VLAN ${v.vid}` }
      edit((d) => ({ ...d, vlans: [...(d.vlans ?? []), next] }))
      return id
    },

    updateVlan: (id, patch) => edit((d) => {
      const list = d.vlans ?? []
      const cur = list.find((x) => x.id === id)
      if (!cur) return d
      if (patch.vid !== undefined && (!Number.isInteger(patch.vid) || patch.vid < 1 || patch.vid > 4094 || list.some((x) => x.id !== id && x.vid === patch.vid))) return d
      const next: VlanDef = { ...cur, ...patch, id: cur.id, ...(patch.name !== undefined ? { name: patch.name.trim() || cur.name } : {}) }
      return { ...d, vlans: list.map((x) => (x.id === id ? next : x)) }
    }),

    removeVlan: (id) => edit((d) => {
      const list = d.vlans ?? []
      if (!list.some((x) => x.id === id)) return d
      return { ...d, vlans: list.filter((x) => x.id !== id) }
    }),

    updateSite: (patch) => edit((d) => {
      const next = { ...(d.site ?? {}) } as Record<string, unknown>
      let changed = false
      for (const [k, v] of Object.entries(patch)) {
        if (k === RESTORE_SEQ_KEY) continue
        if (v === undefined) {
          if (k in next) { delete next[k]; changed = true }
        } else if (next[k] !== v) {
          next[k] = v
          changed = true
        }
      }
      if (!changed) return d
      return { ...d, site: Object.keys(next).length ? (next as unknown as SiteConfig) : undefined }
    }),

    importAll: (d) => edit(() => {
      const rawRooms = d.rooms?.features ? { ...d.rooms, features: [...d.rooms.features] } : { type: 'FeatureCollection' as const, features: [] }
      const rawDevices = d.devices?.features ? { ...d.devices, features: [...d.devices.features] } : { type: 'FeatureCollection' as const, features: [] }
      const rawDoors = d.doors?.features ? { ...d.doors, features: [...d.doors.features] } : { type: 'FeatureCollection' as const, features: [] }
      const base = normalize(d.buildings ?? [], rawRooms, rawDevices, [...(d.links ?? [])], rawDoors)
      // Validasi klien: buang gedung/ruangan/lubang berpoligon tak sederhana dan rujukan yatim, lalu prune kabel
      const seenBids = new Set<string>()
      const buildings = base.buildings.filter((b) => {
        if (!b || typeof b.id !== 'string' || !b.id || seenBids.has(b.id)) return false
        if (!Array.isArray(b.floors) || !b.floors.length) return false
        if (!Array.isArray(b.outline) || !isSimpleRing(b.outline as Pt[])) return false
        seenBids.add(b.id)
        return true
      }).map((b) => ({
        ...b,
        ...(b.holes ? { holes: b.holes.filter((h) => Array.isArray(h) && isSimpleRing(h as Pt[])) } : {}),
        floors: b.floors.map((f) => {
          if (!f.outline) return f
          if (Array.isArray(f.outline) && isSimpleRing(f.outline as Pt[]) && ringInRing(f.outline as Pt[], b.outline as Pt[])) return f
          const { outline: _o, ...rest } = f
          return rest
        }),
      }))
      const floorSet = new Map(buildings.map((b) => [b.id, new Set(b.floors.map((f) => f.level))]))
      const hasFloor = (bid: string, level: number) => floorSet.get(bid)?.has(level) ?? false
      const rooms = base.rooms.features.filter((f) =>
        !!f?.properties?.id
        && hasFloor(f.properties.building, f.properties.level)
        && Array.isArray(f.geometry?.coordinates?.[0])
        && f.geometry.coordinates[0].length >= 4
        && isSimpleRing(open(f.geometry.coordinates[0])))
      const roomIds = new Set(rooms.map((f) => f.properties.id))
      const devices = base.devices.features.filter((f) =>
        !!f?.properties?.id
        && hasFloor(f.properties.building, f.properties.level)
        && Array.isArray(f.geometry?.coordinates)
        && f.geometry.coordinates.length >= 2)
      const doors = base.doors.features.filter((f) =>
        !!f?.properties?.id
        && roomIds.has(f.properties.room)
        && hasFloor(f.properties.building, f.properties.level)
        && Array.isArray(f.geometry?.coordinates)
        && f.geometry.coordinates.length >= 2)
      const views = (d.views ?? []).filter((v) => !v.bid || hasFloor(v.bid, v.level))
      const vlans = (d.vlans ?? []).filter(isValidVlan)
      const site = d.site && typeof d.site === 'object' && !Array.isArray(d.site)
        ? (Object.fromEntries(Object.entries(d.site).filter(([k]) => k !== RESTORE_SEQ_KEY)) as unknown as SiteConfig)
        : undefined
      return prune({
        buildings,
        rooms: { type: 'FeatureCollection', features: rooms },
        devices: { type: 'FeatureCollection', features: devices },
        links: base.links,
        doors: { type: 'FeatureCollection', features: doors },
        views,
        vlans,
        site,
      })
    }), // lengkapi id/denah data lama, validasi klien, dan pangkas kabel yatim
  }
})

// Coba lagi dari layar (DataState): kalau galat, muat ulang; kalau masih menunggu sinkron, sambung ulang
// WebSocket supaya sinkron dimulai lagi (load() yang sedang berjalan tetap menunggu hasilnya)
export const retryData = () => {
  const s = useDataStore.getState()
  if (s.error || !started) { void s.load(); return }
  provider.disconnect()
  provider.connect()
}
