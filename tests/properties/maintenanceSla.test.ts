import { EventEmitter } from 'node:events'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import fc from 'fast-check'
import type { Handler } from '../../server/host.ts'

const H = 3_600_000
const NOW = Date.UTC(2026, 11, 15, 10, 30)
const NOW_H = Math.floor(NOW / H)

let S: typeof import('../../server/sla.ts')
let Mt: typeof import('../../server/maintenance.ts')
let db: typeof import('../../server/db.ts').db
let maintHandler: Handler

async function callMaint(role: string, method: string, url: string, payload?: unknown) {
  const req = Object.assign(new EventEmitter(), { method, url, user: { id: 1, username: role, name: role, role } })
  let status = 0
  let out = ''
  const res = { writeHead: (c: number) => { status = c }, end: (s = '') => { out = s } }
  const p = maintHandler(req as never, res as never, () => undefined)
  if (payload !== undefined) req.emit('data', JSON.stringify(payload))
  req.emit('end')
  await p
  return { status, body: out ? JSON.parse(out) : null }
}

beforeAll(async () => {
  process.env.NETMAP_DATA = mkdtempSync(join(tmpdir(), 'netmap-maint-sla-'))
  S = await import('../../server/sla.ts')
  Mt = await import('../../server/maintenance.ts')
  ;({ db } = await import('../../server/db.ts'))
  Mt.maintenance().install({ middlewares: { use: (_: unknown, fn: Handler) => { maintHandler = fn } } } as never)
})

beforeEach(() => {
  db.exec('DELETE FROM maintenance; DELETE FROM rtt_hourly; DELETE FROM status_events; DELETE FROM audit')
})

const topo = {
  buildings: [{ id: 'g1', name: 'Gedung 1' }],
  devices: [
    { id: 'sw1', name: 'SW-1', building: 'g1', type: 'switch' },
    { id: 'sw2', name: 'SW-2', building: 'g1', type: 'switch' },
    { id: 'pp1', name: 'Patch-1', building: 'g1', type: 'patch' },
    { id: 'orph', name: 'Orphan', building: '', type: 'switch' },
  ],
}

