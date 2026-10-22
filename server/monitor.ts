import { execFile } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { timingSafeEqual } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { ServerPlugin } from './host.ts'
import { dataDir, db, meta, tx } from './db.ts'
import { doc } from './doc.ts'

// Pemantau status perangkat. Dua sumber:
// - probe: program di dalam LAN kampus (scripts/probe.mjs) yang mengirim hasil ping lewat POST /api/probe/report (token NETMAP_PROBE_TOKEN).
//   Bila token diisi, server memakai mode probe: hasil probe dipakai, server tidak ping sendiri, dan bila probe tidak melapor
//   lebih dari PROBE_STALE semua status menjadi 'unknown' (bukan DOWN massal).
// - server: tanpa token, server ping sendiri tiap INTERVAL (hanya benar bila server bisa menjangkau IP perangkat).
// Status DOWN setelah 2 kali gagal berturut-turut. Kejadian, keadaan, dan agregat RTT per jam tersimpan di SQLite.
const INTERVAL = 15_000
const PROBE_STALE = 3 * INTERVAL + 15_000
const MAX_EVENTS = 5000
const KEEP_HOURS = 30 * 24
const IP_OK = /^[0-9A-Za-z][0-9A-Za-z.:-]{0,100}$/ // bukan opsi (tidak diawali "-"), tanpa spasi/shell; execFile tanpa shell

export interface LiveState { status: 'up' | 'down'; rtt?: number; since: number; last: number; fails: number }
export interface StatusEvent { t: number; id: string; name: string; status: 'up' | 'down' }
interface Result { id: string; ok: boolean; rtt?: number }
type Dev = { id: string; name: string; ip: string }

const ping = (ip: string) => new Promise<{ ok: boolean; rtt?: number }>((done) => {
  execFile('ping', ['-c', '1', '-W', '2', ip], { timeout: 5000 }, (err, out) => {
    const m = /time[=<]([\d.]+)/.exec(String(out))
    done({ ok: !err, rtt: m ? Number(m[1]) : undefined })
  })
})

const targets = (): Dev[] => [...doc.getMap('devices').values()].map((v) => (v as { properties: Dev }).properties).filter((p) => p && IP_OK.test(p.ip ?? ''))

// ---- Notifikasi Telegram (opsional): kejadian dikumpulkan 30 detik lalu dikirim sebagai satu pesan
const TG_TOKEN = process.env.NETMAP_TELEGRAM_TOKEN, TG_CHAT = process.env.NETMAP_TELEGRAM_CHAT
let outbox: string[] = [], outTimer: ReturnType<typeof setTimeout> | undefined
function notify(line: string, log: (s: string) => void) {
  if (!TG_TOKEN || !TG_CHAT) return
  outbox.push(line)
  outTimer ??= setTimeout(() => {
    const lines = outbox
    outbox = []; outTimer = undefined
    const text = (lines.length > 30 ? [...lines.slice(0, 30), `… dan ${lines.length - 30} lainnya`] : lines).join('\n')
    fetch(`https://api.telegram.org/bot${TG_TOKEN}/sendMessage`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ chat_id: TG_CHAT, text: `Peta Jaringan Kampus\n${text}` }) })
      .then((r) => { if (!r.ok) log(`netmap: Telegram ${r.status}`) }, (e) => log(`netmap: Telegram gagal: ${e}`))
  }, 30_000)
}

const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y) }
const json = (res: ServerResponse, code: number, v: unknown) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(v)) }
const body = (req: IncomingMessage, max: number) => new Promise<unknown>((done) => {
  let b = ''
  req.on('data', (c) => { b += c; if (b.length > max) req.destroy() })
  req.on('end', () => { try { done(JSON.parse(b)) } catch { done(null) } })
})

