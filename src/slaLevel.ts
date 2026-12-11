// Status SLA tiga tingkat (H20): sesuai target, kurang sampai 1 poin, atau lebih jauh dari itu
export type SlaLevel = 'ok' | 'warn' | 'crit'
export const slaLevel = (uptime: number | null, target: number): SlaLevel | null =>
  uptime === null ? null : uptime >= target ? 'ok' : uptime >= target - 1 ? 'warn' : 'crit'
export const SLA_LEVEL: Record<SlaLevel, { label: string; dot: 'success' | 'warning' | 'error'; text: string; fill: string }> = {
  ok: { label: 'Sesuai', dot: 'success', text: '', fill: 'bg-(--color-success)' },
  warn: { label: 'Perlu perhatian', dot: 'warning', text: 'text-(--color-warning)', fill: 'bg-(--color-warning)' },
  crit: { label: 'Kritis', dot: 'error', text: 'text-(--color-error)', fill: 'bg-(--color-error)' },
}
