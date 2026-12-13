import { FixtureSnmpClient, type OidTable } from './snmp/client.ts'
import { OID, genericSnmpAdapter } from './generic-snmp.ts'
import { CISCO_OID, ciscoAdapter } from './cisco.ts'
import { mikrotikAdapter, type FetchLike } from './mikrotik.ts'
import { librenmsAdapter, type LnmsBundle } from './librenms.ts'
import type { LnmsDevice, LnmsPorts } from '../librenms.ts'
import type { Target, VendorAdapter, VendorId } from './types.ts'
import { hash, rng } from './util.ts'

// Mode mock: perangkat virtual yang meniru jawaban asli tiap vendor (tabel OID SNMP, JSON REST RouterOS, JSON LibreNMS).
// Jawaban itu lalu dibaca oleh parser adapter yang SAMA dengan mode live, jadi demo tanpa perangkat tetap menguji jalur parsing.
// Data deterministik (seed dari id perangkat dan waktu) dan masuk akal:
// - traffic mengikuti pola harian kampus (sepi malam, puncak siang WIB), counter oktet selalu naik
// - neighbor LLDP/CDP diturunkan dari kabel di peta (links), jadi topologi hasil discovery cocok dengan peta
// - sesekali perangkat tidak menjawab (±2% slot 10 menit) supaya alur DOWN/UP bisa didemokan
// Nama model/OS di bawah contoh yang umum di kampus, bukan inventaris asli.

export interface MockLink { a: string; b: string }
export class MockWorld {
  targets: Target[] = []
  links: MockLink[] = []
  vendorOf: (t: Target) => VendorId = () => 'generic'
  set(targets: Target[], links: MockLink[], vendorOf: (t: Target) => VendorId) { this.targets = targets; this.links = links; this.vendorOf = vendorOf }
}

interface MockNeighbor { name: string; port: string; ip: string; platform: string; vendor: VendorId }
export interface MockPort { ifIndex: number; name: string; alias: string | null; speedBps: number; adminUp: boolean; operUp: boolean; baseBps: number; outRatio: number; phase: number; neighbor: MockNeighbor | null }
export interface MockDevice {
  target: Target; vendor: VendorId; reachable: boolean; sysName: string; model: string; os: string; version: string; serial: string
  descr: string; sysObjectID: string; uptimeSec: number; cpuPct: number; memTotal: number; memUsed: number; rttMs: number; ports: MockPort[]
}

type Kind = 'router' | 'switch' | 'ap'
const kindOf = (t: Target): Kind => (t.type === 'router' || t.type === 'firewall' ? 'router' : t.type === 'ap' ? 'ap' : 'switch')

