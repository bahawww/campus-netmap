// Model murni Ringkasan: status terburuk per gedung dan daftar "Perlu perhatian" berurutan. Tanpa React/DOM agar bisa diuji.
import { isOpen, type Alarm } from './alarms'
import { effStatus, type LiveState } from './live'
import { devicePath } from './router'
import type { Building, DeviceProps } from './types'
import type { Anomaly, DeviceMetric } from './metrics/types'
import { num, pct as fmtPct } from './format'

// Ambang anomali sama dengan tabel "Perangkat bermasalah" lama dan pembangkit data (server/metrics: THRESHOLD)
export const ANOMALY_SCORE = 0.8

// Urutan prioritas = urutan tingkat keparahan: mati > anomali > latensi tinggi
export type Level = 'down' | 'anomaly' | 'latency'
const RANK: Record<Level, number> = { down: 0, anomaly: 1, latency: 2 }

export interface Facts {
  live: Record<string, LiveState>
  metrics?: DeviceMetric[]
  anomalies?: Anomaly[]
  latencyTarget?: number // Summary.latencyTarget (ms); kosong = tidak ada penilaian latensi
  alarms?: Pick<Alarm, 'id' | 'device' | 'opened' | 'state' | 'suppressed' | 'parent'>[]
  maint?: string[] // id perangkat di jendela pemeliharaan: gangguan terencana, tidak dihitung sebagai perlu perhatian
}

// Tingkat terburuk satu perangkat; null = sehat, tak terpantau, atau sedang dipelihara
export function deviceLevel(p: Pick<DeviceProps, 'id' | 'status' | 'sim'>, f: Facts, m?: DeviceMetric): Level | null {
  if (f.maint?.includes(p.id)) return null
  if (effStatus(p, f.live) === 'down') return 'down'
  const score = m?.score ?? f.anomalies?.find((a) => a.device === p.id)?.score ?? null
  if (score !== null && score >= ANOMALY_SCORE) return 'anomaly'
  if (f.latencyTarget !== undefined && typeof m?.latencyMs === 'number' && m.latencyMs > f.latencyTarget) return 'latency'
  return null
}

export type BState = 'down' | 'warn' | 'up' | 'unknown' | 'empty'
export const STATE_LABEL: Record<BState, string> = { down: 'Mati', warn: 'Perlu dicek', up: 'Normal', unknown: 'Tak terpantau', empty: 'Kosong' }
export interface BuildingStatus { id: string; name: string; state: BState; total: number; monitored: number; down: number; issues: number }

// Status gedung = perangkat terburuknya: ada yang mati = down, ada anomali/latensi tinggi = warn, selebihnya up bila ada yang terpantau
export function buildingStatuses(buildings: Pick<Building, 'id' | 'name'>[], devs: DeviceProps[], f: Facts): BuildingStatus[] {
  const byId = new Map((f.metrics ?? []).map((m) => [m.id, m]))
  return buildings.map((b) => {
    let total = 0, monitored = 0, down = 0, issues = 0, worst: Level | null = null
    for (const d of devs) {
      if (d.building !== b.id) continue
      total++
      if (effStatus(d, f.live) !== 'none') monitored++
      const lv = deviceLevel(d, f, byId.get(d.id))
      if (!lv) continue
      issues++
      if (lv === 'down') down++
      if (worst === null || RANK[lv] < RANK[worst]) worst = lv
    }
    const state: BState = worst === 'down' ? 'down' : worst ? 'warn' : monitored ? 'up' : total ? 'unknown' : 'empty'
    return { id: b.id, name: b.name.trim(), state, total, monitored, down, issues }
  })
}

// Ringkasan hitungan satu gedung untuk tooltip dan daftar
export function countsText(b: Pick<BuildingStatus, 'total' | 'monitored' | 'down' | 'issues'>) {
  if (!b.total) return 'Belum ada perangkat'
  if (!b.monitored) return `${b.total} perangkat, belum dipantau`
  return [`${b.total} perangkat`, b.down ? `${b.down} mati` : null, b.issues - b.down ? `${b.issues - b.down} perlu dicek` : null].filter(Boolean).join(', ')
}

