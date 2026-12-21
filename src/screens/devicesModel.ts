// Model halaman Perangkat (bagian murni, dites di tests/devicesModel.test.ts): status per baris termasuk Terputus,
// pengelompokan (yang bermasalah selalu di atas), saringan, urutan, halaman, dan CSV. Tanpa React.
import { rootCause, impactOf } from '../../server/graph.ts'
import { buildGraph } from '../analysis'
import { csvCell } from '../report'
import type { Data } from '../dataStore'
import type { DeviceProps, DeviceType } from '../types'
import { isIPv4, isMac } from '../checks'
import type { St } from '../live'
import type { PortUse } from '../ports'

// Terputus (cut) = perangkat yang tidak menjawab karena jalur ke atasnya melewati perangkat yang mati.
// Tidak dihitung Mati (keputusan desain 1): hanya akarnya yang Mati.
export type RowTone = 'down' | 'warning' | 'cut' | 'unknown' | 'up'
export type GroupKey = 'attention' | 'cut' | 'unknown' | 'normal'
export type StatusFilter = 'all' | 'down' | 'warn' | 'cut' | 'up' | 'none'
export type SortKey = 'name' | 'status' | 'latency' | 'loss' | 'score' | 'port'
export type SortOrder = 'asc' | 'desc'

export type ExtendedDeviceType = DeviceType | 'ups' | 'patch'
export const STATUS_VALS = ['all', 'down', 'warn', 'cut', 'up', 'none'] as const
export const TYPE_VALS = ['router', 'switch', 'ap', 'server'] as const
export const EXT_TYPE_VALS = ['router', 'switch', 'ap', 'server', 'ups', 'patch'] as const
export const SORT_VALS = ['name', 'status', 'latency', 'loss', 'score', 'port'] as const
export const DIR_VALS = ['asc', 'desc'] as const
export const PORT_VALS = ['all', 'full'] as const

export const TYPE_LABEL: Record<string, string> = { router: 'Router', switch: 'Switch', ap: 'Access point', server: 'Server', ups: 'UPS', patch: 'Patch panel' }
const TYPE_SHORT: Record<string, string> = { router: 'router', switch: 'switch', ap: 'AP', server: 'server', ups: 'UPS', patch: 'patch panel' }

export const TONE_LABEL: Record<RowTone, string> = {
  down: 'Mati', warning: 'Peringatan', cut: 'Terputus', unknown: 'Tanpa data', up: 'Normal',
}
export const FILTER_LABEL: Record<StatusFilter, string> = {
  all: 'Semua', down: 'Mati', warn: 'Peringatan', cut: 'Terputus', up: 'Normal', none: 'Tanpa data',
}
export const SORT_LABEL: Record<SortKey, string> = {
  name: 'Nama', status: 'Status', latency: 'Latensi', loss: 'Paket hilang', score: 'Skor anomali', port: 'Port',
}
export const GROUP_LABEL: Record<GroupKey, string> = {
  attention: 'Perlu perhatian', cut: 'Terputus', unknown: 'Tanpa data', normal: 'Normal',
}
const GROUP_ORDER: GroupKey[] = ['attention', 'cut', 'unknown', 'normal']
const TONE_RANK: Record<RowTone, number> = { down: 0, warning: 1, cut: 2, unknown: 3, up: 4 }

export interface DeviceRow {
  id: string
  name: string
  ip: string
  type: string
  model: string
  building: string
  level: number
  buildingName: string
  floorName: string
  room: string // kode atau nama ruang; kosong bila belum ada
  st: St
  tone: RowTone
  since?: number // waktu status terakhir berubah (ping live)
  latencyMs: number | null | undefined
  lossPct: number | null
  score: number | null
  portUse?: PortUse
  parentName?: string // Terputus: nama perangkat mati di atasnya
  cutCount?: number // Mati: jumlah perangkat yang ikut terputus
  cutAp?: boolean // semua yang ikut terputus adalah AP
}

export interface RowInput {
  data: Pick<Data, 'buildings' | 'devices' | 'links' | 'rooms'>
  live: Record<string, { status: 'up' | 'down'; since: number }>
  st: (p: DeviceProps) => St
  metrics: Map<string, { latencyMs: number | null; lossPct: number | null; score: number | null }>
  isWarn: (score: number | null) => boolean
  maint?: ReadonlySet<string>
  ports: Map<string, PortUse>
}

