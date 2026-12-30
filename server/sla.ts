import type { ServerPlugin } from './host.ts'
import { json } from './http.ts'
import { db } from './db.ts'
import { maintenanceRangesFor } from './maintenance.ts'
import { readTopo } from './metrics/index.ts'
import { getSnapshotVersion } from './doc.ts'
import { invalidateSlaCache, slaCacheGeneration, slaCacheGet, slaCacheSet } from './slaCache.ts'

export { invalidateSlaCache }

// Laporan SLA dari data yang sudah ada: rtt_hourly (retensi 30 hari) untuk uptime/RTT/cakupan, status_events untuk insiden dan durasi down.
// Uptime = sum(up)/sum(n): jam tanpa sampel tidak ikut dihitung (bukan down). Gedung = rata-rata berbobot sampel perangkatnya.
// Jendela pemeliharaan (server/maintenance.ts) mengurangi penalti downtime dan menandai hari yang terdampak.
export interface SlaRow {
  id: string; name: string; building: string
  uptime: number | null // persen; null = tanpa sampel
  rtt: number | null // ms rata-rata
  incidents: number // transisi ke down di luar pemeliharaan
  longestDown: number // ms di luar pemeliharaan
  coverage: number // persen jam berisi sampel dari jendela
  n: number; up: number
  maintenanceMs?: number
  maintenanceDays?: string[]
  devices?: SlaRow[]
}
export interface SlaReport {
  days: number
  by: 'device' | 'building'
  target: number
  from: number
  to: number
  rows: SlaRow[]
  prevIncidents: number | null
  avgUptime: number | null
  orphanCount: number
}
export type SlaTopo = Topo
type Topo = { buildings: { id: string; name: string }[]; devices: { id: string; name: string; building: string; type?: string }[] }

export const DAYS = [7, 30] as const
const H = 3_600_000
const DAY = 86_400_000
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

function mergeRanges(ranges: { start: number; end: number }[]): { start: number; end: number }[] {
  if (!ranges.length) return []
  const sorted = [...ranges].filter((r) => r.end > r.start).sort((a, b) => a.start - b.start || a.end - b.end)
  if (!sorted.length) return []
  const out = [{ start: sorted[0].start, end: sorted[0].end }]
  for (let i = 1; i < sorted.length; i++) {
    const last = out[out.length - 1]
    if (sorted[i].start <= last.end) last.end = Math.max(last.end, sorted[i].end)
    else out.push({ start: sorted[i].start, end: sorted[i].end })
  }
  return out
}

function coveredMs(a: number, b: number, merged: { start: number; end: number }[]): number {
  if (b <= a || !merged.length) return 0
  let sum = 0
  for (const m of merged) {
    if (m.end <= a) continue
    if (m.start >= b) break
    sum += Math.min(b, m.end) - Math.max(a, m.start)
  }
  return sum
}

function daysOfRanges(merged: { start: number; end: number }[], fmt: Intl.DateTimeFormat): string[] {
  if (!merged.length) return []
  const out = new Set<string>()
  for (const r of merged) {
    for (let t = r.start; t < r.end; t += H) out.add(fmt.format(t))
    out.add(fmt.format(r.end - 1))
  }
  return [...out].sort()
}

/** Kejadian per perangkat dalam satu jendela: transisi ke down dan lama down terpanjang (dikurangi jendela pemeliharaan bila diberikan). */
function incidentsOf(
  prior: Map<string, string>,
  events: { t: number; id: string; status: string }[],
  from: number,
  to: number,
  maintOf?: (id: string) => { start: number; end: number }[],
) {
  const inc = new Map<string, { incidents: number; longest: number }>()
  const byId = groupBy(events, (e) => e.id)
  for (const id of new Set([...byId.keys(), ...[...prior].filter(([, s]) => s === 'down').map(([k]) => k)])) {
    const merged = maintOf ? maintOf(id) : []
    let last = prior.get(id), since = last === 'down' ? from : null, incidents = 0, longest = 0
    let fromEvent = false
    const closeDown = (end: number) => {
      if (since === null) return
      const raw = Math.max(0, end - since)
      const eff = Math.max(0, raw - coveredMs(since, end, merged))
      if (eff > 0) {
        if (fromEvent) incidents++
        longest = Math.max(longest, eff)
      }
      since = null
      fromEvent = false
    }
    for (const e of byId.get(id) ?? []) {
      if (e.status === 'down' && last !== 'down') { since = e.t; fromEvent = true }
      if (e.status !== 'down' && since !== null) closeDown(e.t)
      last = e.status
    }
    if (since !== null) closeDown(to)
    inc.set(id, { incidents, longest })
  }
  return inc
}

