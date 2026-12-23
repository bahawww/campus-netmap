// Stamp: kelompok ruangan/perangkat/pintu/kabel siap taruh. Koordinat dalam meter relatif terhadap pusat
// supaya bisa dipakai di gedung/lintang mana pun. Penempatan memakai aksi data store yang sudah ada.
import { create } from 'zustand'
import { undoManager } from './collab'
import type { NewLink } from './dataBulk'
import { useDataStore, type Data } from './dataStore'
import { center, fitsBuilding, floorShape, inBuilding, mPerDeg, open, type Pt } from './geo'
import type { DeviceProps, DeviceType, DeviceVendor, LinkKind, RoomProps, WallMaterial, WifiBand } from './types'
import { uid } from './uid'

type M = [number, number] // meter: x ke timur, y ke utara
export interface StampRoom {
  pts: M[]
  kind: Exclude<RoomProps['kind'], 'stair'>
  name?: string
  color?: string
  code?: string
  use?: string
  capacity?: number
  wallMat?: WallMaterial
  walls3d?: boolean
}
export interface StampDevice {
  type: DeviceType
  at: M
  model?: string
  ports?: number
  poeBudgetW?: number
  poeDrawW?: number
  txPower?: number
  band?: WifiBand
  channel?: number
  rack?: string
  uPos?: number
  uHeight?: number
  rackFace?: DeviceProps['rackFace']
  mount?: DeviceProps['mount']
  vendor?: DeviceVendor
  poweredBy?: string
  mgmtVlan?: number
}
export interface StampDoor {
  room: number // indeks di rooms
  at: M
  width: number
  open?: boolean
  flip?: boolean
  out?: boolean
}
export interface StampLink { a: number; b: number; kind: LinkKind; portA?: string; portB?: string; via?: M[] } // a/b = indeks di devices
export interface Stamp { id: string; name: string; builtin?: boolean; rooms: StampRoom[]; devices: StampDevice[]; doors: StampDoor[]; links: StampLink[] }

const rect = (w: number, h: number): M[] => [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]
export const BUILTIN_STAMPS: Stamp[] = [
  { id: 'b-kelas', builtin: true, name: 'Kelas 8×9 m', rooms: [{ pts: rect(8, 9), kind: 'room', name: 'Kelas' }], devices: [{ type: 'ap', at: [0, 0] }], doors: [{ room: 0, at: [-2.5, -4.5], width: 0.9 }], links: [] },
  {
    id: 'b-lab', builtin: true, name: 'Lab komputer 10×12 m',
    rooms: [{ pts: rect(10, 12), kind: 'room', name: 'Lab Komputer' }],
    devices: [{ type: 'switch', at: [-4.4, 5.4] }, { type: 'ap', at: [0, 3] }, { type: 'ap', at: [0, -3] }],
    doors: [{ room: 0, at: [-3, -6], width: 0.9 }],
    links: [{ a: 0, b: 1, kind: 'utp' }, { a: 0, b: 2, kind: 'utp' }],
  },
  {
    id: 'b-server', builtin: true, name: 'Ruang server 4×5 m',
    rooms: [{ pts: rect(4, 5), kind: 'room', name: 'Ruang Server' }],
    devices: [{ type: 'router', at: [-1, 2], rack: 'Rak 1' }, { type: 'switch', at: [0, 2], rack: 'Rak 1' }, { type: 'server', at: [1, 2], rack: 'Rak 1' }],
    doors: [{ room: 0, at: [0, -2.5], width: 0.9 }],
    links: [{ a: 0, b: 1, kind: 'utp' }, { a: 1, b: 2, kind: 'utp' }],
  },
  { id: 'b-koridor', builtin: true, name: 'Koridor 3×20 m', rooms: [{ pts: rect(20, 3), kind: 'corridor', name: 'Koridor' }], devices: [], doors: [], links: [] },
  { id: 'b-toilet', builtin: true, name: 'Toilet 3×4 m', rooms: [{ pts: rect(3, 4), kind: 'room', name: 'Toilet' }], devices: [], doors: [{ room: 0, at: [0, -2], width: 0.8 }], links: [] },
]

