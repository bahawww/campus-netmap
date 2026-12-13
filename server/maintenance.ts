import type { ServerPlugin } from './host.ts'
import { can, reqUser } from './auth.ts'
import { audit } from './audit.ts'
import { db } from './db.ts'
import { onStatus, type Alarm } from './alarms.ts'
import { body, json } from './http.ts'
import { idempotent } from './idem.ts'
import { addNotification } from './notifications.ts'
import { readTopo } from './metrics/index.ts'
import type { Topo } from './metrics/provider.ts'

// Jadwal maintenance: selama window aktif, perangkat yang DOWN tetap tercatat di status_events dan membuka alarm,
// tetapi alarmnya ditandai suppressed=1 dan notifikasi Telegram tidak dikirim. Window = [start, end).
export type Scope = 'device' | 'building' | 'all'
export interface Window { id: number; title: string; start: number; end: number; scope: Scope; target: string | null; created_by: string | null; created: number }
const SCOPES: Scope[] = ['device', 'building', 'all']
const MAX_SPAN = 7 * 24 * 3_600_000

export const inMaintenance = (deviceId: string, buildingId: string, t: number) =>
  !!db.prepare(`SELECT 1 FROM maintenance WHERE start <= ? AND "end" > ?
    AND (scope = 'all' OR (scope = 'device' AND target = ?) OR (scope = 'building' AND target = ?)) LIMIT 1`).get(t, t, deviceId, buildingId)

/** Perubahan status UP/DOWN satu perangkat: catat alarm (diredam bila dalam maintenance). true = kirim notifikasi. */
export function statusChange(device: string, building: string, name: string, status: string, now = Date.now()) {
  const muted = inMaintenance(device, building, now)
  onStatus(device, name, status, now, muted)
  return !muted
}

/** Alarm suppressed yang perangkatnya tidak lagi dalam maintenance (window lewat/dihapus) jadi alarm biasa. Dikembalikan untuk dinotifikasi. */
export function releaseSuppressed(buildingOf: (device: string) => string, now = Date.now()) {
  const rows = db.prepare("SELECT * FROM alarms WHERE suppressed = 1 AND state IN ('open','ack')").all() as unknown as Alarm[]
  const out = rows.filter((a) => !inMaintenance(a.device, buildingOf(a.device), now))
  for (const a of out) db.prepare('UPDATE alarms SET suppressed = 0, last_escalated = ? WHERE id = ?').run(now, a.id) // eskalasi dihitung dari selesai maintenance
  return out
}

export const listWindows = (now = Date.now()) =>
  db.prepare('SELECT * FROM maintenance WHERE "end" > ? ORDER BY start, id').all(now) as unknown as Window[]

/** Validasi badan POST. Hasil: pesan galat, atau window siap simpan. */
export function validateWindow(b: Record<string, unknown>, topo: Pick<Topo, 'buildings' | 'devices'>, now = Date.now()): string | Omit<Window, 'id' | 'created_by' | 'created'> {
  const title = typeof b.title === 'string' ? b.title.trim() : ''
  if (!title || title.length > 100) return 'judul: teks 1–100 karakter'
  if (!SCOPES.includes(b.scope as Scope)) return 'cakupan: device, building, atau all'
  const scope = b.scope as Scope
  const { start, end } = b
  if (!Number.isInteger(start) || !Number.isInteger(end)) return 'mulai/selesai: waktu (ms) tidak valid'
  if ((end as number) <= (start as number)) return 'selesai harus setelah mulai'
  if ((end as number) - (start as number) > MAX_SPAN) return 'durasi maksimal 7 hari'
  if ((end as number) <= now) return 'window sudah lewat'
  let target: string | null = null
  if (scope !== 'all') {
    target = typeof b.target === 'string' ? b.target : ''
    const ok = scope === 'device' ? topo.devices.some((d) => d.id === target) : topo.buildings.some((x) => x.id === target)
    if (!ok) return `target: ${scope === 'device' ? 'perangkat' : 'gedung'} tidak ada di peta`
  }
  return { title, start: start as number, end: end as number, scope, target }
}

// GET /api/maintenance → { windows (aktif + terjadwal), devices (id perangkat yang sedang maintenance), now } (viewer)
// POST /api/maintenance {title, scope, target, start, end} · DELETE /api/maintenance/<id> (editor)
export function maintenance(): ServerPlugin {
  return {
    name: 'netmap-maintenance',
    install(server) {
      server.middlewares.use('/api/maintenance', async (req, res) => {
        const path = (req.url ?? '/').split('?')[0]
        const now = Date.now()
        if (req.method === 'GET' && path === '/') {
          const devices = readTopo().devices.filter((d) => inMaintenance(d.id, d.building, now)).map((d) => d.id)
          return json(res, 200, { windows: listWindows(now), devices, now })
        }
        const m = /^\/(\d{1,15})$/.exec(path)
        if (!((req.method === 'POST' && path === '/') || (req.method === 'DELETE' && m))) return json(res, 404, { error: 'url' })
        const user = reqUser(req)
        if (!can(user, 'editor')) return json(res, 403, { error: 'Hanya editor' })
        if (m) {
          const r = db.prepare('DELETE FROM maintenance WHERE id = ? RETURNING title').get(Number(m[1])) as { title: string } | undefined
          if (!r) return json(res, 404, { error: 'tidak ada' })
          audit(user, 'maintenance.hapus', `#${m[1]} ${r.title}`)
          return json(res, 200, { ok: true })
        }
        const b = await body(req)
        if (!b) return json(res, 413, { error: 'terlalu besar' })
        idempotent(req, res, 'maintenance', () => {
          const w = validateWindow(b, readTopo(), now)
          if (typeof w === 'string') return [400, { error: w }]
          const r = db.prepare('INSERT INTO maintenance (title, start, "end", scope, target, created_by, created) VALUES (?, ?, ?, ?, ?, ?, ?)')
            .run(w.title, w.start, w.end, w.scope, w.target, user!.name, now)
          audit(user, 'maintenance.buat', `#${r.lastInsertRowid} ${w.title}`, `${w.scope}${w.target ? ` ${w.target}` : ''}, ${new Date(w.start).toISOString()} – ${new Date(w.end).toISOString()}`)
          const when = new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short', timeZone: process.env.NETMAP_TZ || 'Asia/Jakarta' }).format(w.start)
          addNotification({ kind: 'system', title: `Maintenance dijadwalkan: ${w.title}`, body: `Mulai ${when} · oleh ${user!.name}` }, now)
          return [200, db.prepare('SELECT * FROM maintenance WHERE id = ?').get(Number(r.lastInsertRowid))]
        })
      })
    },
  }
}
