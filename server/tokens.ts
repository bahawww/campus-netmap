import { createHash, randomBytes } from 'node:crypto'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { ServerPlugin } from './host.ts'
import { audit } from './audit.ts'
import { reqUser, type Role, type User } from './auth.ts'
import { db } from './db.ts'

// Token akses API per pengguna (dipakai MCP /mcp lewat header Authorization: Bearer).
// Token hanya ditampilkan sekali saat dibuat; database menyimpan sha256-nya (token acak 32 byte, jadi hash cepat cukup, seperti sesi).
// Hak token = peran pengguna saat ini (viewer hanya baca), bisa dipersempit jadi baca saja. Akun nonaktif/dihapus = token mati.
//
// Tabel dibuat dengan IF NOT EXISTS, bukan lewat MIGRATIONS di db.ts: beberapa cabang menambah migrasi bersamaan,
// dan nomor user_version yang sama dari dua cabang bisa membuat salah satu migrasi terlewat di database yang sudah jalan.
db.exec(`CREATE TABLE IF NOT EXISTS api_tokens (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  prefix TEXT NOT NULL,
  hash TEXT NOT NULL UNIQUE,
  scope TEXT NOT NULL CHECK (scope IN ('read','write')),
  created INTEGER NOT NULL,
  expires INTEGER,
  last_used INTEGER,
  revoked INTEGER
);
CREATE INDEX IF NOT EXISTS api_tokens_user ON api_tokens (user_id);`)

export const TOKEN_PREFIX = 'nmt_'
export const MAX_TOKENS = 10 // token aktif per pengguna
export const TOKEN_DAYS = [30, 90, 365] as const
export type Scope = 'read' | 'write'
export interface TokenRow { id: number; name: string; prefix: string; scope: Scope; created: number; expires: number | null; last_used: number | null }
export interface TokenUser extends User { scope: Scope; tokenId: number }

const sha = (s: string) => createHash('sha256').update(s).digest('hex')
const TOKEN_RE = /^nmt_[A-Za-z0-9_-]{43}$/

export const canWrite = (u: TokenUser) => u.scope === 'write' && u.role !== 'viewer'

export const tokens = {
  list: (userId: number, now = Date.now()) =>
    db.prepare('SELECT id, name, prefix, scope, created, expires, last_used FROM api_tokens WHERE user_id = ? AND revoked IS NULL AND (expires IS NULL OR expires > ?) ORDER BY created DESC')
      .all(userId, now) as unknown as TokenRow[],
  /** Buat token baru. Hasil berisi token mentah: tampilkan sekali, jangan disimpan di mana pun. */
  create(userId: number, name: string, scope: Scope, days: number | null, now = Date.now()) {
    const raw = TOKEN_PREFIX + randomBytes(32).toString('base64url')
    const prefix = raw.slice(0, TOKEN_PREFIX.length + 6)
    const expires = days ? now + days * 86_400_000 : null
    const id = Number(db.prepare('INSERT INTO api_tokens (user_id, name, prefix, hash, scope, created, expires) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(userId, name, prefix, sha(raw), scope, now, expires).lastInsertRowid)
    return { id, token: raw, prefix, name, scope, created: now, expires }
  },
  /** Cabut token milik userId. Hasil: apakah ada token aktif yang dicabut. */
  revoke: (userId: number, id: number, now = Date.now()) =>
    db.prepare('UPDATE api_tokens SET revoked = ? WHERE id = ? AND user_id = ? AND revoked IS NULL').run(now, id, userId).changes > 0,
  /** Token mentah → pengguna (aktif) + scope, atau null. */
  verify(raw: string, now = Date.now()): TokenUser | null {
    if (!TOKEN_RE.test(raw)) return null
    const r = db.prepare(`SELECT t.id AS tokenId, t.scope, t.last_used, u.id, u.username, u.name, u.role FROM api_tokens t JOIN users u ON u.id = t.user_id
      WHERE t.hash = ? AND t.revoked IS NULL AND (t.expires IS NULL OR t.expires > ?) AND u.disabled = 0`).get(sha(raw), now) as (TokenUser & { last_used: number | null }) | undefined
    if (!r) return null
    if (!r.last_used || now - r.last_used > 60_000) db.prepare('UPDATE api_tokens SET last_used = ? WHERE id = ?').run(now, r.tokenId) // cukup per menit
    return { id: r.id, username: r.username, name: r.name, role: r.role as Role, scope: r.scope, tokenId: r.tokenId }
  },
}

/** Ambil token dari header Authorization: Bearer <token>. */
export const bearerOf = (req: IncomingMessage) => /^Bearer\s+(\S+)\s*$/i.exec(req.headers.authorization ?? '')?.[1] ?? null

const json = (res: ServerResponse, code: number, v: unknown) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(v)) }
const body = (req: IncomingMessage) => new Promise<Record<string, unknown> | null>((done) => {
  let b = ''
  req.on('data', (c) => { if (b.length <= 2000) b += c; if (b.length > 2000) { b = ''; done(null) } })
  req.on('end', () => { try { const o = JSON.parse(b || '{}'); done(o && typeof o === 'object' && !Array.isArray(o) ? o : null) } catch { done(null) } })
  req.on('close', () => done(null))
})