const statusBefore = (t: number) => new Map((db.prepare(`SELECT id, status FROM (
  SELECT id, status, ROW_NUMBER() OVER (PARTITION BY id ORDER BY t DESC, seq DESC) AS rn
  FROM status_events WHERE t < ?
) WHERE rn = 1`).all(t) as { id: string; status: string }[]).map((e) => [e.id, e.status]))

// Dihitung dengan cara yang sama dengan periode berjalan; null bila pemantauan belum menutupi periode itu (selisihnya menyesatkan)
function previousIncidents(from: number, to: number, passiveIds: Set<string>, buildingOf: (id: string) => string | undefined): number | null {
  const first = (db.prepare('SELECT MIN(hour) h FROM rtt_hourly').get() as { h: number | null }).h
  if (first === null || first * H > from + DAY) return null
  const events = (db.prepare('SELECT t, id, status FROM status_events WHERE t >= ? AND t < ? ORDER BY t, seq').all(from, to) as { t: number; id: string; status: string }[])
    .filter((e) => !passiveIds.has(e.id))
  const prior = new Map([...statusBefore(from)].filter(([id]) => !passiveIds.has(id)))
  const maintOf = (id: string) => mergeRanges(maintenanceRangesFor(id, buildingOf(id), from, to))
  return [...incidentsOf(prior, events, from, to, maintOf).values()].reduce((sum, x) => sum + x.incidents, 0)
}

