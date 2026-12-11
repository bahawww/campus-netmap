import { VENDOR_IDS, type AdapterMode, type DeviceSnapshot, type PollResult, type Target, type VendorAdapter, type VendorId } from './types.ts'
import { createAdapters, resolveVendor, vendorConfig, type Env, type VendorConfig } from './registry.ts'
import { MockWorld, type MockLink } from './mock.ts'
import { errMsg } from './util.ts'

// Poller lapisan vendor: tiap interval mengambil daftar perangkat dari peta, mengelompokkan per vendor,
// memanggil adapter masing-masing (paralel antar vendor), lalu menyimpan hasil terakhir dan memberi tahu pendengar
// (server/monitor.ts saat NETMAP_MONITOR_SOURCE=vendors). Tidak menulis ke database sendiri.
export interface DeviceEntry { id: string; name: string; vendor: VendorId; mode: AdapterMode; result: PollResult; at: number }
export interface Round { at: number; ms: number; entries: Map<string, DeviceEntry> }
export type Listener = (r: Round) => void

export interface HubSource { targets(): Target[]; links(): MockLink[] }

export class VendorHub {
  readonly cfg: VendorConfig
  private adapters: Record<VendorId, VendorAdapter> | null
  private world = new MockWorld()
  private listeners = new Set<Listener>()
  private timer: ReturnType<typeof setInterval> | null = null
  private busy = false
  last: Round | null = null
  lastError = ''

  private source: HubSource
  private log: (s: string) => void
  constructor(env: Env, source: HubSource, log: (s: string) => void = () => undefined) {
    this.source = source
    this.log = log
    this.cfg = vendorConfig(env)
    this.adapters = this.cfg.mode === 'off' ? null : createAdapters(this.cfg, env, this.world)
  }
  get enabled() { return this.adapters !== null }
  onRound(fn: Listener) { this.listeners.add(fn); return () => this.listeners.delete(fn) }

  async pollOnce(now = Date.now()): Promise<Round | null> {
    if (!this.adapters || this.busy) return null
    this.busy = true
    const t0 = performance.now()
    try {
      const targets = this.source.targets()
      const vendorOf = (t: Target) => resolveVendor(t, this.cfg)
      this.world.set(targets, this.source.links(), vendorOf)
      const groups = new Map<VendorId, Target[]>()
      for (const t of targets) groups.set(vendorOf(t), [...(groups.get(vendorOf(t)) ?? []), t])
      const entries = new Map<string, DeviceEntry>()
      await Promise.all([...groups].map(async ([v, ts]) => {
        const a = this.adapters![v]
        let res: Map<string, PollResult>
        try { res = await a.poll(ts, now) } catch (e) { res = new Map(ts.map((t) => [t.id, { kind: 'error', error: errMsg(e) } as PollResult])) }
        for (const t of ts) entries.set(t.id, { id: t.id, name: t.name, vendor: v, mode: a.mode, at: now, result: res.get(t.id) ?? { kind: 'error', error: 'adapter tidak mengembalikan hasil' } })
      }))
      const round: Round = { at: now, ms: Math.round(performance.now() - t0), entries }
      this.last = round
      if (this.lastError) this.log('netmap: poll vendor pulih')
      this.lastError = ''
      for (const fn of this.listeners) { try { fn(round) } catch (e) { this.log(`netmap: pendengar vendor gagal: ${errMsg(e)}`) } }
      return round
    } catch (e) {
      const msg = errMsg(e)
      if (msg !== this.lastError) this.log(`netmap: poll vendor gagal: ${msg}`)
      this.lastError = msg
      return null
    } finally { this.busy = false }
  }

  start() {
    if (!this.adapters || this.timer) return
    for (const p of this.cfg.problems) this.log(`netmap: vendor: ${p}`)
    const modes = VENDOR_IDS.map((v) => `${v}=${this.cfg.modes[v]}`).join(' ')
    this.log(`netmap: lapisan vendor aktif (${this.cfg.mode}; ${modes}; tiap ${this.cfg.intervalMs / 1000} dtk)`)
    this.timer = setInterval(() => void this.pollOnce(), this.cfg.intervalMs)
    this.timer.unref?.()
    setTimeout(() => void this.pollOnce(), 1000).unref?.()
  }
  stop() { if (this.timer) clearInterval(this.timer); this.timer = null }

