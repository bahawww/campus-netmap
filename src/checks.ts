import { areaM2, open, pointInRing, polysOverlap, unionPolys, type Pt } from './geo'
import { stairInfo, stairSpec } from './stairs'
import type { Data } from './dataStore'
import { portUsage } from './ports'

// Pemeriksaan denah: daftar masalah yang bisa diklik (pindah ke gedung/lantai lalu memilih objeknya)
export interface Issue { key: string; sev: 'err' | 'warn'; text: string; bid: string; level: number; ids: string[] }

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
  }
  byIp.forEach((fs, ip) => { if (fs.length > 1) add('err', `IP ${ip} dipakai ${fs.length} perangkat: ${fs.map((f) => f.properties.name).join(', ')}`, fs[0], fs.map((f) => f.properties.id), `dup-${ip}`) })
  return out.sort((a, b) => (a.sev === b.sev ? 0 : a.sev === 'err' ? -1 : 1))
}
