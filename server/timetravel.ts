import type { ServerResponse } from 'node:http'
import type { ServerPlugin } from './host.ts'
import { db } from './db.ts'
import { readTopo } from './metrics/index.ts'

// Putar ulang status peta: status tiap perangkat pada waktu t direkonstruksi dari status_events (event terakhir <= t per id).
// Perangkat tanpa event sebelum t = 'unknown'. Retensi status_events mengikuti KEEP_HOURS di server/monitor.ts.
export type PastStatus = 'up' | 'down' | 'unknown'
export interface StatusRange { oldest: number | null; newest: number | null }
export interface StatusMark { t: number; status: 'up' | 'down' }
const MAX_MARKS = 2000

export function statusRange(): StatusRange {
  const r = db.prepare('SELECT MIN(t) oldest, MAX(t) newest FROM status_events').get() as { oldest: number | null; newest: number | null }
  return { oldest: r.oldest, newest: r.newest }
}

/** Validasi t; string = pesan 400. Batas: event tertua sampai sekarang. */
export function parseAt(qs: string, range: StatusRange, now = Date.now()): number | string {
  const raw = new URLSearchParams(qs).get('t') ?? ''
  const t = Number(raw)
  if (!/^\d{1,15}$/.test(raw) || !Number.isSafeInteger(t)) return 't wajib berupa milidetik epoch'
  if (t > now) return 't di masa depan'
  if (range.oldest === null) return 'belum ada riwayat status'
  if (t < range.oldest) return 't lebih tua dari riwayat tertua'
  return t
}

export function statusAt(ids: string[], t: number): Record<string, PastStatus> {
  const rows = db.prepare(`SELECT id, status FROM (SELECT id, status, ROW_NUMBER() OVER (PARTITION BY id ORDER BY t DESC, seq DESC) r
    FROM status_events WHERE t <= ?) WHERE r = 1`).all(t) as { id: string; status: 'up' | 'down' }[]
  const last = new Map(rows.map((r) => [r.id, r.status]))
  return Object.fromEntries(ids.map((id) => [id, last.get(id) ?? 'unknown']))
}

// Penanda event di slider: yang terbaru dulu dipotong MAX_MARKS supaya respons tetap kecil
export const statusMarks = (): StatusMark[] =>
  (db.prepare('SELECT t, status FROM status_events ORDER BY t DESC, seq DESC LIMIT ?').all(MAX_MARKS) as unknown as StatusMark[]).reverse()

const json = (res: ServerResponse, code: number, v: unknown) => { res.writeHead(code, { 'content-type': 'application/json', 'cache-control': 'no-store' }); res.end(JSON.stringify(v)) }

// GET /api/status/at?t=<ms> dan GET /api/status/range (viewer: gerbang login sudah di depan semua /api)
export function timeTravel(): ServerPlugin {
  return {
    name: 'netmap-timetravel',
    install(server) {
      server.middlewares.use('/api/status', (req, res, next) => {
        const [path, qs = ''] = (req.url ?? '/').split('?')
        if (path !== '/at' && path !== '/range') return next()
        if (req.method !== 'GET') return json(res, 405, { error: 'method' })
        const range = statusRange()
        if (path === '/range') return json(res, 200, { ...range, now: Date.now(), marks: statusMarks() })
        const t = parseAt(qs, range)
        if (typeof t === 'string') return json(res, 400, { error: t, ...range })
        json(res, 200, { t, devices: statusAt(readTopo().devices.map((d) => d.id), t) })
      })
    },
  }
}