/** Baris tabel dari data peta, status live, dan metrik. Perangkat Mati yang terdampak perangkat Mati lain jadi Terputus. */
export function buildRows({ data, live, st, metrics, isWarn, ports }: RowInput): DeviceRow[] {
  const devs = data.devices.features.map((f) => f.properties)
  const where = new Map<string, { b: string; f: string }>()
  for (const b of data.buildings) for (const f of b.floors) where.set(`${b.id}:${f.level}`, { b: b.name.trim(), f: f.name.trim() })
  const rooms = new Map((data.rooms?.features ?? []).map((r) => [r.properties.id, (r.properties.code || r.properties.name || '').trim()]))
  const byId = new Map(devs.map((p) => [p.id, p]))
  const sts = new Map(devs.map((p) => [p.id, st(p)]))
  const down = devs.filter((p) => sts.get(p.id) === 'down').map((p) => p.id)
  let parent = new Map<string, string>()
  const cutBy = new Map<string, string[]>()
  if (down.length > 1 || (down.length === 1 && data.links.length)) {
    try {
      const g = buildGraph(data.devices, data.links)
      const rc = rootCause(g, data.devices, down)
      parent = rc.parent
      for (const r of rc.roots) cutBy.set(r, impactOf(g, data.devices, [r]).affected)
    } catch { /* graf rusak: semua yang mati tetap Mati */ }
  }
  return devs.map((p) => {
    const s = sts.get(p.id) ?? 'none'
    const m = metrics.get(p.id)
    const score = m?.score ?? null
    const at = where.get(`${p.building}:${p.level}`)
    const par = parent.get(p.id)
    const tone: RowTone = s === 'down' ? (par ? 'cut' : 'down')
      : isWarn(score) ? 'warning'
        : s === 'up' ? 'up' : 'unknown'
    const kids = cutBy.get(p.id) ?? []
    return {
      id: p.id,
      name: p.name,
      ip: p.ip,
      type: p.type,
      model: p.model?.trim() ?? '',
      building: p.building,
      level: p.level,
      buildingName: at?.b ?? '-',
      floorName: at?.f ?? '',
      room: rooms.get(p.room) ?? (p.room ?? '').trim(),
      st: s,
      tone,
      since: live[p.id]?.since,
      latencyMs: s === 'down' ? null : (m?.latencyMs ?? undefined),
      lossPct: m?.lossPct ?? null,
      score,
      portUse: ports.get(p.id),
      parentName: par ? (byId.get(par)?.name ?? par) : undefined,
      cutCount: tone === 'down' && kids.length ? kids.length : undefined,
      cutAp: kids.length > 0 && kids.every((k) => byId.get(k)?.type === 'ap'),
    }
  })
}

export const groupOf = (r: Pick<DeviceRow, 'tone'>): GroupKey =>
  r.tone === 'down' || r.tone === 'warning' ? 'attention' : r.tone === 'cut' ? 'cut' : r.tone === 'unknown' ? 'unknown' : 'normal'

export function matchStatus(r: Pick<DeviceRow, 'tone'>, f: StatusFilter): boolean {
  switch (f) {
    case 'all': return true
    case 'down': return r.tone === 'down'
    case 'warn': return r.tone === 'warning'
    case 'cut': return r.tone === 'cut'
    case 'up': return r.tone === 'up'
    case 'none': return r.tone === 'unknown'
  }
}

export function countByStatus(rows: readonly Pick<DeviceRow, 'tone'>[]): Record<StatusFilter, number> {
  const c = { all: rows.length, down: 0, warn: 0, cut: 0, up: 0, none: 0 }
  for (const r of rows) for (const f of ['down', 'warn', 'cut', 'up', 'none'] as const) if (matchStatus(r, f)) c[f]++
  return c
}

/** Urut di dalam grup; grup selalu: Perlu perhatian, Terputus, Tanpa data, Normal. */
export function sortRows(rows: DeviceRow[], by: SortKey, dir: SortOrder): DeviceRow[] {
  const mult = dir === 'asc' ? 1 : -1
  const name = (a: DeviceRow, b: DeviceRow) => a.name.localeCompare(b.name, 'id', { numeric: true })
  const val = (r: DeviceRow): number => {
    switch (by) {
      case 'latency': return r.st === 'down' ? Number.POSITIVE_INFINITY : (r.latencyMs ?? -1)
      case 'loss': return r.lossPct ?? -1
      case 'score': return r.score ?? -1
      case 'port': return r.portUse?.pct ?? -1
      case 'status': return TONE_RANK[r.tone]
      default: return 0
    }
  }
  return [...rows].sort((a, b) => {
    const g = GROUP_ORDER.indexOf(groupOf(a)) - GROUP_ORDER.indexOf(groupOf(b))
    if (g) return g
    // Di dalam Perlu perhatian, Mati selalu di atas Peringatan
    const t = TONE_RANK[a.tone] - TONE_RANK[b.tone]
    if (t && groupOf(a) === 'attention') return t
    const cmp = by === 'name' ? name(a, b) : val(a) - val(b)
    return cmp !== 0 ? cmp * mult : name(a, b)
  })
}

