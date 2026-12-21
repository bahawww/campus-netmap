import type { ServerPlugin } from './host.ts'
import { body, json } from './http.ts'
import { audit } from './audit.ts'
import { can, reqUser } from './auth.ts'
import { db } from './db.ts'
import { addNotification } from './notifications.ts'
import { buildGraph, rootCause } from './graph.ts'
import { readTopo } from './metrics/index.ts'
import { isInMaintenance } from './maintenance.ts'
import { checkEscalations, dispatchAlert, hasAlertChannels } from './alertOut.ts'

// Alarm dari transisi status perangkat: DOWN membuka alarm (kind 'down'), UP menutupnya otomatis.
// Satu alarm aktif (open/ack) per perangkat. Dipanggil monitor di dalam transaksinya, jadi tanpa tx() sendiri.
export type AlarmState = 'open' | 'ack' | 'resolved'
export interface Alarm {
  id: number
  device: string
  name: string
  kind: string
  opened: number
  state: AlarmState
  ack_by: string | null
  ack_at: number | null
  resolved_at: number | null
  parent: number | null
  note: string | null
  suppressed: number
}
const STATES: AlarmState[] = ['open', 'ack', 'resolved']
const SELECT_COLS = 'id, device, name, kind, opened, state, ack_by, ack_at, resolved_at, parent, note, suppressed'

const buildingOf = (deviceId: string): string | undefined => {
  const b = readTopo().devices.find((d) => d.id === deviceId)?.building
  return b || undefined
}

function scheduleOpenAlert(alarmId: number, opened: number, building: string | undefined) {
  if (!hasAlertChannels()) return
  queueMicrotask(() => {
    const row = db.prepare(`SELECT a.id, a.device, a.name, a.opened, a.state, a.parent, a.suppressed,
        (SELECT COUNT(*) FROM alarms c WHERE c.parent = a.id AND c.state != 'resolved') AS affected
      FROM alarms a WHERE a.id = ?`).get(alarmId) as { id: number; device: string; name: string; opened: number; state: AlarmState; parent: number | null; suppressed: number; affected: number } | undefined
    if (!row || row.suppressed || row.parent !== null || row.state === 'resolved') return
    void dispatchAlert({
      type: 'open',
      alarmId: row.id,
      device: row.device,
      name: row.name,
      state: row.state,
      opened: row.opened,
      parent: row.parent,
      suppressed: row.suppressed,
      affected: row.affected,
      building,
      at: opened,
    })
  })
}

/** Status 'unknown' (sumber basi) dan nilai lain diabaikan: hanya up/down yang mengubah alarm. */
export function onStatus(device: string, name: string, status: string, now = Date.now()) {
  if (status === 'down') {
    const bld = buildingOf(device)
    const suppressed = isInMaintenance(device, bld, now) ? 1 : 0
    const r = db.prepare(`INSERT INTO alarms (device, name, kind, opened, state, suppressed) SELECT ?, ?, 'down', ?, 'open', ?
      WHERE NOT EXISTS (SELECT 1 FROM alarms WHERE device = ? AND state IN ('open','ack'))`).run(device, name, now, suppressed, device)
    if (r.changes) {
      const alarmId = Number(r.lastInsertRowid)
      addNotification({ kind: 'alarm', title: `${name} mati`, device, alarmId }, now)
      if (!suppressed) scheduleOpenAlert(alarmId, now, bld)
    }
  } else if (status === 'up') {
    const cur = db.prepare("SELECT id, opened, parent, suppressed FROM alarms WHERE device = ? AND state IN ('open','ack')").get(device) as Pick<Alarm, 'id' | 'opened' | 'parent' | 'suppressed'> | undefined
    db.prepare("UPDATE alarms SET state = 'resolved', resolved_at = ? WHERE device = ? AND state IN ('open','ack')").run(now, device)
    // Anak ikut pulih bersama akarnya: tidak perlu baris sendiri
    if (name && cur && cur.parent === null) {
      addNotification({ kind: 'system', title: `${name} pulih`, body: `Mati ${Math.max(1, Math.round((now - cur.opened) / 60_000))} menit`, device, alarmId: cur.id }, now)
      if (!cur.suppressed && hasAlertChannels()) {
        const bld = buildingOf(device)
        queueMicrotask(() => {
          void dispatchAlert({
            type: 'resolve',
            alarmId: cur.id,
            device,
            name,
            state: 'resolved',
            opened: cur.opened,
            parent: null,
            suppressed: 0,
            affected: 0,
            building: bld,
            at: now,
          })
        })
      }
    }
  }
}

/** Korelasi root cause atas alarm aktif (perangkat DOWN): alarm anak diberi parent = id alarm akarnya, akar/alarm sendiri parent NULL.
 *  Ikut memasukkan ketergantungan daya UPS (`poweredBy`) tanpa membentuk jembatan jalur data palsu di graf jaringan.
 *  Dijalankan ulang tiap putaran, jadi anak jadi akar lagi bila akarnya pulih. Hasil: perangkat anak ke perangkat akar, dan topologi. */
