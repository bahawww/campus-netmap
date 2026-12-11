// Lapisan adapter multi-vendor: satu bentuk data ternormalisasi untuk semua vendor.
// Tiap adapter (SNMP generik, MikroTik REST, Cisco, LibreNMS) menerjemahkan data mentah vendornya ke bentuk di bawah,
// jadi monitor, API, dan digital twin tidak perlu tahu perangkat itu buatan siapa. Lihat docs/multivendor.md.

export const VENDOR_IDS = ['generic', 'mikrotik', 'cisco', 'librenms'] as const
export type VendorId = (typeof VENDOR_IDS)[number]
export type AdapterMode = 'live' | 'mock'

// Perangkat dari peta (dokumen netmap) yang akan dipoll
export interface Target {
  id: string
  name: string
  ip: string
  type?: string // router | switch | ap | …
  model?: string
  vendor?: string // properti opsional di peta; kosong = ditebak (registry.ts)
  librenms?: string // hostname/device_id di LibreNMS (sama seperti server/librenms.ts)
}

// 1. Identitas perangkat
export interface DeviceIdentity {
  sysName: string | null
  manufacturer: string | null // dari sysObjectID (SNMP) atau dari vendor adapter
  model: string | null
  os: string | null // RouterOS, IOS-XE, Linux, …
  version: string | null
  serial: string | null
  description: string | null // sysDescr / board
  uptimeSec: number | null
  mgmtIp: string | null
}

// 2. Status interface (+ 3. traffic per interface)
export interface InterfaceStatus {
  index: string // ifIndex (SNMP), .id (MikroTik), port_id (LibreNMS)
  name: string
  description: string | null // ifAlias / comment
  adminUp: boolean
  operUp: boolean
  speedBps: number | null
  inBps: number | null // null = belum ada dua sampel (laju butuh selisih counter)
  outBps: number | null
  inErrors: number | null // counter kumulatif
  outErrors: number | null
}

// 3. Traffic total perangkat (jumlah interface yang lajunya sudah diketahui)
export interface TrafficTotals { inBps: number; outBps: number; measured: number }

// 4. CPU/memori
export interface ResourceUsage { cpuPct: number | null; memUsedBytes: number | null; memTotalBytes: number | null; memPct: number | null }

// 5. Neighbor hasil discovery protokol L2
export interface Neighbor {
  protocol: 'lldp' | 'cdp' | 'mndp' | 'librenms'
  localPort: string
  remoteName: string
  remotePort: string | null
  remoteIp: string | null
  remotePlatform: string | null
}

export interface DeviceSnapshot {
  targetId: string
  vendor: VendorId
  mode: AdapterMode
  at: number
  rttMs: number | null // waktu respons kueri manajemen (bukan ping ICMP)
  identity: DeviceIdentity
  interfaces: InterfaceStatus[]
  traffic: TrafficTotals
  resources: ResourceUsage
  neighbors: Neighbor[]
  warnings: string[] // bagian yang gagal diambil (mis. tabel LLDP kosong); snapshot tetap dipakai
}

// Hasil poll satu perangkat:
// ok        = perangkat menjawab, ada snapshot
// down      = perangkat tidak menjawab (timeout, koneksi ditolak, LibreNMS bilang down)
// error     = perangkat menjawab tapi data tidak bisa diambil (login/API salah); status tidak diketahui, bukan DOWN
// unmanaged = adapter tidak memantau perangkat ini (mis. tidak cocok di LibreNMS); monitor membuang statusnya
export type PollResult =
  | { kind: 'ok'; snapshot: DeviceSnapshot }
  | { kind: 'down'; error: string; rttMs?: number | null }
  | { kind: 'error'; error: string }
  | { kind: 'unmanaged'; reason: string }

export interface VendorAdapter {
  readonly vendor: VendorId
  readonly mode: AdapterMode
  // Batch supaya adapter seperti LibreNMS cukup satu panggilan API untuk semua perangkat
  poll(targets: Target[], now: number): Promise<Map<string, PollResult>>
}

export const emptyIdentity = (): DeviceIdentity => ({ sysName: null, manufacturer: null, model: null, os: null, version: null, serial: null, description: null, uptimeSec: null, mgmtIp: null })
export const emptyResources = (): ResourceUsage => ({ cpuPct: null, memUsedBytes: null, memTotalBytes: null, memPct: null })
