import { createSocket, type Socket } from 'node:dgram'
import type { ServerPlugin } from './host.ts'
import { can, reqUser } from './auth.ts'
import { json } from './alarms.ts'
import { db } from './db.ts'
import { readTopo } from './metrics/index.ts'
import type { Topo, TopoDevice } from './metrics/provider.ts'

// Menu Log: syslog perangkat (tabel logs, hanya bila penerima dinyalakan) digabung dengan naik/turun perangkat dari status_events.
export type Level = 'error' | 'warning' | 'info'
export interface LogRow { id: string; t: number; device: string | null; host: string; ip: string; level: Level; program: string; message: string; alarm: number | null }
const KEEP = 30 * 86_400_000
const MAX_ROWS = 100_000
const PAGE = 500
const BUCKETS = 30
const LEVELS: Level[] = ['error', 'warning', 'info']

export function addLog(l: { device: string | null; ip: string; level: Level; host: string; program: string; message: string }, now = Date.now()) {
  db.prepare('INSERT INTO logs (t, device, host, ip, level, program, message) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(now, l.device, l.host.slice(0, 128), l.ip.slice(0, 64), l.level, l.program.slice(0, 64), l.message.slice(0, 1000))
}

export function pruneLogs(now = Date.now()) {
  db.prepare('DELETE FROM logs WHERE t < ?').run(now - KEEP)
  db.prepare('DELETE FROM logs WHERE id <= (SELECT MAX(id) FROM logs) - ?').run(MAX_ROWS)
}

/** RFC 3164 ("<pri>Mmm d hh:mm:ss host tag: pesan") dan RFC 5424 ("<pri>1 waktu host app pid msgid - pesan"). Waktu pesan diabaikan: dipakai waktu terima. */
export function parseSyslog(raw: string): { level: Level; host: string; program: string; message: string } {
  const text = raw.replace(/[\x00-\x1f\x7f]+/g, ' ').trim()
  const pri = /^<(\d{1,3})>/.exec(text)
  const sev = pri ? Number(pri[1]) % 8 : 6
  const level: Level = sev <= 3 ? 'error' : sev === 4 ? 'warning' : 'info'
  let rest = pri ? text.slice(pri[0].length) : text
  const v5 = /^1 \S+ (\S+) (\S+) \S+ \S+ (?:-|(?:\[[^\]]*\])+) ?(.*)$/.exec(rest)
  if (v5) return { level, host: v5[1] === '-' ? '' : v5[1], program: v5[2] === '-' ? '' : v5[2], message: v5[3] }
  const stamp = /^[A-Z][a-z]{2} +\d{1,2} \d\d:\d\d:\d\d (\S+) +/.exec(rest)
  const host = stamp?.[1] ?? ''
  if (stamp) rest = rest.slice(stamp[0].length)
  const tag = pri ? /^([%\w./-]{1,48})(?:\[\d+\])?: +/.exec(rest) : null
  return { level, host, program: tag?.[1] ?? '', message: tag ? rest.slice(tag[0].length) : rest }
}

/** Penerima UDP, MATI kecuali NETMAP_SYSLOG_PORT diisi (1024-65535). Hanya pesan dari IP perangkat yang terdaftar yang disimpan. */
export function startSyslog(port: string | undefined, devices: () => TopoDevice[], log: (s: string) => void): Socket | null {
  const n = Number(port)
  if (!port || !Number.isInteger(n) || n < 1024 || n > 65535) {
    if (port) log(`netmap: NETMAP_SYSLOG_PORT ${port} tidak dipakai (harus 1024-65535)`)
    return null
  }
  const sock = createSocket('udp4')
  let second = 0, count = 0, byIp = new Map<string, string>(), mapped = 0
  sock.on('message', (buf, from) => {
    const now = Date.now()
    if (now - mapped >= 30_000) { mapped = now; byIp = new Map(devices().filter((d) => d.ip).map((d) => [d.ip, d.id])) }
    const device = byIp.get(from.address)
    if (!device) return
    if (now - second >= 1000) { second = now; count = 0 }
    if (++count > 200) return // pagar banjir: 200 pesan per detik, dihitung hanya dari perangkat terdaftar
    try { addLog({ device, ip: from.address, ...parseSyslog(buf.toString('utf8', 0, 2048)) }, now) } catch (e) { log(`netmap: syslog gagal disimpan: ${e}`) }
  })
  sock.on('error', (e) => { log(`netmap: penerima syslog: ${e.message}`); sock.close() })
  sock.bind(n, () => log(`netmap: menerima syslog di UDP ${n}`))
  return sock
}

