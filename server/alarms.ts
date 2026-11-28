import type { IncomingMessage, ServerResponse } from 'node:http'
import type { ServerPlugin } from './host.ts'
import { can, reqUser } from './auth.ts'
import { db } from './db.ts'

// Alarm dari transisi status perangkat: DOWN membuka alarm (kind 'down'), UP menutupnya otomatis.
// Satu alarm aktif (open/ack) per perangkat. Dipanggil monitor di dalam transaksinya, jadi tanpa tx() sendiri.
export type AlarmState = 'open' | 'ack' | 'resolved'
export interface Alarm { id: number; device: string; name: string; kind: string; opened: number; state: AlarmState; ack_by: string | null; ack_at: number | null; resolved_at: number | null; note: string | null; suppressed: number }
const STATES: AlarmState[] = ['open', 'ack', 'resolved']

/** Status 'unknown' (sumber basi) dan nilai lain diabaikan: hanya up/down yang mengubah alarm. suppressed: dibuka saat maintenance (server/maintenance.ts). */
export function onStatus(device: string, name: string, status: string, now = Date.now(), suppressed = false) {
  if (status === 'down') db.prepare(`INSERT INTO alarms (device, name, kind, opened, state, suppressed) SELECT ?, ?, 'down', ?, 'open', ?
    WHERE NOT EXISTS (SELECT 1 FROM alarms WHERE device = ? AND state IN ('open','ack'))`).run(device, name, now, suppressed ? 1 : 0, device)
  else if (status === 'up') db.prepare("UPDATE alarms SET state = 'resolved', resolved_at = ? WHERE device = ? AND state IN ('open','ack')").run(now, device)
}

export const listAlarms = (states: AlarmState[], limit: number) =>
  db.prepare(`SELECT * FROM alarms WHERE state IN (${states.map(() => '?').join(',')}) ORDER BY opened DESC, id DESC LIMIT ?`).all(...states, limit) as unknown as Alarm[]

// Badan > 10KB: selesai dengan null (dijawab 413), tidak menggantung
export const body = (req: IncomingMessage) => new Promise<Record<string, unknown> | null>((done) => {
  let b = ''
  req.on('data', (c) => { if (b.length <= 10_000) b += c; if (b.length > 10_000) { b = ''; done(null) } })
  req.on('end', () => { try { done(JSON.parse(b || '{}')) } catch { done({}) } })
  req.on('close', () => done({}))
})
export const json = (res: ServerResponse, code: number, v: unknown) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(v)) }

// GET /api/alarms?state=open,ack&limit=100 (viewer) · POST /api/alarms/<id>/ack · POST /api/alarms/<id>/note {note} (editor)
export function alarms(): ServerPlugin {
  return {
    name: 'netmap-alarms',
    install(server) {
      server.middlewares.use('/api/alarms', async (req, res) => {
        const [path, qs] = (req.url ?? '/').split('?')
        if (req.method === 'GET' && path === '/') {
          const q = new URLSearchParams(qs)
          const states = (q.get('state') || STATES.join(',')).split(',') as AlarmState[]
          if (!states.every((s) => STATES.includes(s))) return json(res, 400, { error: 'state' })
          const limit = q.has('limit') ? Number(q.get('limit')) : 100
          if (!Number.isInteger(limit) || limit < 1 || limit > 500) return json(res, 400, { error: 'limit 1–500' })
          return json(res, 200, listAlarms(states, limit))
        }
        const m = /^\/(\d{1,15})\/(ack|note)$/.exec(path)
        if (req.method !== 'POST' || !m) return json(res, 404, { error: 'url' })
        const user = reqUser(req)
        if (!can(user, 'editor')) return json(res, 403, { error: 'Hanya editor' })
        const id = Number(m[1])
        const cur = db.prepare('SELECT state FROM alarms WHERE id = ?').get(id) as { state: AlarmState } | undefined
        if (!cur) return json(res, 404, { error: 'tidak ada' })
        if (m[2] === 'ack') {
          if (cur.state !== 'open') return json(res, 409, { error: `alarm sudah ${cur.state}` })
          db.prepare("UPDATE alarms SET state = 'ack', ack_by = ?, ack_at = ? WHERE id = ? AND state = 'open'").run(user!.name, Date.now(), id)
        } else {
          const b = await body(req)
          if (!b) return json(res, 413, { error: 'terlalu besar' })
          if (typeof b.note !== 'string' || b.note.length > 500) return json(res, 400, { error: 'note: teks maks 500 karakter' })
          db.prepare('UPDATE alarms SET note = ? WHERE id = ?').run(b.note.trim() || null, id)
        }
        json(res, 200, db.prepare('SELECT * FROM alarms WHERE id = ?').get(id))
      })
    },
  }
}