// Akun saya → Token akses agen (sesi login biasa, Origin sudah dicek gerbang auth):
// GET /api/account/tokens · POST /api/account/tokens {name, days: 30|90|365|null, readOnly} · DELETE /api/account/tokens/<id>
// Pembuatan token sengaja tanpa Idempotency-Key: respons berisi token mentah dan tidak boleh tersimpan di tabel idem.
export function apiTokens(): ServerPlugin {
  return {
    name: 'netmap-api-tokens',
    install(server) {
      server.middlewares.use('/api/account/tokens', async (req, res) => {
        const user = reqUser(req)
        if (!user) return json(res, 401, { ok: false, message: 'Belum masuk' })
        const path = (req.url ?? '/').split('?')[0]
        if (path === '/' && req.method === 'GET') return json(res, 200, tokens.list(user.id))
        if (path === '/' && req.method === 'POST') {
          const b = await body(req)
          if (!b) return json(res, 400, { ok: false, message: 'Body JSON tidak valid' })
          const name = String(b.name ?? '').trim()
          if (!name || name.length > 60) return json(res, 400, { ok: false, message: 'Nama token wajib, maks 60 karakter' })
          const days = b.days === null ? null : Number(b.days ?? 90)
          if (days !== null && !(TOKEN_DAYS as readonly number[]).includes(days)) return json(res, 400, { ok: false, message: 'Masa berlaku: 30, 90, 365 hari, atau tanpa batas' })
          if (tokens.list(user.id).length >= MAX_TOKENS) return json(res, 400, { ok: false, message: `Maksimal ${MAX_TOKENS} token aktif. Cabut yang tidak dipakai.` })
          const scope: Scope = b.readOnly === true || user.role === 'viewer' ? 'read' : 'write'
          const t = tokens.create(user.id, name, scope, days)
          audit(user, 'token.buat', name, `${t.prefix}… ${scope}${days ? `, ${days} hari` : ''}`)
          return json(res, 200, { ok: true, ...t })
        }
        const m = /^\/(\d{1,12})$/.exec(path)
        if (m && req.method === 'DELETE') {
          const id = Number(m[1])
          const row = tokens.list(user.id).find((t) => t.id === id)
          if (!row || !tokens.revoke(user.id, id)) return json(res, 404, { ok: false, message: 'Token tidak ada' })
          audit(user, 'token.cabut', row.name, `${row.prefix}…`)
          return json(res, 200, { ok: true })
        }
        json(res, path === '/' || m ? 405 : 404, { ok: false, message: 'Tidak didukung' })
      })
    },
  }
}
