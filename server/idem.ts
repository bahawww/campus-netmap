import type { IncomingMessage, ServerResponse } from 'node:http'
import { db } from './db.ts'

// Retry klien setelah timeout tidak boleh menulis dua kali: respons 2xx disimpan 10 menit, kunci sama dijawab ulang tanpa tulis.
const TTL = 10 * 60_000
const MAX_KEY = 128

// Inti idempotensi tanpa HTTP (dipakai juga MCP apply_changes dengan "<id pengguna> <token rencana>" sebagai kunci).
// Pemanggil wajib memasukkan id pengguna ke key supaya kunci yang sama dari akun lain tidak memutar ulang respons.
// key null = tanpa idempotensi. Hasil: [status, body, replayed]; replayed = jawaban tersimpan, tanpa menulis lagi.
// write harus sinkron (node:sqlite sinkron): cek kunci dan tulis tidak bisa disela request lain.
// write mengembalikan [status, body]; status >= 300 (galat validasi, izin) tidak disimpan supaya retry dievaluasi ulang.
export function idemRun(route: string, key: string | null, write: () => [number, unknown]): [number, unknown, boolean] {
  const k = key === null ? null : `${route} ${key}`
  if (k) {
    const hit = db.prepare('SELECT status, body FROM idem WHERE k = ? AND t > ?').get(k, Date.now() - TTL) as { status: number; body: string } | undefined
    if (hit) return [hit.status, JSON.parse(hit.body), true]
  }
  const [status, out] = write()
  if (k && status < 300) {
    const now = Date.now()
    db.prepare('DELETE FROM idem WHERE t <= ?').run(now - TTL)
    db.prepare('INSERT OR REPLACE INTO idem (k, t, status, body) VALUES (?, ?, ?, ?)').run(k, now, status, JSON.stringify(out))
  }
  return [status, out, false]
}

export function idempotent(req: IncomingMessage, res: ServerResponse, route: string, write: () => [number, unknown]) {
  const h = req.headers['idempotency-key']
  if (h !== undefined && (typeof h !== 'string' || !h || h.length > MAX_KEY)) return void send(res, 400, { error: 'Idempotency-Key tidak valid' })
  // Kunci dicakup per pengguna: kunci yang sama dari akun lain tidak boleh memutar ulang respons akun ini.
  const uid = (req as { user?: { id?: number } }).user?.id ?? 0
  const [status, out, replayed] = idemRun(route, typeof h === 'string' ? `${uid} ${h}` : null, write)
  if (replayed) { res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', 'idempotent-replayed': 'true' }); return void res.end(JSON.stringify(out)) }
  send(res, status, out)
}

const send = (res: ServerResponse, code: number, v: unknown) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(v)) }
