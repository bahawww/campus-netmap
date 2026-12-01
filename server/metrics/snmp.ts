import { createRequire } from 'node:module'
import type {
  AccessData,
  Anomaly,
  AnomalyHistory,
  DeviceDetail,
  DeviceMetric,
  Health,
  LinkMetric,
  MetricEvent,
  Range,
  Summary,
  Throughput,
} from '../../src/metrics/types.ts'
import type { MetricsInput, MetricsLifecycle, MetricsProvider, Topo, TopoDevice } from './provider.ts'

// OID standar RFC 1213 (MIB-II) & RFC 2863 (IF-MIB)
export const OID_SYS_DESCR = '1.3.6.1.2.1.1.1.0'
export const OID_SYS_UPTIME = '1.3.6.1.2.1.1.3.0'
export const OID_IF_TABLE = '1.3.6.1.2.1.2.2'
export const OID_IFX_TABLE = '1.3.6.1.2.1.31.1.1'
export const IF_TABLE_COLS = [2, 8, 14, 20] as const // ifDescr, ifOperStatus, ifInErrors, ifOutErrors
export const IFX_TABLE_COLS = [1, 6, 10, 15] as const // ifName, ifHCInOctets, ifHCOutOctets, ifHighSpeed

const COUNTER64_MOD = 1n << 64n
const TZ = 'Asia/Jakarta'
const MAX_SAMPLES = 1000
const MAX_EVENTS = 50
const CONCURRENCY = 8
const IP_OK = /^[0-9A-Za-z][0-9A-Za-z.:-]{0,100}$/

export interface SnmpV2Config {
  version: '2c'
  community: string
  port: number
  timeoutMs: number
  pollSec: number
}

export interface SnmpV3Config {
  version: '3'
  user: string
  authKey?: string
  privKey?: string
  authProto: string
  privProto: string
  port: number
  timeoutMs: number
  pollSec: number
}

export type SnmpConfig = SnmpV2Config | SnmpV3Config

export interface SnmpVarbind {
  oid: string
  value: unknown
  error?: string
}

export type SnmpTable = Record<string, Record<number, unknown>>

export interface SnmpSession {
  get(oids: string[]): Promise<SnmpVarbind[]>
  tableColumns(oid: string, columns: readonly number[]): Promise<SnmpTable>
  close(): void
}

export type SessionFactory = (host: string, cfg: SnmpConfig) => SnmpSession

export interface IfaceState {
  index: string
  name: string
  descr: string
  operUp: boolean | null
  speedMbps: number | null
  inOctets: bigint | null
  outOctets: bigint | null
  inErrors: number
  outErrors: number
  utilPct: number | null
  inBps: number | null
  outBps: number | null
}

export interface DevicePollState {
  up: boolean
  polledAt: number
  rttMs: number | null
  sysDescr: string | null
  sysUpTimeTicks: number | null
  ifaces: IfaceState[]
}

interface SamplePoint {
  t: number
  inGbps: number
  outGbps: number
  online: number
}

export interface SnmpMetricsProvider extends MetricsProvider {
  pollOnce(topo: Topo, now?: number): Promise<void>
  stop(): void
  getDeviceState(id: string): DevicePollState | undefined
}

const round = (v: number, d = 1) => Math.round(v * 10 ** d) / 10 ** d
const portKey = (s?: string) => (s ?? '').trim().toLowerCase().replace(/\s+/g, ' ')
const hhmm = (t: number) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ }).format(t)

export function readSnmpConfig(env: NodeJS.ProcessEnv = process.env): SnmpConfig | null {
  const pollSec = Math.max(5, Number(env.SNMP_POLL_SEC) || 30)
  const timeoutMs = Math.max(500, Number(env.SNMP_TIMEOUT_MS) || 3000)
  const port = Math.max(1, Number(env.SNMP_PORT) || 161)
  const user = env.SNMP_V3_USER?.trim()
  if (user) {
    return {
      version: '3',
      user,
      authKey: env.SNMP_V3_AUTH || undefined,
      privKey: env.SNMP_V3_PRIV || undefined,
      authProto: (env.SNMP_V3_AUTH_PROTO || 'sha').trim().toLowerCase(),
      privProto: (env.SNMP_V3_PRIV_PROTO || 'aes').trim().toLowerCase(),
      port,
      timeoutMs,
      pollSec,
    }
  }
  const community = env.SNMP_COMMUNITY?.trim()
  if (community) return { version: '2c', community, port, timeoutMs, pollSec }
  return null
}