const PROFILE: Record<VendorId, Record<Kind, { model: string; os: string; version: string; objId: string; descr: string; mem: number; ports: (i: number) => string; count: number; uplinkFrom: number }>> = {
  mikrotik: {
    router: { model: 'CCR2004-16G-2S+', os: 'RouterOS', version: '7.16.2', objId: '1.3.6.1.4.1.14988.1', descr: 'RouterOS CCR2004-16G-2S+', mem: 4 * 2 ** 30, ports: (i) => (i <= 16 ? `ether${i}` : `sfp-sfpplus${i - 16}`), count: 18, uplinkFrom: 17 },
    switch: { model: 'CRS326-24G-2S+', os: 'RouterOS', version: '7.16.2', objId: '1.3.6.1.4.1.14988.1', descr: 'RouterOS CRS326-24G-2S+', mem: 512 * 2 ** 20, ports: (i) => (i <= 24 ? `ether${i}` : `sfp-sfpplus${i - 24}`), count: 26, uplinkFrom: 25 },
    ap: { model: 'cAP ax', os: 'RouterOS', version: '7.16.2', objId: '1.3.6.1.4.1.14988.1', descr: 'RouterOS cAP ax', mem: 1 * 2 ** 30, ports: (i) => (i === 1 ? 'ether1' : `wifi${i - 1}`), count: 3, uplinkFrom: 1 },
  },
  cisco: {
    router: { model: 'ISR4331/K9', os: 'IOS-XE', version: '17.6.5', objId: '1.3.6.1.4.1.9.1.1861', descr: 'Cisco IOS Software [Bengaluru], ISR Software (X86_64_LINUX_IOSD-UNIVERSALK9-M), Version 17.6.5, RELEASE SOFTWARE (fc2)', mem: 4 * 2 ** 30, ports: (i) => `GigabitEthernet0/0/${i - 1}`, count: 3, uplinkFrom: 1 },
    switch: { model: 'C9200L-24P-4G', os: 'IOS-XE', version: '17.9.4a', objId: '1.3.6.1.4.1.9.1.2694', descr: 'Cisco IOS Software [Cupertino], Catalyst L3 Switch Software (CAT9K_LITE_IOSXE), Version 17.9.4a, RELEASE SOFTWARE (fc3)', mem: 2 * 2 ** 30, ports: (i) => (i <= 24 ? `GigabitEthernet1/0/${i}` : `GigabitEthernet1/1/${i - 24}`), count: 28, uplinkFrom: 25 },
    ap: { model: 'C9120AXI-F', os: 'Cisco AP', version: '17.9.4.27', objId: '1.3.6.1.4.1.9.1.2479', descr: 'Cisco AP Software, ap3g3-k9w8 Version: 17.9.4.27', mem: 1 * 2 ** 30, ports: (i) => (i === 1 ? 'GigabitEthernet0' : `Dot11Radio${i - 2}`), count: 3, uplinkFrom: 1 },
  },
  generic: {
    router: { model: 'pfSense SG-4860', os: 'FreeBSD', version: '14.0', objId: '1.3.6.1.4.1.12325.1.1.2.1.1', descr: 'pfSense fw-kampus 2.7.2-RELEASE FreeBSD 14.0-CURRENT amd64', mem: 8 * 2 ** 30, ports: (i) => `igb${i - 1}`, count: 6, uplinkFrom: 1 },
    switch: { model: 'HPE OfficeConnect 1920S 24G JL381A', os: 'HPE', version: 'PD.02.22', objId: '1.3.6.1.4.1.11.2.3.7.11.181.11', descr: 'HPE OfficeConnect Switch 1920S 24G 2SFP JL381A, PD.02.22, Linux 4.4.120', mem: 512 * 2 ** 20, ports: (i) => String(i), count: 26, uplinkFrom: 25 },
    ap: { model: 'UniFi U6-Pro', os: 'Linux', version: '6.6.77', objId: '1.3.6.1.4.1.41112.1.6', descr: 'Linux U6-Pro 4.4.153 #1 SMP PREEMPT aarch64 (UniFi 6.6.77)', mem: 512 * 2 ** 20, ports: (i) => (i === 1 ? 'eth0' : `wifi${i - 2}`), count: 3, uplinkFrom: 1 },
  },
  librenms: {
    router: { model: 'RB4011iGS+', os: 'routeros', version: '7.15.3', objId: '', descr: '', mem: 1 * 2 ** 30, ports: (i) => (i <= 10 ? `ether${i}` : 'sfp-sfpplus1'), count: 11, uplinkFrom: 11 },
    switch: { model: 'Aruba 2930F-24G', os: 'arubaos', version: 'WC.16.11', objId: '', descr: '', mem: 1 * 2 ** 30, ports: (i) => String(i), count: 28, uplinkFrom: 25 },
    ap: { model: 'Aruba AP-515', os: 'arubaos-ap', version: '8.10.0.6', objId: '', descr: '', mem: 1 * 2 ** 30, ports: (i) => (i === 1 ? 'eth0' : `radio${i - 2}`), count: 3, uplinkFrom: 1 },
  },
}

