import { column, toNum, toStr, type SnmpClient, type SnmpValue } from './snmp/client.ts'
import { emptyIdentity, type AdapterMode, type DeviceSnapshot, type InterfaceStatus, type Neighbor, type PollResult, type Target, type VendorAdapter, type VendorId } from './types.ts'
import { errMsg, mapLimit, RateTracker, resources, totals } from './util.ts'

// Adapter SNMP generik: hanya MIB standar, jadi jalan di hampir semua perangkat jaringan (switch, router, AP, server Linux).
// - SNMPv2-MIB  (RFC 3418): sysDescr, sysObjectID, sysUpTime, sysName
// - IF-MIB      (RFC 2863): ifTable + ifXTable (nama, status admin/oper, kecepatan, counter oktet 64-bit, error)
// - HOST-RESOURCES-MIB (RFC 2790): hrProcessorLoad (CPU), hrStorageTable tipe hrStorageRam (memori)
// - ENTITY-MIB  (RFC 6933): entPhysicalModelName, entPhysicalSerialNum (opsional, banyak perangkat tidak mengisi)
// - LLDP-MIB    (IEEE 802.1AB): lldpLocPortTable, lldpRemTable, lldpRemManAddrTable (neighbor)
export const OID = {
  sysDescr: '1.3.6.1.2.1.1.1.0',
  sysObjectID: '1.3.6.1.2.1.1.2.0',
  sysUpTime: '1.3.6.1.2.1.1.3.0', // TimeTicks, 1/100 detik
  sysName: '1.3.6.1.2.1.1.5.0',
  ifDescr: '1.3.6.1.2.1.2.2.1.2',
  ifSpeed: '1.3.6.1.2.1.2.2.1.5', // bit/s, mentok 4.294.967.295
  ifAdminStatus: '1.3.6.1.2.1.2.2.1.7', // 1 up, 2 down, 3 testing
  ifOperStatus: '1.3.6.1.2.1.2.2.1.8', // 1 up, 2 down, … 7 lowerLayerDown
  ifInOctets: '1.3.6.1.2.1.2.2.1.10', // Counter32, cadangan bila tidak ada HC
  ifInErrors: '1.3.6.1.2.1.2.2.1.14',
  ifOutOctets: '1.3.6.1.2.1.2.2.1.16',
  ifOutErrors: '1.3.6.1.2.1.2.2.1.20',
  ifName: '1.3.6.1.2.1.31.1.1.1.1',
  ifHCInOctets: '1.3.6.1.2.1.31.1.1.1.6',
  ifHCOutOctets: '1.3.6.1.2.1.31.1.1.1.10',
  ifHighSpeed: '1.3.6.1.2.1.31.1.1.1.15', // Mbit/s
  ifAlias: '1.3.6.1.2.1.31.1.1.1.18',
  hrStorageType: '1.3.6.1.2.1.25.2.3.1.2',
  hrStorageDescr: '1.3.6.1.2.1.25.2.3.1.3',
  hrStorageAllocationUnits: '1.3.6.1.2.1.25.2.3.1.4',
  hrStorageSize: '1.3.6.1.2.1.25.2.3.1.5',
  hrStorageUsed: '1.3.6.1.2.1.25.2.3.1.6',
  hrStorageRam: '1.3.6.1.2.1.25.2.1.2',
  hrProcessorLoad: '1.3.6.1.2.1.25.3.3.1.2',
  entPhysicalSerialNum: '1.3.6.1.2.1.47.1.1.1.1.11',
  entPhysicalModelName: '1.3.6.1.2.1.47.1.1.1.1.13',
  lldpLocPortId: '1.0.8802.1.1.2.1.3.7.1.3',
  lldpLocPortDesc: '1.0.8802.1.1.2.1.3.7.1.4',
  lldpRemChassisId: '1.0.8802.1.1.2.1.4.1.1.5',
  lldpRemPortId: '1.0.8802.1.1.2.1.4.1.1.7',
  lldpRemPortDesc: '1.0.8802.1.1.2.1.4.1.1.8',
  lldpRemSysName: '1.0.8802.1.1.2.1.4.1.1.9',
  lldpRemSysDesc: '1.0.8802.1.1.2.1.4.1.1.10',
  lldpRemManAddrIfSubtype: '1.0.8802.1.1.2.1.4.2.1.3',
} as const

