import { useEffect, useState } from 'react'
import { create } from 'zustand'
import { authed, liveOverride, useLive, type LiveState } from '../live'
import type { Anomaly, DeviceMetric, LinkMetric, MetricEvent, Range, Summary, Throughput } from './types'

// Klien /api/metrics: satu-satunya jalur frontend ke metrik (tidak tahu sumbernya dummy atau SNMP).
// Polling tiap 30 detik selama tab terlihat.
export const POLL_MS = 30_000
const RETRY_MS = 5_000
let retry: ReturnType<typeof setTimeout> | undefined

interface MetricsState {
  summary?: Summary; devices?: DeviceMetric[]; links?: LinkMetric[]; events?: MetricEvent[]; anomalies?: Anomaly[]
  throughput: Partial<Record<Range, Throughput>>
  range: Range
  at?: number // sinkron terakhir yang berhasil (jam browser)
  error?: string
  setRange: (r: Range) => void
}
export const useMetrics = create<MetricsState>((set) => ({ throughput: {}, range: '24h', setRange: (range) => { set({ range }); void loadThroughput(range) } }))

const get = async <T,>(path: string): Promise<T> => {
  const r = authed(await fetch(`/api/twin/${path}`))
  if (!r.ok) throw new Error(`${path}: ${r.status}`)
  return r.json() as Promise<T>
}

async function loadThroughput(range: Range) {
  try { const t = await get<Throughput>(`throughput?range=${range}`); useMetrics.setState((s) => ({ throughput: { ...s.throughput, [range]: t } })) } catch { /* poll berikut mencoba lagi */ }
}

export async function refreshMetrics() {
  try {
    const [summary, devices, links, events, anomalies] = await Promise.all([get<Summary>('summary'), get<DeviceMetric[]>('devices'), get<LinkMetric[]>('links'), get<MetricEvent[]>('events'), get<Anomaly[]>('anomalies')])
    useMetrics.setState({ summary, devices, links, events, anomalies, at: Date.now(), error: undefined })
    if (summary.source === 'dummy') mirrorToMap(devices)
    await loadThroughput(useMetrics.getState().range)
  } catch (e) {
    useMetrics.setState({ error: e instanceof Error ? e.message : String(e) })
    // Gagal (server restart, jaringan putus): coba lagi cepat, jangan tunggu poll 30 dtk berikutnya
    if (!retry) retry = setTimeout(() => { retry = undefined; void refreshMetrics() }, RETRY_MS)
  }
}

// Data dummy: warna status di peta harus sama dengan angka dashboard, jadi status peta diambil dari metrik yang sama
const since = Date.now() - 3_600_000
function mirrorToMap(devices: DeviceMetric[]) {
  liveOverride.on = true
  const next: Record<string, LiveState> = Object.fromEntries(devices.filter((d) => d.health !== 'unknown').map((d) => [d.id, { status: d.health === 'down' ? 'down' : 'up', rtt: d.latencyMs ?? undefined, since, last: Date.now() }]))
  const prev = useLive.getState().stable
  const same = Object.keys(next).length === Object.keys(prev).length && Object.keys(next).every((k) => prev[k]?.status === next[k].status)
  useLive.setState({ devices: next, stable: same ? prev : next, ok: true, stale: false, at: Date.now() })
}

let timer: ReturnType<typeof setInterval> | undefined
export function startMetrics() {
  if (timer) return
  void refreshMetrics()
  timer = setInterval(() => { if (!document.hidden) void refreshMetrics() }, POLL_MS)
  document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - (useMetrics.getState().at ?? 0) > POLL_MS) void refreshMetrics() })
}

// Detik sejak sinkron terakhir, diperbarui tiap detik
export function useSyncAge() {
  const at = useMetrics((s) => s.at)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id) }, [])
  return at ? Math.max(0, Math.round((now - at) / 1000)) : null
}

export const fmtAge = (s: number) => (s < 60 ? `${s} dtk` : s < 3600 ? `${Math.floor(s / 60)} mnt` : `${Math.floor(s / 3600)} jam`)

// Endpoint tambahan (riwayat anomali, akses): diambil saat halaman dibuka dan tiap sinkron
export function useMetricsGet<T>(path: string) {
  const at = useMetrics((s) => s.at)
  const [data, setData] = useState<{ path: string; v: T } | null>(null)
  useEffect(() => {
    let live = true
    get<T>(path).then((v) => { if (live) setData({ path, v }) }, () => { /* sinkron berikut mencoba lagi */ })
    return () => { live = false }
  }, [path, at])
  return data?.path === path ? data.v : undefined
}