const DAY = 86_400
// Laju relatif terhadap waktu (detik epoch): 0.1..1.0. sin(2π·t/DAY) puncak di t ≡ 6 jam UTC = 13.00 WIB, terendah 01.00 WIB
const shape = (t: number, phase: number) => 0.55 + 0.45 * Math.sin((2 * Math.PI * (t + phase)) / DAY)
// Integral shape: counter oktet yang selalu naik dan turunannya = baseBps/8 × shape
const integral = (t: number, phase: number) => 0.55 * t - (0.45 * DAY / (2 * Math.PI)) * Math.cos((2 * Math.PI * (t + phase)) / DAY) + 0.45 * DAY / (2 * Math.PI)
export const mockOctets = (p: MockPort, dir: 'in' | 'out', nowMs: number) => Math.floor((p.baseBps / 8) * (dir === 'in' ? 1 : p.outRatio) * integral(nowMs / 1000, p.phase))
export const mockBps = (p: MockPort, dir: 'in' | 'out', nowMs: number) => (p.operUp ? p.baseBps * (dir === 'in' ? 1 : p.outRatio) * shape(nowMs / 1000, p.phase) : 0)

export function reachableAt(id: string, nowMs: number) {
  return hash(`${id}:${Math.floor(nowMs / 600_000)}`) % 50 !== 0
}

// Bangun semua perangkat virtual sekaligus: nama port neighbor harus sama di kedua ujung kabel
export function buildMockDevices(world: MockWorld, nowMs: number): Map<string, MockDevice> {
  const byId = new Map(world.targets.map((t) => [t.id, t]))
  const nbOf = new Map<string, string[]>()
  for (const l of world.links) {
    if (!byId.has(l.a) || !byId.has(l.b) || l.a === l.b) continue
    nbOf.set(l.a, [...new Set([...(nbOf.get(l.a) ?? []), l.b])])
    nbOf.set(l.b, [...new Set([...(nbOf.get(l.b) ?? []), l.a])])
  }
  for (const [k, v] of nbOf) nbOf.set(k, v.sort())
  const prof = (t: Target) => PROFILE[world.vendorOf(t)][kindOf(t)]
  // Port untuk neighbor ke-k: mulai dari port uplink, lalu port akses berikutnya
  const portIdx = (t: Target, k: number) => {
    const p = prof(t)
    const order = [...Array.from({ length: p.count - p.uplinkFrom + 1 }, (_, i) => p.uplinkFrom + i), ...Array.from({ length: p.uplinkFrom - 1 }, (_, i) => i + 1)]
    return order[k % order.length]
  }
  const out = new Map<string, MockDevice>()
  for (const t of world.targets) {
    const vendor = world.vendorOf(t), kind = kindOf(t), p = prof(t)
    const r = rng(`mock:${t.id}`)
    const nbs = nbOf.get(t.id) ?? []
    const linked = new Map(nbs.map((id, k) => [portIdx(t, k), id]))
    const ports: MockPort[] = Array.from({ length: p.count }, (_, i) => {
      const ifIndex = i + 1, nbId = linked.get(ifIndex)
      const isRadio = /wifi|Dot11|radio|wlan/i.test(p.ports(ifIndex))
      const uplink = ifIndex >= p.uplinkFrom && kind !== 'ap'
      const operUp = !!nbId || isRadio || (kind === 'switch' && !uplink && r() < 0.6) || (kind === 'router' && r() < 0.3)
      const adminUp = operUp || r() < 0.7
      const speed = /sfp|TenGig|1\/1\//.test(p.ports(ifIndex)) ? 10e9 : isRadio ? 1.2e9 : 1e9
      const base = !operUp ? 0 : nbId ? (kind === 'ap' || byId.get(nbId)?.type === 'ap' ? 40e6 : 300e6) : isRadio ? 60e6 : 8e6
      let neighbor: MockNeighbor | null = null
      if (nbId) {
        const rt = byId.get(nbId)!
        const back = (nbOf.get(nbId) ?? []).indexOf(t.id)
        neighbor = { name: rt.name, port: prof(rt).ports(portIdx(rt, back)), ip: rt.ip, platform: prof(rt).model, vendor: world.vendorOf(rt) }
      }
      return { ifIndex, name: p.ports(ifIndex), alias: nbId ? `ke ${byId.get(nbId)?.name}` : null, speedBps: speed, adminUp, operUp, baseBps: base * (0.7 + 0.6 * r()), outRatio: kind === 'ap' || isRadio ? 0.25 : 0.4 + 0.5 * r(), phase: Math.floor(r() * 3600), neighbor }
    })
    // Reboot terakhir: tetap per perangkat, diperbarui tiap ±40 hari supaya uptime naik terus tapi tidak tak hingga
    const cycle = 40 * DAY * 1000, offset = Math.floor(r() * cycle)
    const boot = Math.floor((nowMs - offset) / cycle) * cycle + offset
    const cpuBase = kind === 'router' ? 18 : kind === 'switch' ? 9 : 6
    const s = shape(nowMs / 1000, 0)
    const jitter = ((hash(`${t.id}:${Math.floor(nowMs / 60_000)}`) % 1000) / 1000 - 0.5) * 6
    out.set(t.id, {
      target: t, vendor, reachable: reachableAt(t.id, nowMs), sysName: t.name, model: p.model, os: p.os, version: p.version,
      serial: `${vendor.slice(0, 2).toUpperCase()}${(hash(`sn:${t.id}`) % 1e9).toString(36).toUpperCase().padStart(7, '0')}`,
      descr: p.descr, sysObjectID: p.objId, uptimeSec: Math.max(60, Math.floor((nowMs - boot) / 1000)),
      cpuPct: Math.round(Math.max(1, Math.min(97, cpuBase * (0.6 + 1.6 * s) + jitter + r() * 8))),
      memTotal: p.mem, memUsed: Math.floor(p.mem * (0.32 + 0.3 * r() + 0.05 * s)),
      rttMs: Math.round((1 + r() * 6 + (kind === 'ap' ? 3 : 0)) * 10) / 10, ports,
    })
  }
  return out
}

