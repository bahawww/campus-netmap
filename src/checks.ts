import type { Feature, FeatureCollection, Point } from 'geojson'
import { create } from 'zustand'
import { areaM2, center, floorShape, halfwayAlong, linkPath, open, pointInRing, polysOverlap, unionPolys, type Pt } from './geo'
import { outsideShape, shapeInsideBuilding } from './dataFloor'
import { stairInfo, stairSpec } from './stairs'
import type { Data } from './dataStore'
import { linkMeta } from './links'
import { poeUsage } from './poe'
import { portUsage } from './ports'
import { rackIssues } from './rack'

// Pemeriksaan denah: daftar masalah yang bisa diklik (pindah ke gedung/lantai lalu memilih objeknya)
export interface Issue { key: string; sev: 'err' | 'warn'; text: string; bid: string; level: number; ids: string[] }

// Hasil pemeriksaan denah bersama (diisi debounced oleh editor/ctx, dibaca CheckTab, EditorPanel, dan layer peta)
export const useIssues = create<{ issues: Issue[]; setIssues: (issues: Issue[]) => void }>((set) => ({
  issues: [],
  setIssues: (issues) => set({ issues }),
}))

export const isIPv4 = (s: string) => /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/.test(s.trim())
export const isMac = (s: string) => /^[0-9a-f]{2}([:-][0-9a-f]{2}){5}$/i.test(s.trim())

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
        const sp = stairSpec(p, f.geometry.coordinates[0], it); if (sp?.warn) add('warn', `Tangga "${p.name || 'tanpa nama'}": ${sp.warn}`, f, [p.id], `sp-${p.id}`)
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
      if (ov >= 0.5) add('warn', `"${rs[i].properties.name || 'tanpa nama'}" menimpa "${rs[j].properties.name || 'tanpa nama'}" (±${ov.toFixed(1)} m²)`, rs[i], [rs[i].properties.id, rs[j].properties.id], `ov-${rs[i].properties.id}-${rs[j].properties.id}`)
    }
  })
  // perangkat
  const byIp = new Map<string, typeof d.devices.features>()
  for (const f of d.devices.features) {
    const p = f.properties, pt = f.geometry.coordinates as Pt
    const inside = d.rooms.features.some((r) => r.properties.building === p.building && r.properties.level === p.level && r.properties.kind !== 'void' && pointInRing(pt, open(r.geometry.coordinates[0])))
    if (!inside) add('warn', `${p.name} tidak berada di dalam ruangan`, f, [p.id], `out-${p.id}`)
    if (!p.ip?.trim()) add('warn', `${p.name} belum punya IP`, f, [p.id], `noip-${p.id}`)
    else if (!isIPv4(p.ip)) add('err', `${p.name}: IP "${p.ip}" tidak valid`, f, [p.id], `badip-${p.id}`)
    else byIp.set(p.ip.trim(), [...(byIp.get(p.ip.trim()) ?? []), f])
    if (p.mac && !isMac(p.mac)) add('warn', `${p.name}: MAC "${p.mac}" tidak valid`, f, [p.id], `mac-${p.id}`)
    const u = portUsage(p, d.links)
    if (u.over) add('err', `${p.name}: ${u.used} port terpakai kabel, padahal hanya ${u.total} port`, f, [p.id], `port-${p.id}`)
    else if (p.type === 'switch' && u.total === null) add('warn', `${p.name}: data port belum diisi`, f, [p.id], `noport-${p.id}`)
    if (p.type === 'switch' && p.poeBudgetW !== undefined) {
      const poe = poeUsage(p.id, d.devices.features, d.links)
      if (poe.over) add('err', `${p.name}: pemakaian PoE ${Number(poe.used.toFixed(1))} W melebihi anggaran ${poe.budget} W`, f, [p.id], `poe-${p.id}`)
      else if (poe.warn) add('warn', `${p.name}: pemakaian PoE ${Number(poe.used.toFixed(1))}/${poe.budget} W (${Math.round(poe.pct ?? 0)}%)`, f, [p.id], `poe-${p.id}`)
    }
  }
  const devById = new Map(d.devices.features.map((f) => [f.properties.id, f]))
  for (const l of d.links) {
    if (l.kind !== 'utp') continue
    const a = devById.get(l.a), b = devById.get(l.b)
    if (!a || !b) continue
    const m = linkMeta(l, a, b).meters
    const label = l.label || `${a.properties.name} ↔ ${b.properties.name}`
    if (m > 100) out.push({ key: `utp-${l.id}`, sev: 'err', text: `Kabel UTP ${label}: ${m.toFixed(1)} m (> 100 m)`, bid: a.properties.building, level: a.properties.level, ids: [l.id] })
    else if (m > 90) out.push({ key: `utp-${l.id}`, sev: 'warn', text: `Kabel UTP ${label}: ${m.toFixed(1)} m (> 90 m)`, bid: a.properties.building, level: a.properties.level, ids: [l.id] })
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
