import { createHmac } from 'node:crypto'
import { EventEmitter } from 'node:events'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Handler } from '../../server/host.ts'

const NOW = Date.UTC(2026, 11, 15, 5, 0) // 12:00 WIB

let AO: typeof import('../../server/alertOut.ts')
let A: typeof import('../../server/alarms.ts')
let N: typeof import('../../server/notifications.ts')
let db: typeof import('../../server/db.ts').db
let doc: typeof import('../../server/doc.ts').doc
let alarmHandler: Handler
let notifHandler: Handler
const closeEmitter = new EventEmitter()

async function call(handler: Handler, role: string, method: string, url: string, payload?: unknown) {
  const req = Object.assign(new EventEmitter(), { method, url, user: { id: 1, username: role, name: role, role } })
  let status = 0
  let out = ''
  const res = { writeHead: (c: number) => { status = c }, end: (s = '') => { out = s } }
  const p = handler(req as never, res as never, () => undefined)
  if (payload !== undefined) req.emit('data', JSON.stringify(payload))
  req.emit('end')
  await p
  return { status, body: out ? JSON.parse(out) : null }
}

beforeAll(async () => {
  process.env.NETMAP_DATA = mkdtempSync(join(tmpdir(), 'netmap-alertout-'))
  AO = await import('../../server/alertOut.ts')
  A = await import('../../server/alarms.ts')
  N = await import('../../server/notifications.ts')
  ;({ db } = await import('../../server/db.ts'))
  ;({ doc } = await import('../../server/doc.ts'))

  doc.getMap('devices').set('ups1', { properties: { id: 'ups1', name: 'UPS-1', type: 'ups', ip: '10.0.0.50', building: 'g1', level: 0, room: '' } })
  doc.getMap('devices').set('rt1', { properties: { id: 'rt1', name: 'RT-1', type: 'router', ip: '10.0.0.1', building: 'g1', level: 0, room: '', poweredBy: 'ups1' } })
  doc.getMap('devices').set('sw1', { properties: { id: 'sw1', name: 'SW-1', type: 'switch', ip: '10.0.0.2', building: 'g1', level: 0, room: '' } })
  doc.getMap('links').set('l1', { id: 'l1', a: 'rt1', b: 'sw1', kind: 'fiber' })

  A.alarms().install({ httpServer: closeEmitter, middlewares: { use: (_: unknown, fn: Handler) => { alarmHandler = fn } } } as never)
  N.notifications().install({ middlewares: { use: (_: unknown, fn: Handler) => { notifHandler = fn } } } as never)
})

afterAll(() => {
  closeEmitter.emit('close')
})

beforeEach(() => {
  db.exec('DELETE FROM alarms; DELETE FROM notifications; DELETE FROM maintenance; DELETE FROM audit')
})

describe('alertOut HMAC, Telegram, quiet hours, root-only, maintenance, escalation', () => {
  it('signs webhook payload with HMAC-SHA256 and dispatches Telegram message', async () => {
    const calls: { url: string; init: RequestInit }[] = []
    const fetchFn = (async (url: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(url), init: init ?? {} })
      return new Response('ok', { status: 200 })
    }) as typeof fetch

    const res = await AO.dispatchAlert(
      { type: 'open', alarmId: 1, device: 'sw1', name: 'SW-1', state: 'open', opened: NOW, parent: null, affected: 2 },
      {
        now: NOW,
        fetchFn,
        env: {
          NETMAP_WEBHOOK_URL: 'https://hooks.example.test/netmap',
          NETMAP_WEBHOOK_SECRET: 'shh-hmac-secret',
          NETMAP_TELEGRAM_TOKEN: '123:tok',
          NETMAP_TELEGRAM_CHAT: '-1001',
          NETMAP_TZ: 'Asia/Jakarta',
        },
      },
    )
    expect(res).toEqual({ webhook: true, telegram: true })
    expect(calls).toHaveLength(2)
    const hookBody = String(calls[0].init.body)
    const expectedSig = createHmac('sha256', 'shh-hmac-secret').update(hookBody).digest('hex')
    expect((calls[0].init.headers as Record<string, string>)['X-Netmap-Signature']).toBe(expectedSig)
    expect(calls[1].url).toBe('https://api.telegram.org/bot123:tok/sendMessage')
    expect(JSON.parse(String(calls[1].init.body)).text).toContain('SW-1 mati (2 perangkat terdampak)')
  })

  it('skips maintenance-suppressed, child, and quiet-hour alerts', async () => {
    const fetchFn = jest.fn(async () => new Response('ok', { status: 200 })) as unknown as typeof fetch
    const env = { NETMAP_WEBHOOK_URL: 'https://hooks.example.test/netmap', NETMAP_QUIET_HOURS: '11-14', NETMAP_TZ: 'Asia/Jakarta' }
    const base = { type: 'open' as const, alarmId: 1, device: 'sw1', name: 'SW-1', state: 'open' as const, opened: NOW, parent: null, affected: 0 }

    expect(await AO.dispatchAlert({ ...base, suppressed: 1 }, { env, fetchFn, now: NOW })).toMatchObject({ skipped: 'maintenance' })
    expect(await AO.dispatchAlert({ ...base, parent: 99 }, { env, fetchFn, now: NOW })).toMatchObject({ skipped: 'child' })
    expect(await AO.dispatchAlert(base, { env, fetchFn, now: NOW })).toMatchObject({ skipped: 'quiet' })
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('caps escalations at MAX_ESCALATIONS (3) and routes to escalation chat', async () => {
    db.prepare("INSERT INTO alarms (device, name, kind, opened, state, suppressed, escalations) VALUES ('sw1', 'SW-1', 'down', ?, 'open', 0, 0)").run(NOW)
    const chats: string[] = []
    const fetchFn = (async (_url: string | URL | Request, init?: RequestInit) => {
      chats.push(JSON.parse(String(init?.body)).chat_id)
      return new Response('ok', { status: 200 })
    }) as typeof fetch
    const env = {
      NETMAP_TELEGRAM_TOKEN: '123:tok',
      NETMAP_TELEGRAM_CHAT: '-1001',
      NETMAP_TELEGRAM_ESCALATE_CHAT: '-9999',
      NETMAP_ESCALATE_MIN: '5',
      NETMAP_TZ: 'Asia/Jakarta',
    }

    for (let step = 1; step <= 5; step++) {
      await AO.checkEscalations({ env, fetchFn, now: NOW + step * 10 * 60_000 })
    }
    expect(chats).toEqual(['-9999', '-9999', '-9999'])
    const row = db.prepare('SELECT escalations FROM alarms').get() as { escalations: number }
    expect(row.escalations).toBe(AO.MAX_ESCALATIONS)
  })
})

