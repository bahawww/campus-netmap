import type { ServerPlugin } from './host.ts'
import { can, reqUser } from './auth.ts'
import type { AlarmState } from './alarms.ts'
import { body, json } from './http.ts'
import { db } from './db.ts'
import { readTopo } from './metrics/index.ts'
import type { Topo } from './metrics/provider.ts'

// Notifikasi lonceng di topbar. Barisnya satu untuk semua orang (user NULL) atau untuk satu pengguna (sebutan);
// status dibaca dan tunda disimpan per pengguna di notification_reads. Disimpan 90 hari.
export type NotifKind = 'alarm' | 'mention' | 'system'
export interface Notif {
  id: number; t: number; kind: NotifKind; title: string; body: string | null; device: string | null; alarm_id: number | null
  read: boolean; snoozed: number | null; state: AlarmState | null; critical: boolean; affected: number; where: string | null
}
const KEEP = 90 * 86_400_000
const SHOW = 30 * 86_400_000

export function addNotification(n: { kind: NotifKind; title: string; body?: string | null; device?: string | null; alarmId?: number | null; user?: string | null }, now = Date.now()) {
  db.prepare('INSERT INTO notifications (t, kind, title, body, device, alarm_id, user) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(now, n.kind, n.title.slice(0, 200), n.body?.slice(0, 500) ?? null, n.device ?? null, n.alarmId ?? null, n.user ?? null)
}

/** "@username" di catatan alarm: satu notifikasi per pengguna yang benar-benar ada (selain penulisnya sendiri). */
export function mentions(note: string, author: { username: string; name: string }, alarm: { id: number; name: string; device: string }, previous = '', now = Date.now()) {
  const tags = (s: string) => new Set([...s.matchAll(/@([\w.-]{2,32})/g)].map((m) => m[1].replace(/[.-]+$/, '').toLowerCase()))
  const old = tags(previous)
  const names = [...tags(note)].filter((n) => !old.has(n)) // simpan ulang catatan tidak memberi tahu lagi
  const find = db.prepare('SELECT username, name FROM users WHERE username = ? AND disabled = 0')
  for (const x of names) {
    const u = find.get(x) as { username: string; name: string } | undefined
    if (u && u.username !== author.username) addNotification({ kind: 'mention', title: `${author.name} menyebut Anda di alarm ${alarm.name}`, body: note, device: alarm.device, alarmId: alarm.id, user: u.username }, now)
  }
}

const VISIBLE = "(n.kind != 'alarm' OR (a.state != 'resolved' AND a.parent IS NULL AND a.suppressed = 0))"

// Alarm yang diredam maintenance, alarm anak (ikut akarnya), dan alarm yang sudah pulih (diganti baris "pulih") tidak ditampilkan
export function listNotifications(user: { id: number; username: string }, topo: Topo, now = Date.now()): Notif[] {
  const rows = db.prepare(`SELECT n.id, n.t, n.kind, n.title, n.body, n.device, n.alarm_id, r.read_at, r.snooze_until, a.state,
      (SELECT COUNT(*) FROM alarms c WHERE c.parent = a.id AND c.state != 'resolved') AS affected
    FROM notifications n
    LEFT JOIN notification_reads r ON r.notification_id = n.id AND r.user_id = ?
    LEFT JOIN alarms a ON a.id = n.alarm_id
    WHERE (n.user IS NULL OR n.user = ? COLLATE NOCASE) AND (n.t > ? OR a.state = 'open')
      AND ${VISIBLE}
    ORDER BY n.t DESC, n.id DESC LIMIT 100`).all(user.id, user.username, now - SHOW) as unknown as (Omit<Notif, 'read' | 'snoozed' | 'critical' | 'where'> & { read_at: number | null; snooze_until: number | null })[]
  const dev = new Map(topo.devices.map((d) => [d.id, d]))
  const building = new Map(topo.buildings.map((b) => [b.id, b]))
  return rows.map(({ read_at, snooze_until, ...r }) => {
    const d = r.device ? dev.get(r.device) : undefined
    const b = d ? building.get(d.building) : undefined
    return {
      ...r,
      read: read_at !== null,
      snoozed: snooze_until !== null && snooze_until > now ? snooze_until : null,
      // Kritis (muncul sebagai toast yang menetap): perangkat inti mati, atau ada perangkat lain ikut terputus
      critical: r.kind === 'alarm' && ((!!d && d.type !== 'ap') || r.affected > 0),
      where: b ? [b.name, b.floors.find((f) => f.level === d!.level)?.name.trim()].filter(Boolean).join(' · ') : null,
    }
  })
}

/** 'all' hanya menandai yang memang terlihat oleh pengguna itu (baris diredam atau milik orang lain tidak disentuh). */
export function markRead(userId: number, ids: number[] | 'all', now = Date.now(), username = '') {
  const pick = ids === 'all'
    ? `(n.user IS NULL OR n.user = ? COLLATE NOCASE) AND ${VISIBLE}`
    : 'n.id IN (SELECT value FROM json_each(?))'
  db.prepare(`INSERT INTO notification_reads (user_id, notification_id, read_at) SELECT ?, n.id, ? FROM notifications n LEFT JOIN alarms a ON a.id = n.alarm_id WHERE ${pick}
    ON CONFLICT(user_id, notification_id) DO UPDATE SET read_at = COALESCE(notification_reads.read_at, excluded.read_at)`).run(userId, now, ids === 'all' ? username : JSON.stringify(ids))
}

export function snooze(userId: number, id: number, until: number) {
  db.prepare(`INSERT INTO notification_reads (user_id, notification_id, snooze_until) SELECT ?, id, ? FROM notifications WHERE id = ?
    ON CONFLICT(user_id, notification_id) DO UPDATE SET snooze_until = excluded.snooze_until`).run(userId, until, id)
}

export const pruneNotifications = (now = Date.now()) => db.prepare('DELETE FROM notifications WHERE t < ?').run(now - KEEP).changes

/** Jam tenang "22-06" (jam mulai-jam selesai) di zona waktu kampus. Kosong atau format salah = tidak pernah tenang. */
export function isQuiet(range: string | undefined, at = new Date(), timeZone = process.env.NETMAP_TZ || 'Asia/Jakarta') {
  const m = /^(\d{1,2})-(\d{1,2})$/.exec(range ?? '')
  if (!m) return false
  const [from, to] = [Number(m[1]), Number(m[2])]
  const h = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone }).format(at))
  return from <= to ? h >= from && h < to : h >= from || h < to
}