export interface Section { key: GroupKey; label: string; total: number; rows: DeviceRow[] }

/** Potong baris terurut ke satu halaman lalu bagi per grup. total = jumlah grup itu di semua halaman. */
export function paginate(sorted: readonly DeviceRow[], page: number, size: number) {
  const pages = Math.max(1, Math.ceil(sorted.length / size))
  const p = Math.min(Math.max(1, page), pages)
  const from = (p - 1) * size
  const slice = sorted.slice(from, from + size)
  const totals = new Map<GroupKey, number>()
  for (const r of sorted) totals.set(groupOf(r), (totals.get(groupOf(r)) ?? 0) + 1)
  const sections: Section[] = []
  for (const r of slice) {
    const k = groupOf(r)
    let s = sections[sections.length - 1]
    if (!s || s.key !== k) sections.push((s = { key: k, label: GROUP_LABEL[k], total: totals.get(k) ?? 0, rows: [] }))
    s.rows.push(r)
  }
  return { page: p, pages, from: sorted.length ? from + 1 : 0, to: from + slice.length, sections }
}

/** Ringkasan jenis untuk subjudul: "4 router, 12 switch, 48 AP". */
export function typeSummary(rows: readonly Pick<DeviceRow, 'type'>[]): string {
  const c = new Map<string, number>()
  for (const r of rows) c.set(r.type, (c.get(r.type) ?? 0) + 1)
  return EXT_TYPE_VALS.filter((t) => c.get(t)).map((t) => `${c.get(t)} ${TYPE_SHORT[t]}`).join(', ')
}

/** Baris kedua kolom Nama: masalahnya, atau jenis perangkat. */
export function reason(r: DeviceRow, fmtMs: (ms: number) => string): string {
  if (r.tone === 'down') return r.cutCount ? `${r.cutCount} ${r.cutAp ? 'AP' : 'perangkat'} ikut terputus` : 'Tidak menjawab ping'
  if (r.tone === 'cut') return r.parentName ? `Di bawah ${r.parentName}` : 'Jalur ke atas terputus'
  if (r.tone === 'warning') {
    if (r.latencyMs !== null && r.latencyMs !== undefined && r.latencyMs >= 100) return `Latensi ${fmtMs(r.latencyMs)}`
    if (r.lossPct !== null && r.lossPct > 0) return `Paket hilang ${Math.round(r.lossPct)}%`
    return 'Pola tidak biasa'
  }
  return TYPE_LABEL[r.type] ?? 'Perangkat'
}

/** Lokasi ringkas: "LTB · Lantai 1"; dengan ruang di baris kedua. */
export const place = (r: Pick<DeviceRow, 'buildingName' | 'floorName'>) => [r.buildingName, r.floorName].filter(Boolean).join(', ')

/** CSV baris yang sedang tampil (setelah saringan). Sel berawalan = + - @ dinetralkan (csvCell). */
export function devicesCsv(rows: readonly DeviceRow[]): string {
  const head = ['id', 'nama', 'jenis', 'status', 'gedung', 'lantai', 'ruang', 'ip', 'model', 'latensi_ms', 'paket_hilang_pct']
  const body = rows.map((r) => [r.id, r.name, r.type, TONE_LABEL[r.tone], r.buildingName, r.floorName, r.room, r.ip, r.model, r.latencyMs ?? '', r.lossPct ?? ''].map(csvCell).join(','))
  return '\ufeff' + [head.join(','), ...body].join('\r\n')
}

// Form Tambah/Ubah perangkat (DeviceForm)
export interface DeviceDraft {
  name: string
  type: ExtendedDeviceType
  model: string
  ip: string
  mac: string
  building: string
  level: number
  room: string
  ports?: string
  poeBudgetW?: string
  poeDrawW?: string
  rack?: string
  uPos?: string
  uHeight?: string
  rackFace?: '' | 'front' | 'rear'
  band?: '' | '2.4' | '5' | '6'
  channel?: string
  txPower?: string
  vendor?: string
  librenms?: string
  poweredBy?: string
  mgmtVlan?: string
  notes?: string
}
export type DraftErrors = Partial<Record<'name' | 'ip' | 'mac' | 'building' | 'ports' | 'poeBudgetW' | 'poeDrawW' | 'uPos' | 'uHeight' | 'channel' | 'txPower' | 'mgmtVlan', string>>

