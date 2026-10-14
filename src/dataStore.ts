import { create } from 'zustand'
import type { Building, Doors, Floor, Link, LinkKind, DeviceProps, DeviceType, Devices, Rooms, RoomProps } from './types'
import { bbox, center, close, distToRing, doorSeg, fitsBuilding, inBuilding, inRing, unionPolys, polysOverlap, mPerDeg, nearestOnRing, open, orientStair, pointInRing, rectAround, rectRing, type Pt } from './geo'
import { autoName, joinOrder, migrateStairs, needsStairMigration, newStairId, stairDest, stairIndex, stairSegs } from './stairs'
import { useMapStore } from './store'
import { setFloorHeights } from './links'
import { LOCAL, SEED, logArr, maps, me, undoManager, whenSynced, ydoc } from './collab'

export interface Data {
  buildings: Building[]
  rooms: Rooms
  devices: Devices
  links: Link[]
  doors: Doors
}
type Room = Rooms['features'][number]
type Device = Devices['features'][number]
export interface NewDevice { type: DeviceType; pt: Pt; name?: string; ip?: string; status?: DeviceProps['status']; room?: string }
const PREFIX: Record<DeviceType, string> = { router: 'RT', switch: 'SW', ap: 'AP', server: 'SRV' }
const LABEL: Record<DeviceType, string> = { router: 'Router', switch: 'Switch', ap: 'AP', server: 'Server' }
export interface NewRoom { pts: Pt[]; kind?: RoomProps['kind']; name?: string; flat?: boolean; ramp?: boolean; axis?: boolean; rev?: boolean; stair?: string; seq?: number }

interface DataState {
  data: Data | null
  load: () => Promise<void>
  addBuilding: (name: string, outline: Pt[]) => string | null // null = menimpa gedung lain
  addHole: (bid: string, ring: Pt[]) => boolean // halaman dalam (gedung donat); false = di luar denah / menimpa ruangan, perangkat, atau lubang lain
  removeHole: (bid: string, index: number) => void
  setOutline: (bid: string, pts: Pt[], carry?: (p: Pt) => Pt) => boolean
  canPlace: (entries: [string, Pt[]][]) => boolean
  renameBuilding: (id: string, name: string) => void
  removeBuilding: (id: string) => void
  // at = sisipkan di level ini (lantai di atasnya naik satu); kosong = paling atas. at = 0 → lantai paling bawah (mis. basement)
  addFloor: (bid: string, name: string, copyLevel?: number, at?: number) => number
  swapFloors: (bid: string, a: number, b: number) => void // tukar urutan dua lantai beserta isinya
  renameFloor: (bid: string, level: number, name: string) => void
  removeFloor: (bid: string, level: number) => void
  addRooms: (bid: string, level: number, items: NewRoom[]) => string[]
  // Tangga baru = satu tangga dengan dua segmen (lantai asal & tujuan, bentuk sama); posisi tiap lantai bebas diubah
  addStairPair: (bid: string, level: number, to: number, item: Pick<NewRoom, 'pts' | 'ramp' | 'axis' | 'rev'>) => string | null
  // Tangga + bordes: satu kotak dibagi tiga di sumbu terpanjang (lajur bawah 40%, bordes 20%, lajur atas 40%), satu tangga berurutan
  addStairWithLanding: (bid: string, level: number, to: number, a: Pt, b: Pt, ramp?: boolean) => string | null
  // Tangga U (putar balik) menerus ke lantai tujuan: tiap lantai dibagi dua lajur berdampingan + bordes di ujung jauh (80/20 di sumbu terpanjang).
  // Lantai tujuan bersebelahan = satu tangga U; tujuan beberapa lantai = satu bukaan menerus, tiap lantai antara punya lajur datang & lajur pergi.
  addStairShaft: (bid: string, level: number, to: number, a: Pt, b: Pt, ramp?: boolean) => string | null
  // Gabung: ruangan (satu lantai, bentuk jadi gabungan, null kalau tidak bersambung), lantai (isi pindah ke lantai terendah yang dipilih), gedung (denah digabung, lantai selevel disatukan)
  mergeRooms: (ids: string[]) => string | null
  mergeFloors: (bid: string, levels: number[]) => number | null
  mergeBuildings: (target: string, others: string[]) => boolean
  joinStairs: (a: string, b: string) => string | null // gabung tangga ruangan b ke tangga ruangan a (urutan diatur otomatis). Hasil = alasan penolakan, null = berhasil
  detachStair: (id: string) => void // lepas satu segmen jadi tangga sendiri
  setStairTo: (id: string, to: number) => void // lajur tunggal: buat pasangannya di lantai `to`; tangga dua lantai: segmen di lantai seberang pindah ke `to` (beserta pintunya)
  flipStair: (id: string) => void // tukar ujung bawah/atas di semua lajur tangga yang sama
  renameStair: (stair: string) => void
  updateRoom: (id: string, patch: Partial<RoomProps>) => void
  // carry: perangkat di dalam ruangan (sebelum diubah) ikut dipindah lewat fungsi ini
  setPts: (entries: [string, Pt[]][], carry?: (p: Pt, roomId: string) => Pt) => void
  addDevices: (bid: string, level: number, items: NewDevice[]) => string[]
  updateDevice: (id: string, patch: Partial<DeviceProps>) => void
  moveDevices: (entries: [string, Pt][]) => void
  removeItems: (ids: string[]) => void
  addLink: (a: string, b: string, kind: LinkKind) => string | null
  updateLink: (id: string, patch: Partial<Link>) => void
  straightenLink: (id: string) => void // titik belok yang nyaris lurus (<1,5 m) diluruskan ke sumbu
  routeLinks: (ids: string[], route: 'straight' | 'orth') => void
  updateBuilding: (id: string, patch: Partial<Building>) => void
  updateFloor: (bid: string, level: number, patch: Partial<Floor>) => void
  addDoor: (bid: string, level: number, roomId: string, pt: Pt, widthM: number) => string | null
  moveDoor: (id: string, pt: Pt) => void // geser sepanjang sisi ruangan induk
  setDoorWidth: (id: string, widthM: number) => void
  updateDoor: (id: string, patch: Partial<Doors['features'][number]['properties']>) => void
  importAll: (d: Data) => void
}

