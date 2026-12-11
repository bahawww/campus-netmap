// Insiden kritis untuk IncidentBanner (redesign 2026-12): dari daftar alarm yang sama dengan halaman Alarm.
import { isOpen, type Alarm } from './alarms'
import { impactedCounts, severities } from './severity'

export interface CriticalIncident { alarm: Alarm; impacted: number; more: number }

/** Insiden Kritis terbuka yang paling besar dampaknya (lalu yang paling lama), plus jumlah insiden kritis lain. null bila tidak ada. */
export function topCritical(active: readonly Alarm[]): CriticalIncident | null {
  const sev = severities(active)
  const kids = impactedCounts(active)
  const crit = active
    .filter((a) => isOpen(a) && sev.get(a.id) === 'krit')
    .sort((a, b) => (kids.get(b.id) ?? 0) - (kids.get(a.id) ?? 0) || a.opened - b.opened || a.id - b.id)
  if (!crit.length) return null
  return { alarm: crit[0], impacted: kids.get(crit[0].id) ?? 0, more: crit.length - 1 }
}

/** Jumlah insiden Kritis terbuka: satu-satunya angka badge di navbar ponsel dan angka "kritis" di Ringkasan. */
export function countCritical(active: readonly Alarm[]): number {
  const sev = severities(active)
  return active.filter((a) => isOpen(a) && sev.get(a.id) === 'krit').length
}
