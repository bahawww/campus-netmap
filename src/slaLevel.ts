import { STATUS_LABEL } from './labels'

// Status SLA tiga tingkat (H20): sesuai target, kurang sampai 1 poin, atau lebih jauh dari itu
export type SlaLevel = 'ok' | 'warn' | 'crit'
export const slaLevel = (uptime: number | null, target: number): SlaLevel | null =>
  uptime === null ? null : uptime >= target ? 'ok' : uptime >= target - 1 ? 'warn' : 'crit'
export const SLA_LEVEL: Record<SlaLevel, { label: string; dot: 'success' | 'warning' | 'error' }> = {
  // Kosakata status yang sama dengan Pemantauan (Normal/Peringatan/Kritis)
  ok: { label: STATUS_LABEL.up, dot: 'success' },
  warn: { label: STATUS_LABEL.warning, dot: 'warning' },
  crit: { label: 'Kritis', dot: 'error' },
}
