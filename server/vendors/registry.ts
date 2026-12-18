import { VENDOR_IDS, type AdapterMode, type Target, type VendorAdapter, type VendorId } from './types.ts'
import { genericSnmpAdapter } from './generic-snmp.ts'
import { ciscoAdapter } from './cisco.ts'
import { mikrotikAdapter, mikrotikConfigFromEnv } from './mikrotik.ts'
import { librenmsAdapter, liveLnmsLoader } from './librenms.ts'
import { openNetSnmp, snmpCredentialsFromEnv } from './snmp/net-snmp.ts'
import { MockWorld, mockLibrenmsAdapter, mockMikrotikAdapter, mockSnmpAdapter } from './mock.ts'

// Pilihan lewat env (semua opsional; tanpa NETMAP_VENDOR_MODE lapisan vendor mati dan perilaku server sama seperti sebelumnya):
//   NETMAP_VENDOR_MODE      off (bawaan) | mock | live
//   NETMAP_VENDOR_MOCK      saat live: vendor yang tetap mock, mis. "cisco,librenms" atau "all"
//   NETMAP_VENDOR_BY_TYPE   vendor per jenis perangkat, mis. "router=mikrotik,switch=cisco,ap=generic"
//                           (bawaan mode mock: router=mikrotik,switch=cisco,ap=generic, supaya demo menampilkan tiga vendor)
//   NETMAP_VENDOR_DEFAULT   vendor bila tidak ada petunjuk lain (bawaan generic)
//   NETMAP_VENDOR_INTERVAL  detik antar poll (bawaan 60, minimal 10)
// Urutan penentuan vendor satu perangkat: properti `vendor` di peta → tebakan dari `model` → NETMAP_VENDOR_BY_TYPE → NETMAP_VENDOR_DEFAULT.
export type Env = Record<string, string | undefined>

export interface VendorConfig {
  mode: 'off' | AdapterMode
  intervalMs: number
  modes: Record<VendorId, AdapterMode>
  byType: Record<string, VendorId>
  fallback: VendorId
  problems: string[] // konfigurasi yang kurang (dicatat ke log, juga muncul di /api/vendors)
}

const isVendor = (s: string | undefined): s is VendorId => !!s && (VENDOR_IDS as readonly string[]).includes(s)

export function parseByType(s: string | undefined): Record<string, VendorId> {
  const out: Record<string, VendorId> = {}
  for (const part of (s ?? '').split(',')) {
    const [k, v] = part.split('=').map((x) => x.trim().toLowerCase())
    if (k && isVendor(v)) out[k] = v
  }
  return out
}

export function vendorConfig(env: Env): VendorConfig {
  const raw = (env.NETMAP_VENDOR_MODE ?? 'off').toLowerCase()
  const mode = raw === 'mock' || raw === 'live' ? raw : 'off'
  const problems: string[] = []
  if (raw !== 'off' && mode === 'off') problems.push(`NETMAP_VENDOR_MODE=${raw} tidak dikenal (off | mock | live)`)
  const forced = new Set((env.NETMAP_VENDOR_MOCK ?? '').split(',').map((x) => x.trim().toLowerCase()).filter(Boolean))
  const modes = Object.fromEntries(VENDOR_IDS.map((v) => [v, mode === 'mock' || forced.has('all') || forced.has(v) ? 'mock' : 'live'])) as Record<VendorId, AdapterMode>
  const byType = env.NETMAP_VENDOR_BY_TYPE !== undefined ? parseByType(env.NETMAP_VENDOR_BY_TYPE) : mode === 'mock' ? { router: 'mikrotik', switch: 'cisco', ap: 'generic' } as Record<string, VendorId> : {}
  const fallback = isVendor(env.NETMAP_VENDOR_DEFAULT?.toLowerCase()) ? (env.NETMAP_VENDOR_DEFAULT!.toLowerCase() as VendorId) : 'generic'
  if (mode === 'live') {
    if (modes.mikrotik === 'live' && !env.NETMAP_MIKROTIK_USER) problems.push('NETMAP_MIKROTIK_USER kosong: adapter MikroTik live akan ditolak router (401)')
    if (modes.librenms === 'live' && !(env.NETMAP_LIBRENMS_URL && env.NETMAP_LIBRENMS_TOKEN)) problems.push('NETMAP_LIBRENMS_URL/TOKEN kosong: perangkat vendor librenms tidak bisa dipoll')
  }
  return { mode, intervalMs: Math.max(10, Number(env.NETMAP_VENDOR_INTERVAL) || 60) * 1000, modes, byType, fallback, problems }
}

// Tebakan dari teks model perangkat di peta (kolom "model")
export function vendorFromModel(model: string | undefined): VendorId | null {
  const m = (model ?? '').toLowerCase()
  if (!m) return null
  if (/mikrotik|routeros|\b(ccr|crs|css|rb)\d|\b(hap|cap|hex|chr)\b|\bltap/.test(m)) return 'mikrotik'
  if (/cisco|catalyst|\bws-c|\bc9\d{2,3}|\bisr\d|nexus|meraki|aironet|\bair-/.test(m)) return 'cisco'
  return null
}

export function resolveVendor(t: Target, cfg: VendorConfig): VendorId {
  const v = t.vendor?.toLowerCase()
  if (isVendor(v)) return v
  return vendorFromModel(t.model) ?? cfg.byType[(t.type ?? '').toLowerCase()] ?? cfg.fallback
}

// Satu adapter per vendor, sesuai mode masing-masing. world dipakai adapter mock (topologi peta untuk neighbor).
export function createAdapters(cfg: VendorConfig, env: Env, world: MockWorld): Record<VendorId, VendorAdapter> {
  const snmp = snmpCredentialsFromEnv(env)
  const open = (t: Target) => openNetSnmp(t.ip, snmp)
  const lnmsUrl = env.NETMAP_LIBRENMS_URL ?? '', lnmsToken = env.NETMAP_LIBRENMS_TOKEN ?? ''
  const live: Record<VendorId, () => VendorAdapter> = {
    generic: () => genericSnmpAdapter({ mode: 'live', open }),
    cisco: () => ciscoAdapter({ mode: 'live', open }),
    mikrotik: () => mikrotikAdapter({ mode: 'live', config: mikrotikConfigFromEnv(env) }),
    librenms: () => librenmsAdapter({
      mode: 'live',
      load: lnmsUrl && lnmsToken
        ? liveLnmsLoader({ url: lnmsUrl, token: lnmsToken, publicUrl: env.NETMAP_LIBRENMS_PUBLIC_URL || lnmsUrl })
        : async () => { throw new Error('LibreNMS belum dikonfigurasi (NETMAP_LIBRENMS_URL/TOKEN)') },
    }),
  }
  const mock: Record<VendorId, () => VendorAdapter> = {
    generic: () => mockSnmpAdapter('generic', world),
    cisco: () => mockSnmpAdapter('cisco', world),
    mikrotik: () => mockMikrotikAdapter(world),
    librenms: () => mockLibrenmsAdapter(world),
  }
  return Object.fromEntries(VENDOR_IDS.map((v) => [v, (cfg.modes[v] === 'mock' ? mock : live)[v]()])) as Record<VendorId, VendorAdapter>
}