export function slaReport(
  topo: Topo,
  days: 7 | 30,
  by: 'device' | 'building',
  now = Date.now(),
  target = slaTarget(),
  timeZone = process.env.NETMAP_TZ || 'Asia/Jakarta',
): SlaReport {
  const hours = days * 24, nowH = Math.floor(now / H), from = (nowH - hours + 1) * H
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
  const passiveIds = new Set(topo.devices.filter((d) => d.type === 'patch').map((d) => d.id))
  const dev = new Map(topo.devices.map((d) => [d.id, d]))
  const bName = new Map(topo.buildings.map((b) => [b.id, b.name]))
  const buildingOf = (id: string) => dev.get(id)?.building || undefined

  const maintCache = new Map<string, { start: number; end: number }[]>()
  const maintOf = (id: string) => {
    const cached = maintCache.get(id)
    if (cached) return cached
    const m = mergeRanges(maintenanceRangesFor(id, buildingOf(id), from, now))
    maintCache.set(id, m)
    return m
  }

  // Jumlah per perangkat di SQL: JS hanya menerima satu baris per id, bukan tiap jam. Penalti pemeliharaan tetap per jam,
  // jadi hanya perangkat yang punya jendela yang dibaca ulang per jam.
  const hourlyAgg = db.prepare(`SELECT id, SUM(n) AS n, SUM(up) AS up, SUM(rtt_n) AS rtt_n, SUM(rtt_sum) AS rtt_sum, COUNT(*) AS hours
    FROM rtt_hourly WHERE hour > ? AND n > 0 GROUP BY id`).all(nowH - hours) as { id: string; n: number; up: number; rtt_n: number; rtt_sum: number; hours: number }[]

  const aggMap = new Map<string, { n: number; up: number; rtt_n: number; rtt_sum: number; hours: number }>()
  for (const r of hourlyAgg) {
    if (passiveIds.has(r.id)) continue
    aggMap.set(r.id, { n: Number(r.n), up: Number(r.up), rtt_n: Number(r.rtt_n), rtt_sum: Number(r.rtt_sum), hours: Number(r.hours) })
  }
  const hourStmt = db.prepare('SELECT hour, n, up FROM rtt_hourly WHERE id = ? AND hour > ? AND n > 0')
  for (const [id, cur] of aggMap) {
    const merged = maintOf(id)
    if (!merged.length) continue
    let n = 0
    for (const r of hourStmt.all(id, nowH - hours) as { hour: number; n: number; up: number }[]) {
      const overlap = coveredMs(r.hour * H, (r.hour + 1) * H, merged)
      const down = Math.max(0, r.n - r.up)
      const maintDown = overlap > 0 ? Math.min(down, Math.round(down * (overlap / H))) : 0
      n += r.n - maintDown
    }
    cur.n = n
  }

  // Status terakhir sebelum jendela (perangkat yang sudah down saat jendela mulai) + kejadian di dalam jendela
  const prior = new Map([...statusBefore(from)].filter(([id]) => !passiveIds.has(id)))
  const events = (db.prepare('SELECT t, id, status FROM status_events WHERE t >= ? AND t <= ? ORDER BY t, seq').all(from, now) as { t: number; id: string; status: string }[])
    .filter((e) => !passiveIds.has(e.id))

  const inc = incidentsOf(prior, events, from, now, maintOf)

  // H21: perangkat yang mati tanpa kejadian status (mis. tidak pernah merespons sejak sebelum data kejadian ada) sebelumnya
  // tercatat "mati terlama 0" walau uptime-nya rendah. Pakai juga deretan jam berurutan yang sampelnya semua down.
  const downHours = (db.prepare('SELECT id, hour FROM rtt_hourly WHERE hour > ? AND n > 0 AND up = 0 ORDER BY id, hour').all(nowH - hours) as { id: string; hour: number }[])
    .filter((r) => !passiveIds.has(r.id))
  for (const [id, list] of groupBy(downHours, (x) => x.id)) {
    const merged = maintOf(id)
    let startH = -Infinity, prev = -Infinity, best = 0
    const flushRun = () => {
      if (startH === -Infinity) return
      const a = startH * H, b = (prev + 1) * H
      best = Math.max(best, Math.max(0, b - a - coveredMs(a, b, merged)))
    }
    for (const { hour } of list) {
      if (hour === prev + 1) prev = hour
      else { flushRun(); startH = hour; prev = hour }
    }
    flushRun()
    const e = inc.get(id) ?? { incidents: 0, longest: 0 }
    inc.set(id, { incidents: e.incidents, longest: Math.max(e.longest, best) })
  }

  const row = (
    id: string,
    name: string,
    building: string,
    n: number,
    up: number,
    rttN: number,
    rttSum: number,
    covered: number,
    slots: number,
    incidents: number,
    longestDown: number,
    maintenanceMs: number,
    maintenanceDays: string[],
  ): SlaRow => ({
    id, name, building,
    uptime: n ? (up / n) * 100 : null,
    rtt: rttN ? rttSum / rttN : null,
    incidents, longestDown,
    coverage: slots ? (covered / slots) * 100 : 0,
    n, up,
    maintenanceMs,
    maintenanceDays,
  })

  const devRows = [...new Set([...aggMap.keys(), ...inc.keys()])]
    .filter((id) => !passiveIds.has(id))
    .map((id) => {
      const r = aggMap.get(id), d = dev.get(id), e = inc.get(id)
      const b = d?.building ?? ''
      const merged = maintOf(id)
      const mMs = merged.reduce((s, x) => s + (x.end - x.start), 0)
      const mDays = daysOfRanges(merged, fmt)
      return {
        row: row(id, d?.name ?? id, bName.get(b) ?? (b || 'Tanpa gedung'), r?.n ?? 0, r?.up ?? 0, r?.rtt_n ?? 0, r?.rtt_sum ?? 0, r?.hours ?? 0, hours, e?.incidents ?? 0, e?.longest ?? 0, mMs, mDays),
        b, rttN: r?.rtt_n ?? 0, covered: r?.hours ?? 0,
      }
    }).sort((x, y) => x.row.name.localeCompare(y.row.name))

  const nonOrphans = devRows.filter((x) => !!x.b)
  const orphanCount = devRows.length - nonOrphans.length
  const totalN = nonOrphans.reduce((s, x) => s + x.row.n, 0)
  const totalUp = nonOrphans.reduce((s, x) => s + x.row.up, 0)
  const avgUptime = totalN > 0 ? (totalUp / totalN) * 100 : null

  // Pembanding hanya untuk 7 hari: kejadian disimpan 30 hari, jadi 30 hari tidak punya periode sebelumnya
  const prevIncidents = days === 7 ? previousIncidents(from - days * DAY, from, passiveIds, buildingOf) : null
  const base = { days, by, target, from, to: now, prevIncidents, avgUptime, orphanCount }
  if (by === 'device') return { ...base, rows: devRows.map((x) => x.row) }
  const rows = [...groupBy(devRows, (x) => x.b)].map(([b, list]) => {
    const sum = (f: (x: (typeof list)[number]) => number) => list.reduce((s, x) => s + f(x), 0)
    const mDays = [...new Set(list.flatMap((x) => x.row.maintenanceDays ?? []))].sort()
    const mMs = Math.max(0, ...list.map((x) => x.row.maintenanceMs ?? 0))
    return {
      ...row(
        b, list[0].row.building, list[0].row.building,
        sum((x) => x.row.n), sum((x) => x.row.up), sum((x) => x.rttN), sum((x) => (x.row.rtt ?? 0) * x.rttN),
        sum((x) => x.covered), hours * list.length,
        sum((x) => x.row.incidents), Math.max(...list.map((x) => x.row.longestDown)),
        mMs, mDays,
      ),
      devices: list.map((x) => x.row),
    }
  }).sort((x, y) => x.name.localeCompare(y.name))
  return { ...base, rows }
}

