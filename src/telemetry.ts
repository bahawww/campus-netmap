import { useEffect, useMemo, useState } from 'react'
import { create } from 'zustand'
import { effStatus, librenms, useLive, useReplay, type LiveState, type LnmsDevice, type LnmsPorts } from './live'
import { STATUS_LABEL } from './labels'
import type { MapPalette } from './mapPalette'
import { useMetrics } from './metrics/client'
import type { DeviceMetric, LinkMetric } from './metrics/types'
import type { DeviceProps, DeviceType, Link } from './types'

// Overlay telemetri live & mode warna-per-properti (satu sumber kebenaran untuk peta 2D dan Digital Twin 3D).
// Semua fungsi pemetaan nilai → rasio / warna / lebar murni, monoton, terbatas, dan mengembalikan nilai netral bila data hilang.

export type ColorMode = 'status' | 'util' | 'latency' | 'kind'

export interface ColorModeOption {
  readonly value: ColorMode
  readonly label: string
  readonly title: string
}

export const COLOR_MODES: readonly ColorModeOption[] = [
  { value: 'status', label: 'Status', title: 'Warna berdasarkan status perangkat & kabel (termasuk degradasi)' },
  { value: 'util', label: 'Utilisasi', title: 'Gradien hijau, kuning, merah dan lebar kabel menurut utilisasi' },
  { value: 'latency', label: 'Latensi', title: 'Gradien hijau, kuning, merah menurut latensi & packet loss' },
  { value: 'kind', label: 'Jenis', title: 'Warna berdasarkan jenis kabel (Backbone/Fiber/UTP/Nirkabel) & perangkat' },
]

export type DeviceTelemetryStatus = 'up' | 'warn' | 'down' | 'none'
export type FloorHealthLabel = 'empty' | 'unknown' | 'up' | 'warn' | 'down'

// Ambang degradasi (warn) dan batas normalisasi skala gradien
export const WARN_LATENCY_MS = 20
export const WARN_LOSS_PCT = 0.25
export const LATENCY_MAX_MS = 50
export const LOSS_MAX_PCT = 5
export const CABLE_WIDTH_MIN = 1.0
export const CABLE_WIDTH_MAX = 2.4

export interface TelemetrySnapshot {
  readonly devices: ReadonlyMap<string, DeviceMetric>
  readonly links: ReadonlyMap<string, LinkMetric>
  readonly deviceUtil: ReadonlyMap<string, number>
  readonly lnmsPorts?: ReadonlyMap<string, LnmsPorts>
  readonly liveRtt?: Readonly<Record<string, LiveState>>
  /** Klien Wi-Fi dan beban radio per AP (hanya perangkat yang metriknya membawa salah satu field). */
  readonly clients?: ReadonlyMap<string, DeviceClients>
}

export interface DeviceClients { clients: number | null; loadPct: number | null }

export const EMPTY_TELEMETRY: TelemetrySnapshot = {
  devices: new Map(),
  links: new Map(),
  deviceUtil: new Map(),
}

// Store global kecil untuk mode warna aktif (dipakai bersama oleh kontrol 3D, panel 2D, dan MapView)
export const useColorMode = create<{ mode: ColorMode; setMode: (mode: ColorMode) => void }>((set) => ({
  mode: 'status',
  setMode: (mode) => set({ mode }),
}))

export function clamp01(v: number): number {
  if (!Number.isFinite(v)) return 0
  return v <= 0 ? 0 : v >= 1 ? 1 : v
}

/** Normalisasi utilisasi (%) ke [0, 1]; null bila data hilang atau tidak berhingga. */
export function utilRatio(utilPct: number | null | undefined): number | null {
  if (utilPct == null || !Number.isFinite(utilPct)) return null
  return clamp01(utilPct / 100)
}

