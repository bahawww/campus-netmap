import type { Feature, FeatureCollection, Point } from 'geojson'
import { create } from 'zustand'
import { areaM2, center, floorShape, halfwayAlong, linkPath, open, pointInRing, polysOverlap, unionPolys, type Pt } from './geo'
import { outsideShape, shapeInsideBuilding } from './dataFloor'
import { num } from './format'
import { stairInfo } from './stairs'
import type { Data } from './dataStore'
import { linkMeta } from './links'
import { poeUsage } from './poe'
import { portUsage } from './ports'
import { rackIssues } from './rack'
import type { DeviceProps, VlanDef } from './types'

// Pemeriksaan denah: daftar masalah yang bisa diklik (pindah ke gedung/lantai lalu memilih objeknya)
export interface Issue { key: string; sev: 'err' | 'warn'; text: string; bid: string; level: number; ids: string[] }

// Hasil pemeriksaan denah bersama (diisi debounced oleh editor/ctx, dibaca CheckTab, EditorPanel, dan layer peta)
export const useIssues = create<{ issues: Issue[]; setIssues: (issues: Issue[]) => void }>((set) => ({
  issues: [],
  setIssues: (issues) => set({ issues }),
}))

export const isIPv4 = (s: string) => /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/.test(s.trim())
export const isMac = (s: string) => /^[0-9a-f]{2}([:-][0-9a-f]{2}){5}$/i.test(s.trim())

const ipToInt = (ip: string): number => ip.trim().split('.').reduce((acc, part) => ((acc << 8) | Number(part)) >>> 0, 0)

function ipInCidr(ip: string, cidr: string): boolean | null {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/(\d{1,2})$/.exec(cidr.trim())
  if (!m) return null
  const octets = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])]
  const prefix = Number(m[5])
  if (octets.some((o) => o < 0 || o > 255) || prefix < 0 || prefix > 32) return null
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0
  const net = ((((octets[0] << 24) | (octets[1] << 16) | (octets[2] << 8) | octets[3]) >>> 0) & mask) >>> 0
  return ((ipToInt(ip) & mask) >>> 0) === net
}

function vlanForDevice(vlans: readonly VlanDef[] | undefined, bid: string, vid: number | undefined): VlanDef | undefined {
  if (vid === undefined || !vlans?.length) return undefined
  return vlans.find((v) => (v.vid === vid || String(v.id) === String(vid)) && v.building === bid)
    ?? vlans.find((v) => (v.vid === vid || String(v.id) === String(vid)) && !v.building)
}

interface PortVlanSpec {
  mode?: 'access' | 'trunk'
  vids: number[]
}

function parsePortVlan(raw: string | undefined): PortVlanSpec | null {
  if (!raw?.trim()) return null
  const text = raw.trim().toLowerCase()
  const mode: PortVlanSpec['mode'] = text.includes('trunk') ? 'trunk' : text.includes('access') ? 'access' : undefined
  const vids = new Set<number>()
  for (const m of text.matchAll(/\b(\d{1,4})\s*-\s*(\d{1,4})\b/g)) {
    const lo = Number(m[1]), hi = Number(m[2])
    if (lo >= 1 && hi <= 4094 && lo <= hi && hi - lo <= 64) for (let v = lo; v <= hi; v++) vids.add(v)
  }
  const stripped = text.replace(/\b\d{1,4}\s*-\s*\d{1,4}\b/g, ' ')
  for (const m of stripped.matchAll(/\b(\d{1,4})\b/g)) {
    const v = Number(m[1])
    if (v >= 1 && v <= 4094) vids.add(v)
  }
  return mode || vids.size ? { mode, vids: [...vids] } : null
}

function portVlanOf(dev: DeviceProps, portLabel: string | undefined): PortVlanSpec | null {
  if (!portLabel?.trim() || !dev.portInfo) return null
  const target = portLabel.trim()
  const direct = dev.portInfo[target]
  if (direct) return parsePortVlan(direct.vlan)
  const lower = target.toLowerCase()
  for (const [k, v] of Object.entries(dev.portInfo)) {
    if (k.trim().toLowerCase() === lower) return parsePortVlan(v?.vlan)
  }
  return null
}

