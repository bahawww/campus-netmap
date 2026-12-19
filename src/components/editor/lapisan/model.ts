// Model murni pohon Lapisan: daftar simpul datar (sudah menghormati lipatan) + pencarian lintas gedung. Tanpa React agar mudah diuji.
import { areaM2, open } from '../../../geo'
import { unit } from '../../../format'
import { floorLabel } from '../../../dataUtil'
import type { Data } from '../../../dataStore'
import { CATS, CAT_LABEL, categoryOf, type LayerCat, type Layers } from '../../../editorLayers'
import type { Issue } from '../../../checks'

export type GroupId = 'room' | 'device' | 'link' | 'door' | 'view'
export type IconKey = 'room' | 'corridor' | 'void' | 'stair' | 'door' | 'link' | 'router' | 'switch' | 'ap' | 'server' | 'other' | 'route' | 'ruler' | 'building' | 'dims' | 'reset' | 'plan' | 'label'
export type NodeKind = 'group' | 'room' | 'device' | 'link' | 'door' | 'cat' | 'tool' | 'building'
export type ToolId = 'tidy' | 'straight' | 'dims' | 'reset'
export interface TNode {
  key: string
  level: 1 | 2
  kind: NodeKind
  label: string
  /** tanpa ikon = baris grup */
  icon?: IconKey
  id?: string
  bid?: string
  lv?: number
  meta?: string
  dim?: boolean
  issue?: 'err' | 'warn'
  locked?: boolean
  hidden?: boolean
  expanded?: boolean
  group?: GroupId
  cat?: LayerCat
  tool?: ToolId
  /** teks tooltip/aksesibilitas tambahan */
  title?: string
}

type Src = Pick<Data, 'rooms' | 'devices' | 'doors' | 'links' | 'buildings'>
type Room = Src['rooms']['features'][number]
type Dev = Src['devices']['features'][number]
type Link = Src['links'][number]

export const GROUP_LABEL: Record<GroupId, string> = { room: 'Ruang', device: 'Perangkat', link: 'Kabel', door: 'Pintu dan tangga', view: 'Tampilan' }
// Kategori layer yang digerakkan mata/gembok tiap grup (grup Tampilan: baris per kategori)
export const GROUP_CATS: Record<GroupId, readonly LayerCat[]> = { room: ['room', 'corridor', 'void'], device: ['device'], link: ['link'], door: ['door', 'stair'], view: CATS }
// Bawaan: yang jarang dipakai tertutup, seperti mockup
export const DEFAULT_COLLAPSED: readonly string[] = ['link', 'door', 'view']

const KIND_LABEL: Record<string, string> = { room: 'ruang', corridor: 'koridor', stair: 'tangga', void: 'void' }

export const ipTail = (ip: string) => (ip ? '.' + ip.split('.').slice(-2).join('.') : '')

export function roomLabel(p: Room['properties']): string {
  const named = [p.code, p.name].filter((v) => v && v.trim()).join(' ')
  if (named) return named
  return p.kind === 'stair' ? (p.ramp ? 'Landai' : 'Tangga') : p.kind === 'corridor' ? 'Koridor' : p.kind === 'void' ? 'Void' : 'Tanpa nama'
}
const roomArea = (f: Room) => unit(areaM2(open(f.geometry.coordinates[0])), 'm²', 0)
const roomIcon = (k: string): IconKey => (k === 'corridor' || k === 'void' || k === 'stair' ? k : 'room')
const devIcon = (t: string): IconKey => (t === 'router' || t === 'switch' || t === 'ap' || t === 'server' ? t : 'other')

/** id objek -> tingkat masalah terparah dari hasil Periksa */
export function issueLevels(issues: readonly Issue[]): Map<string, 'err' | 'warn'> {
  const m = new Map<string, 'err' | 'warn'>()
  for (const x of issues) for (const id of x.ids) if (m.get(id) !== 'err') m.set(id, x.sev)
  return m
}

/** Jumlah objek tiap kategori layer di lantai aktif */
export function layerCounts(d: Pick<Data, 'rooms' | 'devices' | 'doors' | 'links' | 'buildings'>, bid: string, level: number): Record<LayerCat, number> {
  const out = Object.fromEntries(CATS.map((c) => [c, 0])) as Record<LayerCat, number>
  const here = (f: { properties: { building: string; level: number } }) => f.properties.building === bid && f.properties.level === level
  for (const f of d.rooms.features) if (here(f)) { out[f.properties.kind]++; if (f.properties.kind === 'room' || f.properties.kind === 'stair') out.label++ }
  out.door = d.doors.features.filter(here).length
  const ids = new Set(d.devices.features.filter(here).map((f) => f.properties.id))
  out.device = ids.size
  out.link = d.links.filter((l) => ids.has(l.a) || ids.has(l.b)).length
  out.plan = d.buildings.find((b) => b.id === bid)?.floors.find((f) => f.level === level)?.plan ? 1 : 0
  return out
}