// Urutan tangga harus bawah → atas. Setelah lantai ditukar, tangga yang kini berurutan atas → bawah dibalik urutannya.
function upright(rooms: Room[]): Room[] {
  const flip = new Map<string, number>()
  stairIndex(rooms).forEach((segs) => {
    const fl = segs.filter((f) => !f.properties.flat)
    if (fl.length > 1 && fl[0].properties.level > fl[fl.length - 1].properties.level) segs.forEach((f, i) => flip.set(f.properties.id, segs.length - 1 - i))
  })
  return flip.size ? rooms.map((f) => (flip.has(f.properties.id) ? { ...f, properties: { ...f.properties, seq: flip.get(f.properties.id) } } : f)) : rooms
}
const newId = () => `r-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
const url = (f: string) => `${import.meta.env.BASE_URL}data/${f}`
// Nama ruangan yang memuat titik p (ruang diutamakan daripada koridor)
const roomAt = (rooms: Room[], bid: string, level: number, p: Pt) => {
  const hit = rooms.filter((f) => f.properties.building === bid && f.properties.level === level && pointInRing(p, open(f.geometry.coordinates[0])))
  return (hit.find((f) => f.properties.kind === 'room') ?? hit[0])?.properties.name ?? ''
}
// Buang kabel yang salah satu ujungnya sudah tidak ada
const prune = (d: Data): Data => {
  const ids = new Set(d.devices.features.map((f) => f.properties.id))
  return { ...d, links: d.links.filter((l) => ids.has(l.a) && ids.has(l.b)) }
}
const poly = (pts: Pt[]) => ({ type: 'Polygon' as const, coordinates: [close(pts)] })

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
    if (old !== x) { m.set(k, x); changes.push({ op: old === undefined ? 'tambah' : 'ubah', kind, name: name(x) }) }
  }
  before.forEach((x, k) => { if (!seen.has(k)) { m.delete(k); changes.push({ op: 'hapus', kind, name: name(x) }) } })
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
    if (last && last.u === u && last.x === x && t - last.t < 30_000) logArr.delete(logArr.length - 1, 1) // seret/geser beruntun = satu baris
    logArr.push([{ t, u, x }])
  })
  if (logArr.length > 500) logArr.delete(0, logArr.length - 400)
}

// Data lama belum punya id ruangan/gedung atau denah gedung: lengkapi sebelum disemai ke dokumen bersama
function normalize(b: unknown, rooms: Rooms, devices: Devices, links: Link[], doors: Doors): Data {
  const buildings: Building[] = Array.isArray(b) ? b : [b as Building] // format lama: satu gedung
  const first = buildings[0].id
  rooms.features.forEach((f) => { f.properties.id ??= newId(); f.properties.building ??= first })
  devices.features.forEach((f) => { f.properties.building ??= first })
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

export const useDataStore = create<DataState>()((set, get) => {
  const edit = (fn: (d: Data) => Data) => {
    const d = get().data
    if (!d) return
    const n = fn(d)
    if (n === d) return
    ydoc.transact(() => {
      pushDiff(maps.buildings, d.buildings, n.buildings, (x) => x.id, 'gedung', (x) => x.name)
      pushDiff(maps.rooms, d.rooms.features, n.rooms.features, (x) => x.properties.id, 'ruangan', (x) => x.properties.name)
      pushDiff(maps.devices, d.devices.features, n.devices.features, (x) => x.properties.id, 'perangkat', (x) => x.properties.name)
      pushDiff(maps.links, d.links, n.links, (x) => x.id, 'kabel', (x) => x.label || x.id)
      pushDiff(maps.doors, d.doors.features, n.doors.features, (x) => x.properties.id, 'pintu', (x) => x.properties.id)
      logChanges()
    }, LOCAL)
  }
  const bld = (d: Data, id: string, fn: (b: Building) => Building) => d.buildings.map((b) => (b.id === id ? fn(b) : b))

  return {
    data: null,

    // Sambung ke server, tunggu sinkron pertama. Dokumen kosong (server baru hidup) = disemai dari file di public/data.
    load: async () => {
      if (started) return
      started = true
      await whenSynced()
      if (!maps.buildings.size) {
        const get1 = (f: string) => fetch(url(f)).then((r) => r.json())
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
      migrateDoc()
      // Setiap perubahan (lokal, orang lain, undo) lewat sini: dokumen bersama = sumber kebenaran
      ydoc.on('afterTransaction', (tr) => {
        if (!tr.changed.size) return
        if (tr.origin !== SEED && tr.changed.has(maps.rooms as unknown as Parameters<typeof tr.changed.has>[0])) queueMicrotask(migrateDoc)
        if (![maps.buildings, maps.rooms, maps.devices, maps.links, maps.doors].some((m) => tr.changed.has(m as never))) return // mis. hanya log
        const prev = built
        const data = build(tr.changed)
        if (data.buildings !== prev?.buildings) setFloorHeights(data.buildings)
        set({ data })
        // Gedung/lantai yang sedang dibuka dihapus orang lain: pindah ke yang masih ada
        const ms = useMapStore.getState()
        const cur = data.buildings.find((x) => x.id === ms.buildingId)
        if (!cur && ms.buildingId) useMapStore.setState({ buildingId: '', level: 0 }) // gedung yang dibuka dihapus orang lain: kembali ke ringkasan
        else if (cur && !cur.floors.some((f) => f.level === ms.level)) useMapStore.setState({ level: 0 })
      })
      const data = build()
      setFloorHeights(data.buildings)
      set({ data })
      useMapStore.setState({ buildingId: '', level: 0 }) // mulai dari ringkasan semua gedung
      undoManager.clear()
    },

    addBuilding: (name, outline) => {
      if (get().data?.buildings.some((b) => polysOverlap(b.outline as Pt[], outline))) return null
      const id = newId()
      edit((d) => ({ ...d, buildings: [...d.buildings, { id, name: name.trim() || `Gedung ${d.buildings.length + 1}`, center: center(outline), outline, zoom: 19, floors: [{ level: 0, name: 'Lantai 1' }] }] }))
      return id
    },

    canPlace: (entries) => {
      const d = get().data
      if (!d) return false
      return entries.every(([id, pts]) => {
        if (d.rooms.features.find((f) => f.properties.id === id)?.properties.locked) return false
        const b = d.buildings.find((x) => x.id === d.rooms.features.find((f) => f.properties.id === id)?.properties.building)
        return !b || fitsBuilding(pts, b as { outline: Pt[]; holes?: Pt[][] })
      })
    },

    // Ubah denah gedung. Dengan carry: seluruh isi gedung (semua lantai) ikut. Tanpa carry: isi harus tetap muat.
    setOutline: (bid, pts, carry) => {
      const d = get().data
      if (!d) return false
      if (d.buildings.some((b) => b.id !== bid && polysOverlap(b.outline as Pt[], pts))) return false
      const mine = (f: { properties: { building: string } }) => f.properties.building === bid
      if (!carry) {
        const holes = (d.buildings.find((b) => b.id === bid)?.holes ?? []) as Pt[][]
        const fits = d.rooms.features.filter(mine).every((f) => open(f.geometry.coordinates[0]).every((p) => inRing(p, pts)))
          && d.devices.features.filter(mine).every((f) => inRing(f.geometry.coordinates as Pt, pts))
          && holes.every((h) => h.every((p) => inRing(p, pts)))
        if (!fits) return false
      }
      edit((x) => ({
        ...x,
        buildings: bld(x, bid, (b) => ({ ...b, outline: pts, center: center(pts), ...(carry && b.holes ? { holes: b.holes.map((h) => h.map((p) => carry(p as Pt))) } : {}) })),
        rooms: carry ? { ...x.rooms, features: x.rooms.features.map((f) => (mine(f) ? { ...f, geometry: poly(open(f.geometry.coordinates[0]).map((p) => carry(p))) } : f)) } : x.rooms,
        devices: carry ? { ...x.devices, features: x.devices.features.map((f) => (mine(f) ? { ...f, geometry: { type: 'Point', coordinates: carry(f.geometry.coordinates as Pt) } } : f)) } : x.devices,
        doors: carry ? { ...x.doors, features: x.doors.features.map((f) => (mine(f) ? { ...f, geometry: { type: 'LineString', coordinates: (f.geometry.coordinates as Pt[]).map((p) => carry(p)) } } : f)) } : x.doors,
      }))
      return true
    },

    addHole: (bid, ring) => {
      const d = get().data
      const b = d?.buildings.find((x) => x.id === bid)
      if (!d || !b || ring.length < 3) return false
      const holes = (b.holes ?? []) as Pt[][]
      const inside = ring.every((p) => inRing(p, b.outline as Pt[]))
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
      })),

    // copyLevel: salin ruangan dari lantai itu ke lantai baru (perangkat tidak ikut)
    addFloor: (bid, name, copyLevel, at) => {
      const floors = get().data?.buildings.find((b) => b.id === bid)?.floors ?? []
      const top = floors.length ? Math.max(...floors.map((f) => f.level)) + 1 : 0
      const level = at === undefined || at >= top ? top : Math.max(0, at)
      const src = copyLevel === undefined ? undefined : copyLevel >= level ? copyLevel + 1 : copyLevel // lantai sumber ikut naik kalau di atas sisipan
      const up = <T extends { properties: { building: string; level: number } }>(f: T): T => (f.properties.building === bid && f.properties.level >= level ? { ...f, properties: { ...f.properties, level: f.properties.level + 1 } } : f)
      edit((d) => {
        const rooms = d.rooms.features.map(up)
        const sids = new Map<string, string>() // tangga yang ikut disalin jadi tangga baru (tidak menyambung ke tangga asal)
        const copies: Room[] = src === undefined ? [] : rooms
          .filter((f) => f.properties.building === bid && f.properties.level === src)
          .map((f) => {
            const sid = f.properties.stair
            if (sid && !sids.has(sid)) sids.set(sid, newStairId())
            return { ...f, properties: { ...f.properties, id: newId(), level, ...(sid ? { stair: sids.get(sid) } : {}) } }
          })
        return {
          ...d,
          buildings: bld(d, bid, (b) => ({ ...b, floors: [...b.floors.map((f) => (f.level >= level ? { ...f, level: f.level + 1 } : f)), { level, name: name.trim() || `Lantai ${floors.length + 1}` }].sort((x, y) => x.level - y.level) })),
          rooms: { ...d.rooms, features: [...rooms, ...copies] },
          devices: { ...d.devices, features: d.devices.features.map(up) },
          doors: { ...d.doors, features: d.doors.features.map(up) },
        }
      })
      return level
    },

    swapFloors: (bid, a, b) => {
      if (a === b) return
      const sw = (l: number) => (l === a ? b : l === b ? a : l)
      const mv = <T extends { properties: { building: string; level: number } }>(f: T): T => (f.properties.building === bid && (f.properties.level === a || f.properties.level === b) ? { ...f, properties: { ...f.properties, level: sw(f.properties.level) } } : f)
      edit((d) => ({
        ...d,
        buildings: bld(d, bid, (x) => ({ ...x, floors: x.floors.map((f) => ({ ...f, level: sw(f.level) })).sort((p, q) => p.level - q.level) })),
        rooms: { ...d.rooms, features: upright(d.rooms.features.map(mv)) },
        devices: { ...d.devices, features: d.devices.features.map(mv) },
        doors: { ...d.doors, features: d.doors.features.map(mv) },
      }))
    },

    renameFloor: (bid, level, name) =>
      edit((d) => ({ ...d, buildings: bld(d, bid, (b) => ({ ...b, floors: b.floors.map((f) => (f.level === level ? { ...f, name } : f)) })) })),

    // Hapus lantai beserta ruangan dan perangkatnya; lantai di atasnya turun satu level
    removeFloor: (bid, level) =>
      edit((d) => {
        const mine = (f: { properties: { building: string; level: number } }) => f.properties.building === bid
        const down = <T extends { properties: { building: string; level: number } }>(f: T): T =>
          mine(f) && f.properties.level > level ? { ...f, properties: { ...f.properties, level: f.properties.level - 1 } } : f
        const keep = (f: { properties: { building: string; level: number } }) => !(mine(f) && f.properties.level === level)
        return prune({
          links: d.links,
          buildings: bld(d, bid, (b) => ({ ...b, floors: b.floors.filter((f) => f.level !== level).map((f) => (f.level > level ? { ...f, level: f.level - 1 } : f)) })),
          // segmen tangga di lantai yang dihapus ikut hilang; tujuan tangga lain diturunkan dari urutan, jadi tidak perlu disesuaikan
          rooms: { ...d.rooms, features: d.rooms.features.filter(keep).map(down) },
          devices: { ...d.devices, features: d.devices.features.filter(keep).map(down) },
          doors: { ...d.doors, features: d.doors.features.filter(keep).map(down) },
        })
      }),

    addRooms: (bid, level, items) => {
      const n = get().data?.rooms.features.filter((f) => f.properties.building === bid && f.properties.level === level).length ?? 0
      const bd = get().data?.buildings.find((b) => b.id === bid) as { outline: Pt[]; holes?: Pt[][] } | undefined
      const fitting = bd ? items.filter((it) => fitsBuilding(it.pts, bd)) : items
      if (!fitting.length) return []
      const added: Room[] = fitting.map((it, i) => ({
        type: 'Feature',
        properties: { id: newId() + i, building: bid, level, kind: it.kind ?? 'room', name: it.name ?? `Ruang ${level + 1}.${n + i + 1}`, ...((it.kind ?? 'room') === 'stair' ? { stair: it.stair ?? newStairId(), seq: it.seq ?? 0 } : {}), ...(it.flat ? { flat: true } : {}), ...(it.ramp ? { ramp: true } : {}), ...(it.axis ? { axis: true } : {}), ...(it.rev ? { rev: true } : {}) },
        geometry: poly(it.pts),
      }))
      edit((d) => ({ ...d, rooms: { ...d.rooms, features: [...d.rooms.features, ...added] } }))
      return added.map((f) => f.properties.id)
    },

    addStairPair: (bid, level, to, item) => {
      const d0 = get().data
      const bd = d0?.buildings.find((b) => b.id === bid) as { outline: Pt[]; holes?: Pt[][] } | undefined
      if (!d0 || (bd && !fitsBuilding(item.pts, bd))) return null
      const toName = (l: number) => d0.buildings.find((b) => b.id === bid)?.floors.find((f) => f.level === l)?.name
      const sid = newStairId(), a = newId(), b = newId()
      // lajur yang sama di dua lantai: segmen lantai bawah dulu
      const mk = (id: string, lv: number, dest: number): Room => ({
        type: 'Feature',
        properties: { id, building: bid, level: lv, kind: 'stair', stair: sid, seq: lv < dest ? 0 : 1, name: `Tangga ke ${toName(dest)}`, ...(item.ramp ? { ramp: true } : {}), ...(item.axis ? { axis: true } : {}), ...(item.rev ? { rev: true } : {}) },
        geometry: poly(item.pts),
      })
      edit((d) => ({ ...d, rooms: { ...d.rooms, features: [...d.rooms.features, mk(a, level, to), mk(b, to, level)] } }))
      return a
    },

    addStairWithLanding: (bid, level, to, a, b, ramp) => {
      const d0 = get().data
      const bd = d0?.buildings.find((x) => x.id === bid) as { outline: Pt[]; holes?: Pt[][] } | undefined
      const bb = bbox([a, b])
      const m = mPerDeg((a[1] + b[1]) / 2)
      const alongX = (bb.maxX - bb.minX) * m.x >= (bb.maxY - bb.minY) * m.y
      const [lo, hi] = alongX ? [bb.minX, bb.maxX] : [bb.minY, bb.maxY]
      const fwd = alongX ? b[0] >= a[0] : b[1] >= a[1] // arah dari klik pertama
      const at = (f: number) => (fwd ? lo + (hi - lo) * f : hi - (hi - lo) * f)
      const seg = (f0: number, f1: number): Pt[] => (alongX ? rectRing([at(f0), bb.minY], [at(f1), bb.maxY]) : rectRing([bb.minX, at(f0)], [bb.maxX, at(f1)]))
      const parts = [seg(0, 0.4), seg(0.4, 0.6), seg(0.6, 1)]
      if (!d0 || (bd && !parts.every((r) => fitsBuilding(r, bd)))) return null
      const toName = (l: number) => d0.buildings.find((x) => x.id === bid)?.floors.find((f) => f.level === l)?.name
      const sid = newStairId()
      const up = to > level
      const orient = (pts: Pt[]) => orientStair(pts, alongX ? 'x' : 'y', up ? a : b)
      const mk = (lv: number, pts: Pt[], seq: number, extra: Partial<Room['properties']>): Room => ({ type: 'Feature', properties: { id: newId() + seq, building: bid, level: lv, kind: 'stair', stair: sid, seq, ...extra, name: extra.name ?? '' }, geometry: poly(pts) })
      // urutan jalan bawah → atas: naik = lajur lantai ini, bordes, lajur lantai tujuan; turun = kebalikannya
      const out = [
        mk(level, parts[0], up ? 0 : 2, { name: `Tangga ke ${toName(to)}`, ...(ramp ? { ramp: true } : {}), ...orient(parts[0]) }),
        mk(level, parts[1], 1, { flat: true, name: 'Bordes' }),
        mk(to, parts[2], up ? 2 : 0, { name: `Tangga ke ${toName(level)}`, ...(ramp ? { ramp: true } : {}), ...orient(parts[2]) }),
      ]
      edit((d) => ({ ...d, rooms: { ...d.rooms, features: [...d.rooms.features, ...out] } }))
      return out[0].properties.id
    },

    addStairShaft: (bid, level, to, a, b, ramp) => {
      const d0 = get().data
      const bd = d0?.buildings.find((x) => x.id === bid) as { outline: Pt[]; holes?: Pt[][] } | undefined
      const floors = d0?.buildings.find((x) => x.id === bid)?.floors ?? []
      const step = to > level ? 1 : -1, up = step > 0
      const lv: number[] = []
      for (let l = level; l !== to + step; l += step) { if (!floors.some((f) => f.level === l)) return null; lv.push(l) } // lantai antara harus ada semua
      const bb = bbox([a, b])
      const m = mPerDeg((a[1] + b[1]) / 2)
      const alongX = (bb.maxX - bb.minX) * m.x >= (bb.maxY - bb.minY) * m.y
      const fwd = alongX ? b[0] >= a[0] : b[1] >= a[1]
      const [lo, hi] = alongX ? [bb.minX, bb.maxX] : [bb.minY, bb.maxY]
      const [clo, chi] = alongX ? [bb.minY, bb.maxY] : [bb.minX, bb.maxX]
      const at = (f: number) => (fwd ? lo + (hi - lo) * f : hi - (hi - lo) * f) // f = 0 di klik pertama
      const box = (f0: number, f1: number, c0: number, c1: number): Pt[] =>
        alongX ? rectRing([at(f0), clo + (chi - clo) * c0], [at(f1), clo + (chi - clo) * c1]) : rectRing([clo + (chi - clo) * c0, at(f0)], [clo + (chi - clo) * c1, at(f1)])
      const end = (f: number): Pt => (alongX ? [at(f), (clo + chi) / 2] : [(clo + chi) / 2, at(f)])
      const [near, far] = [end(0), end(1)]
      const laneA = box(0, 0.8, 0, 0.5), laneB = box(0, 0.8, 0.5, 1), land = box(0.8, 1, 0, 1)
      if (!d0 || (bd && ![laneA, laneB, land].every((r) => fitsBuilding(r, bd)))) return null
      const toName = (l: number) => floors.find((f) => f.level === l)?.name
      const run = alongX ? 'x' : 'y'
      const sid = newStairId()
      let n = 0
      const mk = (lvl: number, pts: Pt[], extra: Partial<Room['properties']>): Room => ({ type: 'Feature', properties: { id: newId() + n++, building: bid, level: lvl, kind: 'stair', stair: sid, ...extra, name: extra.name ?? '' }, geometry: poly(pts) })
      // urutan jalan dari lantai ini ke tujuan: tiap tingkat = lajur pergi, bordes, lajur datang
      const path: Room[] = []
      for (let i = 0; i + 1 < lv.length; i++) {
        const [from, dest] = [lv[i], lv[i + 1]]
        path.push(
          mk(from, laneA, { name: `Tangga ke ${toName(dest)}`, ...(ramp ? { ramp: true } : {}), ...orientStair(laneA, run, up ? near : far) }),
          mk(from, land, { flat: true, name: 'Bordes' }),
          mk(dest, laneB, { name: `Tangga ke ${toName(from)}`, ...(ramp ? { ramp: true } : {}), ...orientStair(laneB, run, up ? far : near) }),
        )
      }
      const ordered = up ? path : [...path].reverse() // seq selalu bawah → atas
      const out = ordered.map((f, i) => ({ ...f, properties: { ...f.properties, seq: i } }))
      edit((d) => ({ ...d, rooms: { ...d.rooms, features: [...d.rooms.features, ...out] } }))
      return path[0].properties.id
    },

    mergeRooms: (ids) => {
      const d0 = get().data
      if (!d0) return null
      const sel = d0.rooms.features.filter((f) => ids.includes(f.properties.id))
      if (sel.length < 2 || sel.some((f) => f.properties.locked)) return null
      const { building, level } = sel[0].properties
      if (sel.some((f) => f.properties.building !== building || f.properties.level !== level)) return null
      const ring = unionPolys(sel.map((f) => open(f.geometry.coordinates[0])))
      if (!ring) return null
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
      const d0 = get().data
      const b0 = d0?.buildings.find((x) => x.id === bid)
      const ls = [...new Set(levels)].filter((l) => b0?.floors.some((f) => f.level === l)).sort((a, c) => a - c)
      if (!d0 || !b0 || ls.length < 2) return null
      const target = ls[0], gone = new Set(ls.slice(1))
      const map = (l: number) => (gone.has(l) ? target : l - ls.slice(1).filter((g) => g < l).length) // lantai yang digabung → target; lantai di atasnya turun
      const mine = (f: { properties: { building: string } }) => f.properties.building === bid
      const lv = <T extends { properties: { building: string; level: number } }>(f: T): T => (mine(f) ? { ...f, properties: { ...f.properties, level: map(f.properties.level) } } : f)
      edit((d) => ({
        ...d,
        buildings: bld(d, bid, (b) => ({ ...b, floors: b.floors.filter((f) => !gone.has(f.level)).map((f) => ({ ...f, level: map(f.level) })) })),
        rooms: { ...d.rooms, features: d.rooms.features.map(lv) }, // tangga antar lantai yang disatukan tak punya tujuan lagi (diturunkan dari urutan)
        devices: { ...d.devices, features: d.devices.features.map(lv) },
        doors: { ...d.doors, features: d.doors.features.map(lv) },
      }))
      return map(target)
    },

    mergeBuildings: (tid, oids) => {
      const d0 = get().data
      const t = d0?.buildings.find((b) => b.id === tid)
      const others = (d0?.buildings ?? []).filter((b) => b.id !== tid && oids.includes(b.id))
      if (!d0 || !t || !others.length) return false
      const ring = unionPolys([t.outline as Pt[], ...others.map((o) => o.outline as Pt[])])
      if (!ring) return false
      if (d0.buildings.some((b) => b.id !== tid && !oids.includes(b.id) && polysOverlap(b.outline as Pt[], ring))) return false
      const gone = new Set(others.map((o) => o.id))
      const holesAll = [t, ...others].flatMap((b) => (b.holes ?? []) as Pt[][]).filter((h) => h.every((p) => inRing(p, ring)))
      const floors = [...t.floors]
      for (const o of others) for (const f of o.floors) if (!floors.some((x) => x.level === f.level)) floors.push(f) // lantai selevel disatukan
      floors.sort((a, c) => a.level - c.level)
      const mv = <T extends { properties: { building: string } }>(f: T): T => (gone.has(f.properties.building) ? { ...f, properties: { ...f.properties, building: tid } } : f)
      edit((d) => ({
        ...d,
        buildings: d.buildings.filter((b) => !gone.has(b.id)).map((b) => (b.id === tid ? { ...b, outline: ring, center: center(ring), floors, ...(holesAll.length ? { holes: holesAll } : {}) } : b)),
        rooms: { ...d.rooms, features: d.rooms.features.map(mv) },
        devices: { ...d.devices, features: d.devices.features.map(mv) },
        doors: { ...d.doors, features: d.doors.features.map(mv) },
      }))
      return true
    },

    joinStairs: (a, b) => {
      const d0 = get().data
      const ra = d0?.rooms.features.find((f) => f.properties.id === a)?.properties, rb = d0?.rooms.features.find((f) => f.properties.id === b)?.properties
      if (!d0 || !ra?.stair || !rb?.stair) return 'Hanya tangga/bordes yang bisa dihubungkan'
      const order = joinOrder(d0.rooms.features, ra.stair, rb.stair)
      if (typeof order === 'string') return order
      const seq = new Map(order.map((f, i) => [f.properties.id, i]))
      edit((d) => ({ ...d, rooms: { ...d.rooms, features: d.rooms.features.map((f) => (seq.has(f.properties.id) ? { ...f, properties: { ...f.properties, stair: ra.stair, seq: seq.get(f.properties.id) } } : f)) } }))
      get().renameStair(ra.stair)
      return null
    },

    detachStair: (id) =>
      edit((d) => ({ ...d, rooms: { ...d.rooms, features: d.rooms.features.map((f) => (f.properties.id === id ? { ...f, properties: { ...f.properties, stair: newStairId(), seq: 0 } } : f)) } })),

    setStairTo: (id, to) => {
      const d0 = get().data
      const s = d0?.rooms.features.find((f) => f.properties.id === id)
      if (!d0 || !s || s.properties.kind !== 'stair' || s.properties.flat || to === s.properties.level) return
      const p = s.properties
      const segs = stairSegs(d0.rooms.features, p.stair)
      const levels = new Set(segs.filter((f) => !f.properties.flat).map((f) => f.properties.level))
      const from = stairDest(segs, id)
      if (from === to || levels.size > 2) return // tangga menerus banyak lantai: ubah lewat gambar ulang
      if (from === undefined) {
        // lajur tunggal: buat pasangannya (bentuk & arah sama) di lantai tujuan
        const twin: Room = { ...s, properties: { ...p, id: newId(), level: to, locked: undefined, name: '' } }
        const order = to > p.level ? [...segs, twin] : [twin, ...segs]
        const seq = new Map(order.map((f, i) => [f.properties.id, i]))
        edit((d) => ({ ...d, rooms: { ...d.rooms, features: [...d.rooms.features, twin].map((f) => (seq.has(f.properties.id) ? { ...f, properties: { ...f.properties, seq: seq.get(f.properties.id) } } : f)) } }))
      } else {
        // dua lantai: segmen di lantai seberang pindah ke `to`; kalau arah naik/turun berbalik, urutan dibalik
        const moved = new Set(segs.filter((f) => f.properties.level === from).map((f) => f.properties.id))
        const flip = from > p.level !== to > p.level
        const seq = new Map(segs.map((f, i) => [f.properties.id, flip ? segs.length - 1 - i : i]))
        edit((d) => ({
          ...d,
          rooms: { ...d.rooms, features: d.rooms.features.map((f) => (seq.has(f.properties.id) ? { ...f, properties: { ...f.properties, seq: seq.get(f.properties.id), ...(moved.has(f.properties.id) ? { level: to } : {}) } } : f)) },
          doors: { ...d.doors, features: d.doors.features.map((f) => (moved.has(f.properties.room) ? { ...f, properties: { ...f.properties, level: to } } : f)) },
        }))
      }
      get().renameStair(p.stair!)
    },

    // Nama bawaan lajur ("Tangga ke …") mengikuti tujuan terbaru; nama buatan pengguna tidak disentuh
    renameStair: (sid) => {
      const d0 = get().data
      if (!d0) return
      const segs = stairSegs(d0.rooms.features, sid)
      const fname = (bid: string, l: number) => d0.buildings.find((b) => b.id === bid)?.floors.find((f) => f.level === l)?.name
      const names = new Map(segs.filter((f) => !f.properties.flat && autoName(f.properties.name)).map((f) => { const t = stairDest(segs, f.properties.id); return [f.properties.id, t === undefined ? 'Tangga' : `Tangga ke ${fname(f.properties.building, t)}`] }))
      if ([...names].every(([id, n]) => segs.find((f) => f.properties.id === id)?.properties.name === n)) return
      edit((d) => ({ ...d, rooms: { ...d.rooms, features: d.rooms.features.map((f) => (names.has(f.properties.id) && names.get(f.properties.id) !== f.properties.name ? { ...f, properties: { ...f.properties, name: names.get(f.properties.id)! } } : f)) } }))
    },

    flipStair: (id) => {
      const d0 = get().data
      const sid = d0?.rooms.features.find((f) => f.properties.id === id)?.properties.stair
      if (!d0 || !sid) return
      edit((d) => ({ ...d, rooms: { ...d.rooms, features: d.rooms.features.map((f) => (f.properties.stair === sid && f.properties.kind === 'stair' && !f.properties.flat ? { ...f, properties: { ...f.properties, rev: f.properties.rev ? undefined : true } } : f)) } }))
    },

    updateRoom: (id, patch) =>
      edit((d) => {
        const cur = d.rooms.features.find((f) => f.properties.id === id)?.properties
        // tangga → ruang/koridor/void: buang semua sifat tangga (keluar dari urutan tangganya); ruang → tangga: jadi lajur tunggal tangga baru
        const unstair = cur?.kind === 'stair' && patch.kind !== undefined && patch.kind !== 'stair'
        const tostair = cur !== undefined && cur.kind !== 'stair' && patch.kind === 'stair'
        const clear = { stair: undefined, seq: undefined, flat: undefined, ramp: undefined, axis: undefined, rev: undefined }
        return { ...d, rooms: { ...d.rooms, features: d.rooms.features.map((f) => (f.properties.id === id ? { ...f, properties: { ...f.properties, ...(unstair ? clear : {}), ...(tostair ? { stair: newStairId(), seq: 0 } : {}), ...patch } } : f)) } }
      }),

    setPts: (entries, carry) =>
      get().canPlace(entries) && edit((d) => {
        const m = new Map(entries)
        const olds = carry ? d.rooms.features.filter((f) => m.has(f.properties.id)) : []
        return {
          ...d,
          rooms: { ...d.rooms, features: d.rooms.features.map((f) => (m.has(f.properties.id) ? { ...f, geometry: poly(m.get(f.properties.id)!) } : f)) },
          devices: carry ? { ...d.devices, features: d.devices.features.map((f) => {
            const p = f.geometry.coordinates as Pt
            const r = olds.find((o) => o.properties.building === f.properties.building && o.properties.level === f.properties.level && pointInRing(p, open(o.geometry.coordinates[0])))
            return r ? { ...f, geometry: { type: 'Point', coordinates: carry(p, r.properties.id) } } : f
          }) } : d.devices,
          doors: carry ? { ...d.doors, features: d.doors.features.map((f) => (m.has(f.properties.room) ? { ...f, geometry: { type: 'LineString', coordinates: (f.geometry.coordinates as Pt[]).map((p) => carry(p, f.properties.room)) } } : f)) } : d.doors,
        }
      }),

    addDevices: (bid, level, items) => {
      const used = new Set(get().data?.devices.features.map((f) => f.properties.id))
      const rooms = get().data?.rooms.features ?? []
      const base = (get().data?.devices.features.filter((f) => f.properties.building === bid && f.properties.level === level).length ?? 0) + 10
      const bd = get().data?.buildings.find((b) => b.id === bid) as { outline: Pt[]; holes?: Pt[][] } | undefined
      const fitting = bd ? items.filter((it) => inBuilding(it.pt, bd)) : items
      const added: Device[] = fitting.map((it, i) => {
        let n = 1
        while (used.has(`${PREFIX[it.type]}-${n}`)) n++
        const id = `${PREFIX[it.type]}-${n}`
        used.add(id)
        return {
          type: 'Feature',
          properties: { id, building: bid, level, type: it.type, name: it.name ?? `${LABEL[it.type]} ${n}`, ip: it.ip ?? `10.0.${level + 1}.${base + i}`, status: it.status ?? 'up', room: it.room ?? roomAt(rooms, bid, level, it.pt) },
          geometry: { type: 'Point', coordinates: it.pt },
        }
      })
      edit((d) => ({ ...d, devices: { ...d.devices, features: [...d.devices.features, ...added] } }))
      return added.map((f) => f.properties.id)
    },

    updateDevice: (id, patch) =>
      edit((d) => ({ ...d, devices: { ...d.devices, features: d.devices.features.map((f) => (f.properties.id === id ? { ...f, properties: { ...f.properties, ...patch } } : f)) } })),

    // Pindah perangkat; nama ruang ikut diperbarui sesuai ruangan yang ditempati
    moveDevices: (entries) => {
      const m = new Map(entries)
      edit((d) => ({
        ...d,
        devices: { ...d.devices, features: d.devices.features.map((f) => {
          const p = m.get(f.properties.id)
          const bdg = d.buildings.find((b) => b.id === f.properties.building) as { outline: Pt[]; holes?: Pt[][] } | undefined
          return p && (!bdg || inBuilding(p, bdg)) ? { ...f, geometry: { type: 'Point', coordinates: p }, properties: { ...f.properties, room: roomAt(d.rooms.features, f.properties.building, f.properties.level, p) } } : f
        }) },
      }))
    },

    removeItems: (ids) =>
      edit((d) => {
        const gone = new Set(d.rooms.features.filter((f) => !f.properties.locked && ids.includes(f.properties.id)).map((f) => f.properties.id))
        return prune({
          ...d,
          links: d.links.filter((l) => !ids.includes(l.id)),
          rooms: { ...d.rooms, features: d.rooms.features.filter((f) => !gone.has(f.properties.id)) },
          devices: { ...d.devices, features: d.devices.features.filter((f) => !ids.includes(f.properties.id)) },
          doors: { ...d.doors, features: d.doors.features.filter((f) => !ids.includes(f.properties.id) && !gone.has(f.properties.room)) }, // pintu ikut hilang bersama ruangan induknya
        })
      }),

    addLink: (a, b, kind) => {
      if (a === b || get().data?.links.some((l) => (l.a === a && l.b === b) || (l.a === b && l.b === a))) return null
      const id = `l-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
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

    updateBuilding: (id, patch) => edit((d) => ({ ...d, buildings: bld(d, id, (b) => ({ ...b, ...patch })) })),

    updateFloor: (bid, level, patch) =>
      edit((d) => ({ ...d, buildings: bld(d, bid, (b) => ({ ...b, floors: b.floors.map((f) => (f.level === level ? { ...f, ...patch } : f)) })) })),

    // Pintu di titik terdekat pada sisi ruangan induk
    addDoor: (bid, level, roomId, pt, widthM) => {
      const room = get().data?.rooms.features.find((f) => f.properties.id === roomId)
      if (!room) return null
      const e = nearestOnRing(pt, open(room.geometry.coordinates[0]))
      const id = `d-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`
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

    importAll: (d) => edit(() => normalize(d.buildings, d.rooms, d.devices, d.links ?? [], d.doors ?? { type: 'FeatureCollection', features: [] })), // lengkapi id/denah data lama
  }
})
