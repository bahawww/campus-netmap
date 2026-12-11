import { emptyIdentity, type AdapterMode, type DeviceSnapshot, type InterfaceStatus, type Neighbor, type PollResult, type Target, type VendorAdapter } from './types.ts'
import { errMsg, mapLimit, parseRosUptime, RateTracker, resources, totals } from './util.ts'

// Adapter MikroTik lewat REST API RouterOS v7 (layanan www-ssl atau www; GET /rest/<menu> = perintah "print").
// Semua nilai dari REST berupa string ("true", "1234"), jadi diubah di sini.
// - /rest/system/identity     → name
// - /rest/system/resource     → uptime, version, cpu-load, free-memory, total-memory, board-name, platform
// - /rest/system/routerboard  → model, serial-number (opsional: CHR/x86 tidak punya)
// - /rest/interface           → name, type, running, disabled, rx-byte, tx-byte, rx-error, tx-error, comment
// - /rest/interface/ethernet  → speed per port ethernet (opsional)
// - /rest/ip/neighbor         → hasil MNDP/LLDP/CDP: interface, identity, address, platform, interface-name, discovered-by
export interface MikrotikConfig { scheme: 'https' | 'http'; port?: number; user: string; pass: string; timeoutMs: number }
export type FetchLike = (url: string, init: { headers: Record<string, string>; signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>

type Row = Record<string, string | undefined>
// Router menjawab dengan status HTTP gagal (401 login salah, 404 REST tidak ada di RouterOS v6): perangkat hidup, data tidak ada
export class HttpError extends Error {}

export function mikrotikConfigFromEnv(env: Record<string, string | undefined>): MikrotikConfig {
  return {
    scheme: env.NETMAP_MIKROTIK_SCHEME === 'http' ? 'http' : 'https',
    port: Number(env.NETMAP_MIKROTIK_PORT) || undefined,
    user: env.NETMAP_MIKROTIK_USER ?? '',
    pass: env.NETMAP_MIKROTIK_PASS ?? '',
    timeoutMs: Number(env.NETMAP_MIKROTIK_TIMEOUT_MS) || 5000,
  }
}

const n = (v: string | undefined) => (v === undefined || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null)
const yes = (v: string | undefined) => v === 'true' || v === 'yes'

// "1Gbps", "100Mbps", "10G-baseSR", "2.5Gbps", "1G-baseT-full" → bit/s
export function parseRosSpeed(s: string | undefined): number | null {
  const m = /^(\d+(?:\.\d+)?)\s*([MG])/i.exec(s ?? '')
  return m ? Number(m[1]) * (m[2].toUpperCase() === 'G' ? 1e9 : 1e6) : null
}

export interface MikrotikDeps {
  mode: AdapterMode; config: MikrotikConfig; fetch?: FetchLike; tracker?: RateTracker; concurrency?: number
  baseUrl?: (t: Target) => string // bawaan: <scheme>://<ip>[:port]; mode mock memakai alamat per id perangkat
}

export function mikrotikAdapter(deps: MikrotikDeps): VendorAdapter {
  const tracker = deps.tracker ?? new RateTracker()
  const f: FetchLike = deps.fetch ?? ((url, init) => fetch(url, init))
  const cfg = deps.config
  const auth = 'Basic ' + Buffer.from(`${cfg.user}:${cfg.pass}`).toString('base64')

  async function get(t: Target, menu: string): Promise<unknown> {
    const host = t.ip.includes(':') ? `[${t.ip}]` : t.ip
    const base = deps.baseUrl ? deps.baseUrl(t) : `${cfg.scheme}://${host}${cfg.port ? `:${cfg.port}` : ''}`
    const r = await f(`${base}/rest/${menu}`, { headers: { authorization: auth, accept: 'application/json' }, signal: AbortSignal.timeout(cfg.timeoutMs) })
    if (!r.ok) throw new HttpError(`RouterOS /rest/${menu}: HTTP ${r.status}`)
    return r.json()
  }
  const list = (v: unknown): Row[] => (Array.isArray(v) ? (v as Row[]) : [])
  const obj = (v: unknown): Row => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Row) : {})

  async function read(t: Target, now: number): Promise<DeviceSnapshot> {
    const warnings: string[] = []
    const t0 = performance.now()
    const identity = obj(await get(t, 'system/identity')) // gagal di sini = perangkat tidak menjawab
    const rttMs = Math.round((performance.now() - t0) * 10) / 10
    const opt = async (menu: string) => { try { return await get(t, menu) } catch (e) { warnings.push(`/rest/${menu}: ${errMsg(e)}`); return null } }
    const [res, rb, ifs, eth, nb] = await Promise.all([opt('system/resource'), opt('system/routerboard'), opt('interface'), opt('interface/ethernet'), opt('ip/neighbor')])
    const r = obj(res), board = obj(rb)
    const speed = new Map(list(eth).map((e) => [e.name ?? '', parseRosSpeed(e.speed)]))

    const interfaces = list(ifs).map((x): InterfaceStatus => ({
      index: x['.id'] ?? x.name ?? '',
      name: x.name ?? x['default-name'] ?? '',
      description: x.comment || null,
      adminUp: !yes(x.disabled),
      operUp: yes(x.running),
      speedBps: speed.get(x.name ?? '') ?? null,
      inBps: tracker.rate(`${t.id}:in:${x['.id'] ?? x.name}`, n(x['rx-byte']), now),
      outBps: tracker.rate(`${t.id}:out:${x['.id'] ?? x.name}`, n(x['tx-byte']), now),
      inErrors: n(x['rx-error']),
      outErrors: n(x['tx-error']),
    }))
    const total = n(r['total-memory']), free = n(r['free-memory'])
    const neighbors = list(nb).map((x): Neighbor => {
      const by = (x['discovered-by'] ?? '').split(',')
      return {
        protocol: by.includes('lldp') ? 'lldp' : by.includes('cdp') ? 'cdp' : 'mndp',
        localPort: (x.interface ?? '').split(',')[0], // bisa "ether2,bridge"
        remoteName: x.identity || x['system-description'] || x['mac-address'] || '(tanpa nama)',
        remotePort: x['interface-name'] || null,
        remoteIp: x.address4 || x.address || null,
        remotePlatform: [x.platform, x.board, x.version].filter(Boolean).join(' ') || null,
      }
    })
    return {
      targetId: t.id, vendor: 'mikrotik', mode: deps.mode, at: now, rttMs,
      identity: {
        ...emptyIdentity(),
        sysName: identity.name ?? null, manufacturer: 'MikroTik',
        model: (yes(board.routerboard) ? board.model : null) ?? r['board-name'] ?? null,
        os: 'RouterOS', version: r.version?.replace(/\s*\(.*\)$/, '') ?? null,
        serial: board['serial-number'] ?? null,
        description: [r['board-name'], r['architecture-name'], r.version].filter(Boolean).join(' ') || null,
        uptimeSec: parseRosUptime(r.uptime), mgmtIp: t.ip || null,
      },
      interfaces, traffic: totals(interfaces),
      resources: resources(n(r['cpu-load']), total !== null && free !== null ? total - free : null, total),
      neighbors, warnings,
    }
  }

  return {
    vendor: 'mikrotik', mode: deps.mode,
    async poll(targets, now) {
      const rows = await mapLimit(targets, deps.concurrency ?? 8, async (t): Promise<[string, PollResult]> => {
        if (!t.ip) return [t.id, { kind: 'unmanaged', reason: 'tanpa IP' }]
        try { return [t.id, { kind: 'ok', snapshot: await read(t, now) }] } catch (e) { return [t.id, { kind: e instanceof HttpError ? 'error' : 'down', error: errMsg(e) }] }
      })
      return new Map(rows)
    },
  }
}