export interface FloorSrc {
  data: Src
  bid: string
  level: number
  rooms: Room[]
  devs: Dev[]
  floorLinks: Link[]
  crossLinks: Link[]
  floorDoors: Src['doors']['features']
  lenOf: (l: Link) => number
  scopeLabel: (l: Link) => string
  devName: (id: string) => string
  totals: Record<string, number>
}

export function groupCounts(s: Pick<FloorSrc, 'rooms' | 'devs' | 'floorLinks' | 'crossLinks' | 'floorDoors'>): Record<'room' | 'device' | 'link' | 'door', number> {
  const stairs = s.rooms.filter((f) => f.properties.kind === 'stair').length
  return { room: s.rooms.length - stairs, device: s.devs.length, link: s.floorLinks.length + s.crossLinks.length, door: s.floorDoors.length + stairs }
}

const linkLabel = (s: FloorSrc, l: Link) => `${s.devName(l.a)} ↔ ${s.devName(l.b)}`

/** Simpul datar pohon lantai aktif. Anak grup hanya dimuat bila grupnya terbuka. */
export function buildFloorNodes(s: FloorSrc, layers: Layers, issues: ReadonlyMap<string, 'err' | 'warn'>, collapsed: ReadonlySet<string>, showDims: boolean): TNode[] {
  const out: TNode[] = []
  const counts = groupCounts(s)
  const cnt = layerCounts(s.data, s.bid, s.level)
  const dimOf = (c: LayerCat) => !layers[c].visible
  const obj = (n: Omit<TNode, 'level'> & { cat: LayerCat }) => out.push({ ...n, level: 2, dim: n.dim || dimOf(n.cat), issue: n.id ? issues.get(n.id) : undefined })
  const head = (g: GroupId, count?: number) => {
    const cats = GROUP_CATS[g]
    out.push({ key: g, level: 1, kind: 'group', group: g, label: GROUP_LABEL[g], meta: count === undefined ? undefined : String(count), expanded: !collapsed.has(g), hidden: cats.some((c) => !layers[c].visible), locked: cats.some((c) => layers[c].locked), dim: cats.every((c) => !layers[c].visible) })
    return !collapsed.has(g)
  }
  const roomNode = (f: Room): Parameters<typeof obj>[0] => ({ key: f.properties.id, id: f.properties.id, kind: 'room', cat: categoryOf(f), label: roomLabel(f.properties), icon: roomIcon(f.properties.kind), meta: roomArea(f), locked: !!f.properties.locked, dim: !f.properties.name.trim() && f.properties.kind === 'room', title: KIND_LABEL[f.properties.kind] })

  // Urutan grup seperti desain: Ruang, Pintu dan tangga, Perangkat, Kabel, Tampilan
  if (head('room', counts.room)) for (const f of s.rooms) if (f.properties.kind !== 'stair') obj(roomNode(f))
  if (head('door', counts.door)) {
    for (const f of s.rooms) if (f.properties.kind === 'stair') obj(roomNode(f))
    for (const f of s.floorDoors) obj({ key: f.properties.id, id: f.properties.id, kind: 'door', cat: 'door', label: `Pintu ${f.properties.width} m`, icon: 'door', meta: s.data.rooms.features.find((r) => r.properties.id === f.properties.room)?.properties.name || undefined })
  }
  if (head('device', counts.device)) for (const f of s.devs) obj({ key: f.properties.id, id: f.properties.id, kind: 'device', cat: 'device', label: f.properties.name, icon: devIcon(f.properties.type), meta: ipTail(f.properties.ip), dim: f.properties.status === 'down', title: f.properties.status === 'down' ? `${f.properties.name} · Mati` : undefined })
  if (head('link', counts.link)) {
    for (const l of [...s.floorLinks, ...s.crossLinks]) {
      const sc = s.crossLinks.includes(l) ? s.scopeLabel(l) : ''
      obj({ key: l.id, id: l.id, kind: 'link', cat: 'link', label: linkLabel(s, l), icon: 'link', meta: unit(s.lenOf(l), 'm', 1), title: [linkLabel(s, l), sc, l.kind, l.label].filter(Boolean).join(' · ') })
    }
    const tot = Object.entries(s.totals).map(([k, v]) => `${k} ${unit(v, 'm', 0)}`).join(' · ')
    if (s.floorLinks.length) {
      out.push({ key: 'tool:tidy', level: 2, kind: 'tool', tool: 'tidy', label: 'Rapikan semua kabel', icon: 'route', title: 'Rute siku otomatis untuk semua kabel di lantai ini' })
      out.push({ key: 'tool:straight', level: 2, kind: 'tool', tool: 'straight', label: 'Luruskan semua kabel', icon: 'ruler', title: 'Lurus semua, buang belokan manual' })
    }
    out.push({ key: 'total', level: 2, kind: 'tool', label: tot ? `Total semua gedung: ${tot}` : 'Total semua gedung: belum ada', icon: 'link', dim: true, title: tot })
  }
  if (head('view')) {
    for (const c of CATS) out.push({ key: `cat:${c}`, level: 2, kind: 'cat', cat: c, label: CAT_LABEL[c], icon: c === 'link' ? 'link' : c === 'device' ? 'router' : c === 'plan' ? 'plan' : c === 'label' ? 'label' : roomIcon(c), meta: String(cnt[c]), hidden: !layers[c].visible, locked: layers[c].locked, dim: dimOf(c) })
    out.push({ key: 'tool:dims', level: 2, kind: 'tool', tool: 'dims', label: 'Ukuran ruangan', icon: 'dims', meta: showDims ? 'tampil' : 'mati', dim: !showDims, title: 'Ukuran & luas di bawah nama ruangan saat zoom dekat' })
    const dirty = CATS.some((c) => !layers[c].visible || layers[c].locked)
    out.push({ key: 'tool:reset', level: 2, kind: 'tool', tool: 'reset', label: 'Tampilkan & buka semua', icon: 'reset', dim: !dirty, title: 'Sembunyi/kunci hanya berlaku di tampilanmu dan tersimpan di browser ini' })
  }
  return out
}