// Nomor enterprise IANA di sysObjectID (1.3.6.1.4.1.<n>…) → pembuat perangkat
const ENTERPRISE: Record<string, string> = {
  '9': 'Cisco', '11': 'HPE', '25506': 'HPE (H3C)', '47196': 'HPE Aruba', '14823': 'Aruba', '14988': 'MikroTik', '2636': 'Juniper',
  '2011': 'Huawei', '41112': 'Ubiquiti', '4526': 'Netgear', '171': 'D-Link', '11863': 'TP-Link', '3955': 'Linksys',
  '8072': 'Net-SNMP (Linux)', '311': 'Microsoft', '12356': 'Fortinet', '25461': 'Palo Alto', '6486': 'Alcatel-Lucent', '1916': 'Extreme',
  '674': 'Dell', '30065': 'Arista', '29671': 'Cisco Meraki', '12325': 'pfSense/FreeBSD', '3375': 'F5', '1991': 'Brocade',
}
export function manufacturerOf(sysObjectID: string | null): string | null {
  const m = /^\.?1\.3\.6\.1\.4\.1\.(\d+)/.exec(sysObjectID ?? '')
  return m ? ENTERPRISE[m[1]] ?? `enterprise ${m[1]}` : null
}

export interface SnmpReadOptions { vendor: VendorId; mode: AdapterMode; target: Target; now: number; tracker: RateTracker }

// Baca satu perangkat lewat MIB standar. Bagian opsional (HOST-RESOURCES, LLDP) yang gagal jadi peringatan, bukan kegagalan poll.
// Hanya kegagalan sistem (sysUpTime/sysName tidak terbaca) yang berarti perangkat tidak menjawab.
export async function readStandard(c: SnmpClient, o: SnmpReadOptions): Promise<DeviceSnapshot> {
  const warnings: string[] = []
  const t0 = performance.now()
  const sys = await c.get([OID.sysDescr, OID.sysObjectID, OID.sysUpTime, OID.sysName])
  const rttMs = Math.round((performance.now() - t0) * 10) / 10
  if (!sys.size) throw new Error('SNMP: grup system kosong (community/user salah atau MIB dibatasi view)')
  const descr = toStr(sys.get(OID.sysDescr)), objId = toStr(sys.get(OID.sysObjectID))
  const ticks = toNum(sys.get(OID.sysUpTime))

  const interfaces = await readInterfaces(c, o, warnings)
  const res = await optional(warnings, 'HOST-RESOURCES-MIB', () => readHostResources(c))
  const neighbors = (await optional(warnings, 'LLDP-MIB', () => readLldp(c, interfaces))) ?? []
  const ent = await readEntity(c).catch(() => null) // tanpa peringatan: ENTITY-MIB memang sering kosong

  return {
    targetId: o.target.id, vendor: o.vendor, mode: o.mode, at: o.now, rttMs,
    identity: { ...emptyIdentity(), sysName: toStr(sys.get(OID.sysName)), manufacturer: manufacturerOf(objId), model: ent?.model ?? null, serial: ent?.serial ?? null, description: descr, uptimeSec: ticks === null ? null : Math.floor(ticks / 100), mgmtIp: o.target.ip || null },
    interfaces, traffic: totals(interfaces), resources: res ?? resources(null, null, null), neighbors, warnings,
  }
}

export async function optional<T>(warnings: string[], what: string, fn: () => Promise<T | null>): Promise<T | null> {
  try {
    const r = await fn()
    if (r === null) warnings.push(`${what}: tidak tersedia di perangkat`)
    return r
  } catch (e) { warnings.push(`${what}: ${errMsg(e)}`); return null }
}

