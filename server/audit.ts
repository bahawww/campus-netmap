import type { IncomingMessage, ServerResponse } from 'node:http'
import type { ServerPlugin } from './host.ts'
import { db } from './db.ts'

// Log audit: siapa melakukan apa (login, pengguna, versi, alarm, maintenance, backup, sesi edit peta). Disimpan 180 hari.
// Tidak meng-import auth.ts (auth.ts meng-import file ini): pengguna dibaca dari req.user secara struktural.
export const KEEP_DAYS = 180
export interface AuditEntry { seq: number; t: number; user: string | null; action: string; target: string | null; detail: string | null }
type Who = IncomingMessage | { username: string } | string | null

const nameOf = (who: Who) =>
  who === null ? 'sistem' : typeof who === 'string' ? who : 'username' in who ? who.username : (who as { user?: { username: string } | null }).user?.username ?? null
const json = (res: ServerResponse, code: number, v: unknown) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(v)) }
const cap = (s: string | null | undefined, n: number) => (s == null || s === '' ? null : String(s).slice(0, n))

/** Catat satu aksi. Gagal menulis tidak menggagalkan aksi aslinya (hanya dilog ke konsol). */
export function audit(who: Who, action: string, target?: string | null, detail?: string | null, now = Date.now()) {
  try {
    db.prepare('INSERT INTO audit (t, user, action, target, detail) VALUES (?, ?, ?, ?, ?)').run(now, cap(nameOf(who), 64), action, cap(target, 200), cap(detail, 500))
  } catch (e) { console.error('netmap: audit gagal', e) }
}

export const pruneAudit = (now = Date.now()) => db.prepare('DELETE FROM audit WHERE t < ?').run(now - KEEP_DAYS * 86_400_000).changes

export const listAudit = (limit: number, before?: number) =>
  db.prepare(`SELECT * FROM audit ${before ? 'WHERE seq < ?' : ''} ORDER BY seq DESC LIMIT ?`).all(...(before ? [before, limit] : [limit])) as unknown as AuditEntry[]

// GET /api/audit?limit=1..500&before=<seq> → entri terbaru dulu · GET /api/audit/users → pengguna asli + aktivitas terakhir. Hanya admin.
export function auditLog(): ServerPlugin {
  return {
    name: 'netmap-audit',
    install(server) {
      server.middlewares.use('/api/audit', (req, res) => {
        const [path, qs] = (req.url ?? '/').split('?')
        if (req.method !== 'GET') return json(res, 405, { error: 'method' })
        const user = (req as { user?: { role: string } | null }).user
        if (user?.role !== 'admin') return json(res, 403, { error: 'Hanya admin' })
        if (path === '/users') {
          const users = db.prepare(`SELECT u.id, u.username, u.name, u.role, u.disabled, u.created, (SELECT MAX(t) FROM audit a WHERE a.user = u.username) AS last
            FROM users u ORDER BY u.username`).all()
          const failed = Number((db.prepare("SELECT COUNT(*) AS n FROM audit WHERE action = 'login.gagal' AND t > ?").get(Date.now() - 86_400_000) as { n: number }).n)
          return json(res, 200, { users, failed })
        }
        if (path !== '/') return json(res, 404, { error: 'url' })
        const q = new URLSearchParams(qs)
        const limit = q.has('limit') ? Number(q.get('limit')) : 100
        if (!Number.isInteger(limit) || limit < 1 || limit > 500) return json(res, 400, { error: 'limit 1–500' })
        const before = q.has('before') ? Number(q.get('before')) : undefined
        if (before !== undefined && (!Number.isSafeInteger(before) || before < 1)) return json(res, 400, { error: 'before: seq bilangan bulat positif' })
        json(res, 200, listAudit(limit, before))
      })
    },
  }
}