export function buildBuildingNodes(d: Pick<Data, 'buildings'>): TNode[] {
  return d.buildings.map((b) => ({ key: b.id, id: b.id, level: 1 as const, kind: 'building' as const, label: b.name, icon: 'building' as const, meta: `${b.floors.length} lantai`, bid: b.id }))
}

export interface Hits { rooms: Room[]; devices: Dev[] }
const MAX_HITS = 50
/** Cari nama, kode, jenis, IP, MAC, model di SELURUH gedung. */
export function searchAll(d: Pick<Data, 'rooms' | 'devices'>, query: string): Hits {
  const q = query.trim().toLowerCase()
  if (!q) return { rooms: [], devices: [] }
  const has = (...v: (string | undefined)[]) => v.some((x) => x?.toLowerCase().includes(q))
  return {
    rooms: d.rooms.features.filter((f) => has(f.properties.name, f.properties.code, f.properties.use, KIND_LABEL[f.properties.kind])).slice(0, MAX_HITS),
    devices: d.devices.features.filter((f) => has(f.properties.name, f.properties.ip, f.properties.mac, f.properties.model, f.properties.room, f.properties.type)).slice(0, MAX_HITS),
  }
}

/** Simpul hasil cari. Hasil di lantai lain memakai label lantai sebagai meta. */
export function buildSearchNodes(d: Pick<Data, 'rooms' | 'devices' | 'buildings'>, hits: Hits, here: { bid: string; level: number }, collapsed: ReadonlySet<string>): TNode[] {
  const out: TNode[] = []
  const where = (f: { properties: { building: string; level: number } }) => f.properties.building === here.bid && f.properties.level === here.level ? '' : floorLabel(d.buildings, f.properties)
  const section = (g: 'room' | 'device', n: number) => { out.push({ key: `hasil:${g}`, level: 1, kind: 'group', group: g, label: GROUP_LABEL[g], meta: String(n), expanded: !collapsed.has(`hasil:${g}`) }); return !collapsed.has(`hasil:${g}`) }
  if (hits.rooms.length && section('room', hits.rooms.length)) for (const f of hits.rooms) out.push({ key: f.properties.id, id: f.properties.id, level: 2, kind: 'room', bid: f.properties.building, lv: f.properties.level, label: roomLabel(f.properties), icon: roomIcon(f.properties.kind), meta: where(f) || roomArea(f), title: where(f) ? `${roomLabel(f.properties)} · ${where(f)}` : undefined })
  if (hits.devices.length && section('device', hits.devices.length)) for (const f of hits.devices) out.push({ key: f.properties.id, id: f.properties.id, level: 2, kind: 'device', bid: f.properties.building, lv: f.properties.level, label: f.properties.name, icon: devIcon(f.properties.type), meta: where(f) || ipTail(f.properties.ip), title: `${f.properties.name} · ${f.properties.ip || 'tanpa IP'}${where(f) ? ` · ${where(f)}` : ''}` })
  return out
}