const CAUSE_GRACE_MS = 5 * 60_000
export function correlate() {
  const active = db.prepare("SELECT id, device, parent, opened FROM alarms WHERE state IN ('open','ack')").all() as { id: number; device: string; parent: number | null; opened: number }[]
  const topo = readTopo()
  if (!active.length) return { parent: new Map<string, string>(), topo }
  const devices = { features: topo.devices.map((p) => ({ properties: p })) }
  const { parent } = rootCause(buildGraph(devices, topo.links), devices, active.map((a) => a.device))
  const byDevice = new Map(active.map((a) => [a.device, a]))
  const poweredBy = new Map<string, string>()
  for (const d of topo.devices) {
    const pby = (d as { poweredBy?: unknown }).poweredBy
    if (typeof pby === 'string' && pby && pby !== d.id) poweredBy.set(d.id, pby)
  }

  // Overwrite parent with an active UPS ancestor if that UPS failed first (or within grace period).
  for (const a of active) {
    const seen = new Set<string>([a.device])
    let cur = poweredBy.get(a.device)
    let best: { id: number; device: string; opened: number } | null = null
    while (cur && !seen.has(cur)) {
      seen.add(cur)
      const pa = byDevice.get(cur)
      if (pa && pa.opened <= a.opened + CAUSE_GRACE_MS) best = pa
      cur = poweredBy.get(cur)
    }
    if (best) parent.set(a.device, best.device)
  }

  // Collapse chains to root so notification rollup (WHERE parent IS NULL) attaches every affected device to the root alarm.
  const rootParent = new Map<string, string>()
  for (const a of active) {
    const seen = new Set<string>([a.device])
    let cur = parent.get(a.device)
    let root: string | null = null
    while (cur && !seen.has(cur)) {
      seen.add(cur)
      const pa = byDevice.get(cur)
      // Sebab tidak boleh datang sesudah akibat: akar yang mati jauh setelah anak ini (lewat tenggang) bukan penyebabnya
      if (!pa || pa.opened > a.opened + CAUSE_GRACE_MS) break
      root = cur
      cur = parent.get(cur)
    }
    if (root) rootParent.set(a.device, root)
  }

  const set = db.prepare('UPDATE alarms SET parent = ? WHERE id = ?')
  for (const a of active) {
    const rd = rootParent.get(a.device)
    const p = rd ? byDevice.get(rd)?.id ?? null : null
    if (p !== a.parent) set.run(p, a.id)
  }
  return { parent: rootParent, topo }
}

export const listAlarms = (states: AlarmState[], limit: number) =>
  db.prepare(`SELECT ${SELECT_COLS} FROM alarms WHERE state IN (${states.map(() => '?').join(',')}) ORDER BY opened DESC, id DESC LIMIT ?`).all(...states, limit) as unknown as Alarm[]

// GET /api/alarms?state=open,ack&limit=100 (viewer) · POST /api/alarms/<id>/ack (editor) · POST /api/alarms/<id>/note (editor)
export function alarms(): ServerPlugin {
  return {
    name: 'netmap-alarms',
    install(server) {
      const escTimer = setInterval(() => {
        void checkEscalations({ buildingOf }).catch(() => undefined)
      }, 60_000)
      escTimer.unref?.()
      server.httpServer?.on('close', () => clearInterval(escTimer))

      server.middlewares.use('/api/alarms', async (req, res) => {
        const [path, qs] = (req.url ?? '/').split('?')
        if (req.method === 'GET' && (path === '/' || path === '')) {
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
        const action = m[2]
        const cur = db.prepare('SELECT state, name FROM alarms WHERE id = ?').get(id) as { state: AlarmState; name: string } | undefined
        if (!cur) return json(res, 404, { error: 'tidak ada' })
        if (action === 'ack') {
          if (cur.state !== 'open') return json(res, 409, { error: `alarm sudah ${cur.state}` })
          if (db.prepare("UPDATE alarms SET state = 'ack', ack_by = ?, ack_at = ? WHERE id = ? AND state = 'open'").run(user!.name, Date.now(), id).changes) audit(user, 'alarm.ack', `#${id} ${cur.name}`)
          return json(res, 200, db.prepare(`SELECT ${SELECT_COLS} FROM alarms WHERE id = ?`).get(id))
        }
        const b = await body(req)
        if (!b) return json(res, 413, { error: 'terlalu besar' })
        if (typeof b.note !== 'string') return json(res, 400, { error: 'note harus teks' })
        const note = b.note.trim().slice(0, 1000)
        db.prepare('UPDATE alarms SET note = ? WHERE id = ?').run(note || null, id)
        audit(user, 'alarm.catatan', `#${id} ${cur.name}`, note || '(dihapus)')
        return json(res, 200, db.prepare(`SELECT ${SELECT_COLS} FROM alarms WHERE id = ?`).get(id))
      })
    },
  }
}