// Ambil pilihan (ruangan non-tangga + perangkat) jadi stamp: pintu ruangan terpilih dan kabel antar perangkat terpilih ikut
export function stampFromSelection(d: Data, ids: string[], name: string): Stamp | null {
  const sel = new Set(ids)
  const rooms = d.rooms.features.filter((f) => sel.has(f.properties.id) && f.properties.kind !== 'stair')
  const devs = d.devices.features.filter((f) => sel.has(f.properties.id))
  if (!rooms.length && !devs.length) return null
  const c = center([...rooms.flatMap((f) => open(f.geometry.coordinates[0] as Pt[])), ...devs.map((f) => f.geometry.coordinates as Pt)])
  const m = mPerDeg(c[1])
  const rel = (p: Pt | number[]): M => [(p[0] - c[0]) * m.x, (p[1] - c[1]) * m.y]
  const ri = new Map(rooms.map((f, i) => [f.properties.id, i])), di = new Map(devs.map((f, i) => [f.properties.id, i]))
  return {
    id: uid('st'), name: name.trim() || 'Stamp',
    rooms: rooms.map((f) => {
      const p = f.properties
      return {
        pts: open(f.geometry.coordinates[0] as Pt[]).map(rel),
        kind: p.kind as StampRoom['kind'],
        name: p.name,
        ...(p.color !== undefined ? { color: p.color } : {}),
        ...(p.code !== undefined ? { code: p.code } : {}),
        ...(p.use !== undefined ? { use: p.use } : {}),
        ...(p.capacity !== undefined ? { capacity: p.capacity } : {}),
        ...(p.wallMat !== undefined ? { wallMat: p.wallMat } : {}),
        ...(p.walls3d !== undefined ? { walls3d: p.walls3d } : {}),
      }
    }),
    devices: devs.map((f) => {
      const p = f.properties
      return {
        type: p.type,
        at: rel(f.geometry.coordinates as Pt),
        ...(p.model !== undefined ? { model: p.model } : {}),
        ...(p.ports !== undefined ? { ports: p.ports } : {}),
        ...(p.poeBudgetW !== undefined ? { poeBudgetW: p.poeBudgetW } : {}),
        ...(p.poeDrawW !== undefined ? { poeDrawW: p.poeDrawW } : {}),
        ...(p.txPower !== undefined ? { txPower: p.txPower } : {}),
        ...(p.band !== undefined ? { band: p.band } : {}),
        ...(p.channel !== undefined ? { channel: p.channel } : {}),
        ...(p.rack ? { rack: p.rack } : {}),
        ...(p.uPos !== undefined ? { uPos: p.uPos } : {}),
        ...(p.uHeight !== undefined ? { uHeight: p.uHeight } : {}),
        ...(p.rackFace !== undefined ? { rackFace: p.rackFace } : {}),
        ...(p.mount !== undefined ? { mount: p.mount } : {}),
        ...(p.vendor !== undefined ? { vendor: p.vendor } : {}),
        ...(p.poweredBy !== undefined ? { poweredBy: p.poweredBy } : {}),
        ...(p.mgmtVlan !== undefined ? { mgmtVlan: p.mgmtVlan } : {}),
      }
    }),
    doors: d.doors.features.filter((f) => ri.has(f.properties.room)).map((f) => {
      const p = f.properties
      return {
        room: ri.get(p.room)!,
        at: rel(center(f.geometry.coordinates as Pt[])),
        width: p.width,
        ...(p.open !== undefined ? { open: p.open } : {}),
        ...(p.flip !== undefined ? { flip: p.flip } : {}),
        ...(p.out !== undefined ? { out: p.out } : {}),
      }
    }),
    links: d.links.filter((l) => di.has(l.a) && di.has(l.b)).map((l) => ({ a: di.get(l.a)!, b: di.get(l.b)!, kind: l.kind, ...(l.portA ? { portA: l.portA } : {}), ...(l.portB ? { portB: l.portB } : {}), ...(l.via?.length ? { via: l.via.map(rel) } : {}) })),
  }
}

export interface Placement { stamp: Stamp; at: Pt }
export interface PlaceResult { ids: string[]; placed: number; skipped: number }

const realize = ({ stamp, at }: Placement) => {
  const m = mPerDeg(at[1])
  const P = ([x, y]: M): Pt => [at[0] + x / m.x, at[1] + y / m.y]
  return { stamp, rooms: stamp.rooms.map((r) => ({ ...r, pts: r.pts.map(P) })), devices: stamp.devices.map((d) => ({ ...d, pt: P(d.at) })), doors: stamp.doors.map((o) => ({ ...o, pt: P(o.at) })), links: stamp.links.map((l) => ({ ...l, via: l.via?.map(P) })) }
}

