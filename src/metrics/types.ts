// Kontrak /api/metrics: dipakai server (server/metrics) dan frontend. Frontend tidak tahu sumbernya (dummy atau SNMP),
// hanya membaca `source` untuk menandai "Data dummy".

export type Range = '1h' | '24h' | '7d'
export type Health = 'online' | 'warning' | 'down' | 'unknown'
export type Severity = 'critical' | 'warning'

export interface BuildingHealth { id: string; name: string; online: number; total: number; health: Health }
export interface Summary {
  source: string // 'dummy' | 'snmp'
  at: number // waktu sinkron terakhir (ms)
  pollSec: number
  online: number; total: number; offline: number; onlineSpark: number[]
  latencyMs: number; latencyDelta: number; latencySpark: number[]; latencyTarget: number
  peakGbps: number; peakDeltaPct: number; peakAt: string; throughputSpark: number[]
  anomalies: number; critical: number; warnings: number; anomalyDelta: number; anomalySpark: number[]
  buildings: BuildingHealth[]
  nodes: number; links: number
}
export interface DeviceMetric { id: string; name: string; ip: string; type: string; building: string; level: number; health: Health; latencyMs: number | null; lossPct: number | null; score: number | null }
export interface LinkMetric { id: string; a: string; b: string; name: string; utilPct: number; capacityGbps: number; note: string; backbone: boolean }
export interface Throughput { range: Range; labels: string[]; inbound: number[]; outbound: number[]; unit: 'Gbps'; peak: { value: number; at: string } }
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

export interface AnomalyRecord extends Anomaly { state: 'aktif' | 'ditangani' | 'ditutup'; handler?: string; durationMin: number }
export interface AnomalyHistory { days: { label: string; critical: number; warning: number }[]; items: AnomalyRecord[]; mttrMin: number; falsePositivePct: number }
export type Role = 'admin' | 'editor' | 'viewer'
export interface AccessUser { id: string; name: string; username: string; role: Role; team: string; lastSeen: number; mfa: boolean; active: boolean }
export interface AccessData { users: AccessUser[]; roles: { role: Role; label: string; count: number; perms: string[] }[]; activity: { id: string; t: number; user: string; action: string; target: string }[] }