describe('SLA tie-breaking, passive exclusion, maintenance windows, and weighted avgUptime', () => {
  it('tie-breaks equal status_events timestamps by highest seq', () => {
    const repFrom = (NOW_H - 7 * 24 + 1) * H
    const ev = db.prepare('INSERT INTO status_events (t, id, name, status) VALUES (?, ?, ?, ?)')
    // Same timestamp before window: seq 1 = down, seq 2 = up -> device is UP at window start
    ev.run(repFrom - H, 'sw1', 'SW-1', 'down')
    ev.run(repFrom - H, 'sw1', 'SW-1', 'up')
    // Opposite order for sw2: seq 3 = up, seq 4 = down -> device is DOWN at window start
    ev.run(repFrom - H, 'sw2', 'SW-2', 'up')
    ev.run(repFrom - H, 'sw2', 'SW-2', 'down')

    const rep = S.slaReport(topo, 7, 'device', NOW, 99.5)
    expect(rep.rows.find((r) => r.id === 'sw1')).toBeUndefined()
    expect(rep.rows.find((r) => r.id === 'sw2')?.longestDown).toBe(NOW - rep.from)
  })

  it('excludes passive patch devices and computes weighted avgUptime excluding orphans', () => {
    const put = db.prepare('INSERT INTO rtt_hourly (id, hour, n, up, rtt_n, rtt_sum) VALUES (?, ?, ?, ?, ?, ?)')
    put.run('sw1', NOW_H - 1, 10, 10, 10, 20)
    put.run('sw2', NOW_H - 1, 30, 15, 15, 45)
    put.run('pp1', NOW_H - 1, 10, 0, 0, 0)
    put.run('orph', NOW_H - 1, 100, 0, 0, 0)

    const rep = S.slaReport(topo, 7, 'device', NOW, 99.5)
    expect(rep.rows.map((r) => r.id)).not.toContain('pp1')
    expect(rep.orphanCount).toBe(1)
    // Weighted across g1 only: (10 + 15) / (10 + 30) = 62.5%, orphan 0/100 excluded
    expect(rep.avgUptime).toBeCloseTo(62.5)
  })

  it('subtracts maintenance intervals from downtime penalties and tags maintenanceDays', () => {
    const put = db.prepare('INSERT INTO rtt_hourly (id, hour, n, up, rtt_n, rtt_sum) VALUES (?, ?, ?, ?, ?, ?)')
    put.run('sw1', NOW_H - 2, 10, 0, 0, 0)
    put.run('sw1', NOW_H - 1, 10, 10, 10, 10)
    const ev = db.prepare('INSERT INTO status_events (t, id, name, status) VALUES (?, ?, ?, ?)')
    ev.run((NOW_H - 2) * H, 'sw1', 'SW-1', 'down')
    ev.run((NOW_H - 1) * H, 'sw1', 'SW-1', 'up')

    const before = S.slaReport(topo, 7, 'device', NOW, 99.5).rows.find((r) => r.id === 'sw1')!
    expect(before.uptime).toBe(50)
    expect(before.incidents).toBe(1)
    expect(before.longestDown).toBe(H)

    db.prepare('INSERT INTO maintenance (title, start, "end", scope, target, created_by, created) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run('Upgrade OS', (NOW_H - 2) * H, (NOW_H - 1) * H, 'building', 'g1', 'admin', NOW)

    const after = S.slaReport(topo, 7, 'device', NOW, 99.5).rows.find((r) => r.id === 'sw1')!
    expect(after.uptime).toBe(100)
    expect(after.incidents).toBe(0)
    expect(after.longestDown).toBe(0)
    expect(after.maintenanceMs).toBe(H)
    expect(after.maintenanceDays?.length).toBeGreaterThanOrEqual(1)
  })

  it('property: adding a maintenance window never lowers uptime or raises incidents/longestDown', () => {
    fc.assert(fc.property(
      fc.integer({ min: 1, max: 12 }),
      fc.integer({ min: 1, max: 6 }),
      (offsetH, spanH) => {
        db.exec('DELETE FROM maintenance; DELETE FROM rtt_hourly; DELETE FROM status_events')
        const put = db.prepare('INSERT INTO rtt_hourly (id, hour, n, up, rtt_n, rtt_sum) VALUES (?, ?, ?, ?, ?, ?)')
        const ev = db.prepare('INSERT INTO status_events (t, id, name, status) VALUES (?, ?, ?, ?)')
        put.run('sw1', NOW_H - 5, 10, 4, 4, 8)
        put.run('sw1', NOW_H - 4, 10, 0, 0, 0)
        ev.run((NOW_H - 5) * H, 'sw1', 'SW-1', 'down')
        ev.run((NOW_H - 3) * H, 'sw1', 'SW-1', 'up')

        const base = S.slaReport(topo, 7, 'device', NOW, 99.5).rows.find((r) => r.id === 'sw1')!
        const start = (NOW_H - offsetH) * H
        const end = start + spanH * H
        db.prepare('INSERT INTO maintenance (title, start, "end", scope, target, created_by, created) VALUES (?, ?, ?, ?, ?, ?, ?)')
          .run('Planned', start, end, 'device', 'sw1', 'admin', NOW)
        const withM = S.slaReport(topo, 7, 'device', NOW, 99.5).rows.find((r) => r.id === 'sw1')!

        if (base.uptime !== null && withM.uptime !== null) expect(withM.uptime).toBeGreaterThanOrEqual(base.uptime)
        expect(withM.incidents).toBeLessThanOrEqual(base.incidents)
        expect(withM.longestDown).toBeLessThanOrEqual(base.longestDown)
      },
    ), { numRuns: 30 })
  })

  it('maintenance CRUD enforces roles, validates bounds, and records audit entries', async () => {
    expect((await callMaint('viewer', 'POST', '/', { title: 'x', scope: 'all', start: 10, end: 20 })).status).toBe(403)
    expect((await callMaint('editor', 'POST', '/', { title: 'bad', scope: 'all', start: null, end: 20 })).status).toBe(400)
    expect((await callMaint('editor', 'POST', '/', { title: 'bad', scope: 'device', start: 10, end: 20 })).status).toBe(400)
    expect((await callMaint('editor', 'POST', '/', { title: 'bad', scope: 'all', start: 20, end: 10 })).status).toBe(400)

    const created = await callMaint('editor', 'POST', '/', { title: 'Patch', scope: 'device', target: 'sw1', start: 1000, end: 2000 })
    expect(created.status).toBe(201)
    expect((await callMaint('viewer', 'GET', '/')).body).toHaveLength(1)
    expect(Mt.isInMaintenance('sw1', 'g1', 1500)).toBe(true)
    expect(Mt.isInMaintenance('sw2', 'g1', 1500)).toBe(false)

    const del = await callMaint('editor', 'DELETE', `/${created.body.id}`)
    expect(del.status).toBe(200)
    expect((await callMaint('viewer', 'GET', '/')).body).toHaveLength(0)
    const actions = (db.prepare('SELECT action FROM audit ORDER BY seq').all() as { action: string }[]).map((r) => r.action)
    expect(actions).toEqual(['maintenance.buat', 'maintenance.hapus'])
  })
})