const timeout = () => Object.assign(new Error('Request timed out'), { name: 'RequestTimedOutError' })

// ---- Encoder: perangkat virtual → jawaban mentah vendor
export function toSnmpTable(d: MockDevice, nowMs: number): OidTable {
  const t: OidTable = {
    [OID.sysDescr]: d.descr, [OID.sysObjectID]: d.sysObjectID, [OID.sysUpTime]: d.uptimeSec * 100, [OID.sysName]: d.sysName,
  }
  const lldp = d.vendor !== 'cisco' || d.target.type !== 'ap' // AP Cisco: CDP saja
  for (const p of d.ports) {
    const i = p.ifIndex
    Object.assign(t, {
      [`${OID.ifDescr}.${i}`]: p.name, [`${OID.ifName}.${i}`]: p.name, [`${OID.ifAlias}.${i}`]: p.alias ?? '',
      [`${OID.ifAdminStatus}.${i}`]: p.adminUp ? 1 : 2, [`${OID.ifOperStatus}.${i}`]: p.operUp ? 1 : p.adminUp ? 2 : 2,
      [`${OID.ifSpeed}.${i}`]: Math.min(p.speedBps, 4_294_967_295), [`${OID.ifHighSpeed}.${i}`]: p.speedBps / 1e6,
      [`${OID.ifHCInOctets}.${i}`]: mockOctets(p, 'in', nowMs), [`${OID.ifHCOutOctets}.${i}`]: mockOctets(p, 'out', nowMs),
      [`${OID.ifInErrors}.${i}`]: p.operUp ? hash(`e:${d.target.id}:${i}`) % 40 : 0, [`${OID.ifOutErrors}.${i}`]: 0,
    })
    if (p.neighbor && lldp) {
      const k = `0.${i}.1`
      Object.assign(t, {
        [`${OID.lldpLocPortId}.${i}`]: p.name, [`${OID.lldpLocPortDesc}.${i}`]: p.name,
        [`${OID.lldpRemChassisId}.${k}`]: `0x0c${(hash(p.neighbor.name) >>> 0).toString(16).padStart(8, '0')}00`,
        [`${OID.lldpRemSysName}.${k}`]: p.neighbor.name, [`${OID.lldpRemPortId}.${k}`]: p.neighbor.port, [`${OID.lldpRemPortDesc}.${k}`]: p.neighbor.port,
        [`${OID.lldpRemSysDesc}.${k}`]: p.neighbor.platform,
      })
      if (p.neighbor.ip) t[`${OID.lldpRemManAddrIfSubtype}.${k}.1.4.${p.neighbor.ip}`] = 2
    }
  }
  Object.assign(t, { [`${OID.entPhysicalModelName}.1`]: d.model, [`${OID.entPhysicalSerialNum}.1`]: d.serial })
  if (d.vendor === 'cisco') {
    Object.assign(t, {
      [`${CISCO_OID.cpmCPUTotal1minRev}.1`]: d.cpuPct, [`${CISCO_OID.cpmCPUTotal5minRev}.1`]: Math.max(1, d.cpuPct - 2),
      [`${CISCO_OID.ciscoMemoryPoolName}.1`]: 'Processor', [`${CISCO_OID.ciscoMemoryPoolUsed}.1`]: d.memUsed, [`${CISCO_OID.ciscoMemoryPoolFree}.1`]: d.memTotal - d.memUsed,
      [`${CISCO_OID.ciscoMemoryPoolName}.2`]: 'I/O', [`${CISCO_OID.ciscoMemoryPoolUsed}.2`]: 24_000_000, [`${CISCO_OID.ciscoMemoryPoolFree}.2`]: 40_000_000,
    })
    for (const p of d.ports) if (p.neighbor && (p.neighbor.vendor === 'cisco' || p.neighbor.vendor === 'mikrotik')) {
      const ip = p.neighbor.ip.split('.').map((x) => Number(x).toString(16).padStart(2, '0')).join('')
      Object.assign(t, {
        [`${CISCO_OID.cdpCacheAddress}.${p.ifIndex}.1`]: /^[0-9a-f]{8}$/.test(ip) ? `0x${ip}` : null,
        [`${CISCO_OID.cdpCacheDeviceId}.${p.ifIndex}.1`]: p.neighbor.name, [`${CISCO_OID.cdpCacheDevicePort}.${p.ifIndex}.1`]: p.neighbor.port,
        [`${CISCO_OID.cdpCachePlatform}.${p.ifIndex}.1`]: p.neighbor.vendor === 'cisco' ? `cisco ${p.neighbor.platform}` : `MikroTik ${p.neighbor.platform}`,
      })
    }
  } else {
    // HOST-RESOURCES: 4 core, RAM di hrStorage indeks 1 (satuan 1024 byte)
    for (let c = 1; c <= 4; c++) t[`${OID.hrProcessorLoad}.${195 + c}`] = Math.max(0, Math.min(100, d.cpuPct + ((hash(`${d.target.id}:${c}`) % 9) - 4)))
    Object.assign(t, {
      [`${OID.hrStorageType}.1`]: OID.hrStorageRam, [`${OID.hrStorageDescr}.1`]: 'Physical memory', [`${OID.hrStorageAllocationUnits}.1`]: 1024,
      [`${OID.hrStorageSize}.1`]: Math.floor(d.memTotal / 1024), [`${OID.hrStorageUsed}.1`]: Math.floor(d.memUsed / 1024),
      [`${OID.hrStorageType}.31`]: '1.3.6.1.2.1.25.2.1.4', [`${OID.hrStorageDescr}.31`]: '/', [`${OID.hrStorageAllocationUnits}.31`]: 4096,
      [`${OID.hrStorageSize}.31`]: 2_000_000, [`${OID.hrStorageUsed}.31`]: 700_000,
    })
  }
  for (const k of Object.keys(t)) if (t[k] === null) delete t[k]
  return t
}