// Taruh banyak stamp sekaligus = satu langkah undo. Tiap salinan dicek utuh terhadap bentuk lantai dulu (addRooms/addDevices
// diam-diam membuang yang tidak muat, jadi indeks bisa bergeser). partial=false: satu gagal → semua ditolak.
export function placeMany(bid: string, level: number, places: Placement[], partial = false): PlaceResult {
  const none = { ids: [], placed: 0, skipped: places.length }
  const b = useDataStore.getState().data?.buildings.find((x) => x.id === bid)
  if (!b || !b.floors.some((f) => f.level === level)) return none
  const shape = floorShape(b, level)
  const all = places.map(realize)
  const ok = all.filter((r) => r.rooms.length + r.devices.length > 0 && r.rooms.every((x) => fitsBuilding(x.pts, shape)) && r.devices.every((x) => inBuilding(x.pt, shape)))
  if (!ok.length || (!partial && ok.length < all.length)) return none
  const S = useDataStore.getState
  undoManager.stopCapturing()
  const { roomIds, devIds } = S().batch(() => {
    const rIn = ok.flatMap((r) => r.rooms.map((x) => ({ pts: x.pts, kind: x.kind, name: x.name })))
    const dIn = ok.flatMap((r) => r.devices.map((x) => ({ type: x.type, pt: x.pt }))) // nama & IP baru dari addDevices (freeIp)
    const roomIds = rIn.length ? S().addRooms(bid, level, rIn) : []
    const devIds = dIn.length ? S().addDevices(bid, level, dIn) : []
    const links: NewLink[] = []
    let ro = 0, dO = 0
    for (const r of ok) {
      // indeks hanya sah bila semua item salinan ini benar-benar dibuat
      if (roomIds.length === rIn.length) {
        r.rooms.forEach((x, i) => {
          const patch: Partial<RoomProps> = {
            ...(x.color !== undefined ? { color: x.color } : {}),
            ...(x.code !== undefined ? { code: x.code } : {}),
            ...(x.use !== undefined ? { use: x.use } : {}),
            ...(x.capacity !== undefined ? { capacity: x.capacity } : {}),
            ...(x.wallMat !== undefined ? { wallMat: x.wallMat } : {}),
            ...(x.walls3d !== undefined ? { walls3d: x.walls3d } : {}),
          }
          if (Object.keys(patch).length) S().updateRoom(roomIds[ro + i], patch)
        })
        for (const o of r.doors) {
          const id = S().addDoor(bid, level, roomIds[ro + o.room], o.pt, o.width)
          if (id && (o.open !== undefined || o.flip !== undefined || o.out !== undefined)) {
            S().updateDoor(id, {
              ...(o.open !== undefined ? { open: o.open } : {}),
              ...(o.flip !== undefined ? { flip: o.flip } : {}),
              ...(o.out !== undefined ? { out: o.out } : {}),
            })
          }
        }
      }
      if (devIds.length === dIn.length) {
        r.devices.forEach((x, i) => {
          const patch: Partial<DeviceProps> = {
            ...(x.model !== undefined ? { model: x.model } : {}),
            ...(x.ports !== undefined ? { ports: x.ports } : {}),
            ...(x.poeBudgetW !== undefined ? { poeBudgetW: x.poeBudgetW } : {}),
            ...(x.poeDrawW !== undefined ? { poeDrawW: x.poeDrawW } : {}),
            ...(x.txPower !== undefined ? { txPower: x.txPower } : {}),
            ...(x.band !== undefined ? { band: x.band } : {}),
            ...(x.channel !== undefined ? { channel: x.channel } : {}),
            ...(x.rack ? { rack: x.rack } : {}),
            ...(x.uPos !== undefined ? { uPos: x.uPos } : {}),
            ...(x.uHeight !== undefined ? { uHeight: x.uHeight } : {}),
            ...(x.rackFace !== undefined ? { rackFace: x.rackFace } : {}),
            ...(x.mount !== undefined ? { mount: x.mount } : {}),
            ...(x.vendor !== undefined ? { vendor: x.vendor } : {}),
            ...(x.poweredBy !== undefined ? { poweredBy: x.poweredBy } : {}),
            ...(x.mgmtVlan !== undefined ? { mgmtVlan: x.mgmtVlan } : {}),
          }
          if (Object.keys(patch).length) S().updateDevice(devIds[dO + i], patch)
        })
        for (const l of r.links) links.push({ a: devIds[dO + l.a], b: devIds[dO + l.b], kind: l.kind, ...(l.portA ? { portA: l.portA } : {}), ...(l.portB ? { portB: l.portB } : {}), ...(l.via ? { via: l.via } : {}) })
      }
      ro += r.rooms.length; dO += r.devices.length
    }
    if (links.length) S().addLinks(links)
    return { roomIds, devIds }
  })
  undoManager.stopCapturing()
  return { ids: [...roomIds, ...devIds], placed: ok.length, skipped: all.length - ok.length }
}