describe('alarms maintenance suppression, note API, poweredBy correlation, and quietNow', () => {
  it('marks alarm suppressed=1 during maintenance and saves notes with audit', async () => {
    db.prepare('INSERT INTO maintenance (title, start, "end", scope, target, created_by, created) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run('Maint', NOW - 1000, NOW + 60_000, 'building', 'g1', 'admin', NOW)
    A.onStatus('sw1', 'SW-1', 'down', NOW)
    const list = await call(alarmHandler, 'viewer', 'GET', '/')
    expect(list.status).toBe(200)
    expect(list.body[0]).toMatchObject({ device: 'sw1', suppressed: 1, note: null })

    const id = list.body[0].id
    expect((await call(alarmHandler, 'viewer', 'POST', `/${id}/note`, { note: 'nope' })).status).toBe(403)
    expect((await call(alarmHandler, 'editor', 'POST', `/${id}/note`, { note: 123 })).status).toBe(400)
    const saved = await call(alarmHandler, 'editor', 'POST', `/${id}/note`, { note: '  Cek kabel patch  ' })
    expect(saved.status).toBe(200)
    expect(saved.body).toMatchObject({ id, note: 'Cek kabel patch', suppressed: 1 })
    expect(db.prepare("SELECT action FROM audit WHERE action = 'alarm.catatan'").all()).toHaveLength(1)
  })

  it('correlates poweredBy UPS outages as root cause above router and switch', () => {
    A.onStatus('ups1', 'UPS-1', 'down', NOW)
    A.onStatus('rt1', 'RT-1', 'down', NOW + 1000)
    A.onStatus('sw1', 'SW-1', 'down', NOW + 2000)
    const { parent } = A.correlate()
    expect(parent.get('rt1')).toBe('ups1')
    expect(parent.get('sw1')).toBe('ups1')
    const rows = A.listAlarms(['open'], 10)
    const ups = rows.find((r) => r.device === 'ups1')!
    expect(ups.parent).toBeNull()
    expect(rows.find((r) => r.device === 'rt1')?.parent).toBe(ups.id)
    expect(rows.find((r) => r.device === 'sw1')?.parent).toBe(ups.id)
  })

  it('exposes quietNow boolean in GET /api/notifications', async () => {
    const prev = process.env.NETMAP_QUIET_HOURS
    process.env.NETMAP_QUIET_HOURS = '00-24'
    const r1 = await call(notifHandler, 'viewer', 'GET', '/')
    expect(r1.status).toBe(200)
    expect(r1.body.quietNow).toBe(true)
    process.env.NETMAP_QUIET_HOURS = ''
    const r2 = await call(notifHandler, 'viewer', 'GET', '/')
    expect(r2.body.quietNow).toBe(false)
    if (prev === undefined) delete process.env.NETMAP_QUIET_HOURS
    else process.env.NETMAP_QUIET_HOURS = prev
  })
})