const fmtUptime = (s: number) => {
  const w = Math.floor(s / 604800), dd = Math.floor((s % 604800) / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60)
  return `${w ? `${w}w` : ''}${dd ? `${dd}d` : ''}${h ? `${h}h` : ''}${m ? `${m}m` : ''}${s % 60}s`
}
export function toMikrotikRest(d: MockDevice, nowMs: number): Record<string, unknown> {
  const yesNo = (b: boolean) => (b ? 'true' : 'false')
  return {
    'system/identity': { name: d.sysName },
    'system/resource': {
      uptime: fmtUptime(d.uptimeSec), version: `${d.version} (stable)`, 'build-time': '2024-12-05 12:49:25', 'free-memory': String(d.memTotal - d.memUsed), 'total-memory': String(d.memTotal),
      cpu: 'ARM64', 'cpu-count': '4', 'cpu-frequency': '1700', 'cpu-load': String(d.cpuPct), 'architecture-name': 'arm64', 'board-name': d.model, platform: 'MikroTik',
    },
    'system/routerboard': { routerboard: 'true', model: d.model, 'serial-number': d.serial, 'firmware-type': 'al2', 'current-firmware': d.version },
    interface: d.ports.map((p) => ({
      '.id': `*${p.ifIndex.toString(16).toUpperCase()}`, name: p.name, 'default-name': p.name, type: /wifi/.test(p.name) ? 'wifi' : 'ether',
      running: yesNo(p.operUp), disabled: yesNo(!p.adminUp), comment: p.alias ?? undefined, mtu: '1500',
      'rx-byte': String(mockOctets(p, 'in', nowMs)), 'tx-byte': String(mockOctets(p, 'out', nowMs)),
      'rx-error': String(p.operUp ? hash(`e:${d.target.id}:${p.ifIndex}`) % 40 : 0), 'tx-error': '0',
    })),
    'interface/ethernet': d.ports.filter((p) => !/wifi/.test(p.name)).map((p) => ({ name: p.name, speed: p.speedBps >= 10e9 ? '10Gbps' : '1Gbps' })),
    'ip/neighbor': d.ports.filter((p) => p.neighbor).map((p) => ({
      '.id': `*${p.ifIndex}`, interface: `${p.name},bridge`, address: p.neighbor!.ip, address4: p.neighbor!.ip, identity: p.neighbor!.name,
      platform: p.neighbor!.vendor === 'mikrotik' ? 'MikroTik' : p.neighbor!.vendor === 'cisco' ? 'Cisco' : '', board: p.neighbor!.platform,
      'interface-name': p.neighbor!.port, 'discovered-by': p.neighbor!.vendor === 'mikrotik' ? 'lldp,mndp' : p.neighbor!.vendor === 'cisco' ? 'cdp,lldp' : 'lldp',
    })),
  }
}