async function readInterfaces(c: SnmpClient, o: SnmpReadOptions, warnings: string[]): Promise<InterfaceStatus[]> {
  const [descr, name, alias, admin, oper, speed, hiSpeed, hcIn, hcOut, in32, out32, inErr, outErr] = await Promise.all(
    [OID.ifDescr, OID.ifName, OID.ifAlias, OID.ifAdminStatus, OID.ifOperStatus, OID.ifSpeed, OID.ifHighSpeed, OID.ifHCInOctets, OID.ifHCOutOctets, OID.ifInOctets, OID.ifOutOctets, OID.ifInErrors, OID.ifOutErrors]
      .map((col) => column(c, col)),
  )
  if (!descr.size && !name.size) { warnings.push('IF-MIB: ifTable kosong'); return [] }
  const useHc = hcIn.size > 0
  if (!useHc && in32.size) warnings.push('IF-MIB: tanpa ifXTable 64-bit, laju dari Counter32 (bisa wrap di link cepat)')
  const idx = [...new Set([...descr.keys(), ...name.keys()])].sort((a, b) => Number(a) - Number(b))
  return idx.map((i): InterfaceStatus => {
    const hs = toNum(hiSpeed.get(i))
    const inOct = toNum((useHc ? hcIn : in32).get(i)), outOct = toNum((useHc ? hcOut : out32).get(i))
    return {
      index: i,
      name: toStr(name.get(i)) || toStr(descr.get(i)) || `if${i}`,
      description: toStr(alias.get(i)) || null,
      adminUp: toNum(admin.get(i)) === 1,
      operUp: toNum(oper.get(i)) === 1,
      speedBps: hs ? hs * 1e6 : toNum(speed.get(i)) || null,
      inBps: o.tracker.rate(`${o.target.id}:in:${i}`, inOct, o.now),
      outBps: o.tracker.rate(`${o.target.id}:out:${i}`, outOct, o.now),
      inErrors: toNum(inErr.get(i)),
      outErrors: toNum(outErr.get(i)),
    }
  })
}

// Model dan serial: baris pertama yang terisi (biasanya chassis)
async function readEntity(c: SnmpClient): Promise<{ model: string | null; serial: string | null }> {
  const [model, serial] = await Promise.all([column(c, OID.entPhysicalModelName), column(c, OID.entPhysicalSerialNum)])
  const first = (m: Map<string, SnmpValue>) => [...m.values()].map((v) => toStr(v)?.trim()).find((s) => s) ?? null
  return { model: first(model), serial: first(serial) }
}

// CPU = rata-rata hrProcessorLoad semua core; memori = baris hrStorage bertipe RAM (atau berlabel "Physical memory")
async function readHostResources(c: SnmpClient) {
  const [load, type, descr, unit, size, used] = await Promise.all([OID.hrProcessorLoad, OID.hrStorageType, OID.hrStorageDescr, OID.hrStorageAllocationUnits, OID.hrStorageSize, OID.hrStorageUsed].map((col) => column(c, col)))
  if (!load.size && !type.size) return null
  const loads = [...load.values()].map(toNum).filter((n): n is number => n !== null)
  const ram = [...type.keys()].find((i) => toStr(type.get(i))?.replace(/^\./, '') === OID.hrStorageRam)
    ?? [...descr.keys()].find((i) => /physical memory|^ram$|main memory/i.test(toStr(descr.get(i)) ?? ''))
  const u = ram ? toNum(unit.get(ram)) ?? 1 : 1
  const total = ram ? toNum(size.get(ram)) : null, usedN = ram ? toNum(used.get(ram)) : null
  return resources(loads.length ? loads.reduce((a, b) => a + b, 0) / loads.length : null, usedN === null ? null : usedN * u, total === null ? null : total * u)
}

