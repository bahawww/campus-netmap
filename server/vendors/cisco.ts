import { column, toIp, toNum, toStr, type SnmpClient } from './snmp/client.ts'
import { optional, readStandard, snmpAdapter, type SnmpAdapterDeps, type SnmpReadOptions } from './generic-snmp.ts'
import type { DeviceSnapshot, Neighbor } from './types.ts'
import { resources } from './util.ts'

// Adapter Cisco (IOS, IOS-XE, NX-OS) lewat SNMP: MIB standar (generic-snmp.ts) ditambah MIB milik Cisco,
// karena banyak IOS tidak mengisi HOST-RESOURCES-MIB dan neighbor Cisco ada di CDP, bukan hanya LLDP.
// - CISCO-PROCESS-MIB: cpmCPUTotal5minRev / cpmCPUTotal1minRev (persen)
// - CISCO-MEMORY-POOL-MIB: ciscoMemoryPoolName/Used/Free (pool "Processor")
// - CISCO-CDP-MIB: cdpCacheTable (indeks ifIndex.deviceIndex)
export const CISCO_OID = {
  cpmCPUTotal1minRev: '1.3.6.1.4.1.9.9.109.1.1.1.1.7',
  cpmCPUTotal5minRev: '1.3.6.1.4.1.9.9.109.1.1.1.1.8',
  ciscoMemoryPoolName: '1.3.6.1.4.1.9.9.48.1.1.1.2',
  ciscoMemoryPoolUsed: '1.3.6.1.4.1.9.9.48.1.1.1.5',
  ciscoMemoryPoolFree: '1.3.6.1.4.1.9.9.48.1.1.1.6',
  cdpCacheAddress: '1.3.6.1.4.1.9.9.23.1.2.1.1.4',
  cdpCacheDeviceId: '1.3.6.1.4.1.9.9.23.1.2.1.1.6',
  cdpCacheDevicePort: '1.3.6.1.4.1.9.9.23.1.2.1.1.7',
  cdpCachePlatform: '1.3.6.1.4.1.9.9.23.1.2.1.1.8',
} as const

// Catatan RESTCONF (RFC 8040), belum diimplementasikan di adapter ini:
// IOS-XE 16.x ke atas bisa diakses lewat HTTPS + YANG ("restconf" di konfigurasi, user privilege 15).
// Data yang sama dengan SNMP di atas tersedia di jalur berikut (Accept: application/yang-data+json):
//   identitas : GET /restconf/data/Cisco-IOS-XE-native:native/hostname, /restconf/data/Cisco-IOS-XE-device-hardware-oper:device-hardware-data
//   interface : GET /restconf/data/ietf-interfaces:interfaces-state  (oper-status, speed, statistics/in-octets)
//               atau Cisco-IOS-XE-interfaces-oper:interfaces
//   CPU       : GET /restconf/data/Cisco-IOS-XE-process-cpu-oper:cpu-usage/cpu-utilization
//   memori    : GET /restconf/data/Cisco-IOS-XE-memory-oper:memory-statistics
//   neighbor  : GET /restconf/data/Cisco-IOS-XE-cdp-oper:cdp-neighbor-details, Cisco-IOS-XE-lldp-oper:lldp-entries
// Kelebihannya: data terstruktur dan counter 64-bit tanpa tabel MIB. Kekurangannya: hanya IOS-XE, butuh HTTPS dan akun admin.
// Rencana: CiscoRestconfAdapter dengan interface VendorAdapter yang sama, dipilih per perangkat (vendor "cisco-restconf").
export const CISCO_RESTCONF_PATHS = {
  hostname: '/restconf/data/Cisco-IOS-XE-native:native/hostname',
  hardware: '/restconf/data/Cisco-IOS-XE-device-hardware-oper:device-hardware-data',
  interfaces: '/restconf/data/ietf-interfaces:interfaces-state',
  cpu: '/restconf/data/Cisco-IOS-XE-process-cpu-oper:cpu-usage/cpu-utilization',
  memory: '/restconf/data/Cisco-IOS-XE-memory-oper:memory-statistics',
  cdp: '/restconf/data/Cisco-IOS-XE-cdp-oper:cdp-neighbor-details',
  lldp: '/restconf/data/Cisco-IOS-XE-lldp-oper:lldp-entries',
} as const

// "Cisco IOS Software [Cupertino], Catalyst L3 Switch Software (CAT9K_IOSXE), Version 17.9.4a, RELEASE SOFTWARE (fc3)"
export function parseCiscoDescr(d: string | null): { os: string | null; version: string | null } {
  if (!d) return { os: null, version: null }
  const os = /NX-OS/i.test(d) ? 'NX-OS' : /IOS[- ]?XE|IOSXE/i.test(d) ? 'IOS-XE' : /IOS XR/i.test(d) ? 'IOS-XR' : /AireOS|Cisco AP Software/i.test(d) ? 'Cisco AP' : /IOS/i.test(d) ? 'IOS' : null
  return { os, version: /Version\s+([^\s,]+)/i.exec(d)?.[1] ?? null }
}

