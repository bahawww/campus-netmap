import type { AccessData, Anomaly, AnomalyHistory, DeviceDetail, DeviceMetric, LinkMetric, MetricEvent, Range, Summary, Throughput } from '../../src/metrics/types.ts'

// Topologi yang dibaca provider: isi dokumen peta (gedung, perangkat, kabel), bukan berkas seed,
// supaya ID metrik selalu sama dengan yang tampil di peta.
export interface TopoDevice { id: string; name: string; type: string; ip: string; building: string; level: number; room: string; sim?: boolean; status?: 'up' | 'down' }
export interface TopoLink { id: string; a: string; b: string; kind?: string; portA?: string; portB?: string }
export interface Topo {
  buildings: { id: string; name: string; floors: { level: number; name: string }[] }[]
  devices: TopoDevice[]
  links: TopoLink[]
}
// Status live yang sudah diketahui server (ping/probe/LibreNMS di server/monitor.ts), per id perangkat
export type LiveStatus = Record<string, { status: 'up' | 'down'; rtt?: number }>

export interface MetricsInput { topo: Topo; live: LiveStatus; now: number }

export interface MetricsLifecycle {
  getTopo(): Topo
  logger: { info(msg: string): void; warn(msg: string): void; error(msg: string): void }
}

// Satu sumber metrik di balik /api/metrics. Pilih lewat env METRICS_SOURCE (server/metrics/index.ts).
export interface MetricsProvider {
  readonly source: string
  start?(ctx: MetricsLifecycle): () => void
  summary(i: MetricsInput): Summary
  devices(i: MetricsInput): DeviceMetric[]
  device(i: MetricsInput, id: string): DeviceDetail | null
  links(i: MetricsInput): LinkMetric[]
  throughput(i: MetricsInput, range: Range): Throughput
  events(i: MetricsInput): MetricEvent[]
  anomalies(i: MetricsInput): Anomaly[]
  anomalyHistory(i: MetricsInput): AnomalyHistory
  access(i: MetricsInput): AccessData
}