// Indeks lldpRemTable = timeMark.localPortNum.remIndex. lldpLocPortNum sering = ifIndex, tapi tidak dijamin:
// nama port lokal diambil dari lldpLocPortDesc / lldpLocPortId dulu, baru ifName dengan nomor yang sama.
async function readLldp(c: SnmpClient, ifs: InterfaceStatus[]): Promise<Neighbor[] | null> {
  const [sysName, portId, portDesc, chassis, sysDesc, locId, locDesc, manAddr] = await Promise.all(
    [OID.lldpRemSysName, OID.lldpRemPortId, OID.lldpRemPortDesc, OID.lldpRemChassisId, OID.lldpRemSysDesc, OID.lldpLocPortId, OID.lldpLocPortDesc, OID.lldpRemManAddrIfSubtype].map((col) => column(c, col)),
  )
  const keys = [...new Set([...sysName.keys(), ...portId.keys(), ...chassis.keys()])]
  if (!keys.length) return locId.size || locDesc.size ? [] : null // LLDP aktif tanpa neighbor vs MIB tidak ada
  // lldpRemManAddrTable: timeMark.localPort.remIndex.addrSubtype.addrLen.addr…; subtype 1 = IPv4
  const ipOf = new Map<string, string>()
  for (const k of manAddr.keys()) {
    const p = k.split('.')
    if (p.length >= 9 && p[3] === '1' && p[4] === '4') ipOf.set(p.slice(0, 3).join('.'), p.slice(5, 9).join('.'))
  }
  const ifName = new Map(ifs.map((i) => [i.index, i.name]))
  const str = (m: Map<string, SnmpValue>, k: string) => toStr(m.get(k))?.trim() || null
  return keys.map((k) => {
    const local = k.split('.')[1] ?? ''
    return {
      protocol: 'lldp' as const,
      localPort: str(locDesc, local) ?? str(locId, local) ?? ifName.get(local) ?? `port ${local}`,
      remoteName: str(sysName, k) ?? str(chassis, k) ?? '(tanpa nama)',
      remotePort: str(portDesc, k) ?? str(portId, k),
      remoteIp: ipOf.get(k) ?? null,
      remotePlatform: str(sysDesc, k),
    }
  })
}

// ---- Adapter
export interface SnmpAdapterDeps {
  mode: AdapterMode
  open: (t: Target) => Promise<SnmpClient> // net-snmp untuk live, FixtureSnmpClient untuk mock/tes
  tracker?: RateTracker
  concurrency?: number
}

const SNMP_NET_DOWN = /\b(?:timed?\s*out|timeout|ehostunreach|enetunreach|econnrefused|econnreset|enetdown|ehostdown|etimedout|enotfound|eai_again|unreachable|grup system kosong)\b/i
const SNMP_CONFIG_ERR = /\b(?:NETMAP_SNMP_\w+|auth(?:entication|orization)?|priv(?:acy)?|credential|wrong digest|decryption|unknown user|usmstats\w*|bad community|invalid community|wrong community|community.*(?:salah|invalid|wrong|bad)|unauthorized|noaccess|notwritable|badvalue|generr|unsupported|not supported|invalid.*(?:protocol|parameter|arg|version|user|key|community)|notintimewindow|eacces|einval)\b|ERR_INVALID_/i

/** Klasifikasi kegagalan SNMP: hanya timeout/host unreachable (plus grup system kosong untuk kompatibilitas tes lama) yang berarti 'down'; error auth/config/protocol/parameter jadi 'error'. */
export function classifySnmpError(e: unknown): 'down' | 'error' {
  const code = typeof e === 'object' && e !== null && 'code' in e ? String((e as { code?: unknown }).code ?? '') : ''
  const name = e instanceof Error ? e.name : ''
  const msg = errMsg(e)
  if (/grup system kosong/i.test(msg)) return 'down'
  const text = `${name} ${code} ${msg}`
  if (SNMP_CONFIG_ERR.test(text)) return 'error'
  if (SNMP_NET_DOWN.test(text)) return 'down'
  return 'error'
}

// Dipakai bersama oleh adapter generik dan Cisco: `read` menentukan MIB apa saja yang dibaca
export function snmpAdapter(vendor: VendorId, deps: SnmpAdapterDeps, read: (c: SnmpClient, o: SnmpReadOptions) => Promise<DeviceSnapshot>): VendorAdapter {
  const tracker = deps.tracker ?? new RateTracker()
  return {
    vendor, mode: deps.mode,
    async poll(targets, now) {
      const rows = await mapLimit(targets, deps.concurrency ?? 8, async (t): Promise<[string, PollResult]> => {
        if (!t.ip) return [t.id, { kind: 'unmanaged', reason: 'tanpa IP' }]
        let c: SnmpClient | null = null
        try {
          c = await deps.open(t)
          return [t.id, { kind: 'ok', snapshot: await read(c, { vendor, mode: deps.mode, target: t, now, tracker }) }]
        } catch (e) {
          return [t.id, { kind: classifySnmpError(e), error: errMsg(e) }]
        } finally { c?.close() }
      })
      return new Map(rows)
    },
  }
}

export const genericSnmpAdapter = (deps: SnmpAdapterDeps) => snmpAdapter('generic', deps, readStandard)
