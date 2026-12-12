import type { IncomingMessage, ServerResponse } from 'node:http'
import type { ServerPlugin } from './host.ts'
import { audit } from './audit.ts'
import { can, reqUser } from './auth.ts'
import { db } from './db.ts'
import { addNotification, mentions } from './notifications.ts'
import { buildGraph, rootCause } from './graph.ts'
import { readTopo } from './metrics/index.ts'

// Alarm dari transisi status perangkat: DOWN membuka alarm (kind 'down'), UP menutupnya otomatis.
// Satu alarm aktif (open/ack) per perangkat. Dipanggil monitor di dalam transaksinya, jadi tanpa tx() sendiri.
export type AlarmState = 'open' | 'ack' | 'resolved'
export interface Alarm { id: number; device: string; name: string; kind: string; opened: number; state: AlarmState; ack_by: string | null; ack_at: number | null; resolved_at: number | null; note: string | null; suppressed: number; parent: number | null; escalations: number; last_escalated: number | null }
const STATES: AlarmState[] = ['open', 'ack', 'resolved']

/** Status 'unknown' (sumber basi) dan nilai lain diabaikan: hanya up/down yang mengubah alarm. suppressed: dibuka saat maintenance (server/maintenance.ts). */
export function onStatus(device: string, name: string, status: string, now = Date.now(), suppressed = false) {
  if (status === 'down') {
    const r = db.prepare(`INSERT INTO alarms (device, name, kind, opened, state, suppressed) SELECT ?, ?, 'down', ?, 'open', ?
      WHERE NOT EXISTS (SELECT 1 FROM alarms WHERE device = ? AND state IN ('open','ack'))`).run(device, name, now, suppressed ? 1 : 0, device)
    if (r.changes) addNotification({ kind: 'alarm', title: `${name} mati`, device, alarmId: Number(r.lastInsertRowid) }, now)
  } else if (status === 'up') {
    const cur = db.prepare("SELECT id, opened, parent, suppressed FROM alarms WHERE device = ? AND state IN ('open','ack')").get(device) as Pick<Alarm, 'id' | 'opened' | 'parent' | 'suppressed'> | undefined
    db.prepare("UPDATE alarms SET state = 'resolved', resolved_at = ? WHERE device = ? AND state IN ('open','ack')").run(now, device)
    // Anak ikut pulih bersama akarnya, maintenance diam: tidak perlu baris sendiri
    if (name && cur && cur.parent === null && !cur.suppressed) addNotification({ kind: 'system', title: `${name} pulih`, body: `Mati ${Math.max(1, Math.round((now - cur.opened) / 60_000))} menit`, device, alarmId: cur.id }, now)
  }
}

/** Korelasi root cause atas alarm aktif (perangkat DOWN): alarm anak diberi parent = id alarm akarnya, akar/alarm sendiri parent NULL.
 *  Dijalankan ulang tiap putaran, jadi anak jadi akar lagi bila akarnya pulih. Hasil: perangkat anak → perangkat akar, dan topologi. */
export function correlate() {
  const active = db.prepare("SELECT id, device, parent FROM alarms WHERE state IN ('open','ack')").all() as { id: number; device: string; parent: number | null }[]
  const topo = readTopo()
  if (!active.length) return { parent: new Map<string, string>(), topo }
  const devices = { features: topo.devices.map((p) => ({ properties: p })) }
  const { parent } = rootCause(buildGraph(devices, topo.links), devices, active.map((a) => a.device))
  const idOf = new Map(active.map((a) => [a.device, a.id]))
  const set = db.prepare('UPDATE alarms SET parent = ? WHERE id = ?')
  for (const a of active) {
    const p = idOf.get(parent.get(a.device) ?? '') ?? null
    if (p !== a.parent) set.run(p, a.id)
  }
  return { parent, topo }
}

/** Eskalasi: alarm open (bukan ack), tidak suppressed, bukan anak (parent NULL), sudah lebih dari min menit sejak dibuka
 *  dan sejak eskalasi terakhir, maksimal 3 kali. Menaikkan escalations dan mengembalikan alarm yang perlu dikirim ulang. min <= 0: mati. */
export const MAX_ESCALATIONS = 3
export function escalate(min: number, now = Date.now()) {
  if (!(min > 0)) return []
  const cut = now - min * 60_000
  const rows = db.prepare(`SELECT * FROM alarms WHERE state = 'open' AND suppressed = 0 AND parent IS NULL AND escalations < ?
    AND opened <= ? AND (last_escalated IS NULL OR last_escalated <= ?)`).all(MAX_ESCALATIONS, cut, cut) as unknown as Alarm[]
  const set = db.prepare('UPDATE alarms SET escalations = escalations + 1, last_escalated = ? WHERE id = ?')
  for (const a of rows) { set.run(now, a.id); a.escalations++; a.last_escalated = now }
  return rows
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
        const cur = db.prepare('SELECT state, name, device, note FROM alarms WHERE id = ?').get(id) as { state: AlarmState; name: string; device: string; note: string | null } | undefined
        if (!cur) return json(res, 404, { error: 'tidak ada' })
        if (m[2] === 'ack') {
          if (cur.state !== 'open') return json(res, 409, { error: `alarm sudah ${cur.state}` })
          if (db.prepare("UPDATE alarms SET state = 'ack', ack_by = ?, ack_at = ? WHERE id = ? AND state = 'open'").run(user!.name, Date.now(), id).changes) audit(user, 'alarm.ack', `#${id} ${cur.name}`)
        } else {
          const b = await body(req)
          if (!b) return json(res, 413, { error: 'terlalu besar' })
          if (typeof b.note !== 'string' || b.note.length > 500) return json(res, 400, { error: 'note: teks maks 500 karakter' })
          db.prepare('UPDATE alarms SET note = ? WHERE id = ?').run(b.note.trim() || null, id)
          audit(user, 'alarm.catatan', `#${id} ${cur.name}`, b.note.trim() || null)
          mentions(b.note, user!, { id, name: cur.name, device: cur.device }, cur.note ?? '')
        }
        json(res, 200, db.prepare('SELECT * FROM alarms WHERE id = ?').get(id))
      })
    },
  }
}