// --- Penyimpanan stamp buatan pengguna (per peramban, bukan data bersama) ---
export const STAMPS_KEY = 'netmap.editor.stamps.v1'
const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v)
const isM = (p: unknown) => Array.isArray(p) && p.length === 2 && num(p[0]) && num(p[1])
const str = (v: unknown, max = 80) => v === undefined || (typeof v === 'string' && v.length <= max)
const DEV_TYPES: unknown[] = ['router', 'switch', 'ap', 'server', 'ups', 'patch'], LINK_KINDS: unknown[] = ['utp', 'fiber', 'wireless'], ROOM_KINDS: unknown[] = ['room', 'corridor', 'void']
const WALL_MATS: unknown[] = ['drywall', 'brick', 'concrete', 'glass'], WIFI_BANDS: unknown[] = ['2.4', '5', '6'], VENDORS: unknown[] = ['generic', 'mikrotik', 'cisco', 'librenms'], RACK_FACES: unknown[] = ['front', 'rear'], MOUNT_IDS: unknown[] = ['ceiling', 'wall']
const optBool = (v: unknown) => v === undefined || typeof v === 'boolean'
const optNum = (v: unknown) => v === undefined || num(v)
const optEnum = (v: unknown, xs: unknown[]) => v === undefined || xs.includes(v)
// localStorage = batas kepercayaan: isinya akan ditulis ke peta bersama, jadi jenis & angka dicek ketat
const isStamp = (s: unknown): s is Stamp => {
  const x = s as Stamp
  return !!x && typeof x.id === 'string' && typeof x.name === 'string' && [x.rooms, x.devices, x.doors, x.links].every(Array.isArray)
    && x.rooms.every((r) => Array.isArray(r?.pts) && r.pts.length >= 3 && r.pts.every(isM) && ROOM_KINDS.includes(r.kind) && str(r.name) && str(r.color, 40) && str(r.code, 40) && str(r.use, 80) && optNum(r.capacity) && optEnum(r.wallMat, WALL_MATS) && optBool(r.walls3d))
    && x.devices.every((d) => DEV_TYPES.includes(d?.type) && isM(d.at) && str(d.rack, 40) && str(d.model, 80) && optNum(d.ports) && optNum(d.poeBudgetW) && optNum(d.poeDrawW) && optNum(d.txPower) && optEnum(d.band, WIFI_BANDS) && optNum(d.channel) && optNum(d.uPos) && optNum(d.uHeight) && optEnum(d.rackFace, RACK_FACES) && optEnum(d.mount, MOUNT_IDS) && optEnum(d.vendor, VENDORS) && str(d.poweredBy, 80) && optNum(d.mgmtVlan))
    && x.doors.every((o) => num(o?.room) && !!x.rooms[o.room] && isM(o.at) && num(o.width) && o.width > 0 && o.width <= 10 && optBool(o.open) && optBool(o.flip) && optBool(o.out))
    && x.links.every((l) => num(l?.a) && num(l?.b) && !!x.devices[l.a] && !!x.devices[l.b] && LINK_KINDS.includes(l.kind) && str(l.portA) && str(l.portB) && (l.via === undefined || (Array.isArray(l.via) && l.via.every(isM))))
}
export function loadStamps(): Stamp[] {
  try {
    const j = JSON.parse(localStorage.getItem(STAMPS_KEY) ?? 'null')
    return j?.v === 1 && Array.isArray(j.stamps) ? j.stamps.filter(isStamp) : []
  } catch { return [] }
}
const persist = (stamps: Stamp[]) => { try { localStorage.setItem(STAMPS_KEY, JSON.stringify({ v: 1, stamps })) } catch { /* penyimpanan diblokir: tetap di memori sesi */ } }

export const useStamps = create<{ custom: Stamp[]; armed: string | null; arm: (id: string | null) => void; add: (s: Stamp) => void; remove: (id: string) => void }>((set, get) => ({
  custom: loadStamps(),
  armed: null,
  arm: (armed) => set({ armed }),
  add: (s) => { const custom = [...get().custom, s]; set({ custom }); persist(custom) },
  remove: (id) => { const custom = get().custom.filter((s) => s.id !== id); set({ custom, armed: get().armed === id ? null : get().armed }); persist(custom) },
}))
export const allStamps = () => [...BUILTIN_STAMPS, ...useStamps.getState().custom]
export const armedStamp = () => { const id = useStamps.getState().armed; return id ? allStamps().find((s) => s.id === id) ?? null : null }
