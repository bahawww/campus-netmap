import { fetchLnms, matchDevices, type LnmsConfig, type LnmsRaw } from '../librenms.ts'
import { emptyIdentity, type AdapterMode, type InterfaceStatus, type Neighbor, type PollResult, type VendorAdapter } from './types.ts'
import { errMsg, resources, totals } from './util.ts'

// Adapter LibreNMS: membungkus server/librenms.ts yang sudah ada (fetchLnms + matchDevices) tanpa mengubahnya.
// LibreNMS sudah mem-poll perangkat (SNMP, banyak vendor) dan menghitung laju port sendiri, jadi adapter ini satu
// panggilan API untuk semua perangkat. Tambahan opsional di luar fetchLnms:
// - /api/v0/ports dengan kolom per port (nama, kecepatan, error) → daftar interface lengkap
// - /api/v0/resources/links → neighbor yang ditemukan LibreNMS (LLDP/CDP/…)
// CPU/memori tidak diambil (perlu panggilan health per perangkat); nilainya null.
export interface LnmsPortRow { port_id: number; device_id: number; ifName: string | null; ifAlias: string | null; ifAdminStatus: string | null; ifOperStatus: string | null; ifSpeed: number | null; inBps: number | null; outBps: number | null; ifInErrors: number | null; ifOutErrors: number | null }
export interface LnmsLinkRow { local_device_id: number; local_port_id: number; remote_hostname: string; remote_port: string | null; remote_platform: string | null; protocol: string | null }
export interface LnmsBundle { raw: LnmsRaw; ports: LnmsPortRow[]; links: LnmsLinkRow[]; warnings: string[] }

type Json = Record<string, unknown>
const num = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null)
const str = (v: unknown) => (v === null || v === undefined || v === '' ? null : String(v))

export function parsePortRows(rows: Json[]): LnmsPortRow[] {
  return rows.map((x) => ({
    port_id: Number(x.port_id), device_id: Number(x.device_id), ifName: str(x.ifName), ifAlias: str(x.ifAlias),
    ifAdminStatus: str(x.ifAdminStatus), ifOperStatus: str(x.ifOperStatus), ifSpeed: num(x.ifSpeed),
    inBps: x.ifInOctets_rate === undefined || x.ifInOctets_rate === null ? null : (num(x.ifInOctets_rate) ?? 0) * 8,
    outBps: x.ifOutOctets_rate === undefined || x.ifOutOctets_rate === null ? null : (num(x.ifOutOctets_rate) ?? 0) * 8,
    ifInErrors: num(x.ifInErrors), ifOutErrors: num(x.ifOutErrors),
  }))
}
export function parseLinkRows(rows: Json[]): LnmsLinkRow[] {
  return rows.map((x) => ({
    local_device_id: Number(x.local_device_id), local_port_id: Number(x.local_port_id), remote_hostname: String(x.remote_hostname ?? ''),
    remote_port: str(x.remote_port), remote_platform: str(x.remote_platform), protocol: str(x.protocol),
  }))
}

// Pemuat live: fetchLnms (wajib) + dua panggilan opsional
export function liveLnmsLoader(cfg: LnmsConfig): () => Promise<LnmsBundle> {
  const extra = async (path: string, key: string): Promise<Json[]> => {
    const r = await fetch(cfg.url.replace(/\/$/, '') + path, { headers: { authorization: `Bearer ${cfg.token}`, 'x-auth-token': cfg.token, accept: 'application/json' }, signal: AbortSignal.timeout(cfg.timeoutMs ?? 15_000) })
    if (!r.ok) throw new Error(`HTTP ${r.status}`)
    const j = (await r.json()) as Json
    return Array.isArray(j[key]) ? (j[key] as Json[]) : []
  }
  return async () => {
    const warnings: string[] = []
    const opt = (p: Promise<Json[]>, what: string) => p.catch((e) => { warnings.push(`LibreNMS ${what}: ${errMsg(e)}`); return [] as Json[] })
    const [raw, ports, links] = await Promise.all([
      fetchLnms(cfg),
      opt(extra('/api/v0/ports?columns=port_id,device_id,ifName,ifAlias,ifAdminStatus,ifOperStatus,ifSpeed,ifInOctets_rate,ifOutOctets_rate,ifInErrors,ifOutErrors', 'ports'), 'ports'),
      opt(extra('/api/v0/resources/links', 'links'), 'links'),
    ])
    return { raw, ports: parsePortRows(ports), links: parseLinkRows(links), warnings }
  }
}