export interface LogQuery { from: number; to: number; levels: Level[]; building: string; text: string; syslog: boolean }

export function queryLogs(q: LogQuery, topo: Topo) {
  const like = `%${q.text.replace(/[\\%_]/g, '\\$&')}%`
  const events = `SELECT 'e' || seq AS id, t, id AS device, name AS host, '' AS ip, CASE status WHEN 'down' THEN 'error' ELSE 'info' END AS level,
    'nettwin' AS program, name || CASE status WHEN 'down' THEN ' mati (tidak menjawab)' ELSE ' kembali hidup' END AS message
    FROM status_events WHERE t BETWEEN $from AND $to`
  const sys = `SELECT 's' || id AS id, t, device, host, ip, level, program, message FROM logs WHERE t BETWEEN $from AND $to`
  const where: string[] = []
  const args: Record<string, string | number> = { $from: q.from, $to: q.to }
  if (q.levels.length) { where.push('level IN (SELECT value FROM json_each($levels))'); args.$levels = JSON.stringify(q.levels) }
  if (q.building) { where.push('device IN (SELECT value FROM json_each($ids))'); args.$ids = JSON.stringify(topo.devices.filter((d) => d.building === q.building).map((d) => d.id)) }
  if (q.text) { where.push("(message LIKE $like ESCAPE '\\' OR host LIKE $like ESCAPE '\\' OR program LIKE $like ESCAPE '\\')"); args.$like = like }
  const from = `FROM (${q.syslog ? `${sys} UNION ALL ${events}` : events}) x ${where.length ? `WHERE ${where.join(' AND ')}` : ''}`
  // Alarm terkait: alarm perangkat itu yang aktif pada saat baris, dengan kelonggaran 5 menit sebelum alarm dibuka
  const rows = db.prepare(`SELECT x.*, (SELECT a.id FROM alarms a WHERE a.device = x.device AND x.t >= a.opened - 300000 AND (a.resolved_at IS NULL OR x.t <= a.resolved_at)
      ORDER BY a.opened DESC LIMIT 1) AS alarm ${from} ORDER BY t DESC, id DESC LIMIT ${PAGE}`).all(args) as unknown as LogRow[]
  const width = Math.max(1, Math.ceil((q.to - q.from + 1) / BUCKETS))
  const buckets = Array.from({ length: BUCKETS }, () => ({ error: 0, warning: 0, info: 0 }))
  let total = 0
  for (const b of db.prepare(`SELECT CAST((t - $from) / ${width} AS INTEGER) AS b, level, COUNT(*) AS n ${from} GROUP BY b, level`).all(args) as { b: number; level: Level; n: number }[]) {
    buckets[Math.min(BUCKETS - 1, b.b)][b.level] += b.n
    total += b.n
  }
  const ips = new Map(topo.devices.map((d) => [d.id, d.ip]))
  return { rows: rows.map((r) => (r.ip ? r : { ...r, ip: (r.device && ips.get(r.device)) || '' })), total, buckets }
}

// GET /api/logs?from=&to=&level=error,warning&building=&q= (viewer: naik/turun perangkat; editor ke atas: juga isi syslog)
export function logs(): ServerPlugin {
  return {
    name: 'netmap-logs',
    install(server) {
      let sock = startSyslog(process.env.NETMAP_SYSLOG_PORT, () => readTopo().devices, console.log)
      sock?.on('close', () => { sock = null }) // gagal bind: halaman Log tidak boleh mengaku menerima
      server.httpServer?.on('close', () => sock?.close())
      server.middlewares.use('/api/logs', (req, res) => {
        const [path, qs] = (req.url ?? '/').split('?')
        const user = reqUser(req)
        if (!can(user, 'viewer')) return json(res, 403, { error: 'Masuk dulu' })
        if (req.method !== 'GET' || path !== '/') return json(res, 404, { error: 'url' })
        const p = new URLSearchParams(qs)
        const now = Date.now()
        const to = Number(p.get('to') ?? now), from = Number(p.get('from') ?? to - 3_600_000)
        if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from >= to) return json(res, 400, { error: 'from/to' })
        const levels = (p.get('level') ?? '').split(',').filter(Boolean) as Level[]
        if (!levels.every((l) => LEVELS.includes(l))) return json(res, 400, { error: 'level' })
        const syslog = can(user, 'editor')
        json(res, 200, { ...queryLogs({ from, to, levels, building: p.get('building') ?? '', text: (p.get('q') ?? '').slice(0, 100), syslog }, readTopo()), receiver: !!sock, syslog })
      })
    },
  }
}