export type Peer = Pick<DeviceProps, 'id' | 'name' | 'ip' | 'building'>

const intErr = (v: string | undefined, min: number, max: number, label: string): string | undefined => {
  const t = v?.trim() ?? ''
  if (!t) return undefined
  const n = Number(t)
  if (!Number.isInteger(n) || n < min || n > max) return `${label} harus bilangan bulat ${min}-${max}.`
  return undefined
}
const numErr = (v: string | undefined, min: number, max: number, label: string): string | undefined => {
  const t = v?.trim() ?? ''
  if (!t) return undefined
  const n = Number(t)
  if (!Number.isFinite(n) || n < min || n > max) return `${label} harus angka ${min}-${max}.`
  return undefined
}

/** Galat per kolom. IP wajib, format IPv4, dan tidak dipakai perangkat lain (pesan menyebut pemakainya). */
export function validateDraft(d: DeviceDraft, peers: readonly Peer[], selfId: string | null, bName: (id: string) => string): DraftErrors {
  const e: DraftErrors = {}
  if (!d.name.trim()) e.name = 'Isi nama perangkat.'
  else if (peers.some((p) => p.id !== selfId && p.name.trim().toLowerCase() === d.name.trim().toLowerCase())) e.name = 'Nama sudah dipakai perangkat lain.'
  const ip = d.ip.trim()
  if (!ip) e.ip = 'Isi alamat IP.'
  else if (!isIPv4(ip)) e.ip = 'Format IP tidak valid, contoh 10.0.1.17.'
  else {
    const hit = peers.find((p) => p.id !== selfId && p.ip.trim() === ip)
    if (hit) e.ip = `Dipakai ${hit.name} (${bName(hit.building)}).`
  }
  if (d.mac.trim() && !isMac(d.mac)) e.mac = 'Format MAC: 6 pasang heksa, contoh 3C:46:D8:1A:07:6E.'
  if (!d.building) e.building = 'Pilih gedung.'
  const ports = intErr(d.ports, 0, 512, 'Jumlah port')
  if (ports) e.ports = ports
  const poeBudget = numErr(d.poeBudgetW, 0, 2000, 'Anggaran PoE')
  if (poeBudget) e.poeBudgetW = poeBudget
  const poeDraw = numErr(d.poeDrawW, 0, 100, 'Daya PoE')
  if (poeDraw) e.poeDrawW = poeDraw
  const uPos = intErr(d.uPos, 1, 52, 'Posisi U')
  if (uPos) e.uPos = uPos
  const uHeight = intErr(d.uHeight, 1, 10, 'Tinggi U')
  if (uHeight) e.uHeight = uHeight
  const channel = intErr(d.channel, 1, 233, 'Kanal WiFi')
  if (channel) e.channel = channel
  const txPower = numErr(d.txPower, 0, 40, 'Daya pancar')
  if (txPower) e.txPower = txPower
  const mgmtVlan = intErr(d.mgmtVlan, 1, 4094, 'VLAN manajemen')
  if (mgmtVlan) e.mgmtVlan = mgmtVlan
  return e
}

/** "Lantai 1" jadi "Lt 1" untuk kolom sempit dan daftar ponsel. */
export const shortFloor = (name: string) => name.replace(/^Lantai\s*/i, 'Lt ')

/**
 * Keterangan grup Terputus: "AP di bawah Switch 1 dan Switch 3 yang mati". Dihitung dari semua baris Terputus
 * (bukan hanya halaman ini). Kosong bila tidak ada induk yang diketahui.
 */
export function cutNote(rows: readonly Pick<DeviceRow, 'tone' | 'type' | 'parentName'>[]): string {
  const cut = rows.filter((r) => r.tone === 'cut')
  const parents = [...new Set(cut.map((r) => r.parentName).filter((p): p is string => !!p))].sort((a, b) => a.localeCompare(b, 'id', { numeric: true }))
  if (!parents.length) return ''
  const what = cut.every((r) => r.type === 'ap') ? 'AP' : 'Perangkat'
  const names = parents.length === 1 ? parents[0] : `${parents.slice(0, -1).join(', ')} dan ${parents[parents.length - 1]}`
  return `${what} di bawah ${names} yang mati`
}

/** Median nilai (null bila kosong). */
export function median(values: readonly number[]): number | null {
  if (!values.length) return null
  const s = [...values].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2
}