export async function readCisco(c: SnmpClient, o: SnmpReadOptions): Promise<DeviceSnapshot> {
  const snap = await readStandard(c, o)
  const w = snap.warnings
  const { os, version } = parseCiscoDescr(snap.identity.description)
  snap.identity = { ...snap.identity, manufacturer: snap.identity.manufacturer ?? 'Cisco', os, version }

  // HOST-RESOURCES kosong di IOS: ambil CPU/memori dari MIB Cisco
  if (snap.resources.cpuPct === null || snap.resources.memTotalBytes === null) {
    const r = await optional(w, 'CISCO-PROCESS/MEMORY-POOL-MIB', async () => {
      const [cpu5, cpu1, pool, used, free] = await Promise.all([CISCO_OID.cpmCPUTotal5minRev, CISCO_OID.cpmCPUTotal1minRev, CISCO_OID.ciscoMemoryPoolName, CISCO_OID.ciscoMemoryPoolUsed, CISCO_OID.ciscoMemoryPoolFree].map((col) => column(c, col)))
      const cpus = [...(cpu1.size ? cpu1 : cpu5).values()].map(toNum).filter((n): n is number => n !== null)
      const proc = [...pool.keys()].filter((k) => /processor/i.test(toStr(pool.get(k)) ?? ''))
      const rows = proc.length ? proc : [...used.keys()]
      const u = rows.reduce((s, k) => s + (toNum(used.get(k)) ?? 0), 0), f = rows.reduce((s, k) => s + (toNum(free.get(k)) ?? 0), 0)
      if (!cpus.length && !rows.length) return null
      return resources(cpus.length ? cpus.reduce((a, b) => a + b, 0) / cpus.length : null, rows.length ? u : null, rows.length ? u + f : null)
    })
    if (r) snap.warnings = w.filter((x) => !x.startsWith('HOST-RESOURCES-MIB')) // IOS memang tidak mengisi MIB ini
    if (r) snap.resources = {
      cpuPct: snap.resources.cpuPct ?? r.cpuPct,
      ...(snap.resources.memTotalBytes === null ? { memUsedBytes: r.memUsedBytes, memTotalBytes: r.memTotalBytes, memPct: r.memPct } : { memUsedBytes: snap.resources.memUsedBytes, memTotalBytes: snap.resources.memTotalBytes, memPct: snap.resources.memPct }),
    }
  }

  const cdp = await optional(snap.warnings, 'CISCO-CDP-MIB', () => readCdp(c, new Map(snap.interfaces.map((i) => [i.index, i.name]))))
  if (cdp) snap.neighbors = mergeNeighbors(snap.neighbors, cdp)
  // LLDP sering mati di Cisco dan CDP yang dipakai: peringatan LLDP tidak relevan bila CDP ada
  if (cdp?.length) snap.warnings = snap.warnings.filter((x) => !x.startsWith('LLDP-MIB'))
  return snap
}

async function readCdp(c: SnmpClient, ifName: Map<string, string>): Promise<Neighbor[]> {
  const [addr, dev, port, plat] = await Promise.all([CISCO_OID.cdpCacheAddress, CISCO_OID.cdpCacheDeviceId, CISCO_OID.cdpCacheDevicePort, CISCO_OID.cdpCachePlatform].map((col) => column(c, col)))
  if (!dev.size) return [] // CDP mati dan "belum ada neighbor" tidak bisa dibedakan lewat SNMP
  return [...dev.keys()].map((k) => {
    const ifIndex = k.split('.')[0]
    return {
      protocol: 'cdp' as const,
      localPort: ifName.get(ifIndex) ?? `ifIndex ${ifIndex}`,
      remoteName: toStr(dev.get(k))?.trim() || '(tanpa nama)',
      remotePort: toStr(port.get(k))?.trim() || null,
      remoteIp: toIp(addr.get(k)),
      remotePlatform: toStr(plat.get(k))?.trim() || null,
    }
  })
}

// Satu link bisa terlihat lewat CDP dan LLDP sekaligus: simpan sekali (CDP menang, datanya lebih lengkap di Cisco)
export function mergeNeighbors(a: Neighbor[], b: Neighbor[]): Neighbor[] {
  const key = (n: Neighbor) => `${n.localPort.toLowerCase()}|${n.remoteName.toLowerCase().replace(/\..*$/, '')}`
  const out = new Map<string, Neighbor>()
  for (const n of [...b, ...a]) if (!out.has(key(n))) out.set(key(n), n)
  return [...out.values()]
}

export const ciscoAdapter = (deps: SnmpAdapterDeps) => snmpAdapter('cisco', deps, readCisco)
