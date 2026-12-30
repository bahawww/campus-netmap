import type { ServerPlugin } from './host.ts'
import { audit } from './audit.ts'
import { can, reqUser } from './auth.ts'
import { db } from './db.ts'
import { body, json } from './http.ts'
import { invalidateSlaCache } from './slaCache.ts'

// Jendela pemeliharaan: menekan alert keluar dan mengeluarkan downtime terencana dari penalti SLA.
export type MaintenanceScope = 'device' | 'building' | 'all'
export interface MaintenanceWindow {
  id: number
  title: string
  start: number
  end: number
  scope: MaintenanceScope
  target: string | null
  created_by: string | null
  created: number
}
export interface MaintenanceRange { start: number; end: number; title: string }

const SCOPES: readonly MaintenanceScope[] = ['device', 'building', 'all']

export function isInMaintenance(deviceId: string, buildingId: string | undefined, atMs: number): boolean {
  const b = buildingId ?? ''
  const row = db.prepare(`SELECT 1 FROM maintenance
    WHERE start <= ? AND "end" > ?
      AND (scope = 'all' OR (scope = 'device' AND target = ?) OR (scope = 'building' AND ? != '' AND target = ?))
    LIMIT 1`).get(atMs, atMs, deviceId, b, b)
  return row !== undefined
}

export function maintenanceRangesFor(deviceId: string, buildingId: string | undefined, fromMs: number, toMs: number): MaintenanceRange[] {
  if (toMs <= fromMs) return []
  const b = buildingId ?? ''
  const rows = db.prepare(`SELECT start, "end", title FROM maintenance
    WHERE start < ? AND "end" > ?
      AND (scope = 'all' OR (scope = 'device' AND target = ?) OR (scope = 'building' AND ? != '' AND target = ?))
    ORDER BY start ASC, "end" ASC`).all(toMs, fromMs, deviceId, b, b) as unknown as MaintenanceRange[]
  return rows.map((r) => ({
    start: Math.max(r.start, fromMs),
    end: Math.min(r.end, toMs),
    title: r.title,
  }))
}

export function listMaintenance(): MaintenanceWindow[] {
  return db.prepare('SELECT id, title, start, "end", scope, target, created_by, created FROM maintenance ORDER BY start DESC, id DESC').all() as unknown as MaintenanceWindow[]
}

export function maintenance(): ServerPlugin {
  return {
    name: 'netmap-maintenance',
    install(server) {
      server.middlewares.use('/api/maintenance', async (req, res) => {
        const path = (req.url ?? '/').split('?')[0]
        const user = reqUser(req)
        if (!can(user, 'viewer')) return json(res, 403, { error: 'Masuk dulu' })
        if (req.method === 'GET' && (path === '/' || path === '')) {
          return json(res, 200, listMaintenance())
        }
        if (req.method === 'POST' && (path === '/' || path === '')) {
          if (!can(user, 'editor')) return json(res, 403, { error: 'Hanya editor' })
          const b = await body(req)
          if (!b) return json(res, 413, { error: 'terlalu besar' })
          const title = typeof b.title === 'string' ? b.title.trim().slice(0, 200) : ''
          const scope = b.scope as MaintenanceScope
          const parseTs = (v: unknown) => (typeof v === 'number' || (typeof v === 'string' && v.trim() !== '') ? Number(v) : NaN)
          const start = parseTs(b.start)
          const end = parseTs(b.end)
          const rawTarget = typeof b.target === 'string' ? b.target.trim().slice(0, 200) : ''
          const target = scope === 'all' ? null : rawTarget
          if (!title) return json(res, 400, { error: 'title wajib diisi' })
          if (!SCOPES.includes(scope)) return json(res, 400, { error: 'scope harus device, building, atau all' })
          if (scope !== 'all' && !target) return json(res, 400, { error: 'target wajib untuk scope device atau building' })
          if (!Number.isFinite(start) || !Number.isFinite(end) || start >= end) return json(res, 400, { error: 'start harus lebih kecil dari end' })
          const now = Date.now()
          const r = db.prepare('INSERT INTO maintenance (title, start, "end", scope, target, created_by, created) VALUES (?, ?, ?, ?, ?, ?, ?)')
            .run(title, start, end, scope, target, user!.username, now)
          const id = Number(r.lastInsertRowid)
          audit(user, 'maintenance.buat', `#${id} ${title}`, `${scope}${target ? `:${target}` : ''}`)
          const created = db.prepare('SELECT id, title, start, "end", scope, target, created_by, created FROM maintenance WHERE id = ?').get(id)
          invalidateSlaCache()
          return json(res, 201, created)
        }
        const m = /^\/(\d{1,15})$/.exec(path)
        if (req.method === 'DELETE' && m) {
          if (!can(user, 'editor')) return json(res, 403, { error: 'Hanya editor' })
          const id = Number(m[1])
          const cur = db.prepare('SELECT title FROM maintenance WHERE id = ?').get(id) as { title: string } | undefined
          if (!cur) return json(res, 404, { error: 'tidak ada' })
          db.prepare('DELETE FROM maintenance WHERE id = ?').run(id)
          audit(user, 'maintenance.hapus', `#${id} ${cur.title}`)
          invalidateSlaCache()
          return json(res, 200, { ok: true, id })
        }
        return json(res, 404, { error: 'url' })
      })
    },
  }
}
