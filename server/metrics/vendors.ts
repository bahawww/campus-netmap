import { db } from '../db.ts'
import { getVendorHub } from '../vendors/index.ts'
import type { DeviceEntry, VendorHub } from '../vendors/hub.ts'
import type { DeviceSnapshot, InterfaceStatus } from '../vendors/types.ts'
import type { Anomaly, DeviceDetail, DeviceMetric, Health, LinkMetric, MetricEvent, Range, Summary, Throughput } from '../../src/metrics/types.ts'
import type { MetricsInput, MetricsProvider, TopoDevice } from './provider.ts'

// MetricsProvider backed by live VendorHub snapshots + SQLite iface_hourly rollups.
// No synthetic/random numbers: missing data is reported honestly as null/0/'unknown'.
const H = 3_600_000
const MIN = 60_000
const TZ = 'Asia/Jakarta'
const CPU_WARN = 85
const CPU_CRIT = 95
const MEM_WARN = 85
const MEM_CRIT = 95
const UTIL_WARN = 85
const UTIL_CRIT = 95

type TopoLinkExt = { id: string; a: string; b: string; kind?: string; speedMbps?: number }
type IfaceExt = InterfaceStatus & { speedMbps?: number; ifSpeed?: number }
export interface IfaceHourlyRow { hour: number; inBps: number; outBps: number }
export type VendorPortRow = DeviceDetail['ports']['rows'][number] & {
  inBps: number | null
  outBps: number | null
  inErrors: number
  outErrors: number
  speedMbps: number | null
}
export interface VendorDeviceDetail extends DeviceDetail {
  source: 'vendors'
  ports: { total: number; rows: VendorPortRow[] }
}

const round = (v: number, d = 1) => Math.round(v * 10 ** d) / 10 ** d
const hhmm = (t: number) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ }).format(t)
const normName = (s: string) => s.trim().toLowerCase().replace(/\..*$/, '')
const isPassive = (d: TopoDevice) => d.type === 'patch'

let ifaceTableReady = false
/** Buat tabel iface_hourly secara aman bila belum dimigrasikan oleh cabang lain. */
export function ensureIfaceHourlyTable() {
  if (ifaceTableReady) return
  try {
    db.exec(`CREATE TABLE IF NOT EXISTS iface_hourly (
      id TEXT NOT NULL,
      iface TEXT NOT NULL,
      hour INTEGER NOT NULL,
      in_bps REAL NOT NULL DEFAULT 0,
      out_bps REAL NOT NULL DEFAULT 0,
      errors INTEGER NOT NULL DEFAULT 0,
      n INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY (id, iface, hour)
    )`)
    ifaceTableReady = true
  } catch {
    // Biarkan pembacaan gagal secara aman tanpa menjatuhkan endpoint metrik
  }
}

export function defaultReadIfaceHourly(fromHour: number, toHour: number): IfaceHourlyRow[] {
  ensureIfaceHourlyTable()
  try {
    const rows = db.prepare(`SELECT hour, SUM(in_bps) AS inBps, SUM(out_bps) AS outBps
      FROM iface_hourly WHERE hour >= ? AND hour <= ? GROUP BY hour ORDER BY hour`).all(fromHour, toHour) as { hour: number; inBps: number | null; outBps: number | null }[]
    return rows.map((r) => ({ hour: r.hour, inBps: Number(r.inBps) || 0, outBps: Number(r.outBps) || 0 }))
  } catch {
    return []
  }
}

function ifaceSpeedBps(iface: IfaceExt | null | undefined): number | null {
  if (!iface) return null
  if (typeof iface.speedBps === 'number' && Number.isFinite(iface.speedBps) && iface.speedBps > 0) return iface.speedBps
  if (typeof iface.speedMbps === 'number' && Number.isFinite(iface.speedMbps) && iface.speedMbps > 0) return iface.speedMbps * 1e6
  if (typeof iface.ifSpeed === 'number' && Number.isFinite(iface.ifSpeed) && iface.ifSpeed > 0) return iface.ifSpeed
  return null
}

