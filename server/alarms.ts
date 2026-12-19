import type { ServerPlugin } from './host.ts'
import { json } from './http.ts'
import { audit } from './audit.ts'
import { can, reqUser } from './auth.ts'
import { db } from './db.ts'
import { addNotification } from './notifications.ts'
import { buildGraph, rootCause } from './graph.ts'
import { readTopo } from './metrics/index.ts'

// Alarm dari transisi status perangkat: DOWN membuka alarm (kind 'down'), UP menutupnya otomatis.
// Satu alarm aktif (open/ack) per perangkat. Dipanggil monitor di dalam transaksinya, jadi tanpa tx() sendiri.
export type AlarmState = 'open' | 'ack' | 'resolved'
export interface Alarm { id: number; device: string; name: string; kind: string; opened: number; state: AlarmState; ack_by: string | null; ack_at: number | null; resolved_at: number | null; parent: number | null }
const STATES: AlarmState[] = ['open', 'ack', 'resolved']

/** Status 'unknown' (sumber basi) dan nilai lain diabaikan: hanya up/down yang mengubah alarm. */
export function onStatus(device: string, name: string, status: string, now = Date.now()) {
  if (status === 'down') {
    const r = db.prepare(`INSERT INTO alarms (device, name, kind, opened, state) SELECT ?, ?, 'down', ?, 'open'
      WHERE NOT EXISTS (SELECT 1 FROM alarms WHERE device = ? AND state IN ('open','ack'))`).run(device, name, now, device)
    if (r.changes) addNotification({ kind: 'alarm', title: `${name} mati`, device, alarmId: Number(r.lastInsertRowid) }, now)
  } else if (status === 'up') {
    const cur = db.prepare("SELECT id, opened, parent FROM alarms WHERE device = ? AND state IN ('open','ack')").get(device) as Pick<Alarm, 'id' | 'opened' | 'parent'> | undefined
    db.prepare("UPDATE alarms SET state = 'resolved', resolved_at = ? WHERE device = ? AND state IN ('open','ack')").run(now, device)
    // Anak ikut pulih bersama akarnya: tidak perlu baris sendiri
    if (name && cur && cur.parent === null) addNotification({ kind: 'system', title: `${name} pulih`, body: `Mati ${Math.max(1, Math.round((now - cur.opened) / 60_000))} menit`, device, alarmId: cur.id }, now)
  }
}

/** Korelasi root cause atas alarm aktif (perangkat DOWN): alarm anak diberi parent = id alarm akarnya, akar/alarm sendiri parent NULL.
 *  Dijalankan ulang tiap putaran, jadi anak jadi akar lagi bila akarnya pulih. Hasil: perangkat anak → perangkat akar, dan topologi. */
const CAUSE_GRACE_MS = 5 * 60_000
export function correlate() {
  const active = db.prepare("SELECT id, device, parent, opened FROM alarms WHERE state IN ('open','ack')").all() as { id: number; device: string; parent: number | null; opened: number }[]
  const topo = readTopo()
  if (!active.length) return { parent: new Map<string, string>(), topo }
  const devices = { features: topo.devices.map((p) => ({ properties: p })) }
  const { parent } = rootCause(buildGraph(devices, topo.links), devices, active.map((a) => a.device))
  const byDevice = new Map(active.map((a) => [a.device, a]))
  const set = db.prepare('UPDATE alarms SET parent = ? WHERE id = ?')
  for (const a of active) {
    const pa = byDevice.get(parent.get(a.device) ?? '')
    // Sebab tidak boleh datang sesudah akibat: akar yang mati jauh setelah anak ini (lewat tenggang) bukan penyebabnya
    const p = pa && pa.opened <= a.opened + CAUSE_GRACE_MS ? pa.id : null
    if (p === null) parent.delete(a.device)
    if (p !== a.parent) set.run(p, a.id)
  }
  return { parent, topo }
}

export const listAlarms = (states: AlarmState[], limit: number) =>
  db.prepare(`SELECT id, device, name, kind, opened, state, ack_by, ack_at, resolved_at, parent FROM alarms WHERE state IN (${states.map(() => '?').join(',')}) ORDER BY opened DESC, id DESC LIMIT ?`).all(...states, limit) as unknown as Alarm[]

// GET /api/alarms?state=open,ack&limit=100 (viewer) · POST /api/alarms/<id>/ack (editor)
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
        const m = /^\/(\d{1,15})\/ack$/.exec(path)
        if (req.method !== 'POST' || !m) return json(res, 404, { error: 'url' })
        const user = reqUser(req)
        if (!can(user, 'editor')) return json(res, 403, { error: 'Hanya editor' })
        const id = Number(m[1])
        const cur = db.prepare('SELECT state, name FROM alarms WHERE id = ?').get(id) as { state: AlarmState; name: string } | undefined
        if (!cur) return json(res, 404, { error: 'tidak ada' })
        if (cur.state !== 'open') return json(res, 409, { error: `alarm sudah ${cur.state}` })
        if (db.prepare("UPDATE alarms SET state = 'ack', ack_by = ?, ack_at = ? WHERE id = ? AND state = 'open'").run(user!.name, Date.now(), id).changes) audit(user, 'alarm.ack', `#${id} ${cur.name}`)
        json(res, 200, db.prepare('SELECT id, device, name, kind, opened, state, ack_by, ack_at, resolved_at, parent FROM alarms WHERE id = ?').get(id))
      })
    },
  }
}
