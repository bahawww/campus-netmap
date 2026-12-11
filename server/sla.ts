import type { ServerResponse } from 'node:http'
import type { ServerPlugin } from './host.ts'
import { db } from './db.ts'
import { readTopo } from './metrics/index.ts'

// Laporan SLA dari data yang sudah ada: rtt_hourly (retensi 30 hari) untuk uptime/RTT/cakupan, status_events untuk insiden dan durasi down.
// Uptime = sum(up)/sum(n): jam tanpa sampel tidak ikut dihitung (bukan down). Gedung = rata-rata berbobot sampel perangkatnya.
export interface SlaRow {
  id: string; name: string; building: string
  uptime: number | null // persen; null = tanpa sampel
  rtt: number | null // ms rata-rata
  incidents: number // transisi ke down
  longestDown: number // ms
  coverage: number // persen jam berisi sampel dari jendela
  n: number; up: number
  devices?: SlaRow[]
}
export interface SlaReport { days: number; by: 'device' | 'building'; target: number; from: number; to: number; rows: SlaRow[] }
type Topo = { buildings: { id: string; name: string }[]; devices: { id: string; name: string; building: string }[] }

export const DAYS = [7, 30] as const
const H = 3_600_000
// Map.groupBy baru ada di ES2024 (lib proyek ES2023)
const groupBy = <T, K>(xs: T[], key: (x: T) => K) => { const m = new Map<K, T[]>(); for (const x of xs) { const k = key(x); const l = m.get(k); if (l) l.push(x); else m.set(k, [x]) } return m }

export function slaTarget(v = process.env.NETMAP_SLA_TARGET) {
  const t = Number(v)
  return v && Number.isFinite(t) && t > 0 && t <= 100 ? t : 99.5
}

/** Validasi query; null = ditolak (400). */
export function parseSlaQuery(qs: string): { days: 7 | 30; by: 'device' | 'building' } | null {
  const q = new URLSearchParams(qs)
  const days = Number(q.get('days') ?? 7), by = q.get('by') ?? 'building'
  if (!DAYS.includes(days as 7) || (by !== 'device' && by !== 'building')) return null
  return { days: days as 7 | 30, by }
}