export function toBigInt64(v: unknown): bigint | null {
  if (typeof v === 'bigint') return v >= 0n ? v : null
  if (typeof v === 'number') return Number.isFinite(v) && v >= 0 && Number.isInteger(v) ? BigInt(v) : null
  if (v instanceof Uint8Array) {
    if (v.length === 0) return null
    let n = 0n
    for (const b of v) n = (n << 8n) | BigInt(b)
    return n
  }
  return null
}

function toNum(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v
  if (typeof v === 'bigint') return Number(v)
  if (v instanceof Uint8Array && v.length > 0) {
    let n = 0n
    for (const b of v) n = (n << 8n) | BigInt(b)
    return Number(n)
  }
  return null
}

function toStr(v: unknown): string {
  if (typeof v === 'string') return v.trim()
  if (v instanceof Uint8Array) return Buffer.from(v).toString('utf8').replace(/\0+$/, '').trim()
  return ''
}

export function counterDelta64(prev: bigint, curr: bigint): bigint {
  return curr >= prev ? curr - prev : (COUNTER64_MOD - prev) + curr
}

export function calcUtilPct(
  prevIn: bigint | null,
  currIn: bigint | null,
  prevOut: bigint | null,
  currOut: bigint | null,
  ifHighSpeedMbps: number | null,
  dtSec: number,
): number | null {
  if (ifHighSpeedMbps === null || !Number.isFinite(ifHighSpeedMbps) || ifHighSpeedMbps <= 0) return null
  if (!Number.isFinite(dtSec) || dtSec <= 0) return null
  const inDelta = prevIn !== null && currIn !== null ? counterDelta64(prevIn, currIn) : null
  const outDelta = prevOut !== null && currOut !== null ? counterDelta64(prevOut, currOut) : null
  if (inDelta === null && outDelta === null) return null
  const maxDelta = inDelta !== null && outDelta !== null ? (inDelta > outDelta ? inDelta : outDelta) : (inDelta ?? outDelta!)
  const pct = ((Number(maxDelta) * 8) / (ifHighSpeedMbps * 1e6 * dtSec)) * 100
  if (!Number.isFinite(pct)) return null
  return Math.min(100, Math.max(0, round(pct, 1)))
}

// Adapter tipis untuk net-snmp, dimuat hanya saat sesi SNMP nyata dibuka
interface NetSnmpRawSession {
  get(oids: string[], cb: (err: Error | null, vbs?: { oid: string; value: unknown }[]) => void): void
  tableColumns(oid: string, columns: number[], cb: (err: Error | null, table?: SnmpTable) => void): void
  close(): void
}
interface NetSnmpLib {
  Version2c: number
  Version3: number
  SecurityLevel: { noAuthNoPriv: number; authNoPriv: number; authPriv: number }
  AuthProtocols: Record<string, number>
  PrivProtocols: Record<string, number>
  isVarbindError(vb: unknown): boolean
  varbindError(vb: unknown): string
  createSession(target: string, community: string, options: { port: number; timeout: number; retries: number; version: number }): NetSnmpRawSession
  createV3Session(
    target: string,
    user: { name: string; level: number; authProtocol?: number; authKey?: string; privProtocol?: number; privKey?: string },
    options: { port: number; timeout: number; retries: number; version: number },
  ): NetSnmpRawSession
}

let cachedNetSnmp: NetSnmpLib | null = null
function loadNetSnmp(): NetSnmpLib {
  if (!cachedNetSnmp) {
    const req = createRequire(import.meta.url)
    cachedNetSnmp = req('net-snmp') as NetSnmpLib
  }
  return cachedNetSnmp
}