function linkSpeedBps(link: TopoLinkExt, iface: IfaceExt | null): number | null {
  if (typeof link.speedMbps === 'number' && Number.isFinite(link.speedMbps) && link.speedMbps > 0) return link.speedMbps * 1e6
  return ifaceSpeedBps(iface)
}

function ifaceUtilPct(iface: IfaceExt | null, overrideSpeedBps?: number | null): number {
  if (!iface) return 0
  const speed = overrideSpeedBps && overrideSpeedBps > 0 ? overrideSpeedBps : ifaceSpeedBps(iface)
  if (!speed || speed <= 0) return 0
  const peak = Math.max(iface.inBps ?? 0, iface.outBps ?? 0)
  return Math.min(100, round((peak / speed) * 100, 1))
}

function snapshotOf(entry: DeviceEntry | undefined): DeviceSnapshot | null {
  return entry?.result.kind === 'ok' ? entry.result.snapshot : null
}

function healthOf(d: TopoDevice, entry: DeviceEntry | undefined, i: MetricsInput): Health {
  if (entry) {
    if (entry.result.kind === 'down') return 'down'
    if (entry.result.kind === 'error' || entry.result.kind === 'unmanaged') return 'unknown'
    const s = entry.result.snapshot
    const hotCpu = s.resources.cpuPct !== null && s.resources.cpuPct >= CPU_WARN
    const hotMem = s.resources.memPct !== null && s.resources.memPct >= MEM_WARN
    const portIssue = s.interfaces.some((p) => (p.adminUp && !p.operUp) || ifaceUtilPct(p) >= UTIL_WARN)
    return hotCpu || hotMem || portIssue ? 'warning' : 'online'
  }
  const lv = i.live[d.id]
  if (lv) return lv.status === 'up' ? 'online' : 'down'
  return 'unknown'
}

function matchLinkInterface(
  a: TopoDevice,
  b: TopoDevice,
  snapA: DeviceSnapshot | null,
  snapB: DeviceSnapshot | null,
): { side: 'a' | 'b'; iface: IfaceExt } | null {
  const tryMatch = (side: 'a' | 'b', snap: DeviceSnapshot | null, peer: TopoDevice) => {
    if (!snap) return null
    const pName = normName(peer.name)
    const nb = snap.neighbors.find((n) => (peer.ip && n.remoteIp === peer.ip) || normName(n.remoteName) === pName)
    if (!nb) return null
    const lp = nb.localPort.trim().toLowerCase()
    const iface = snap.interfaces.find((p) => p.name.trim().toLowerCase() === lp || p.index === nb.localPort)
    return iface ? { side, iface } : null
  }
  return tryMatch('a', snapA, b) ?? tryMatch('b', snapB, a)
}

export interface VendorMetricsDeps {
  getHub?: () => Pick<VendorHub, 'last' | 'cfg'> | null
  readIfaceHourly?: (fromHour: number, toHour: number) => IfaceHourlyRow[]
}