export function slaReport(topo: Topo, days: 7 | 30, by: 'device' | 'building', now = Date.now(), target = slaTarget()): SlaReport {
  const hours = days * 24, nowH = Math.floor(now / H), from = (nowH - hours + 1) * H
  const agg = db.prepare(`SELECT id, SUM(n) n, SUM(up) up, SUM(rtt_n) rtt_n, SUM(rtt_sum) rtt_sum, COUNT(*) hours
    FROM rtt_hourly WHERE hour > ? AND n > 0 GROUP BY id`).all(nowH - hours) as { id: string; n: number; up: number; rtt_n: number; rtt_sum: number; hours: number }[]
  // Status terakhir sebelum jendela (perangkat yang sudah down saat jendela mulai) + kejadian di dalam jendela
  const prior = new Map((db.prepare('SELECT id, status, MAX(t) t FROM status_events WHERE t < ? GROUP BY id').all(from) as { id: string; status: string }[]).map((e) => [e.id, e.status]))
  const events = db.prepare('SELECT t, id, status FROM status_events WHERE t >= ? AND t <= ? ORDER BY t, seq').all(from, now) as { t: number; id: string; status: string }[]

  const inc = new Map<string, { incidents: number; longest: number }>()
  const byId = groupBy(events, (e) => e.id)
  for (const id of new Set([...byId.keys(), ...[...prior].filter(([, s]) => s === 'down').map(([k]) => k)])) {
    let last = prior.get(id), since = last === 'down' ? from : null, incidents = 0, longest = 0
    for (const e of byId.get(id) ?? []) {
      if (e.status === 'down' && last !== 'down') { incidents++; since = e.t }
      if (e.status !== 'down' && since !== null) { longest = Math.max(longest, e.t - since); since = null }
      last = e.status
    }
    if (since !== null) longest = Math.max(longest, now - since)
    inc.set(id, { incidents, longest })
  }

  // H21: perangkat yang mati tanpa kejadian status (mis. tidak pernah merespons sejak sebelum data kejadian ada) sebelumnya
  // tercatat "mati terlama 0" walau uptime-nya rendah. Pakai juga deretan jam berurutan yang sampelnya semua down.
  const downHours = db.prepare('SELECT id, hour FROM rtt_hourly WHERE hour > ? AND n > 0 AND up = 0 ORDER BY id, hour').all(nowH - hours) as { id: string; hour: number }[]
  for (const [id, list] of groupBy(downHours, (x) => x.id)) {
    let run = 0, best = 0, prev = -Infinity
    for (const { hour } of list) { run = hour === prev + 1 ? run + 1 : 1; best = Math.max(best, run); prev = hour }
    const e = inc.get(id) ?? { incidents: 0, longest: 0 }
    inc.set(id, { incidents: e.incidents, longest: Math.max(e.longest, best * H) })
  }

  const dev = new Map(topo.devices.map((d) => [d.id, d]))
  const bName = new Map(topo.buildings.map((b) => [b.id, b.name]))
  const row = (id: string, name: string, building: string, n: number, up: number, rttN: number, rttSum: number, covered: number, slots: number, incidents: number, longestDown: number): SlaRow =>
    ({ id, name, building, uptime: n ? (up / n) * 100 : null, rtt: rttN ? rttSum / rttN : null, incidents, longestDown, coverage: slots ? (covered / slots) * 100 : 0, n, up })
  const a = new Map(agg.map((r) => [r.id, r]))
  const devRows = [...new Set([...a.keys(), ...inc.keys()])].map((id) => {
    const r = a.get(id), d = dev.get(id), e = inc.get(id)
    const b = d?.building ?? ''
    return { row: row(id, d?.name ?? id, bName.get(b) ?? (b || 'Tanpa gedung'), r?.n ?? 0, r?.up ?? 0, r?.rtt_n ?? 0, r?.rtt_sum ?? 0, r?.hours ?? 0, hours, e?.incidents ?? 0, e?.longest ?? 0), b, rttN: r?.rtt_n ?? 0, covered: r?.hours ?? 0 }
  }).sort((x, y) => x.row.name.localeCompare(y.row.name))

  const base = { days, by, target, from, to: now }
  if (by === 'device') return { ...base, rows: devRows.map((x) => x.row) }
  const rows = [...groupBy(devRows, (x) => x.b)].map(([b, list]) => {
    const sum = (f: (x: (typeof list)[number]) => number) => list.reduce((s, x) => s + f(x), 0)
    return {
      ...row(b, list[0].row.building, list[0].row.building, sum((x) => x.row.n), sum((x) => x.row.up), sum((x) => x.rttN), sum((x) => (x.row.rtt ?? 0) * x.rttN), sum((x) => x.covered), hours * list.length,
        sum((x) => x.row.incidents), Math.max(...list.map((x) => x.row.longestDown))),
      devices: list.map((x) => x.row),
    }
  }).sort((x, y) => x.name.localeCompare(y.name))
  return { ...base, rows }
}

const json = (res: ServerResponse, code: number, v: unknown) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(v)) }

// GET /api/sla?days=7|30&by=device|building (viewer: gerbang login sudah di depan semua /api)
export function sla(): ServerPlugin {
  return {
    name: 'netmap-sla',
    install(server) {
      server.middlewares.use('/api/sla', (req, res) => {
        const [path, qs = ''] = (req.url ?? '/').split('?')
        if (req.method !== 'GET' || path !== '/') return json(res, 404, { error: 'url' })
        const p = parseSlaQuery(qs)
        if (!p) return json(res, 400, { error: 'days 7|30, by device|building' })
        json(res, 200, slaReport(readTopo(), p.days, p.by))
      })
    },
  }
}