export function findIssues(d: Data): Issue[] {
  const out: Issue[] = []
  const add = (sev: Issue['sev'], text: string, f: { properties: { building: string; level: number } }, ids: string[], key: string) => out.push({ key, sev, text, bid: f.properties.building, level: f.properties.level, ids })
  const info = stairInfo(d.rooms.features)
  for (const f of d.rooms.features) {
    const p = f.properties
    if (p.kind === 'stair') {
      const it = info.get(p.id)
      if (it?.above === undefined && it?.below === undefined) add('err', `Tangga "${p.name || 'tanpa nama'}" hanya di satu lantai`, f, [p.id], `st-${p.id}`)
      else {
        // ukuran anak tangga tidak diperiksa: tangga menghitung sendiri (src/stairs.ts); panel tangga menawarkan "Perbesar otomatis"
        const skipped = p.level === it.levels[0] && d.buildings.find((b) => b.id === p.building)?.floors.some((x) => x.level > it.levels[0] && x.level < it.levels[it.levels.length - 1] && !it.levels.includes(x.level))
        if (skipped) add('warn', `Tangga "${p.name || 'tanpa nama'}" melompati lantai (tidak ada salinan di lantai antara)`, f, [p.id], `sk-${p.id}`)
      }
    }
    if (p.kind === 'room' && !p.name.trim()) add('warn', 'Ruangan tanpa nama', f, [p.id], `nm-${p.id}`)
  }
  // bentuk lantai (Floor.outline) harus di dalam denah gedung dan memuat isi lantainya (predikat sama dengan setFloorOutline)
  for (const b of d.buildings) for (const fl of b.floors) {
    const at = { properties: { building: b.id, level: fl.level } }
    if (fl.outline && !shapeInsideBuilding(b, fl.outline as Pt[])) add('err', `Bentuk lantai "${fl.name}" keluar dari denah gedung "${b.name}"`, at, [], `fo-${b.id}-${fl.level}`)
    const out = outsideShape(d, b, fl.level, floorShape(b, fl.level).outline)
    for (const f of out.rooms) add('err', `Ruangan "${f.properties.name || 'tanpa nama'}" di luar bentuk lantai ${fl.name}`, f, [f.properties.id], `rf-${f.properties.id}`)
    for (const f of out.devices) add('err', `${f.properties.name} di luar bentuk lantai ${fl.name}`, f, [f.properties.id], `df-${f.properties.id}`)
  }
  // ruangan/koridor yang saling menimpa (per lantai)
  const floors = new Map<string, typeof d.rooms.features>()
  for (const f of d.rooms.features) if (f.properties.kind === 'room' || f.properties.kind === 'corridor') { const k = `${f.properties.building}|${f.properties.level}`; floors.set(k, [...(floors.get(k) ?? []), f]) }
  floors.forEach((rs) => {
    const rings = rs.map((f) => open(f.geometry.coordinates[0]))
    for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
      if (rs[i].properties.kind === 'corridor' && rs[j].properties.kind === 'corridor') continue
      if (!polysOverlap(rings[i], rings[j])) continue
      // dinding bersama dengan selisih koordinat sangat kecil juga terdeteksi polysOverlap: hitung luas irisan nyata (A + B − gabungan)
      const u = unionPolys([rings[i], rings[j]])
      const ov = u ? areaM2(rings[i]) + areaM2(rings[j]) - areaM2(u) : 0
      if (ov >= 0.5) add('warn', `"${rs[i].properties.name || 'tanpa nama'}" menimpa "${rs[j].properties.name || 'tanpa nama'}" (±${num(ov, 1)} m²)`, rs[i], [rs[i].properties.id, rs[j].properties.id], `ov-${rs[i].properties.id}-${rs[j].properties.id}`)
    }
  })
  // perangkat
  const vlans = d.vlans ?? []
  const byIp = new Map<string, typeof d.devices.features>()
  for (const f of d.devices.features) {
    const p = f.properties, pt = f.geometry.coordinates as Pt
    const inside = d.rooms.features.some((r) => r.properties.building === p.building && r.properties.level === p.level && r.properties.kind !== 'void' && pointInRing(pt, open(r.geometry.coordinates[0])))
    if (!inside) add('warn', `${p.name} tidak berada di dalam ruangan`, f, [p.id], `out-${p.id}`)
    if (!p.ip?.trim()) {
      if (p.type !== 'patch') add('warn', `${p.name} belum punya IP`, f, [p.id], `noip-${p.id}`)
    } else if (!isIPv4(p.ip)) add('err', `${p.name}: IP "${p.ip}" tidak valid`, f, [p.id], `badip-${p.id}`)
    else {
      byIp.set(p.ip.trim(), [...(byIp.get(p.ip.trim()) ?? []), f])
      if (vlans.length && p.mgmtVlan !== undefined) {
        const vlan = vlanForDevice(vlans, p.building, p.mgmtVlan)
        if (vlan?.cidr?.trim()) {
          const inSubnet = ipInCidr(p.ip, vlan.cidr)
          if (inSubnet === false) add('warn', `${p.name}: IP ${p.ip.trim()} di luar subnet VLAN ${vlan.vid} (${vlan.cidr})`, f, [p.id], `vlancidr-${p.id}`)
        }
      }
    }
    if (p.mac && !isMac(p.mac)) add('warn', `${p.name}: MAC "${p.mac}" tidak valid`, f, [p.id], `mac-${p.id}`)
    const u = portUsage(p, d.links)
    if (u.over) add('err', `${p.name}: ${u.used} port terpakai kabel, padahal hanya ${u.total} port`, f, [p.id], `port-${p.id}`)
    else if (p.type === 'switch' && u.total === null) add('warn', `${p.name}: data port belum diisi`, f, [p.id], `noport-${p.id}`)
    if (p.type === 'switch' && p.poeBudgetW !== undefined) {
      const poe = poeUsage(p.id, d.devices.features, d.links)
      if (poe.over) add('err', `${p.name}: pemakaian PoE ${num(poe.used, 1)} W melebihi anggaran ${poe.budget} W`, f, [p.id], `poe-${p.id}`)
      else if (poe.warn) add('warn', `${p.name}: pemakaian PoE ${num(poe.used, 1)}/${poe.budget} W (${Math.round(poe.pct ?? 0)}%)`, f, [p.id], `poe-${p.id}`)
    }
  }
  const devById = new Map(d.devices.features.map((f) => [f.properties.id, f]))
  const hasVlanData = vlans.length > 0 || d.links.some((l) => (l.vlans?.length ?? 0) > 0 || !!l.mode)
  for (const l of d.links) {
    const a = devById.get(l.a), b = devById.get(l.b)
    if (!a || !b) continue
    const label = l.label || `${a.properties.name} - ${b.properties.name}`
    if (l.kind === 'utp') {
      const m = linkMeta(l, a, b).meters
      if (m > 100) out.push({ key: `utp-${l.id}`, sev: 'err', text: `Kabel UTP ${label}: ${num(m, 1)} m (> 100 m)`, bid: a.properties.building, level: a.properties.level, ids: [l.id] })
      else if (m > 90) out.push({ key: `utp-${l.id}`, sev: 'warn', text: `Kabel UTP ${label}: ${num(m, 1)} m (> 90 m)`, bid: a.properties.building, level: a.properties.level, ids: [l.id] })
    }
    if (!hasVlanData) continue
    if (vlans.length && l.vlans?.length) {
      const missing = [...new Set(l.vlans)].filter(
        (vid) => !vlans.some((v) => v.vid === vid && (!v.building || v.building === a.properties.building || v.building === b.properties.building)),
      )
      if (missing.length) out.push({ key: `vlan-undef-${l.id}`, sev: 'warn', text: `Kabel ${label}: VLAN belum terdaftar (${missing.join(', ')})`, bid: a.properties.building, level: a.properties.level, ids: [l.id] })
    }
    if (l.mode === 'access' && l.vlans && l.vlans.length > 1) {
      out.push({ key: `vlan-mode-${l.id}`, sev: 'warn', text: `Kabel access ${label}: membawa lebih dari satu VLAN (${l.vlans.join(', ')})`, bid: a.properties.building, level: a.properties.level, ids: [l.id] })
    }
    const pa = portVlanOf(a.properties, l.portA)
    const pb = portVlanOf(b.properties, l.portB)
    let mismatch = ''
    if (pa && pb) {
      if ((pa.mode === 'trunk' && pb.mode === 'access') || (pa.mode === 'access' && pb.mode === 'trunk')) {
        mismatch = 'ujung trunk dan access tidak cocok'
      } else if ((pa.mode === 'trunk' && pb.vids.length === 1 && !pb.mode) || (pb.mode === 'trunk' && pa.vids.length === 1 && !pa.mode)) {
        mismatch = 'ujung trunk berhadapan dengan satu VLAN access'
      } else if (pa.vids.length && pb.vids.length && !pa.vids.some((v) => pb.vids.includes(v))) {
        mismatch = `VLAN port tidak beririsan (${pa.vids.join(',')} vs ${pb.vids.join(',')})`
      }
    }
    if (!mismatch && l.mode === 'access') {
      if (pa?.mode === 'trunk' || pb?.mode === 'trunk' || (pa && pa.vids.length > 1) || (pb && pb.vids.length > 1)) {
        mismatch = 'kabel access terhubung ke port trunk'
      } else if (l.vlans?.length === 1) {
        const vid = l.vlans[0]
        if ((pa?.vids.length && !pa.vids.includes(vid)) || (pb?.vids.length && !pb.vids.includes(vid))) {
          mismatch = `VLAN port tidak sesuai dengan access VLAN ${vid}`
        } else if (
          (a.properties.type !== 'switch' && a.properties.mgmtVlan !== undefined && a.properties.mgmtVlan !== vid)
          || (b.properties.type !== 'switch' && b.properties.mgmtVlan !== undefined && b.properties.mgmtVlan !== vid)
        ) {
          mismatch = `mgmtVlan perangkat tidak sesuai dengan access VLAN ${vid}`
        }
      }
    }
    if (!mismatch && l.mode === 'trunk') {
      if (pa?.mode === 'access' || pb?.mode === 'access') {
        mismatch = 'kabel trunk terhubung ke port access'
      } else if (l.vlans?.length) {
        if (
          (a.properties.type !== 'switch' && a.properties.mgmtVlan !== undefined && !l.vlans.includes(a.properties.mgmtVlan))
          || (b.properties.type !== 'switch' && b.properties.mgmtVlan !== undefined && !l.vlans.includes(b.properties.mgmtVlan))
        ) {
          mismatch = 'mgmtVlan perangkat tidak ada di daftar VLAN trunk'
        }
      }
    }
    if (mismatch) out.push({ key: `vlan-mismatch-${l.id}`, sev: 'warn', text: `Kabel ${label}: ketidakcocokan VLAN (${mismatch})`, bid: a.properties.building, level: a.properties.level, ids: [l.id] })
  }
  byIp.forEach((fs, ip) => { if (fs.length > 1) add('err', `IP ${ip} dipakai ${fs.length} perangkat: ${fs.map((f) => f.properties.name).join(', ')}`, fs[0], fs.map((f) => f.properties.id), `dup-${ip}`) })
  out.push(...rackIssues(d.devices.features.map((f) => f.properties)))
  return out.sort((a, b) => (a.sev === b.sev ? 0 : a.sev === 'err' ? -1 : 1))
}

