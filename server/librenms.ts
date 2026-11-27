// Adapter LibreNMS (API v0). Server netmap mengambil data dari LibreNMS; token tidak pernah dikirim ke browser.
// Respons LibreNMS untuk perangkat bisa memuat community/kata sandi SNMP (token admin), jadi yang diteruskan ke klien
// hanya field di LnmsDevice di bawah. Bentuk respons dicek terhadap source LibreNMS (app/Http/Resources/Device.php,
// includes/html/api_functions.inc.php: list_devices, list_alerts, get_all_ports).

export interface LnmsConfig { url: string; token: string; publicUrl: string; timeoutMs?: number }
export interface LnmsDevice {
  device_id: number; hostname: string; sysName: string | null; ip: string | null; up: boolean; disabled: boolean
  status_reason: string; uptime: number | null; last_polled: string | null; rtt: number | null; os: string | null; hardware: string | null
}
export interface LnmsAlert { id: number; device_id: number; hostname: string; name: string; severity: string; state: number; timestamp: string }
export interface LnmsPorts { total: number; up: number; down: number; inBps: number; outBps: number; downNames: string[] }
export interface LnmsRaw { devices: LnmsDevice[]; alerts: LnmsAlert[]; ports: Map<number, LnmsPorts> }

type Json = Record<string, unknown>
const num = (v: unknown) => (v === null || v === undefined || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null)
const str = (v: unknown) => (v === null || v === undefined ? null : String(v))

async function get(cfg: LnmsConfig, path: string): Promise<Json> {
  const r = await fetch(cfg.url.replace(/\/$/, '') + path, {
    // v0 menerima Bearer (dokumentasi terbaru) dan X-Auth-Token (versi lama)
    headers: { authorization: `Bearer ${cfg.token}`, 'x-auth-token': cfg.token, accept: 'application/json' },
    signal: AbortSignal.timeout(cfg.timeoutMs ?? 15_000),
  })
  if (!r.ok) throw new Error(`LibreNMS ${path.split('?')[0]}: HTTP ${r.status}`)
  const j = (await r.json()) as Json
  if (j.status !== 'ok') throw new Error(`LibreNMS ${path.split('?')[0]}: ${String(j.message ?? j.status)}`)
  return j
}

export async function fetchLnms(cfg: LnmsConfig): Promise<LnmsRaw> {
  const [d, a, p] = await Promise.all([
    get(cfg, '/api/v0/devices'),
    get(cfg, '/api/v0/alerts?state=1').then((x) => x, () => ({ alerts: [] })), // alert & port opsional: perangkat tetap jalan bila gagal
    get(cfg, '/api/v0/ports?columns=port_id,device_id,ifName,ifAdminStatus,ifOperStatus,ifInOctets_rate,ifOutOctets_rate').then((x) => x, () => ({ ports: [] })),
  ])
  if (!Array.isArray(d.devices)) throw new Error('LibreNMS /api/v0/devices: respons tanpa daftar perangkat') // jangan jadi daftar kosong: apply(exclusive) akan membuang semua status
  const devices = (d.devices as Json[]).map((x): LnmsDevice => ({
    device_id: Number(x.device_id), hostname: String(x.hostname ?? ''), sysName: str(x.sysName), ip: str(x.overwrite_ip) || str(x.ip),
    up: Number(x.status) === 1, disabled: Number(x.disabled) === 1 || Number(x.ignore) === 1, status_reason: String(x.status_reason ?? ''),
    uptime: num(x.uptime), last_polled: str(x.last_polled), rtt: num(x.last_ping_timetaken), os: str(x.os), hardware: str(x.hardware),
  }))
  const alerts = ((a.alerts as Json[] | undefined) ?? []).map((x): LnmsAlert => ({
    id: Number(x.id), device_id: Number(x.device_id), hostname: String(x.hostname ?? ''), name: String(x.name ?? `rule ${x.rule_id}`),
    severity: String(x.severity ?? 'critical'), state: Number(x.state), timestamp: String(x.timestamp ?? ''),
  }))
  const ports = new Map<number, LnmsPorts>()
  for (const x of (p.ports as Json[] | undefined) ?? []) {
    const id = Number(x.device_id)
    const s = ports.get(id) ?? { total: 0, up: 0, down: 0, inBps: 0, outBps: 0, downNames: [] }
    s.total++
    if (x.ifOperStatus === 'up') s.up++
    else if (x.ifAdminStatus === 'up') { s.down++; if (s.downNames.length < 20) s.downNames.push(String(x.ifName ?? x.port_id)) } // admin up tapi oper down = port bermasalah
    s.inBps += (num(x.ifInOctets_rate) ?? 0) * 8
    s.outBps += (num(x.ifOutOctets_rate) ?? 0) * 8
    ports.set(id, s)
  }
  return { devices, alerts, ports }
}

// Cocokkan perangkat netmap ↔ LibreNMS: kolom `librenms` (hostname atau device_id) bila diisi, lalu IP, lalu nama (sysName/hostname).
export interface NetDev { id: string; name: string; ip: string; librenms?: string }
export function matchDevices(net: NetDev[], lnms: LnmsDevice[]): { byNet: Map<string, LnmsDevice>; unmatchedNet: string[]; unmatchedLnms: LnmsDevice[] } {
  const low = (s: string | null | undefined) => (s ?? '').trim().toLowerCase()
  const byNet = new Map<string, LnmsDevice>()
  const used = new Set<number>()
  const pass = (key: (n: NetDev) => string, find: (k: string) => LnmsDevice | undefined) => {
    for (const n of net) {
      if (byNet.has(n.id)) continue
      const k = key(n)
      if (!k) continue
      const hit = find(k)
      if (hit) { byNet.set(n.id, hit); used.add(hit.device_id) }
    }
  }
  const free = (f: (d: LnmsDevice) => boolean) => lnms.find((d) => !used.has(d.device_id) && f(d)) // tiap perangkat LibreNMS dipakai sekali
  pass((n) => low(n.librenms), (k) => free((d) => String(d.device_id) === k || low(d.hostname) === k))
  pass((n) => low(n.ip), (k) => free((d) => low(d.ip) === k || low(d.hostname) === k))
  pass((n) => low(n.name), (k) => free((d) => low(d.sysName) === k || low(d.hostname) === k))
  return { byNet, unmatchedNet: net.filter((n) => !byNet.has(n.id)).map((n) => n.id), unmatchedLnms: lnms.filter((d) => !used.has(d.device_id) && !d.disabled) }
}