  // Ringkasan untuk /api/vendors (tanpa detail interface supaya kecil)
  summary() {
    const r = this.last
    const devices = r ? [...r.entries.values()].map((e) => {
      const base = { id: e.id, name: e.name, vendor: e.vendor, mode: e.mode, state: e.result.kind }
      if (e.result.kind !== 'ok') return { ...base, error: 'error' in e.result ? e.result.error : e.result.reason }
      const s = e.result.snapshot
      return { ...base, rttMs: s.rttMs, identity: s.identity, traffic: s.traffic, resources: s.resources, interfaces: { total: s.interfaces.length, up: s.interfaces.filter((i) => i.operUp).length, down: s.interfaces.filter((i) => i.adminUp && !i.operUp).length }, neighbors: s.neighbors.length, warnings: s.warnings }
    }) : []
    const ips = new Map<string, string[]>()
    for (const t of this.source.targets()) if (t.ip) ips.set(t.ip, [...(ips.get(t.ip) ?? []), t.id])
    return {
      // IP yang dipakai lebih dari satu perangkat di peta: poll ke IP itu hanya menjawab untuk satu perangkat fisik
      duplicateIps: [...ips].filter(([, ids]) => ids.length > 1).map(([ip, ids]) => ({ ip, devices: ids })),
      enabled: this.enabled, mode: this.cfg.mode, modes: this.cfg.modes, interval: this.cfg.intervalMs, at: r?.at ?? null, ms: r?.ms ?? null,
      error: this.lastError || null, problems: this.cfg.problems,
      counts: Object.fromEntries(VENDOR_IDS.map((v) => [v, devices.filter((d) => d.vendor === v).length])),
      devices,
    }
  }
  snapshot(id: string): DeviceEntry | null { return this.last?.entries.get(id) ?? null }
}

// ---- Perbandingan topologi: kabel di peta vs neighbor hasil discovery (bahan validasi digital twin)
const norm = (s: string) => s.trim().toLowerCase().replace(/\..*$/, '')
export interface TopologyDiff {
  confirmed: { a: string; b: string }[] // kabel peta yang terlihat sebagai neighbor
  missingInNetwork: { a: string; b: string }[] // kabel peta yang tidak terlihat (kedua ujung terpoll, tapi tidak saling melihat)
  notOnMap: { device: string; localPort: string; remote: string; remoteDevice: string | null; protocol: string }[] // neighbor tanpa kabel di peta
}
export function compareTopology(entries: Map<string, DeviceEntry>, targets: Target[], links: MockLink[]): TopologyDiff {
  // IP/nama di peta bisa ganda (data belum rapi): pakai IP bila unik, irisan IP+nama bila IP ganda, lalu nama bila unik
  const byName = new Map<string, string[]>(), byIp = new Map<string, string[]>()
  for (const t of targets) {
    byName.set(norm(t.name), [...(byName.get(norm(t.name)) ?? []), t.id])
    if (t.ip) byIp.set(t.ip, [...(byIp.get(t.ip) ?? []), t.id])
  }
  const seen = new Map<string, DeviceSnapshot['neighbors'][number][]>()
  for (const e of entries.values()) if (e.result.kind === 'ok') seen.set(e.id, e.result.snapshot.neighbors)
  const idOf = (n: { remoteName: string; remoteIp: string | null }): string | null => {
    const ip = n.remoteIp ? byIp.get(n.remoteIp) ?? [] : [], nm = byName.get(norm(n.remoteName)) ?? []
    if (ip.length === 1) return ip[0]
    const both = ip.filter((x) => nm.includes(x))
    if (both.length === 1) return both[0]
    return nm.length === 1 ? nm[0] : null
  }
  const key = (a: string, b: string) => (a < b ? `${a}|${b}` : `${b}|${a}`)
  const discovered = new Set<string>()
  for (const [id, ns] of seen) for (const n of ns) { const r = idOf(n); if (r) discovered.add(key(id, r)) }
  const mapped = new Set(links.map((l) => key(l.a, l.b)))
  const diff: TopologyDiff = { confirmed: [], missingInNetwork: [], notOnMap: [] }
  for (const l of links) {
    if (discovered.has(key(l.a, l.b))) diff.confirmed.push({ a: l.a, b: l.b })
    else if (seen.has(l.a) && seen.has(l.b)) diff.missingInNetwork.push({ a: l.a, b: l.b })
  }
  for (const [id, ns] of seen) for (const n of ns) {
    const r = idOf(n)
    if (!r || !mapped.has(key(id, r))) diff.notOnMap.push({ device: id, localPort: n.localPort, remote: n.remoteName, remoteDevice: r, protocol: n.protocol })
  }
  return diff
}