export const channels = () => ({
  telegram: !!(process.env.NETMAP_TELEGRAM_TOKEN && process.env.NETMAP_TELEGRAM_CHAT),
  email: false, // belum ada pengirim email di server
  quiet: /^\d{1,2}-\d{1,2}$/.test(process.env.NETMAP_QUIET_HOURS ?? '') ? process.env.NETMAP_QUIET_HOURS! : null,
})

// GET /api/notifications · POST /api/notifications/read {ids|all} · POST /api/notifications/<id>/snooze (1 jam). Semua peran, hanya untuk dirinya sendiri.
export function notifications(): ServerPlugin {
  return {
    name: 'netmap-notifications',
    install(server) {
      server.middlewares.use('/api/notifications', async (req, res) => {
        const path = (req.url ?? '/').split('?')[0]
        const user = reqUser(req)
        if (!can(user, 'viewer')) return json(res, 403, { error: 'Masuk dulu' })
        if (req.method === 'GET' && path === '/') return json(res, 200, { items: listNotifications(user!, readTopo()), channels: channels() })
        if (req.method !== 'POST') return json(res, 404, { error: 'url' })
        const s = /^\/(\d{1,15})\/snooze$/.exec(path)
        if (s) { snooze(user!.id, Number(s[1]), Date.now() + 3_600_000); return json(res, 200, { ok: true }) }
        if (path !== '/read') return json(res, 404, { error: 'url' })
        const b = await body(req)
        if (!b) return json(res, 413, { error: 'terlalu besar' })
        const ids = b.all === true ? 'all' : Array.isArray(b.ids) && b.ids.length <= 500 && b.ids.every((x) => Number.isSafeInteger(x)) ? (b.ids as number[]) : null
        if (!ids) return json(res, 400, { error: 'ids: daftar angka, atau all: true' })
        markRead(user!.id, ids, Date.now(), user!.username)
        json(res, 200, { ok: true })
      })
    },
  }
}