export function librenmsAdapter(deps: { mode: AdapterMode; load: () => Promise<LnmsBundle> }): VendorAdapter {
  return {
    vendor: 'librenms', mode: deps.mode,
    async poll(targets, now) {
      const out = new Map<string, PollResult>()
      let b: LnmsBundle
      try { b = await deps.load() } catch (e) {
        // LibreNMS sendiri tidak terjangkau: status perangkat tidak diketahui, bukan DOWN massal
        for (const t of targets) out.set(t.id, { kind: 'error', error: errMsg(e) })
        return out
      }
      const m = matchDevices(targets.map((t) => ({ id: t.id, name: t.name, ip: t.ip, librenms: t.librenms })), b.raw.devices)
      const portsOf = new Map<number, LnmsPortRow[]>()
      for (const p of b.ports) portsOf.set(p.device_id, [...(portsOf.get(p.device_id) ?? []), p])
      const portName = new Map(b.ports.map((p) => [p.port_id, p.ifName ?? `port ${p.port_id}`]))
      for (const t of targets) {
        const d = m.byNet.get(t.id)
        if (!d) { out.set(t.id, { kind: 'unmanaged', reason: 'tidak cocok dengan perangkat LibreNMS' }); continue }
        if (d.disabled) { out.set(t.id, { kind: 'unmanaged', reason: 'disabled/ignore di LibreNMS' }); continue }
        if (!d.up) { out.set(t.id, { kind: 'down', error: d.status_reason ? `LibreNMS: down (${d.status_reason})` : 'LibreNMS: down', rttMs: d.rtt }); continue }
        const rows = portsOf.get(d.device_id) ?? []
        const interfaces = rows.map((p): InterfaceStatus => ({
          index: String(p.port_id), name: p.ifName ?? `port ${p.port_id}`, description: p.ifAlias,
          adminUp: p.ifAdminStatus === 'up', operUp: p.ifOperStatus === 'up', speedBps: p.ifSpeed,
          inBps: p.inBps, outBps: p.outBps, inErrors: p.ifInErrors, outErrors: p.ifOutErrors,
        }))
        const sum = b.raw.ports.get(d.device_id)
        const traffic = interfaces.length ? totals(interfaces) : sum ? { inBps: sum.inBps, outBps: sum.outBps, measured: sum.total } : totals([])
        const neighbors = b.links.filter((l) => l.local_device_id === d.device_id).map((l): Neighbor => ({
          protocol: l.protocol === 'lldp' || l.protocol === 'cdp' ? l.protocol : 'librenms',
          localPort: portName.get(l.local_port_id) ?? `port ${l.local_port_id}`, remoteName: l.remote_hostname,
          remotePort: l.remote_port, remoteIp: null, remotePlatform: l.remote_platform,
        }))
        out.set(t.id, {
          kind: 'ok',
          snapshot: {
            targetId: t.id, vendor: 'librenms', mode: deps.mode, at: now, rttMs: d.rtt,
            identity: { ...emptyIdentity(), sysName: d.sysName ?? d.hostname, manufacturer: null, model: d.hardware, os: d.os, description: [d.os, d.hardware].filter(Boolean).join(' ') || null, uptimeSec: d.uptime, mgmtIp: d.ip },
            interfaces, traffic, resources: resources(null, null, null), neighbors,
            warnings: [...b.warnings, 'LibreNMS: CPU/memori tidak diambil'],
          },
        })
      }
      return out
    },
  }
}