/** Satu karakter per hari (terlama dulu) per gedung: u semua online, p gangguan sebagian, d ada jam saat seluruh gedung mati, - tanpa data. */
export function dayGrid(topo: Topo, now = Date.now(), days = 30, timeZone = process.env.NETMAP_TZ || 'Asia/Jakarta') {
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
  const slot = new Map(Array.from({ length: days }, (_, i) => [fmt.format(now - (days - 1 - i) * DAY), i]))
  const passiveIds = new Set(topo.devices.filter((d) => d.type === 'patch').map((d) => d.id))
  const byBuilding = new Map<string, string[]>()
  for (const d of topo.devices) {
    if (passiveIds.has(d.id) || !d.building) continue
    const list = byBuilding.get(d.building)
    if (list) list.push(d.id)
    else byBuilding.set(d.building, [d.id])
  }
  const rank = { '-': 0, m: 1, u: 2, p: 3, d: 4 } as const
  const out: Record<string, (keyof typeof rank)[]> = Object.fromEntries(topo.buildings.map((b) => [b.id, Array(days).fill('-')]))
  const fromH = Math.floor(now / H) - days * 24
  const from = (fromH + 1) * H
  const hourStmt = db.prepare('SELECT hour, SUM(n) AS n, SUM(up) AS up FROM rtt_hourly WHERE hour > ? AND n > 0 AND id IN (SELECT value FROM json_each(?)) GROUP BY hour')
  for (const b of topo.buildings) {
    const merged = mergeRanges(maintenanceRangesFor('', b.id, from, now))
    for (const day of daysOfRanges(merged, fmt)) {
      const i = slot.get(day)
      if (i !== undefined && out[b.id]) out[b.id][i] = 'm'
    }
    const ids = byBuilding.get(b.id)
    if (!ids?.length) continue
    for (const x of hourStmt.all(fromH, JSON.stringify(ids)) as { hour: number; n: number; up: number }[]) {
      const i = slot.get(fmt.format(x.hour * H)), row = out[b.id]
      if (i === undefined || !row) continue
      const mark = x.up === x.n ? 'u' : x.up === 0 ? 'd' : 'p'
      if (rank[mark] > rank[row[i]]) row[i] = mark
    }
  }
  return Object.fromEntries(Object.entries(out).map(([b, row]) => [b, row.join('')]))
}

export function maintenanceDaysByBuilding(topo: Topo, now = Date.now(), days = 30, timeZone = process.env.NETMAP_TZ || 'Asia/Jakarta'): Record<string, string[]> {
  const fmt = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
  const from = (Math.floor(now / H) - days * 24 + 1) * H
  const out: Record<string, string[]> = {}
  for (const b of topo.buildings) {
    const merged = mergeRanges(maintenanceRangesFor('', b.id, from, now))
    if (merged.length) out[b.id] = daysOfRanges(merged, fmt)
  }
  return out
}

export function slaPayload(
  topo: Topo,
  days: 7 | 30,
  by: 'device' | 'building',
  now = Date.now(),
  target = slaTarget(),
  timeZone = process.env.NETMAP_TZ || 'Asia/Jakarta',
) {
  return {
    ...slaReport(topo, days, by, now, target, timeZone),
    ...(by === 'building' && { grid: dayGrid(topo, now, 30, timeZone), maintenanceDays: maintenanceDaysByBuilding(topo, now, 30, timeZone), tz: timeZone }),
  }
}

/** JSON laporan SLA; kunci = days, by, target, tz, jam berjalan, versi peta, generasi cache. */
export function cachedSlaJson(
  topo: Topo,
  days: 7 | 30,
  by: 'device' | 'building',
  now = Date.now(),
  target = slaTarget(),
  timeZone = process.env.NETMAP_TZ || 'Asia/Jakarta',
) {
  const key = `${days}\0${by}\0${target}\0${timeZone}\0${Math.floor(now / H)}\0${getSnapshotVersion()}\0${slaCacheGeneration()}`
  const hit = slaCacheGet(key)
  if (hit) return hit
  const body = JSON.stringify(slaPayload(topo, days, by, now, target, timeZone))
  slaCacheSet(key, body)
  return body
}

// GET /api/sla?days=7|30&by=device|building (viewer: gerbang login sudah di depan semua /api)
// GET /api/sla/target -> { slaTarget } untuk dashboard, tanpa menghitung laporan.
export function sla(): ServerPlugin {
  return {
    name: 'netmap-sla',
    install(server) {
      server.middlewares.use('/api/sla', (req, res) => {
        const [path, qs = ''] = (req.url ?? '/').split('?')
        if (req.method !== 'GET') return json(res, 404, { error: 'url' })
        if (path === '/target') return json(res, 200, { slaTarget: slaTarget() })
        if (path !== '/') return json(res, 404, { error: 'url' })
        const p = parseSlaQuery(qs)
        if (!p) return json(res, 400, { error: 'days 7|30, by device|building' })
        const body = cachedSlaJson(readTopo(), p.days, p.by, Date.now(), slaTarget(), process.env.NETMAP_TZ || 'Asia/Jakarta')
        res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' })
        res.end(body)
      })
    },
  }
}
