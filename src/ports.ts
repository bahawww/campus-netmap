import { portKey } from './links'
import type { Data } from './dataStore'
import type { DeviceProps, Link } from './types'

// Kapasitas port dari data peta: terpakai = port unik yang dipakai kabel (wireless tidak memakan port).
// Kabel berlabel port dihitung per label unik (portKey); kabel tanpa label dihitung satu port per kabel.
export interface PortUse { total: number | null; used: number; free: number | null; pct: number | null; over: boolean; loose: number }

export const portNum = (s?: string): number | null => {
  const m = /(\d+)\s*$/.exec(s ?? '')
  return m ? Number(m[1]) : null
}

export function portUsage(dev: Pick<DeviceProps, 'id' | 'ports'>, links: Link[]): PortUse {
  const keys = new Set<string>()
  let loose = 0
  for (const l of links) {
    if (l.kind === 'wireless' || (l.a !== dev.id && l.b !== dev.id)) continue
    const k = portKey(l.a === dev.id ? l.portA : l.portB)
    if (k) keys.add(k); else loose++
  }
  const used = keys.size + loose
  const total = dev.ports !== undefined && Number.isFinite(dev.ports) && dev.ports > 0 ? dev.ports : null // <= 0 atau kosong = data port belum diisi
  return { total, used, loose, free: total === null ? null : Math.max(0, total - used), pct: total === null ? null : (used / total) * 100, over: total !== null && used > total }
}

export const nearlyFull = (u: PortUse) => u.pct !== null && u.pct >= 80

// Ringkasan kapasitas: switch hampir habis (sisa <= 2), port bebas per gedung, dan perangkat jaringan tanpa data port
export function capacity(d: Pick<Data, 'devices' | 'links' | 'buildings'>) {
  const net = d.devices.features.map((f) => f.properties).filter((p) => p.type === 'switch' || p.type === 'router')
  const rows = net.map((p) => ({ dev: p, use: portUsage(p, d.links) }))
  const tight = rows.filter((r) => r.dev.type === 'switch' && r.use.free !== null && r.use.free <= 2).sort((a, b) => a.use.free! - b.use.free! || a.dev.name.localeCompare(b.dev.name))
  const missing = rows.filter((r) => r.use.total === null).map((r) => r.dev)
  const buildings = d.buildings.map((b) => {
    const rs = rows.filter((r) => r.dev.building === b.id && r.use.total !== null)
    return { id: b.id, name: b.name.trim(), free: rs.reduce((s, r) => s + r.use.free!, 0), total: rs.reduce((s, r) => s + r.use.total!, 0) }
  }).filter((b) => b.total)
  return { tight, missing, buildings }
}