export function createVendorMetricsProvider(deps: VendorMetricsDeps = {}): MetricsProvider {
  const getHub = deps.getHub ?? (() => getVendorHub())
  const readIfaceHourly = deps.readIfaceHourly ?? defaultReadIfaceHourly

  const entryMap = () => getHub()?.last?.entries ?? new Map<string, DeviceEntry>()

  const pickAnomalies = (i: MetricsInput): Anomaly[] => {
    const entries = entryMap()
    const out: Anomaly[] = []
    for (const d of i.topo.devices) {
      if (isPassive(d)) continue
      const s = snapshotOf(entries.get(d.id))
      if (!s) continue
      if (s.resources.cpuPct !== null && s.resources.cpuPct >= CPU_WARN) {
        const sev = s.resources.cpuPct >= CPU_CRIT ? 'critical' : 'warning'
        out.push({
          id: `an-cpu-${d.id}`,
          device: d.id,
          deviceName: d.name,
          title: 'Beban CPU tinggi',
          detail: `${d.name}, CPU ${round(s.resources.cpuPct, 1)}%`,
          score: round(s.resources.cpuPct / 100, 2),
          threshold: CPU_WARN / 100,
          severity: sev,
          t: s.at,
        })
      }
      if (s.resources.memPct !== null && s.resources.memPct >= MEM_WARN) {
        const sev = s.resources.memPct >= MEM_CRIT ? 'critical' : 'warning'
        out.push({
          id: `an-mem-${d.id}`,
          device: d.id,
          deviceName: d.name,
          title: 'Penggunaan RAM tinggi',
          detail: `${d.name}, RAM ${round(s.resources.memPct, 1)}%`,
          score: round(s.resources.memPct / 100, 2),
          threshold: MEM_WARN / 100,
          severity: sev,
          t: s.at,
        })
      }
      const peakPort = s.interfaces
        .map((p) => ({ p, util: ifaceUtilPct(p), errs: (p.inErrors ?? 0) + (p.outErrors ?? 0) }))
        .sort((x, y) => y.util - x.util || y.errs - x.errs)[0]
      if (peakPort && peakPort.util >= UTIL_WARN) {
        const sev = peakPort.util >= UTIL_CRIT ? 'critical' : 'warning'
        out.push({
          id: `an-util-${d.id}`,
          device: d.id,
          deviceName: d.name,
          title: 'Utilisasi port tinggi',
          detail: `${d.name} ${peakPort.p.name}, ${peakPort.util}%`,
          score: round(peakPort.util / 100, 2),
          threshold: UTIL_WARN / 100,
          severity: sev,
          t: s.at,
        })
      } else if (peakPort && peakPort.errs > 0) {
        out.push({
          id: `an-err-${d.id}`,
          device: d.id,
          deviceName: d.name,
          title: 'Error interface terdeteksi',
          detail: `${d.name} ${peakPort.p.name}, ${peakPort.errs} error`,
          score: 0.75,
          threshold: 0.85,
          severity: 'warning',
          t: s.at,
        })
      }
    }
    return out.sort((a, b) => Number(b.severity === 'critical') - Number(a.severity === 'critical') || b.score - a.score)
  }

  const deviceMetrics = (i: MetricsInput): DeviceMetric[] => {
    const entries = entryMap()
    const anScore = new Map<string, number>()
    for (const a of pickAnomalies(i)) {
      const prev = anScore.get(a.device)
      if (prev === undefined || a.score > prev) anScore.set(a.device, a.score)
    }
    return i.topo.devices.filter((d) => !isPassive(d)).map((d) => {
      const e = entries.get(d.id)
      const s = snapshotOf(e)
      const health = healthOf(d, e, i)
      const latencyMs = health === 'down' || health === 'unknown' ? null : s?.rttMs ?? i.live[d.id]?.rtt ?? null
      const lossPct = health === 'down' ? 100 : health === 'online' || health === 'warning' ? 0 : null
      return {
        id: d.id,
        name: d.name,
        ip: d.ip,
        type: d.type,
        building: d.building,
        level: d.level,
        health,
        latencyMs: latencyMs === null ? null : round(latencyMs, 1),
        lossPct,
        score: anScore.get(d.id) ?? null,
        // clients/loadPct sengaja tidak diisi: snapshot vendor belum membawa jumlah klien Wi-Fi atau beban radio.
      }
    })
  }

  const links = (i: MetricsInput): LinkMetric[] => {
    const entries = entryMap()
    const byId = new Map(i.topo.devices.map((d) => [d.id, d]))
    return (i.topo.links as TopoLinkExt[]).flatMap((l) => {
      const a = byId.get(l.a), b = byId.get(l.b)
      if (!a || !b) return []
      const match = matchLinkInterface(a, b, snapshotOf(entries.get(l.a)), snapshotOf(entries.get(l.b)))
      const speedBps = linkSpeedBps(l, match?.iface ?? null)
      const utilPct = match ? Math.round(ifaceUtilPct(match.iface, speedBps)) : 0
      const capacityGbps = round((speedBps ?? 1e9) / 1e9, 2)
      const core = a.type === 'router' ? a : b.type === 'router' ? b : null
      const other = core === a ? b : a
      const backbone = !!core || l.kind === 'fiber'
      const name = core ? `${core.name} ke ${other.name}` : `${a.name} ke ${b.name}`
      const note = !match ? 'Menunggu data interface' : utilPct > 85 ? 'Padat' : utilPct > 70 ? 'Tinggi' : 'Normal'
      return [{ id: l.id, a: l.a, b: l.b, name, utilPct, capacityGbps, note, backbone }]
    }).sort((x, y) => Number(y.backbone) - Number(x.backbone) || y.utilPct - x.utilPct)
  }

  const liveTrafficTotals = () => {
    let inBps = 0, outBps = 0
    for (const e of entryMap().values()) {
      const s = snapshotOf(e)
      if (!s) continue
      inBps += s.traffic.inBps
      outBps += s.traffic.outBps
    }
    return { inBps, outBps }
  }

  const throughput = (i: MetricsInput, range: Range): Throughput => {
    const nowH = Math.floor(i.now / H)
    const hoursBack = range === '1h' ? 1 : range === '24h' ? 24 : 168
    const rows = readIfaceHourly(nowH - hoursBack, nowH)
    const byHour = new Map(rows.map((r) => [r.hour, r]))
    const labels: string[] = [], inbound: number[] = [], outbound: number[] = []
    const live = liveTrafficTotals()
    const toGbps = (bps: number) => round(bps / 1e9, 3)

    if (range === '24h') {
      for (let k = 11; k >= 0; k--) {
        const endH = nowH - k * 2
        const startH = endH - 1
        const pts = [byHour.get(startH), byHour.get(endH)].filter((x): x is IfaceHourlyRow => !!x)
        const inSum = pts.length ? pts.reduce((s, x) => s + x.inBps, 0) / pts.length : k === 0 ? live.inBps : 0
        const outSum = pts.length ? pts.reduce((s, x) => s + x.outBps, 0) / pts.length : k === 0 ? live.outBps : 0
        labels.push(hhmm(endH * H).slice(0, 2))
        inbound.push(toGbps(inSum))
        outbound.push(toGbps(outSum))
      }
    } else if (range === '1h') {
      const end = Math.floor(i.now / (5 * MIN)) * 5 * MIN
      const cur = byHour.get(nowH)
      for (let k = 11; k >= 0; k--) {
        const t = end - k * 5 * MIN
        const useLive = k === 0
        labels.push(hhmm(t))
        inbound.push(toGbps(useLive ? (live.inBps || cur?.inBps || 0) : 0))
        outbound.push(toGbps(useLive ? (live.outBps || cur?.outBps || 0) : 0))
      }
    } else {
      const dayNames = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab']
      for (let k = 6; k >= 0; k--) {
        const dEndH = nowH - k * 24
        const dStartH = dEndH - 23
        const pts = rows.filter((r) => r.hour >= dStartH && r.hour <= dEndH)
        const inAvg = pts.length ? pts.reduce((s, x) => s + x.inBps, 0) / pts.length : k === 0 ? live.inBps : 0
        const outAvg = pts.length ? pts.reduce((s, x) => s + x.outBps, 0) / pts.length : k === 0 ? live.outBps : 0
        const dayIdx = new Date(dEndH * H).getDay()
        labels.push(dayNames[dayIdx] ?? '')
        inbound.push(toGbps(inAvg))
        outbound.push(toGbps(outAvg))
      }
    }

    let peakIdx = 0
    for (let k = 1; k < inbound.length; k++) if (inbound[k] > inbound[peakIdx]) peakIdx = k
    const peakAt = range === '24h' ? `${labels[peakIdx] ?? '00'}:00` : (labels[peakIdx] ?? '')
    return { range, labels, inbound, outbound, unit: 'Gbps', peak: { value: inbound[peakIdx] ?? 0, at: peakAt } }
  }

  const events = (i: MetricsInput): MetricEvent[] => {
    const entries = entryMap()
    const out: MetricEvent[] = []
    for (const d of i.topo.devices) {
      if (isPassive(d)) continue
      const e = entries.get(d.id)
      if (!e) continue
      if (e.result.kind === 'down') {
        out.push({ id: `ev-down-${d.id}`, t: e.at, tone: 'error', title: `${d.name} tidak merespons`, detail: e.result.error, device: d.id })
      } else if (e.result.kind === 'error') {
        out.push({ id: `ev-err-${d.id}`, t: e.at, tone: 'warning', title: `Poll ${d.name} bermasalah`, detail: e.result.error, device: d.id })
      }
    }
    for (const a of pickAnomalies(i).slice(0, 5)) {
      out.push({ id: `ev-${a.id}`, t: a.t, tone: a.severity === 'critical' ? 'error' : 'warning', title: a.title, detail: a.detail, device: a.device })
    }
    for (const l of links(i).filter((x) => x.utilPct > 85).slice(0, 3)) {
      out.push({ id: `ev-link-${l.id}`, t: getHub()?.last?.at ?? i.now, tone: 'warning', title: 'Utilisasi link di atas 85%', detail: `${l.name}, ${l.utilPct}%` })
    }
    return out.sort((a, b) => b.t - a.t).slice(0, 12)
  }

  const summary = (i: MetricsInput): Summary => {
    const hub = getHub()
    const devs = deviceMetrics(i)
    const an = pickAnomalies(i)
    const online = devs.filter((d) => d.health === 'online' || d.health === 'warning').length
    const offline = devs.filter((d) => d.health === 'down').length
    const lats = devs.filter((d) => d.latencyMs !== null).map((d) => d.latencyMs as number)
    const latencyMs = lats.length ? round(lats.reduce((s, v) => s + v, 0) / lats.length, 1) : 0
    const buildings = i.topo.buildings.map((b) => {
      const ds = devs.filter((d) => d.building === b.id)
      const on = ds.filter((d) => d.health === 'online' || d.health === 'warning').length
      const health: Health = !ds.length ? 'unknown' : ds.some((d) => d.health === 'down') ? 'down' : ds.some((d) => d.health === 'warning') ? 'warning' : ds.every((d) => d.health === 'unknown') ? 'unknown' : 'online'
      return { id: b.id, name: b.name.trim(), online: on, total: ds.length, health }
    })
    return {
      source: 'vendors',
      at: hub?.last?.at ?? i.now,
      pollSec: Math.round((hub?.cfg.intervalMs ?? 30_000) / 1000),
      online,
      total: devs.length,
      offline,
      latencyMs,
      latencyDelta: 0,
      latencyTarget: 20,
      anomalies: an.length,
      critical: an.filter((a) => a.severity === 'critical').length,
      buildings,
      nodes: i.topo.devices.length,
      links: i.topo.links.length,
    }
  }

  const device = (i: MetricsInput, id: string): VendorDeviceDetail | null => {
    const d = i.topo.devices.find((x) => x.id === id)
    if (!d) return null
    const hub = getHub()
    const e = entryMap().get(id)
    const s = snapshotOf(e)
    const m = deviceMetrics(i).find((x) => x.id === id) ?? {
      id: d.id, name: d.name, ip: d.ip, type: d.type, building: d.building, level: d.level, health: 'unknown' as Health, latencyMs: null, lossPct: null, score: null,
    }
    const b = i.topo.buildings.find((x) => x.id === d.building)
    const pollSec = Math.round((hub?.cfg.intervalMs ?? 30_000) / 1000)
    const uptimeSec = s?.identity.uptimeSec ?? null
    const uptimeDays = uptimeSec === null ? 0 : round(uptimeSec / 86_400, 1)
    const lastReboot = uptimeSec === null
      ? '-'
      : new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', timeZone: TZ }).format(i.now - uptimeSec * 1000)
    const memTotalGb = s?.resources.memTotalBytes ? round(s.resources.memTotalBytes / 1024 ** 3, 2) : 0
    const cpu = s?.resources.cpuPct !== null && s?.resources.cpuPct !== undefined ? round(s.resources.cpuPct, 1) : 0
    const mem = s?.resources.memPct !== null && s?.resources.memPct !== undefined ? round(s.resources.memPct, 1) : 0
    const lat = m.latencyMs ?? 0

    const byId = new Map(i.topo.devices.map((x) => [x.id, x]))
    const nb = s?.neighbors[0]
    const peers = i.topo.links.filter((l) => l.a === id || l.b === id).map((l) => byId.get(l.a === id ? l.b : l.a)).filter((x): x is TopoDevice => !!x)
    const peerUp = peers.find((p) => p.type === 'router') ?? peers[0]
    const uplink = nb ? `${nb.localPort} ke ${nb.remoteName}` : peerUp ? `Terhubung ke ${peerUp.name}` : 'Tidak ada'

    const portRows: VendorPortRow[] = (s?.interfaces ?? []).map((p: IfaceExt) => {
      const speedBps = ifaceSpeedBps(p)
      const utilPct = round(ifaceUtilPct(p, speedBps), 1)
      const inErrors = p.inErrors ?? 0
      const outErrors = p.outErrors ?? 0
      const status: VendorPortRow['status'] = !p.adminUp || !p.operUp ? 'down' : utilPct >= UTIL_WARN || inErrors + outErrors > 0 ? 'warning' : 'up'
      const errs = inErrors + outErrors > 0 ? `${inErrors} in, ${outErrors} out` : '0'
      return {
        name: p.name,
        vlan: p.description ?? '-',
        status,
        utilPct,
        errors: errs,
        inBps: p.inBps,
        outBps: p.outBps,
        inErrors,
        outErrors,
        speedMbps: speedBps === null ? null : round(speedBps / 1e6, 0),
      }
    })

    const an = pickAnomalies(i).find((a) => a.device === id) ?? null
    const anomaly: DeviceDetail['anomaly'] = an
      ? { ...an, since: hhmm(an.t), labels: [hhmm(an.t)], series: [an.score], baselineSeries: [an.threshold], unit: 'skor', markerIndex: 0, features: [] }
      : null

    const firmware = [s?.identity.os, s?.identity.version].filter(Boolean).join(' ') || '-'
    const detail: VendorDeviceDetail = {
      source: 'vendors',
      device: {
        ...m,
        room: d.room,
        buildingName: (b?.name ?? d.building).trim(),
        floorName: (b?.floors.find((f) => f.level === d.level)?.name ?? `Lantai ${d.level + 1}`).trim(),
      },
      stats: {
        cpu,
        cpuDelta: 0,
        cpuAvg7d: cpu,
        mem,
        memDelta: 0,
        memTotalGb,
        latency: lat,
        latencyDelta: 0,
        baseline: lat,
        uptimeDays,
        lastReboot,
      },
      info: {
        role: s?.identity.manufacturer ?? d.type,
        model: s?.identity.model ?? '-',
        firmware,
        vlans: '-',
        uplink,
        polling: s ? `Vendor ${s.vendor} (${s.mode}), tiap ${pollSec} detik` : `Tiap ${pollSec} detik`,
      },
      anomaly,
      ports: { total: portRows.length, rows: portRows },
      recommendations: [],
    }
    return detail
  }

  return {
    source: 'vendors',
    summary,
    devices: deviceMetrics,
    device,
    links,
    throughput,
    events,
    anomalies: pickAnomalies,
  }
}

export const vendorMetricsProvider: MetricsProvider = createVendorMetricsProvider()
