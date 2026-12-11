import type { Alarm } from './alarms'
import type { AnomalyRecord } from './metrics/types'

// F6: satu sumber hitungan. Setiap alarm aktif masuk tepat satu kelompok, jadi
// terbuka + ditangani + terdampak + diredam = semua. Header, tab, filter, sidebar,
// dan bar bawah memakai angka dan predikat yang sama.
export type AlarmBucket = 'terbuka' | 'ditangani' | 'terdampak' | 'diredam'
type Row = Pick<Alarm, 'state' | 'suppressed' | 'parent'>

export const alarmBucket = (a: Row): AlarmBucket =>
  a.suppressed ? 'diredam' : a.parent ? 'terdampak' : a.state === 'open' ? 'terbuka' : 'ditangani'

export interface AlarmCounts { semua: number; terbuka: number; ditangani: number; terdampak: number; diredam: number }

export function alarmCounts(list: readonly Row[]): AlarmCounts {
  const c: AlarmCounts = { semua: list.length, terbuka: 0, ditangani: 0, terdampak: 0, diredam: 0 }
  for (const a of list) c[alarmBucket(a)]++
  return c
}

/** Penjelasan singkat tiap angka, untuk judul dan tooltip */
export const ALARM_BUCKET_HINT: Record<AlarmBucket, string> = {
  terbuka: 'Alarm penyebab yang belum ditangani',
  ditangani: 'Alarm penyebab yang sudah diambil petugas',
  terdampak: 'Perangkat yang ikut mati karena alarm penyebabnya',
  diredam: 'Alarm yang diredam window pemeliharaan',
}

export type TriageFilter = 'semua' | 'open' | 'ack' | 'suppressed'
const FILTER_BUCKET: Record<Exclude<TriageFilter, 'semua'>, AlarmBucket> = { open: 'terbuka', ack: 'ditangani', suppressed: 'diredam' }

/** Predikat filter daftar, sama persis dengan hitungan di label filter */
export const matchesTriage = (a: Row, f: TriageFilter) => f === 'semua' || alarmBucket(a) === FILTER_BUCKET[f]

// Anomali: satu rentang (item riwayat), dipakai header dan KPI. Grafik per hari memakai rentang yang sama di server.
export interface AnomalyCounts { aktif: number; total: number; kritis: number; peringatan: number }
export function anomalyCounts(items: readonly Pick<AnomalyRecord, 'state' | 'severity'>[]): AnomalyCounts {
  const kritis = items.filter((x) => x.severity === 'critical').length
  return { aktif: items.filter((x) => x.state === 'aktif').length, total: items.length, kritis, peringatan: items.length - kritis }
}
