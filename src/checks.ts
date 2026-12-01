import { areaM2, open, pointInRing, polysOverlap, unionPolys, type Pt } from './geo'
import { stairInfo, stairSpec } from './stairs'
import type { Data } from './dataStore'
import { portUsage } from './ports'
import { computeCoverage } from './coverage'
import { freeIp } from './dataUtil'
import type { Building, DeviceProps } from './types'

// Pemeriksaan denah: daftar masalah yang bisa diklik (pindah ke gedung/lantai lalu memilih objeknya)
export type IssueFix = { kind: 'assign-ip'; deviceId: string }
export interface Issue { key: string; sev: 'err' | 'warn'; text: string; bid: string; level: number; ids: string[]; fix?: IssueFix }

export const DEAD_PCT_WARN = 30
export const isIPv4 = (s: string) => /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/.test(s.trim())
export const isMac = (s: string) => /^[0-9a-f]{2}([:-][0-9a-f]{2}){5}$/i.test(s.trim())

// Simpan deadPct per lantai agar edit lain (kabel, nama, lantai lain) tidak menghitung ulang sinyal WiFi
const covCache = new Map<string, { sig: string; deadPct: number }>()
function floorDeadPct(b: Building, level: number, d: Data, aps: Data['devices']['features'], floorRooms: Data['rooms']['features']): number {
  const sig = [
    b.outline.map((p) => `${p[0]},${p[1]}`).join(';'),
    aps.map((f) => `${f.geometry.coordinates[0]},${f.geometry.coordinates[1]},${f.properties.txPower ?? ''}`).join(';'),
    floorRooms.filter((f) => f.properties.kind !== 'void').map((f) => f.geometry.coordinates[0].map((p) => `${p[0]},${p[1]}`).join(',')).join(';'),
  ].join('|')
  const k = `${b.id}|${level}`
  const hit = covCache.get(k)
  if (hit && hit.sig === sig) return hit.deadPct
  const deadPct = computeCoverage(b, level, d.rooms, d.devices)?.deadPct ?? 0
  if (covCache.size > 200) covCache.clear()
  covCache.set(k, { sig, deadPct })
  return deadPct
}

export function applyIssueFix(fix: IssueFix, d: Data, updateDevice: (id: string, patch: Partial<DeviceProps>) => void): boolean {
  if (fix.kind === 'assign-ip') {
    const dev = d.devices.features.find((f) => f.properties.id === fix.deviceId)
    if (!dev || dev.properties.ip?.trim()) return false
    const used = new Set(d.devices.features.map((f) => f.properties.ip?.trim()).filter(Boolean))
    updateDevice(fix.deviceId, { ip: freeIp(used, dev.properties.level) })
    return true
  }
  return false
}

export function findIssues(d: Data): Issue[] {
  const out: Issue[] = []
  const add = (sev: Issue['sev'], text: string, f: { properties: { building: string; level: number } }, ids: string[], key: string, fix?: IssueFix) => out.push({ key, sev, text, bid: f.properties.building, level: f.properties.level, ids, ...(fix ? { fix } : {}) })
  const info = stairInfo(d.rooms.features)
  const roomsByFloor = new Map<string, typeof d.rooms.features>()
  for (const f of d.rooms.features) {
    const p = f.properties
    const fk = `${p.building}|${p.level}`
    roomsByFloor.set(fk, [...(roomsByFloor.get(fk) ?? []), f])
    if (p.kind === 'stair') {
      const it = info.get(p.id)
      if (it?.above === undefined && it?.below === undefined) add('err', `Tangga "${p.name || 'tanpa nama'}" hanya di satu lantai`, f, [p.id], `st-${p.id}`)
      else { const sp = stairSpec(p, f.geometry.coordinates[0], it); if (sp?.warn) add('warn', `Tangga "${p.name || 'tanpa nama'}": ${sp.warn}`, f, [p.id], `sp-${p.id}`) }
    }
    if (p.kind === 'room' && !p.name.trim()) add('warn', 'Ruangan tanpa nama', f, [p.id], `nm-${p.id}`)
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
  // lantai kosong & jangkauan sinyal WiFi (hanya lantai ber-AP)
  const apsByFloor = new Map<string, typeof d.devices.features>()
  for (const f of d.devices.features) if (f.properties.type === 'ap') { const k = `${f.properties.building}|${f.properties.level}`; apsByFloor.set(k, [...(apsByFloor.get(k) ?? []), f]) }
  for (const b of d.buildings) {
    for (const fl of b.floors) {
      const k = `${b.id}|${fl.level}`
      const floorRooms = roomsByFloor.get(k) ?? []
      if (!floorRooms.length) out.push({ key: `empty-${b.id}-${fl.level}`, sev: 'warn', text: `${fl.name.trim() || `Lantai ${fl.level + 1}`} belum punya ruangan`, bid: b.id, level: fl.level, ids: [] })
      const aps = apsByFloor.get(k)
      if (aps?.length) {
        const deadPct = floorDeadPct(b, fl.level, d, aps, floorRooms)
        if (deadPct > DEAD_PCT_WARN) out.push({ key: `cov-${b.id}-${fl.level}`, sev: 'warn', text: `Area tanpa sinyal WiFi ${deadPct.toFixed(0)}%`, bid: b.id, level: fl.level, ids: [] })
      }
    }
  }
  // perangkat
  const devIds = new Set(d.devices.features.map((f) => f.properties.id))
  const connected = new Set<string>()
  for (const l of d.links) if (l.a !== l.b && devIds.has(l.a) && devIds.has(l.b)) { connected.add(l.a); connected.add(l.b) }
  const byIp = new Map<string, typeof d.devices.features>()
  for (const f of d.devices.features) {
    const p = f.properties, pt = f.geometry.coordinates as Pt
    const inside = d.rooms.features.some((r) => r.properties.building === p.building && r.properties.level === p.level && r.properties.kind !== 'void' && pointInRing(pt, open(r.geometry.coordinates[0])))
    if (!inside) add('warn', `${p.name} tidak berada di dalam ruangan`, f, [p.id], `out-${p.id}`)
    if (!p.ip?.trim()) add('warn', `${p.name} belum punya IP`, f, [p.id], `noip-${p.id}`, { kind: 'assign-ip', deviceId: p.id })
    else if (!isIPv4(p.ip)) add('err', `${p.name}: IP "${p.ip}" tidak valid`, f, [p.id], `badip-${p.id}`)
    else byIp.set(p.ip.trim(), [...(byIp.get(p.ip.trim()) ?? []), f])
    if (p.mac && !isMac(p.mac)) add('warn', `${p.name}: MAC "${p.mac}" tidak valid`, f, [p.id], `mac-${p.id}`)
    if (!connected.has(p.id)) add('warn', `${p.name} belum tersambung kabel`, f, [p.id], `iso-${p.id}`)
    const u = portUsage(p, d.links)
    if (u.over) add('err', `${p.name}: ${u.used} port terpakai kabel, padahal hanya ${u.total} port`, f, [p.id], `port-${p.id}`)
    else if (p.type === 'switch' && u.total === null) add('warn', `${p.name}: data port belum diisi`, f, [p.id], `noport-${p.id}`)
  }
  byIp.forEach((fs, ip) => { if (fs.length > 1) add('err', `IP ${ip} dipakai ${fs.length} perangkat: ${fs.map((f) => f.properties.name).join(', ')}`, fs[0], fs.map((f) => f.properties.id), `dup-${ip}`) })
  return out.sort((a, b) => (a.sev === b.sev ? 0 : a.sev === 'err' ? -1 : 1))
}