export function monitor(): ServerPlugin {
  return {
    name: 'netmap-monitor',
    install(server) {
      const log = (s: string) => server.config.logger.warn(s)
      const probeToken = process.env.NETMAP_PROBE_TOKEN ?? ''
      const probeMode = probeToken.length >= 16
      if (probeToken && !probeMode) log('netmap: NETMAP_PROBE_TOKEN minimal 16 karakter; mode probe tidak aktif')

      // Sekali saja: pindahkan status.json lama ke database
      const legacy = resolve(dataDir, 'status.json')
      if (!meta.get('legacy_status') && existsSync(legacy)) {
        try {
          const j = JSON.parse(readFileSync(legacy, 'utf8')) as { state?: Record<string, LiveState>; events?: StatusEvent[] }
          tx(() => {
            Object.entries(j.state ?? {}).forEach(([k, v]) => db.prepare('INSERT OR REPLACE INTO device_status (id, data) VALUES (?, ?)').run(k, JSON.stringify(v)))
            ;(j.events ?? []).forEach((e) => db.prepare('INSERT INTO status_events (t, id, name, status) VALUES (?, ?, ?, ?)').run(e.t, e.id, e.name, e.status))
          })
        } catch (e) { log(`netmap: status.json lama tidak terbaca: ${e}`) }
        meta.set('legacy_status', String(Date.now()))
      }

      const state = new Map<string, LiveState>()
      for (const r of db.prepare('SELECT id, data FROM device_status').all() as { id: string; data: string }[]) state.set(r.id, JSON.parse(r.data))
      let probeSeen = Number(meta.get('probe_seen') ?? 0), probeWasStale = false

      const putState = db.prepare('INSERT OR REPLACE INTO device_status (id, data) VALUES (?, ?)')
      const putEvent = db.prepare('INSERT INTO status_events (t, id, name, status) VALUES (?, ?, ?, ?)')
      const putRtt = db.prepare(`INSERT INTO rtt_hourly (id, hour, n, up, rtt_n, rtt_sum, rtt_min, rtt_max) VALUES (?, ?, 1, ?, ?, ?, ?, ?)
        ON CONFLICT(id, hour) DO UPDATE SET n = n + 1, up = up + excluded.up, rtt_n = rtt_n + excluded.rtt_n, rtt_sum = rtt_sum + excluded.rtt_sum,
        rtt_min = CASE WHEN excluded.rtt_min IS NULL THEN rtt_min WHEN rtt_min IS NULL THEN excluded.rtt_min ELSE min(rtt_min, excluded.rtt_min) END,
        rtt_max = CASE WHEN excluded.rtt_max IS NULL THEN rtt_max WHEN rtt_max IS NULL THEN excluded.rtt_max ELSE max(rtt_max, excluded.rtt_max) END`)

      // Terapkan satu putaran hasil (dari ping server atau dari probe)
      const apply = (results: Result[]) => {
        const devs = new Map(targets().map((d) => [d.id, d]))
        const now = Date.now(), hour = Math.floor(now / 3_600_000)
        tx(() => {
          for (const k of [...state.keys()]) if (!devs.has(k)) { state.delete(k); db.prepare('DELETE FROM device_status WHERE id = ?').run(k) }
          for (const r of results) {
            const d = devs.get(r.id)
            if (!d) continue
            const rtt = r.ok && typeof r.rtt === 'number' && Number.isFinite(r.rtt) ? r.rtt : undefined
            putRtt.run(r.id, hour, r.ok ? 1 : 0, rtt === undefined ? 0 : 1, rtt ?? 0, rtt ?? null, rtt ?? null)
            const cur = state.get(r.id)
            if (!cur) { const s: LiveState = { status: r.ok ? 'up' : 'down', rtt, since: now, last: now, fails: r.ok ? 0 : 2 }; state.set(r.id, s); putState.run(r.id, JSON.stringify(s)); continue }
            cur.last = now
            if (r.ok) { cur.rtt = rtt; cur.fails = 0 } else cur.fails++
            const next = r.ok ? 'up' : cur.fails >= 2 ? 'down' : cur.status
            if (next !== cur.status) {
              cur.status = next; cur.since = now
              putEvent.run(now, r.id, d.name, next)
              notify(`${next === 'up' ? '🟢 UP' : '🔴 DOWN'}  ${d.name} (${d.ip})`, log)
            }
            putState.run(r.id, JSON.stringify(cur))
          }
        })
      }

      let running = false
      const tick = async () => {
        if (probeMode) {
          const stale = Date.now() - probeSeen > PROBE_STALE
          if (stale !== probeWasStale && probeSeen) notify(stale ? '⚠️ Probe kampus tidak melapor: status perangkat tidak diketahui' : '✅ Probe kampus melapor lagi', log)
          probeWasStale = stale
          return
        }
        if (running) return
        running = true
        try {
          const queue = targets(), results: Result[] = []
          await Promise.all(Array.from({ length: 8 }, async () => { // maks 8 ping bersamaan
            for (let d = queue.shift(); d; d = queue.shift()) results.push({ id: d.id, ...(await ping(d.ip)) })
          }))
          apply(results)
        } finally { running = false }
      }
      const housekeeping = () => {
        const cut = Math.floor(Date.now() / 3_600_000) - KEEP_HOURS
        db.prepare('DELETE FROM rtt_hourly WHERE hour < ?').run(cut)
        db.prepare('DELETE FROM status_events WHERE seq <= (SELECT MAX(seq) FROM status_events) - ?').run(MAX_EVENTS)
      }
      const timer = setInterval(() => tick().catch((e) => log(String(e))), INTERVAL)
      const hk = setInterval(housekeeping, 3_600_000)
      const first = setTimeout(() => { housekeeping(); tick().catch(() => undefined) }, 3000)
      server.httpServer?.on('close', () => { clearInterval(timer); clearInterval(hk); clearTimeout(first) })

      // GET /api/status → keadaan terkini + 200 kejadian terakhir (login dijaga oleh plugin auth)
      server.middlewares.use('/api/status', (_req, res) => {
        const events = (db.prepare('SELECT t, id, name, status FROM status_events ORDER BY seq DESC LIMIT 200').all() as unknown as StatusEvent[]).reverse()
        const stale = probeMode && Date.now() - probeSeen > PROBE_STALE
        json(res, 200, { devices: stale ? {} : Object.fromEntries(state), events, interval: INTERVAL, now: Date.now(), source: probeMode ? 'probe' : 'server', probeSeen: probeMode ? probeSeen : undefined, stale })
      })

      // GET /api/history/<id>?hours=168 → agregat per jam (uptime & RTT) untuk satu perangkat
      server.middlewares.use('/api/history', (req, res) => {
        const id = decodeURIComponent((req.url ?? '/').split('?')[0].slice(1))
        const hours = Math.min(KEEP_HOURS, Math.max(1, Number(new URLSearchParams((req.url ?? '').split('?')[1]).get('hours')) || 168))
        const from = Math.floor(Date.now() / 3_600_000) - hours
        const rows = db.prepare('SELECT hour, n, up, rtt_n, rtt_sum, rtt_min, rtt_max FROM rtt_hourly WHERE id = ? AND hour > ? ORDER BY hour').all(id, from) as { hour: number; n: number; up: number; rtt_n: number; rtt_sum: number; rtt_min: number | null; rtt_max: number | null }[]
        json(res, 200, rows.map((r) => ({ t: r.hour * 3_600_000, n: r.n, up: r.up, avg: r.rtt_n ? r.rtt_sum / r.rtt_n : null, min: r.rtt_min, max: r.rtt_max })))
      })

      // Probe di LAN kampus (tanpa sesi login; token Bearer)
      server.middlewares.use('/api/probe', async (req, res) => {
        const tok = /^Bearer (.+)$/.exec(String(req.headers.authorization ?? ''))?.[1] ?? ''
        if (!probeMode || !same(tok, probeToken)) return json(res, 401, { error: 'token' })
        const url = (req.url ?? '/').split('?')[0]
        if (req.method === 'GET' && url === '/targets') return json(res, 200, { interval: INTERVAL, targets: targets().map((d) => ({ id: d.id, ip: d.ip })) })
        if (req.method === 'POST' && url === '/report') {
          const b = await body(req, 2_000_000) as { results?: unknown } | null
          const results = Array.isArray(b?.results) ? (b.results as Result[]).filter((r) => r && typeof r.id === 'string' && typeof r.ok === 'boolean').slice(0, 50_000) : null
          if (!results) return json(res, 400, { error: 'results' })
          probeSeen = Date.now(); meta.set('probe_seen', String(probeSeen))
          apply(results)
          return json(res, 200, { ok: true, n: results.length })
        }
        json(res, 404, { error: 'url' })
      })
    },
  }
}