/** Normalisasi gabungan latensi (ms) & packet loss (%) ke [0, 1]; null bila keduanya hilang/tak berhingga. */
export function latencyLossRatio(
  latencyMs: number | null | undefined,
  lossPct: number | null | undefined,
): number | null {
  const hasLat = latencyMs != null && Number.isFinite(latencyMs)
  const hasLoss = lossPct != null && Number.isFinite(lossPct)
  if (!hasLat && !hasLoss) return null
  const rLat = hasLat ? clamp01(latencyMs / LATENCY_MAX_MS) : 0
  const rLoss = hasLoss ? clamp01(lossPct / LOSS_MAX_PCT) : 0
  return Math.max(rLat, rLoss)
}

/** Skala lebar kabel [1.0, 2.4] menurut utilisasi (%); 1.0 (netral) bila data hilang. */
export function utilWidthScale(utilPct: number | null | undefined): number {
  const r = utilRatio(utilPct)
  if (r === null) return CABLE_WIDTH_MIN
  return CABLE_WIDTH_MIN + r * (CABLE_WIDTH_MAX - CABLE_WIDTH_MIN)
}

function parseHex(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return [128, 128, 128]
  const n = parseInt(m[1], 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

function toHex(r: number, g: number, b: number): string {
  const f = (x: number) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, '0')
  return `#${f(r)}${f(g)}${f(b)}`.toUpperCase()
}

export function lerpHex(a: string, b: string, t: number): string {
  const u = clamp01(t)
  const [ar, ag, ab] = parseHex(a)
  const [br, bg, bb] = parseHex(b)
  return toHex(ar + (br - ar) * u, ag + (bg - ag) * u, ab + (bb - ab) * u)
}

/**
 * Gradien hijau → kuning → merah berbasis token palet `pal.rssi` (terang & gelap).
 * Nilai hilang / non-finite → `pal.sig.unknown` (netral).
 */
export function gradientColor(ratio: number | null | undefined, pal: MapPalette): string {
  if (ratio == null || !Number.isFinite(ratio)) return pal.sig.unknown
  const t = clamp01(ratio)
  if (t <= 0.5) return lerpHex(pal.rssi[0], pal.rssi[1], t * 2)
  return lerpHex(pal.rssi[1], pal.rssi[3], (t - 0.5) * 2)
}

function portsUtilPct(p: LnmsPorts | undefined): number | null {
  if (!p) return null
  const bps = Math.max(p.inBps, p.outBps)
  if (!Number.isFinite(bps) || bps <= 0) return null
  // Perkiraan beban terhadap kapasitas agregat port aktif (1 Gbps per port up sebagai referensi)
  const cap = Math.max(1, p.up || p.total || 1) * 1e9
  return clamp01(bps / cap) * 100
}

/** Bangun snapshot telemetri terindeks dari /api/twin/devices, /api/twin/links, dan opsional LibreNMS ports. */
export function buildTelemetrySnapshot(
  devices?: readonly DeviceMetric[],
  links?: readonly LinkMetric[],
  lnmsDevices?: Readonly<Record<string, Pick<LnmsDevice, 'ports'>>>,
  liveRtt?: Readonly<Record<string, LiveState>>,
): TelemetrySnapshot {
  const devMap = new Map<string, DeviceMetric>()
  if (devices) for (const d of devices) devMap.set(d.id, d)
  const linkMap = new Map<string, LinkMetric>()
  const devUtil = new Map<string, number>()
  if (links) {
    for (const l of links) {
      linkMap.set(l.id, l)
      if (Number.isFinite(l.utilPct)) {
        const prevA = devUtil.get(l.a)
        if (prevA === undefined || l.utilPct > prevA) devUtil.set(l.a, l.utilPct)
        const prevB = devUtil.get(l.b)
        if (prevB === undefined || l.utilPct > prevB) devUtil.set(l.b, l.utilPct)
      }
    }
  }
  let lnmsPorts: Map<string, LnmsPorts> | undefined
  if (lnmsDevices) {
    lnmsPorts = new Map()
    for (const [id, d] of Object.entries(lnmsDevices)) {
      if (!d.ports) continue
      lnmsPorts.set(id, d.ports)
      if (!devUtil.has(id)) {
        const u = portsUtilPct(d.ports)
        if (u !== null) devUtil.set(id, u)
      }
    }
  }
  const clients = new Map<string, DeviceClients>()
  if (devices) {
    for (const d of devices) {
      if (d.clients === undefined && d.loadPct === undefined) continue
      clients.set(d.id, { clients: finiteOrNull(d.clients), loadPct: finiteOrNull(d.loadPct) })
    }
  }
  return { devices: devMap, links: linkMap, deviceUtil: devUtil, lnmsPorts, liveRtt, clients }
}

const finiteOrNull = (v: number | null | undefined): number | null => (v != null && Number.isFinite(v) ? v : null)

/**
 * Klien Wi-Fi dan beban radio perangkat. null bila perangkat tidak punya data klien sama sekali.
 * Beban tidak diturunkan dari utilisasi kabel (deviceUtil): tanpa loadPct dari sumber, loadPct tetap null.
 */
export function deviceClients(id: string, t: TelemetrySnapshot): DeviceClients | null {
  const c = t.clients?.get(id)
  if (c) return { clients: c.clients, loadPct: c.loadPct }
  const m = t.devices.get(id)
  if (!m || (m.clients === undefined && m.loadPct === undefined)) return null
  return { clients: finiteOrNull(m.clients), loadPct: finiteOrNull(m.loadPct) }
}

/** Ambang skor anomali untuk status Peringatan; dipakai daftar Perangkat dan status telemetri peta/twin. */
export const ANOMALY_WARN = 0.8
export const isAnomalyWarn = (score: number | null | undefined): boolean => score != null && score >= ANOMALY_WARN

/**
 * Status telemetri perangkat: melapis `warn` (degradasi, belum mati) di atas `effStatus`.
 * Tanpa data metrik (telemetry kosong & tidak ada RTT tinggi), hasilnya identik dengan `effStatus`.
 */
export function deviceTelemetryStatus(
  d: Pick<DeviceProps, 'id' | 'status' | 'sim'>,
  live: Record<string, LiveState>,
  telemetry: TelemetrySnapshot = EMPTY_TELEMETRY,
): DeviceTelemetryStatus {
  const base = effStatus(d, live)
  if (base !== 'up') return base
  const m = telemetry.devices.get(d.id)
  // Skor anomali berlaku juga untuk perangkat simulasi: aturan yang sama dengan daftar Perangkat (satu arti Peringatan)
  if (isAnomalyWarn(m?.score)) return 'warn'
  if (d.sim) return base
  if (m) {
    if (m.health === 'warning') return 'warn'
    if (m.latencyMs != null && Number.isFinite(m.latencyMs) && m.latencyMs >= WARN_LATENCY_MS) return 'warn'
    if (m.lossPct != null && Number.isFinite(m.lossPct) && m.lossPct >= WARN_LOSS_PCT) return 'warn'
  }
  const rtt = telemetry.liveRtt?.[d.id]?.rtt ?? live[d.id]?.rtt
  if (rtt != null && Number.isFinite(rtt) && rtt >= WARN_LATENCY_MS) return 'warn'
  const ports = telemetry.lnmsPorts?.get(d.id)
  if (ports && ports.total > 0 && ports.down > 0) return 'warn'
  return 'up'
}

/** Kesehatan gabungan kumpulan perangkat (gedung atau satu lantai) termasuk status degradasi `warn`. */
export function floorHealthOf(
  devs: readonly Pick<DeviceProps, 'id' | 'status' | 'sim'>[],
  live: Record<string, LiveState>,
  telemetry: TelemetrySnapshot = EMPTY_TELEMETRY,
): { health: FloorHealthLabel; down: number; warn: number } {
  if (!devs.length) return { health: 'empty', down: 0, warn: 0 }
  let monitored = 0
  let down = 0
  let warn = 0
  for (const d of devs) {
    const st = deviceTelemetryStatus(d, live, telemetry)
    if (st === 'none') continue
    monitored++
    if (st === 'down') down++
    else if (st === 'warn') warn++
  }
  if (!monitored) return { health: 'unknown', down: 0, warn: 0 }
  if (down === monitored) return { health: 'down', down, warn }
  if (down > 0 || warn > 0) return { health: 'warn', down, warn }
  return { health: 'up', down: 0, warn: 0 }
}

function deviceKindColor(type: DeviceType, pal: MapPalette): string {
  if (type === 'router') return pal.sig.select
  if (type === 'switch') return pal.peer[0]
  if (type === 'ap') return pal.peer[2]
  if (type === 'server') return pal.peer[4]
  return pal.sig.unknown
}

/** Warna perangkat (ikon 2D & LED 3D) menurut mode warna aktif. */
export function deviceColor(
  mode: ColorMode,
  d: Pick<DeviceProps, 'id' | 'type' | 'status' | 'sim'>,
  live: Record<string, LiveState>,
  telemetry: TelemetrySnapshot,
  pal: MapPalette,
  opts: { dim?: boolean } = {},
): string {
  if (opts.dim) return pal.b3d.dim
  const st = deviceTelemetryStatus(d, live, telemetry)
  if (mode === 'status') {
    return st === 'down' ? pal.sig.down : st === 'warn' ? pal.sig.warn : st === 'none' ? pal.sig.unknown : pal.sig.normal
  }
  if (mode === 'kind') return deviceKindColor(d.type, pal)
  if (st === 'down') return pal.sig.down
  if (mode === 'util') return gradientColor(utilRatio(telemetry.deviceUtil.get(d.id)), pal)
  // mode === 'latency'
  const m = telemetry.devices.get(d.id)
  const rtt = m?.latencyMs ?? telemetry.liveRtt?.[d.id]?.rtt ?? live[d.id]?.rtt ?? null
  const loss = m?.lossPct ?? null
  return gradientColor(latencyLossRatio(rtt, loss), pal)
}

export interface LinkTelemetryResult {
  readonly color: string
  readonly widthScale: number
  readonly utilRatio: number | null
  readonly utilPct: number | null
  readonly down: boolean
  readonly warn: boolean
}

function linkKindColor(kind: Link['kind'], backbone: boolean, pal: MapPalette): string {
  if (backbone) return pal.sig.select
  if (kind === 'fiber') return pal.peer[0]
  if (kind === 'wireless') return pal.peer[2]
  return pal.link.utp
}

/** Warna, skala lebar, dan status kabel (2D & 3D) menurut mode warna aktif. */
export function linkTelemetry(
  mode: ColorMode,
  link: Pick<Link, 'id' | 'a' | 'b' | 'kind'>,
  a: Pick<DeviceProps, 'id' | 'status' | 'sim'>,
  b: Pick<DeviceProps, 'id' | 'status' | 'sim'>,
  backbone: boolean,
  live: Record<string, LiveState>,
  telemetry: TelemetrySnapshot,
  pal: MapPalette,
): LinkTelemetryResult {
  const stA = deviceTelemetryStatus(a, live, telemetry)
  const stB = deviceTelemetryStatus(b, live, telemetry)
  const down = stA === 'down' || stB === 'down'
  const warn = !down && (stA === 'warn' || stB === 'warn')
  const lm = telemetry.links.get(link.id)
  let utilPct: number | null = lm && Number.isFinite(lm.utilPct) ? lm.utilPct : null
  if (utilPct === null && telemetry.lnmsPorts) {
    const ua = portsUtilPct(telemetry.lnmsPorts.get(a.id))
    const ub = portsUtilPct(telemetry.lnmsPorts.get(b.id))
    if (ua !== null || ub !== null) utilPct = Math.max(ua ?? 0, ub ?? 0)
  }
  const uRatio = utilRatio(utilPct)
  const widthScale = mode === 'util' ? utilWidthScale(utilPct) : CABLE_WIDTH_MIN

  let color: string
  if (mode === 'status') {
    color = down ? pal.sig.down : warn ? pal.sig.warn : backbone ? pal.link.backbone : pal.link[link.kind]
  } else if (mode === 'kind') {
    color = linkKindColor(link.kind, backbone, pal)
  } else if (down) {
    color = pal.sig.down
  } else if (mode === 'util') {
    color = gradientColor(uRatio, pal)
  } else {
    const mA = telemetry.devices.get(a.id)
    const mB = telemetry.devices.get(b.id)
    const rA = latencyLossRatio(mA?.latencyMs ?? telemetry.liveRtt?.[a.id]?.rtt ?? live[a.id]?.rtt, mA?.lossPct)
    const rB = latencyLossRatio(mB?.latencyMs ?? telemetry.liveRtt?.[b.id]?.rtt ?? live[b.id]?.rtt, mB?.lossPct)
    const r = rA !== null && rB !== null ? Math.max(rA, rB) : (rA ?? rB)
    color = gradientColor(r, pal)
  }

  return { color, widthScale, utilRatio: uRatio, utilPct, down, warn }
}

export interface LegendItem {
  readonly color: string
  readonly label: string
}

export interface LegendSpec {
  readonly gradient?: {
    readonly from: string
    readonly mid: string
    readonly to: string
    readonly minLabel: string
    readonly midLabel: string
    readonly maxLabel: string
  }
  readonly items: readonly LegendItem[]
}

/** Spesifikasi legenda ringkas per mode warna memakai token palet aktif. */
export function legendFor(mode: ColorMode, pal: MapPalette): LegendSpec {
  if (mode === 'status') {
    return {
      items: [
        { color: pal.sig.normal, label: STATUS_LABEL.up },
        { color: pal.sig.warn, label: STATUS_LABEL.warning },
        { color: pal.sig.down, label: STATUS_LABEL.down },
        { color: pal.sig.unknown, label: STATUS_LABEL.unknown },
      ],
    }
  }
  if (mode === 'util') {
    return {
      gradient: {
        from: pal.rssi[0],
        mid: pal.rssi[1],
        to: pal.rssi[3],
        minLabel: '0%',
        midLabel: '50%',
        maxLabel: '100%',
      },
      items: [{ color: pal.sig.unknown, label: 'Tanpa data' }],
    }
  }
  if (mode === 'latency') {
    return {
      gradient: {
        from: pal.rssi[0],
        mid: pal.rssi[1],
        to: pal.rssi[3],
        minLabel: '0 ms',
        midLabel: '25 ms',
        maxLabel: '≥50 ms / 5% loss',
      },
      items: [{ color: pal.sig.unknown, label: 'Tanpa data' }],
    }
  }
  return {
    items: [
      { color: pal.sig.select, label: 'Backbone / Router' },
      { color: pal.peer[0], label: 'Fiber / Switch' },
      { color: pal.peer[2], label: 'Nirkabel / AP' },
      { color: pal.link.utp, label: 'UTP' },
    ],
  }
}

const LNMS_POLL_MS = 60_000

/**
 * Hook penghubung metrik live (/api/twin/devices, /api/twin/links, live RTT, dan LibreNMS ports bila aktif).
 * Saat mode putar ulang (replay) aktif, mengembalikan snapshot kosong agar status historis tidak tercampur data live.
 */
export function useTelemetry(): TelemetrySnapshot {
  const mDevices = useMetrics((s) => s.devices)
  const mLinks = useMetrics((s) => s.links)
  const source = useLive((s) => s.source)
  const mode = useColorMode((s) => s.mode)
  const replayOn = useReplay((s) => s.on && s.t !== null)
  const liveRtt = useLive((s) => (s.enabled && mode === 'latency' ? s.devices : undefined))
  const [lnmsDevs, setLnmsDevs] = useState<Record<string, LnmsDevice> | undefined>(undefined)

  useEffect(() => {
    if (source !== 'librenms' || replayOn) return
    let active = true
    const load = () => {
      void librenms().then((res) => {
        if (active) setLnmsDevs(res.enabled ? res.devices : undefined)
      }, () => { /* abaikan saat LibreNMS tidak tersedia */ })
    }
    load()
    const id = setInterval(() => { if (!document.hidden) load() }, LNMS_POLL_MS)
    return () => { active = false; clearInterval(id) }
  }, [source, replayOn])

  const activeLnms = source === 'librenms' && !replayOn ? lnmsDevs : undefined
  return useMemo(
    () => (replayOn ? EMPTY_TELEMETRY : buildTelemetrySnapshot(mDevices, mLinks, activeLnms, liveRtt)),
    [replayOn, mDevices, mLinks, activeLnms, liveRtt],
  )
}