export function toLnmsBundle(devs: MockDevice[], nowMs: number): LnmsBundle {
  const devices: LnmsDevice[] = [], ports = new Map<number, LnmsPorts>()
  const portRows: LnmsBundle['ports'] = [], links: LnmsBundle['links'] = []
  devs.forEach((d, i) => {
    const device_id = i + 1
    devices.push({
      device_id, hostname: d.target.ip || d.target.name, sysName: d.sysName, ip: d.target.ip || null, up: d.reachable, disabled: false,
      status_reason: d.reachable ? '' : 'icmp', uptime: d.uptimeSec, last_polled: new Date(nowMs - 120_000).toISOString().slice(0, 19).replace('T', ' '),
      rtt: d.rttMs, os: d.os, hardware: d.model,
    })
    const sum: LnmsPorts = { total: 0, up: 0, down: 0, inBps: 0, outBps: 0, downNames: [] }
    for (const p of d.ports) {
      const port_id = device_id * 1000 + p.ifIndex
      const inBps = mockBps(p, 'in', nowMs), outBps = mockBps(p, 'out', nowMs)
      portRows.push({ port_id, device_id, ifName: p.name, ifAlias: p.alias, ifAdminStatus: p.adminUp ? 'up' : 'down', ifOperStatus: p.operUp ? 'up' : 'down', ifSpeed: p.speedBps, inBps, outBps, ifInErrors: 0, ifOutErrors: 0 })
      sum.total++; sum.inBps += inBps; sum.outBps += outBps
      if (p.operUp) sum.up++; else if (p.adminUp) { sum.down++; sum.downNames.push(p.name) }
      if (p.neighbor) links.push({ local_device_id: device_id, local_port_id: port_id, remote_hostname: p.neighbor.name, remote_port: p.neighbor.port, remote_platform: p.neighbor.platform, protocol: 'lldp' })
    }
    ports.set(device_id, sum)
  })
  return { raw: { devices, alerts: [], ports }, ports: portRows, links, warnings: [] }
}