export function openNetSnmpSession(host: string, cfg: SnmpConfig): SnmpSession {
  const snmp = loadNetSnmp()
  let raw: NetSnmpRawSession
  if (cfg.version === '3') {
    const level = cfg.authKey && cfg.privKey
      ? snmp.SecurityLevel.authPriv
      : cfg.authKey
        ? snmp.SecurityLevel.authNoPriv
        : snmp.SecurityLevel.noAuthNoPriv
    const user: { name: string; level: number; authProtocol?: number; authKey?: string; privProtocol?: number; privKey?: string } = {
      name: cfg.user,
      level,
    }
    if (cfg.authKey) {
      user.authProtocol = snmp.AuthProtocols[cfg.authProto] ?? snmp.AuthProtocols.sha
      user.authKey = cfg.authKey
    }
    if (cfg.authKey && cfg.privKey) {
      user.privProtocol = snmp.PrivProtocols[cfg.privProto] ?? snmp.PrivProtocols.aes
      user.privKey = cfg.privKey
    }
    raw = snmp.createV3Session(host, user, { port: cfg.port, timeout: cfg.timeoutMs, retries: 1, version: snmp.Version3 })
  } else {
    raw = snmp.createSession(host, cfg.community, { port: cfg.port, timeout: cfg.timeoutMs, retries: 1, version: snmp.Version2c })
  }

  return {
    get: (oids) => new Promise((resolve, reject) => {
      raw.get(oids, (err, vbs) => {
        if (err) return reject(err)
        resolve((vbs ?? []).map((vb) => (snmp.isVarbindError(vb) ? { oid: vb.oid, value: null, error: snmp.varbindError(vb) } : { oid: vb.oid, value: vb.value })))
      })
    }),
    tableColumns: (oid, columns) => new Promise((resolve, reject) => {
      raw.tableColumns(oid, [...columns], (err, table) => {
        if (err) return reject(err)
        resolve(table ?? {})
      })
    }),
    close: () => { try { raw.close() } catch { /* sudah tutup */ } },
  }
}

