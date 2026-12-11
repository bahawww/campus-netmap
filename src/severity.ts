// Skala keparahan (redesign 2026-12): Kritis, Tinggi, Sedang, Rendah. Satu kata, satu ikon, satu definisi per tingkat.
// Alarm dari server tidak membawa keparahan, jadi tingkatnya diturunkan dari jenis gangguan dan dampaknya (alarmSeverity).
import type { Alarm } from './alarms'

export type Severity = 'krit' | 'tinggi' | 'sedang' | 'rendah'
export const SEVERITIES: readonly Severity[] = ['krit', 'tinggi', 'sedang', 'rendah']

export const SEVERITY_LABEL: Record<Severity, string> = { krit: 'Kritis', tinggi: 'Tinggi', sedang: 'Sedang', rendah: 'Rendah' }
export const SEVERITY_HINT: Record<Severity, string> = {
  krit: 'Layanan inti mati atau banyak perangkat lain ikut terdampak. Tangani sekarang.',
  tinggi: 'Satu perangkat mati. Tangani hari ini.',
  sedang: 'Perangkat masih jalan tetapi tidak stabil (naik turun atau paket hilang).',
  rendah: 'Kinerja turun sedikit, misalnya latensi di atas target.',
}
const RANK: Record<Severity, number> = { krit: 0, tinggi: 1, sedang: 2, rendah: 3 }
export const severityRank = (s: Severity) => RANK[s]

type AlarmLike = Pick<Alarm, 'id' | 'kind' | 'state' | 'suppressed' | 'parent' | 'escalations'>

/**
 * Tingkat keparahan alarm. Kritis: perangkat mati yang menjadi penyebab utama untuk perangkat lain, atau yang sudah dieskalasi.
 * Tinggi: perangkat mati. Sedang: naik turun atau paket hilang. Rendah: latensi atau jenis lain.
 * impacted: jumlah alarm lain yang menunjuk alarm ini sebagai induk.
 */
export function alarmSeverity(a: AlarmLike, impacted = 0): Severity {
  if (a.kind === 'down') return !a.parent && (impacted > 0 || a.escalations > 0) ? 'krit' : 'tinggi'
  if (a.kind === 'flap' || a.kind === 'loss') return 'sedang'
  return 'rendah'
}

/** Jumlah anak per alarm induk, dari daftar yang sama dengan halaman (satu sumber hitungan). */
export function impactedCounts(list: readonly Pick<Alarm, 'parent'>[]): Map<number, number> {
  const m = new Map<number, number>()
  for (const a of list) if (a.parent) m.set(a.parent, (m.get(a.parent) ?? 0) + 1)
  return m
}

/** Keparahan untuk setiap alarm dalam daftar. */
export function severities(list: readonly AlarmLike[]): Map<number, Severity> {
  const kids = impactedCounts(list)
  return new Map(list.map((a) => [a.id, alarmSeverity(a, kids.get(a.id) ?? 0)]))
}

/** Anomali AI: kritis -> Tinggi, peringatan -> Sedang. */
export const anomalySeverity = (s: 'critical' | 'warning'): Severity => (s === 'critical' ? 'tinggi' : 'sedang')