// Penanda hanya butuh bagian data yang dipakai jangkar; memudahkan pemanggilan dari MapView tanpa Data penuh
type IssueData = Pick<Data, 'buildings' | 'rooms' | 'devices' | 'links'>

// Titik jangkar penanda masalah di peta 2D; null bila entitas tak ditemukan atau geometri kosong
export function issueAnchor(issue: Issue, data: IssueData): Pt | null {
  if (!issue.ids.length) {
    const b = data.buildings.find((x) => x.id === issue.bid)
    if (!b) return null
    const { outline } = floorShape(b, issue.level)
    return outline.length ? center(outline) : null
  }
  const id = issue.ids[0]
  const dev = data.devices.features.find((f) => f.properties.id === id)
  if (dev) {
    const coords = dev.geometry.coordinates
    return coords.length >= 2 ? (coords as Pt) : null
  }
  const room = data.rooms.features.find((f) => f.properties.id === id)
  if (room) {
    const ring = open(room.geometry.coordinates[0] ?? [])
    return ring.length ? center(ring) : null
  }
  const link = data.links.find((l) => l.id === id)
  if (link) {
    const a = data.devices.features.find((f) => f.properties.id === link.a)
    const b = data.devices.features.find((f) => f.properties.id === link.b)
    if (!a || !b) return null
    return halfwayAlong(linkPath(link, a.geometry.coordinates as Pt, b.geometry.coordinates as Pt))
  }
  return null
}

export interface IssueGeoProps {
  id: string
  ids: string[]
  severity: Issue['sev']
  bid: string
  level: number
}

// err lebih besar supaya tetap terbaca bila menumpuk dengan warn di lantai yang sama
export const issueRadius = (sev: Issue['sev']): number => (sev === 'err' ? 6 : 4)

// Konversi daftar isu menjadi titik GeoJSON hanya untuk gedung dan lantai aktif
export function issuesToGeoJSON(
  issues: readonly Issue[],
  data: IssueData,
  buildingId: string,
  level: number,
): FeatureCollection<Point, IssueGeoProps> {
  const features: Feature<Point, IssueGeoProps>[] = []
  for (const iss of issues) {
    if (iss.bid !== buildingId || iss.level !== level) continue
    const pt = issueAnchor(iss, data)
    if (!pt) continue
    features.push({
      type: 'Feature',
      properties: { id: iss.key, ids: iss.ids, severity: iss.sev, bid: iss.bid, level: iss.level },
      geometry: { type: 'Point', coordinates: pt },
    })
  }
  return { type: 'FeatureCollection', features }
}