export function createSnmpProvider(opts?: { env?: NodeJS.ProcessEnv; openSession?: SessionFactory }): SnmpMetricsProvider {
  const env = opts?.env ?? process.env
  const openSession = opts?.openSession ?? openNetSnmpSession

  const states = new Map<string, DevicePollState>()
  const samples: SamplePoint[] = []
  const events: MetricEvent[] = []
  let lastPollAt = 0
  let polling = false
  let timer: ReturnType<typeof setInterval> | null = null
  let firstTimer: ReturnType<typeof setTimeout> | null = null

  const getCfg = () => readSnmpConfig(env)

  function recordEvent(ev: MetricEvent) {
    events.unshift(ev)
    if (events.length > MAX_EVENTS) events.length = MAX_EVENTS
  }

  async function pollDevice(d: TopoDevice, cfg: SnmpConfig, now: number): Promise<void> {
    const prev = states.get(d.id)
    const session = openSession(d.ip, cfg)
    const t0 = Date.now()
    try {
      const sysVbs = await session.get([OID_SYS_DESCR, OID_SYS_UPTIME])
      const rttMs = Math.max(0, round(Date.now() - t0, 1))
      const byOid = new Map(sysVbs.map((v) => [v.oid, v]))
      const descrVb = byOid.get(OID_SYS_DESCR)
      const upVb = byOid.get(OID_SYS_UPTIME)
      const sysDescr = descrVb && !descrVb.error ? toStr(descrVb.value) || null : null
      const sysUpTimeTicks = upVb && !upVb.error ? toNum(upVb.value) : null

      let ifxTable: SnmpTable = {}
      let ifTable: SnmpTable = {}
      try { ifxTable = await session.tableColumns(OID_IFX_TABLE, IFX_TABLE_COLS) } catch { /* perangkat mungkin tidak mendukung ifXTable */ }
      try { ifTable = await session.tableColumns(OID_IF_TABLE, IF_TABLE_COLS) } catch { /* abaikan bila tidak tersedia */ }

      const indices = new Set([...Object.keys(ifxTable), ...Object.keys(ifTable)])
      const prevIfaces = new Map((prev?.ifaces ?? []).map((x) => [x.index, x]))
      const dtSec = prev && prev.up ? (now - prev.polledAt) / 1000 : 0
      const rebooted = prev?.sysUpTimeTicks !== null && prev?.sysUpTimeTicks !== undefined && sysUpTimeTicks !== null && sysUpTimeTicks < prev.sysUpTimeTicks

      const ifaces: IfaceState[] = []
      for (const index of indices) {
        const x = ifxTable[index] ?? {}
        const f = ifTable[index] ?? {}
        const ifName = toStr(x[1])
        const ifDescr = toStr(f[2])
        const name = ifName || ifDescr || `if${index}`
        const operRaw = toNum(f[8])
        const operUp = operRaw === null ? null : operRaw === 1
        const speedRaw = toNum(x[15])
        const speedMbps = speedRaw !== null && speedRaw > 0 ? speedRaw : null
        const inOctets = toBigInt64(x[6])
        const outOctets = toBigInt64(x[10])
        const inErrors = Math.max(0, toNum(f[14]) ?? 0)
        const outErrors = Math.max(0, toNum(f[20]) ?? 0)

        const prevIf = rebooted ? undefined : prevIfaces.get(index)
        const utilPct = prevIf && dtSec > 0
          ? calcUtilPct(prevIf.inOctets, inOctets, prevIf.outOctets, outOctets, speedMbps, dtSec)
          : null
        const inBps = prevIf && dtSec > 0 && prevIf.inOctets !== null && inOctets !== null
          ? (Number(counterDelta64(prevIf.inOctets, inOctets)) * 8) / dtSec
          : null
        const outBps = prevIf && dtSec > 0 && prevIf.outOctets !== null && outOctets !== null
          ? (Number(counterDelta64(prevIf.outOctets, outOctets)) * 8) / dtSec
          : null

        ifaces.push({ index, name, descr: ifDescr, operUp, speedMbps, inOctets, outOctets, inErrors, outErrors, utilPct, inBps, outBps })
      }

      if (prev && !prev.up) {
        recordEvent({ id: `snmp-up-${d.id}-${now}`, t: now, tone: 'success', title: `${d.name} kembali online`, detail: 'SNMP merespons kembali', device: d.id })
      }
      states.set(d.id, { up: true, polledAt: now, rttMs, sysDescr, sysUpTimeTicks, ifaces })
    } catch {
      if (!prev || prev.up) {
        recordEvent({ id: `snmp-down-${d.id}-${now}`, t: now, tone: 'error', title: `${d.name} tidak merespons SNMP`, detail: 'Permintaan SNMP gagal atau timeout', device: d.id })
      }
      states.set(d.id, { up: false, polledAt: now, rttMs: null, sysDescr: prev?.sysDescr ?? null, sysUpTimeTicks: null, ifaces: [] })
    } finally {
      session.close()
    }
  }

  async function pollOnce(topo: Topo, now = Date.now()): Promise<void> {
    const cfg = getCfg()
    if (!cfg) return
    const queue = topo.devices.filter((d) => IP_OK.test(d.ip ?? ''))
    const workers = Array.from({ length: Math.min(CONCURRENCY, Math.max(1, queue.length)) }, async () => {
      for (let d = queue.shift(); d; d = queue.shift()) {
        await pollDevice(d, cfg, now)
      }
    })
    await Promise.all(workers)
    lastPollAt = now

    let inBpsSum = 0
    let outBpsSum = 0
    let hasTraffic = false
    let online = 0
    for (const d of topo.devices) {
      const s = states.get(d.id)
      if (!s) continue
      if (s.up) online++
      for (const iface of s.ifaces) {
        if (iface.inBps !== null) { inBpsSum += iface.inBps; hasTraffic = true }
        if (iface.outBps !== null) { outBpsSum += iface.outBps; hasTraffic = true }
      }
    }
    if (hasTraffic || online > 0) {
      samples.push({ t: now, inGbps: round(inBpsSum / 1e9, 3), outGbps: round(outBpsSum / 1e9, 3), online })
      if (samples.length > MAX_SAMPLES) samples.shift()
    }
  }

  function stop() {
    if (timer) { clearInterval(timer); timer = null }
    if (firstTimer) { clearTimeout(firstTimer); firstTimer = null }
  }

  function start(ctx: MetricsLifecycle): () => void {
    stop()
    const cfg = getCfg()
    if (!cfg) {
      ctx.logger.warn('netmap: METRICS_SOURCE=snmp aktif tetapi SNMP_COMMUNITY / SNMP_V3_USER belum disetel; polling SNMP dilewati')
      return stop
    }
    const tick = async () => {
      if (polling) return
      polling = true
      try { await pollOnce(ctx.getTopo()) } catch (e) { ctx.logger.warn(`netmap: polling SNMP gagal: ${e instanceof Error ? e.message : String(e)}`) } finally { polling = false }
    }
    timer = setInterval(() => { void tick() }, cfg.pollSec * 1000)
    timer.unref?.()
    firstTimer = setTimeout(() => { void tick() }, 500)
    firstTimer.unref?.()
    return stop
  }

  function findIface(deviceId: string, portLabel?: string): IfaceState | null {
    const key = portKey(portLabel)
    if (!key) return null
    const st = states.get(deviceId)
    if (!st || !st.up) return null
    return st.ifaces.find((x) => portKey(x.name) === key || portKey(x.descr) === key) ?? null
  }

  function devices(i: MetricsInput): DeviceMetric[] {
    return i.topo.devices.map((d) => {
      const st = states.get(d.id)
      if (st) {
        return {
          id: d.id, name: d.name, ip: d.ip, type: d.type, building: d.building, level: d.level,
          health: st.up ? 'online' : 'down',
          latencyMs: st.up ? st.rttMs : null,
          lossPct: st.up ? 0 : 100,
          score: null,
        }
      }
      const live = i.live[d.id]
      if (live) {
        return {
          id: d.id, name: d.name, ip: d.ip, type: d.type, building: d.building, level: d.level,
          health: live.status === 'up' ? 'online' : 'down',
          latencyMs: live.status === 'up' ? (live.rtt ?? null) : null,
          lossPct: live.status === 'up' ? 0 : 100,
          score: null,
        }
      }
      return { id: d.id, name: d.name, ip: d.ip, type: d.type, building: d.building, level: d.level, health: 'unknown', latencyMs: null, lossPct: null, score: null }
    })
  }

  function links(i: MetricsInput): LinkMetric[] {
    const byId = new Map(i.topo.devices.map((d) => [d.id, d]))
    return i.topo.links.flatMap((l) => {
      const a = byId.get(l.a), b = byId.get(l.b)
      if (!a || !b) return []
      const core = a.type === 'router' ? a : b.type === 'router' ? b : null
      const other = core === a ? b : a
      const backbone = !!core || l.kind === 'fiber'
      const name = core ? `${core.name} ke ${other.name}` : `${a.name} ke ${b.name}`

      const ifA = findIface(l.a, l.portA)
      const ifB = findIface(l.b, l.portB)
      const utils = [ifA?.utilPct, ifB?.utilPct].filter((v): v is number => v !== null && v !== undefined)
      const speeds = [ifA?.speedMbps, ifB?.speedMbps].filter((v): v is number => v !== null && v !== undefined && v > 0)
      const capacityGbps = speeds.length ? round(Math.min(...speeds) / 1000, 2) : 0

      if (!utils.length) {
        return [{ id: l.id, a: l.a, b: l.b, name, utilPct: 0, capacityGbps, backbone, note: 'Utilisasi tidak diketahui' }]
      }
      const utilPct = Math.max(...utils)
      return [{ id: l.id, a: l.a, b: l.b, name, utilPct, capacityGbps, backbone, note: utilPct > 85 ? 'Di atas ambang 85%' : 'Normal' }]
    }).sort((x, y) => Number(y.backbone) - Number(x.backbone) || y.utilPct - x.utilPct)
  }

  function throughput(i: MetricsInput, range: Range): Throughput {
    const spanMs = range === '1h' ? 3_600_000 : range === '24h' ? 86_400_000 : 7 * 86_400_000
    const cut = i.now - spanMs
    const pts = samples.filter((s) => s.t >= cut)
    if (!pts.length) return { range, labels: [], inbound: [], outbound: [], unit: 'Gbps', peak: { value: 0, at: '' } }
    const labels = pts.map((s) => hhmm(s.t))
    const inbound = pts.map((s) => s.inGbps)
    const outbound = pts.map((s) => s.outGbps)
    let peakIdx = 0
    for (let k = 1; k < inbound.length; k++) if (inbound[k] > inbound[peakIdx]) peakIdx = k
    return { range, labels, inbound, outbound, unit: 'Gbps', peak: { value: inbound[peakIdx], at: labels[peakIdx] } }
  }

  function summary(i: MetricsInput): Summary {
    const devs = devices(i)
    const tp = throughput(i, '24h')
    const online = devs.filter((d) => d.health === 'online' || d.health === 'warning').length
    const offline = devs.filter((d) => d.health === 'down').length
    const lat = devs.filter((d) => d.latencyMs !== null).map((d) => d.latencyMs as number)
    const latencyMs = lat.length ? round(lat.reduce((s, v) => s + v, 0) / lat.length) : 0
    const buildings = i.topo.buildings.map((b) => {
      const ds = devs.filter((d) => d.building === b.id)
      const on = ds.filter((d) => d.health === 'online' || d.health === 'warning').length
      const known = ds.some((d) => d.health !== 'unknown')
      const health: Health = !ds.length || !known ? 'unknown' : ds.some((d) => d.health === 'down') ? 'down' : ds.some((d) => d.health === 'warning') ? 'warning' : 'online'
      return { id: b.id, name: b.name.trim(), online: on, total: ds.length, health }
    })
    const pollSec = getCfg()?.pollSec ?? 30
    return {
      source: 'snmp',
      at: lastPollAt || i.now,
      pollSec,
      online,
      total: devs.length,
      offline,
      onlineSpark: samples.slice(-8).map((s) => s.online),
      latencyMs,
      latencyDelta: 0,
      latencySpark: [],
      latencyTarget: 20,
      peakGbps: tp.peak.value,
      peakDeltaPct: 0,
      peakAt: tp.peak.at,
      throughputSpark: tp.inbound.slice(-8),
      anomalies: 0,
      critical: 0,
      warnings: 0,
      anomalyDelta: 0,
      anomalySpark: [],
      buildings,
      nodes: i.topo.devices.length,
      links: i.topo.links.length,
    }
  }

  function device(i: MetricsInput, id: string): DeviceDetail | null {
    const d = i.topo.devices.find((x) => x.id === id)
    const m = devices(i).find((x) => x.id === id)
    if (!d || !m) return null
    const st = states.get(id)
    const b = i.topo.buildings.find((x) => x.id === d.building)
    const byId = new Map(i.topo.devices.map((x) => [x.id, x]))
    const peers = i.topo.links.filter((l) => l.a === id || l.b === id).map((l) => byId.get(l.a === id ? l.b : l.a)).filter((x): x is TopoDevice => !!x)
    const up = peers.find((p) => p.type === 'router') ?? peers[0]

    const uptimeDays = st?.up && st.sysUpTimeTicks !== null ? Math.floor(st.sysUpTimeTicks / 8_640_000) : 0
    const lastReboot = st?.up && st.sysUpTimeTicks !== null
      ? new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', timeZone: TZ }).format(st.polledAt - st.sysUpTimeTicks * 10)
      : '-'
    const pollSec = getCfg()?.pollSec ?? 30
    const rows: DeviceDetail['ports']['rows'] = (st?.ifaces ?? []).map((iface) => ({
      name: iface.name,
      vlan: '-',
      status: iface.operUp === true ? (iface.utilPct !== null && iface.utilPct > 85 ? 'warning' : 'up') : 'down',
      utilPct: iface.utilPct ?? 0,
      errors: iface.inErrors + iface.outErrors > 0 ? String(iface.inErrors + iface.outErrors) : '0',
    }))

    return {
      device: {
        ...m,
        room: d.room,
        buildingName: (b?.name ?? d.building).trim(),
        floorName: (b?.floors.find((f) => f.level === d.level)?.name ?? `Lantai ${d.level + 1}`).trim(),
      },
      stats: {
        cpu: 0, cpuDelta: 0, cpuAvg7d: 0,
        mem: 0, memDelta: 0, memTotalGb: 0,
        latency: m.latencyMs ?? 0, latencyDelta: 0, baseline: 0,
        uptimeDays, lastReboot,
      },
      info: {
        role: d.type,
        model: st?.sysDescr ?? '-',
        firmware: '-',
        vlans: '-',
        uplink: up ? up.name : '-',
        polling: `SNMP, tiap ${pollSec} dtk`,
      },
      anomaly: null,
      ports: { total: rows.length, rows },
      recommendations: [],
    }
  }

  const emptyAnomalies = (): Anomaly[] => []
  const emptyAnomalyHistory = (): AnomalyHistory => ({ days: [], items: [], mttrMin: 0, falsePositivePct: 0 })
  const emptyAccess = (): AccessData => ({ users: [], roles: [], activity: [] })

  return {
    source: 'snmp',
    start,
    stop,
    pollOnce,
    getDeviceState: (id: string) => states.get(id),
    summary,
    devices,
    device,
    links,
    throughput,
    events: () => [...events],
    anomalies: emptyAnomalies,
    anomalyHistory: emptyAnomalyHistory,
    access: emptyAccess,
  }
}

export const snmpProvider: SnmpMetricsProvider = createSnmpProvider()
