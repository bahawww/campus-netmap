import type { IncomingMessage, ServerResponse } from 'node:http'
import { db } from './db.ts'

// Retry klien setelah timeout tidak boleh menulis dua kali: respons 2xx disimpan 10 menit, kunci sama dijawab ulang tanpa tulis.
const TTL = 10 * 60_000
const MAX_KEY = 128

// write harus sinkron (node:sqlite sinkron): cek kunci dan tulis tidak bisa disela request lain.
// write mengembalikan [status, body]; status >= 300 (galat validasi, izin) tidak disimpan supaya retry dievaluasi ulang.
export function idempotent(req: IncomingMessage, res: ServerResponse, route: string, write: () => [number, unknown]) {
  const h = req.headers['idempotency-key']
  if (h !== undefined && (typeof h !== 'string' || !h || h.length > MAX_KEY)) return void send(res, 400, { error: 'Idempotency-Key tidak valid' })
  // Kunci dicakup per pengguna: kunci yang sama dari akun lain tidak boleh memutar ulang respons akun ini.
  const uid = (req as { user?: { id?: number } }).user?.id ?? 0
  const key = typeof h === 'string' ? `${route} ${uid} ${h}` : null
  if (key) {
    const hit = db.prepare('SELECT status, body FROM idem WHERE k = ? AND t > ?').get(key, Date.now() - TTL) as { status: number; body: string } | undefined
    if (hit) { res.writeHead(hit.status, { 'content-type': 'application/json', 'cache-control': 'no-store', 'idempotent-replayed': 'true' }); return void res.end(hit.body) }
  }
  const [status, out] = write()
  if (key && status < 300) {
    const now = Date.now()
    db.prepare('DELETE FROM idem WHERE t <= ?').run(now - TTL)
    db.prepare('INSERT OR REPLACE INTO idem (k, t, status, body) VALUES (?, ?, ?, ?)').run(key, now, status, JSON.stringify(out))
  }
  send(res, status, out)
}

const send = (res: ServerResponse, code: number, v: unknown) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(v)) }
