// Kontrak /api/metrics: dipakai server (server/metrics) dan frontend. Frontend tidak tahu sumbernya (dummy atau SNMP),
// hanya membaca `source` untuk menandai "Data dummy".

import type { Range } from '../../shared/ranges.ts'
export type { Range }
export type Health = 'online' | 'warning' | 'down' | 'unknown'
export type Severity = 'critical' | 'warning'

export interface BuildingHealth { id: string; name: string; online: number; total: number; health: Health }
export interface Summary {
  source: string // 'dummy' | 'snmp'
  at: number // waktu sinkron terakhir (ms)
  pollSec: number
  online: number; total: number; offline: number
  latencyMs: number; latencyDelta: number; latencyTarget: number
  anomalies: number; critical: number
  buildings: BuildingHealth[]
  nodes: number; links: number
}
export interface DeviceMetric { id: string; name: string; ip: string; type: string; building: string; level: number; health: Health; latencyMs: number | null; lossPct: number | null; score: number | null
  /** Jumlah klien Wi-Fi terhubung (AP saja). null = AP tanpa data (mati), undefined = bukan AP / sumber tidak mendukung. */
  clients?: number | null
  /** Beban radio AP (%). null = tanpa data. */
  loadPct?: number | null }
export interface LinkMetric { id: string; a: string; b: string; name: string; utilPct: number; capacityGbps: number; note: string; backbone: boolean }
export interface Throughput { range: Range; times: number[]; inbound: number[]; outbound: number[]; unit: 'Gbps'; peak: { value: number; t: number } }
export interface MetricEvent { id: string; t: number; tone: 'error' | 'warning' | 'neutral' | 'success'; title: string; detail: string; device?: string }
export interface Anomaly { id: string; device: string; deviceName: string; title: string; detail: string; score: number; threshold: number; severity: Severity; t: number }

export interface DeviceDetail {
  device: DeviceMetric & { room: string; buildingName: string; floorName: string }
  stats: { cpu: number; cpuDelta: number; cpuAvg7d: number; mem: number; memDelta: number; memTotalGb: number; latency: number; latencyDelta: number; baseline: number; uptimeDays: number; lastReboot: string }
  info: { role: string; model: string; firmware: string; vlans: string; uplink: string; polling: string }
  anomaly: (Anomaly & { since: string; labels: string[]; series: number[]; baselineSeries: number[]; unit: string; markerIndex: number; features: { name: string; value: number }[] }) | null
  ports: { total: number; rows: { name: string; vlan: string; status: 'up' | 'down' | 'warning' | 'anomaly'; utilPct: number; errors: string }[] }
  recommendations: { title: string; detail: string }[]
}