export interface Attention { id: string; name: string; building: string; level: Level; detail: string; href: string; action: string }

// Satu baris per perangkat pada tingkat tertingginya, urut mati > anomali > latensi tinggi; sama kuat: skor/latensi terbesar, lalu nama
export function attentionList(buildings: Pick<Building, 'id' | 'name'>[], devs: DeviceProps[], f: Facts): Attention[] {
  const byId = new Map((f.metrics ?? []).map((m) => [m.id, m]))
  const bname = new Map(buildings.map((b) => [b.id, b.name.trim()]))
  const alarmOf = new Map<string, number>() // alarm terbuka tertua per perangkat
  for (const a of [...(f.alarms ?? [])].filter(isOpen).sort((x, y) => x.opened - y.opened || x.id - y.id)) if (!alarmOf.has(a.device)) alarmOf.set(a.device, a.id)
  const rows: (Attention & { key: number })[] = []
  for (const d of devs) {
    const m = byId.get(d.id)
    const level = deviceLevel(d, f, m)
    if (!level) continue
    const score = m?.score ?? f.anomalies?.find((a) => a.device === d.id)?.score ?? 0
    const alarm = alarmOf.get(d.id)
    rows.push({
      id: d.id, name: d.name, building: bname.get(d.building) ?? d.building, level,
      detail: level === 'down' ? 'Mati' : level === 'anomaly' ? `Anomali ${num(score, 2)}` : `Latensi ${m?.latencyMs} ms`,
      href: alarm !== undefined ? `/alarm/${alarm}` : devicePath(d.id),
      action: alarm !== undefined ? 'Buka alarm' : 'Buka detail',
      key: level === 'anomaly' ? score : level === 'latency' ? m?.latencyMs ?? 0 : 0,
    })
  }
  rows.sort((a, b) => RANK[a.level] - RANK[b.level] || b.key - a.key || a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
  return rows.map((r) => ({ id: r.id, name: r.name, building: r.building, level: r.level, detail: r.detail, href: r.href, action: r.action }))
}

// Angka kepala: online = up / terpantau (perangkat tanpa data tidak dianggap mati)
export const onlinePct = (up: number, monitored: number) => (monitored ? Math.round((up / monitored) * 1000) / 10 : null)

// Satu kalimat status untuk panel kanan
export function statusSentence(c: { up: number; down: number; monitored: number; total: number }, attention: number): string {
  const p = onlinePct(c.up, c.monitored)
  if (p === null) return c.total ? 'Belum ada perangkat yang dipantau' : 'Belum ada perangkat di peta'
  const online = fmtPct(p, Number.isInteger(p) ? 0 : 1)
  if (c.down > 0) return `${c.down} mati · ${online} online`
  if (attention > 0) return `Semua online · ${attention} perlu dicek`
  return `Semua normal · ${online} online`
}

// ---- Redesign 2026-12: kalimat temuan header Ringkasan dan insiden kritis untuk banner ----

const joinNames = (names: string[]) => (names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} dan ${names[names.length - 1]}`)

/** Satu kalimat temuan dari data, mis. "2 gedung bermasalah: LTB dan SB. 8 insiden terbuka, 1 kritis." */
export function findingSentence(buildings: readonly Pick<BuildingStatus, 'name' | 'state'>[], open: number, krit: number): string {
  const bad = buildings.filter((b) => b.state === 'down' || b.state === 'warn')
  // Gedung mati lebih dulu, lalu yang perlu dicek; maksimal tiga nama, sisanya dihitung
  const ordered = [...bad.filter((b) => b.state === 'down'), ...bad.filter((b) => b.state === 'warn')].map((b) => b.name)
  const names = ordered.length > 3 ? [...ordered.slice(0, 3), `${ordered.length - 3} lainnya`] : ordered
  const first = !buildings.length ? 'Belum ada gedung di peta.' : bad.length ? `${bad.length} gedung bermasalah: ${joinNames(names)}.` : 'Semua gedung normal.'
  const second = open ? `${open} insiden terbuka${krit ? `, ${krit} kritis` : ''}.` : 'Tidak ada insiden terbuka.'
  return `${first} ${second}`
}
