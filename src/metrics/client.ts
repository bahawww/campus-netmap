import { useEffect, useState } from 'react'
import { create } from 'zustand'
import { authed, setLiveFill, type LiveState } from '../live'
import type { Anomaly, DeviceMetric, LinkMetric, MetricEvent, Range, Summary, Throughput } from './types'

// Klien /api/metrics: satu-satunya jalur frontend ke metrik (tidak tahu sumbernya dummy atau SNMP).
// Polling tiap 30 detik selama tab terlihat.
export const POLL_MS = 30_000
const RETRY_MS = 5_000
let retry: ReturnType<typeof setTimeout> | undefined

const SOURCE_KEY = 'netmap-metrics-source'
function initialSource(): string | undefined {
  if (typeof document === 'undefined') return undefined
  const fromDom = document.documentElement?.dataset?.metricsSource
  if (fromDom) return fromDom
  try { return localStorage.getItem(SOURCE_KEY) ?? undefined } catch { return undefined }
}

interface MetricsState {
  summary?: Summary; source?: string; devices?: DeviceMetric[]; links?: LinkMetric[]; events?: MetricEvent[]; anomalies?: Anomaly[]
  throughput: Partial<Record<Range, Throughput>>
  range: Range
  at?: number // sinkron terakhir yang berhasil (jam browser)
  error?: string
  setRange: (r: Range) => void
}
export const useMetrics = create<MetricsState>((set) => ({
  source: initialSource(),
  throughput: {},
  range: '24h',
  setRange: (range) => { set({ range }); void loadThroughput(range) },
}))

/** True when two JSON-serialisable metric slices carry the same values. */
export function sameJson(a: unknown, b: unknown) {
  return a === b || JSON.stringify(a) === JSON.stringify(b)
}

const keep = <T,>(prev: T, next: T) => (sameJson(prev, next) ? prev : next)

// summary.at berubah tiap poll; field lain yang dipakai UI tetap.
const keepSummary = (prev: Summary | undefined, next: Summary) => {
  if (!prev) return next
  const { at: _prevAt, ...prevRest } = prev
  const { at: _nextAt, ...nextRest } = next
  return sameJson(prevRest, nextRest) ? prev : next
}

const get = async <T,>(path: string): Promise<T> => {
  const r = authed(await fetch(`/api/twin/${path}`))
  if (!r.ok) throw new Error(`${path}: ${r.status}`)
  return r.json() as Promise<T>
}

async function loadThroughput(range: Range) {
  try {
    const t = await get<Throughput>(`throughput?range=${range}`)
    const prev = useMetrics.getState().throughput[range]
    if (sameJson(prev, t)) return
    useMetrics.setState((s) => ({ throughput: { ...s.throughput, [range]: t } }))
  } catch { /* poll berikut mencoba lagi */ }
}

export async function refreshMetrics() {
  try {
    const [summary, devices, links, events, anomalies] = await Promise.all([get<Summary>('summary'), get<DeviceMetric[]>('devices'), get<LinkMetric[]>('links'), get<MetricEvent[]>('events'), get<Anomaly[]>('anomalies')])
    const prev = useMetrics.getState()
    useMetrics.setState({
      summary: keepSummary(prev.summary, summary),
      source: summary.source,
      devices: keep(prev.devices, devices),
      links: keep(prev.links, links),
      events: keep(prev.events, events),
      anomalies: keep(prev.anomalies, anomalies),
      at: Date.now(),
      error: undefined,
    })
    try { localStorage.setItem(SOURCE_KEY, summary.source) } catch { /* private mode */ }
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
  setLiveFill(Object.fromEntries(devices.filter((d) => d.health !== 'unknown').map((d) => [d.id, { status: d.health === 'down' ? 'down' : 'up', rtt: d.latencyMs ?? undefined, since, last: Date.now() } satisfies LiveState])))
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