// ---- Adapter mock: adapter asli + sumber data palsu. Poll pertama tiap perangkat didahului satu sampel 60 detik
// sebelumnya, supaya laju traffic langsung terisi (adapter asli butuh dua sampel).
function primed(inner: (targets: Target[], now: number) => ReturnType<VendorAdapter['poll']>, clock: { now: number }): VendorAdapter['poll'] {
  const seen = new Set<string>()
  return async (targets, now) => {
    const fresh = targets.filter((t) => !seen.has(t.id))
    if (fresh.length) { clock.now = now - 60_000; await inner(fresh, now - 60_000); fresh.forEach((t) => seen.add(t.id)) }
    clock.now = now
    return inner(targets, now)
  }
}

export function mockSnmpAdapter(vendor: 'generic' | 'cisco', world: MockWorld): VendorAdapter {
  const clock = { now: 0 }
  const open = async (t: Target) => {
    const d = buildMockDevices(world, clock.now).get(t.id)
    if (!d) throw new Error('perangkat tidak ada di peta')
    return new FixtureSnmpClient(toSnmpTable(d, clock.now), d.reachable ? undefined : timeout().message)
  }
  const a = (vendor === 'cisco' ? ciscoAdapter : genericSnmpAdapter)({ mode: 'mock', open })
  return { vendor, mode: 'mock', poll: primed((ts, n) => a.poll(ts, n), clock) }
}

export function mockMikrotikAdapter(world: MockWorld): VendorAdapter {
  const clock = { now: 0 }
  const fake: FetchLike = async (url) => {
    const m = /^mock:\/\/([^/]+)\/rest\/(.+)$/.exec(url)
    const d = m ? buildMockDevices(world, clock.now).get(decodeURIComponent(m[1])) : undefined
    if (!m || !d || !d.reachable) throw new TypeError('fetch failed (connect ETIMEDOUT)')
    const body = toMikrotikRest(d, clock.now)[m[2]]
    return { ok: body !== undefined, status: body === undefined ? 404 : 200, json: async () => body }
  }
  const a = mikrotikAdapter({ mode: 'mock', config: { scheme: 'https', user: 'mock', pass: 'mock', timeoutMs: 1000 }, fetch: fake, baseUrl: (t) => `mock://${encodeURIComponent(t.id)}` })
  return { vendor: 'mikrotik', mode: 'mock', poll: primed((ts, n) => a.poll(ts, n), clock) }
}

export function mockLibrenmsAdapter(world: MockWorld): VendorAdapter {
  let now = 0
  const a = librenmsAdapter({ mode: 'mock', load: async () => {
    const devs = buildMockDevices(world, now)
    return toLnmsBundle(world.targets.filter((t) => world.vendorOf(t) === 'librenms').map((t) => devs.get(t.id)!), now)
  } })
  return { vendor: 'librenms', mode: 'mock', poll: (ts, n) => { now = n; return a.poll(ts, n) } }
}
