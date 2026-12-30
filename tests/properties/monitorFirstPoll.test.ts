import { EventEmitter } from 'node:events'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import fc from 'fast-check'
import type { Handler } from '../../server/host.ts'
import type { DeviceSnapshot } from '../../server/vendors/types.ts'

const TOKEN = 'probe-secret-token-1234567890'

let M: typeof import('../../server/monitor.ts')
let V: typeof import('../../server/vendors/index.ts')
let VM: typeof import('../../server/metrics/vendors.ts')
let MI: typeof import('../../server/metrics/index.ts')
let db: typeof import('../../server/db.ts').db
let doc: typeof import('../../server/doc.ts').doc

const routes = new Map<string, Handler>()
const closeEmitter = new EventEmitter()

async function invoke(prefix: string, method: string, url: string, opts?: { headers?: Record<string, string>; body?: unknown }) {
  const fn = routes.get(prefix)
  if (!fn) throw new Error(`missing route ${prefix}`)
  const req = Object.assign(new EventEmitter(), { method, url, headers: opts?.headers ?? {} })
  let status = 0
  let out = ''
  const res = {
    writeHead: (c: number) => { status = c },
    end: (s = '') => { out = s },
  }
  const p = fn(req as never, res as never, () => { status = 404; out = '{"error":"next"}' })
  if (opts?.body !== undefined) req.emit('data', JSON.stringify(opts.body))
  req.emit('end')
  await p
  return { status, body: out ? JSON.parse(out) : null }
}

beforeAll(async () => {
  process.env.NETMAP_DATA = mkdtempSync(join(tmpdir(), 'netmap-monitor-prop-'))
  process.env.NETMAP_PROBE_TOKEN = TOKEN
  delete process.env.NETMAP_LIBRENMS_URL
  delete process.env.NETMAP_LIBRENMS_TOKEN
  delete process.env.NETMAP_MONITOR_SOURCE

  M = await import('../../server/monitor.ts')
  V = await import('../../server/vendors/index.ts')
  VM = await import('../../server/metrics/vendors.ts')
  MI = await import('../../server/metrics/index.ts')
  ;({ db } = await import('../../server/db.ts'))
  ;({ doc } = await import('../../server/doc.ts'))

  doc.getMap('devices').set('sw1', { properties: { id: 'sw1', name: 'SW-1', ip: '10.0.0.10', building: 'g1', type: 'switch', level: 0, room: '' } })
  doc.getMap('devices').set('sw2', { properties: { id: 'sw2', name: 'SW-2', ip: '10.0.0.11', building: 'g2', type: 'switch', level: 0, room: '' } })
  doc.getMap('devices').set('pp1', { properties: { id: 'pp1', name: 'Patch Panel 1', ip: '10.0.0.99', building: 'g1', type: 'patch', level: 0, room: '' } })
  doc.getMap('links').set('l1', { id: 'l1', a: 'sw1', b: 'sw2', kind: 'fiber', speedMbps: 10000 })

  const server = {
    config: { logger: { warn: () => undefined } },
    httpServer: closeEmitter,
    middlewares: { use: (prefix: string, fn: Handler) => { routes.set(prefix, fn) } },
  }
  M.monitor().install(server as never)
  MI.metrics('vendors').install(server as never)
})

afterAll(() => {
  closeEmitter.emit('close')
  delete process.env.NETMAP_PROBE_TOKEN
})

beforeEach(() => {
  db.exec('DELETE FROM device_status; DELETE FROM status_events; DELETE FROM rtt_hourly; DELETE FROM alarms; DELETE FROM notifications')
})

describe('nextLiveState hysteresis properties', () => {
  it('first-poll failure without immediate never sets down or emits down event', () => {
    fc.assert(fc.property(fc.integer({ min: 1_000_000, max: 2_000_000_000_000 }), (now) => {
      const r = M.nextLiveState(undefined, false, undefined, now, false)
      expect(r.state).toEqual({ status: 'up', rtt: undefined, since: now, last: now, fails: 1 })
      expect(r.emitEvent).toBeNull()
      expect(r.notifyStatus).toBeNull()
    }), { numRuns: 100 })
  })

  it('immediate source transitions to down on first poll failure', () => {
    const r = M.nextLiveState(undefined, false, undefined, 1000, true)
    expect(r.state.status).toBe('down')
    expect(r.emitEvent).toBe('down')
    expect(r.notifyStatus).toBe('down')
  })

  it('arbitrary sequences only emit down after 2 consecutive failures', () => {
    fc.assert(fc.property(fc.array(fc.boolean(), { minLength: 1, maxLength: 30 }), (oks) => {
      let cur: import('../../server/monitor.ts').LiveState | undefined
      let streak = 0
      for (let i = 0; i < oks.length; i++) {
        const ok = oks[i]
        streak = ok ? 0 : streak + 1
        const r = M.nextLiveState(cur, ok, ok ? 1.5 : undefined, 1000 + i * 15_000, false)
        if (streak === 1 && (!cur || cur.status === 'up')) {
          expect(r.state.status).toBe('up')
          expect(r.emitEvent).toBeNull()
        }
        if (streak >= 2) {
          expect(r.state.status).toBe('down')
        }
        if (ok) {
          expect(r.state.status).toBe('up')
          expect(r.state.fails).toBe(0)
        }
        cur = r.state
      }
    }), { numRuns: 200 })
  })
})

describe('monitor plugin hardening and probe v2', () => {
  const auth = { authorization: `Bearer ${TOKEN}` }

  it('first-poll failure via /api/probe/report stays up (fails: 1), second consecutive failure emits down and alarm', async () => {
    const r1 = await invoke('/api/probe', 'POST', '/report', {
      headers: auth,
      body: { probeId: 'seg/g1', buildings: ['g1'], results: [{ id: 'sw1', ok: false }] },
    })
    expect(r1).toMatchObject({ status: 200, body: { ok: true, n: 1, probeId: 'seg/g1' } })
    const row1 = JSON.parse((db.prepare("SELECT data FROM device_status WHERE id = 'sw1'").get() as { data: string }).data)
    expect(row1).toMatchObject({ status: 'up', fails: 1 })
    expect(db.prepare('SELECT COUNT(*) AS n FROM status_events').get()).toEqual({ n: 0 })
    expect(db.prepare("SELECT COUNT(*) AS n FROM alarms WHERE state = 'open'").get()).toEqual({ n: 0 })

    const r2 = await invoke('/api/probe', 'POST', '/report', {
      headers: auth,
      body: { probeId: 'seg/g1', buildings: ['g1'], results: [{ id: 'sw1', ok: false }] },
    })
    expect(r2.status).toBe(200)
    const row2 = JSON.parse((db.prepare("SELECT data FROM device_status WHERE id = 'sw1'").get() as { data: string }).data)
    expect(row2).toMatchObject({ status: 'down', fails: 2 })
    expect(db.prepare("SELECT id, status FROM status_events").all()).toEqual([{ id: 'sw1', status: 'down' }])
    expect(db.prepare("SELECT device, state FROM alarms WHERE state = 'open'").all()).toEqual([{ device: 'sw1', state: 'open' }])
  })

  it('skips passive type=patch devices from targets and status counts', async () => {
    const targets = await invoke('/api/probe', 'GET', '/targets', { headers: auth })
    expect(targets.status).toBe(200)
    expect(targets.body.targets.map((t: { id: string }) => t.id)).toEqual(['sw1', 'sw2'])

    await invoke('/api/probe', 'POST', '/report', {
      headers: auth,
      body: { probeId: 'g1', buildings: ['g1'], results: [{ id: 'sw1', ok: true, rtt: 1.2 }, { id: 'pp1', ok: false }] },
    })
    const st = await invoke('/api/status', 'GET', '/')
    expect(st.status).toBe(200)
    expect(Object.keys(st.body.devices)).not.toContain('pp1')
    expect(st.body.probes.some((p: { id: string; buildings: string[] }) => p.id === 'g1' && p.buildings.includes('g1'))).toBe(true)

    const nms = await invoke('/api/nms', 'GET', '/')
    expect(nms.status).toBe(200)
    expect(nms.body.devices).not.toHaveProperty('pp1')
    expect(nms.body.probes.length).toBeGreaterThan(0)

    const slim = await invoke('/api/nms', 'GET', '/?hours=1')
    expect(slim.status).toBe(200)
    expect(slim.body.hours).toEqual(nms.body.hours)
    expect(slim.body.devices).toBeUndefined()
    db.exec('DELETE FROM rtt_hourly')
    const cached = await invoke('/api/nms', 'GET', '/')
    expect(cached.status).toBe(200)
    expect(cached.body.now).toBe(nms.body.now)
    expect(cached.body.devices).toEqual(nms.body.devices)
    expect(cached.body.hours).toEqual(nms.body.hours)
  })

  it('enforces GET, exact paths, and guards malformed percent encoding', async () => {
    expect((await invoke('/api/history', 'GET', '/%E0%A4%A')).status).toBe(400)
    expect((await invoke('/api/status', 'POST', '/')).status).toBe(405)
    expect((await invoke('/api/status', 'GET', '/extra')).status).toBe(404)
    expect((await invoke('/api/nms', 'DELETE', '/')).status).toBe(405)
    expect((await invoke('/api/nms', 'GET', '/extra')).status).toBe(404)
    expect((await invoke('/api/librenms', 'POST', '/')).status).toBe(405)
    expect((await invoke('/api/librenms', 'GET', '/extra')).status).toBe(404)
    expect((await invoke('/api/twin', 'GET', '/devices/%E0%A4%A')).status).toBe(400)
  })

  it('supports /api/probe/jobs round-trip and /api/probe/snapshots into VendorHub + vendorMetricsProvider', async () => {
    expect(M.hasActiveConsoleProbe()).toBe(false)
    const pollEmpty = await invoke('/api/probe', 'GET', '/jobs?probeId=console-1', { headers: auth })
    expect(pollEmpty).toEqual({ status: 200, body: { jobs: [] } })
    expect(M.hasActiveConsoleProbe()).toBe(true)

    const jobPromise = M.enqueueProbeJob({ kind: 'ping', target: '10.0.0.10', timeoutMs: 5000 })
    const fetched = await invoke('/api/probe', 'GET', '/jobs?probeId=console-1', { headers: auth })
    expect(fetched.status).toBe(200)
    expect(fetched.body.jobs).toHaveLength(1)
    const jobId = fetched.body.jobs[0].id
    const posted = await invoke('/api/probe', 'POST', '/jobs', {
      headers: auth,
      body: { id: jobId, ok: true, output: '1 packets transmitted, 1 received', ms: 12 },
    })
    expect(posted.status).toBe(200)
    await expect(jobPromise).resolves.toEqual({ ok: true, output: '1 packets transmitted, 1 received', ms: 12 })

    const snap: DeviceSnapshot = {
      targetId: 'sw1',
      vendor: 'cisco',
      mode: 'live',
      at: Date.now(),
      rttMs: 2.5,
      identity: { sysName: 'SW-1', manufacturer: 'Cisco', model: 'C9300', os: 'IOS-XE', version: '17.9', serial: 'S1', description: 'switch', uptimeSec: 172800, mgmtIp: '10.0.0.10' },
      interfaces: [{ index: '1', name: 'Te1/1/1', description: 'uplink', adminUp: true, operUp: true, speedBps: 10e9, inBps: 2.5e9, outBps: 1e9, inErrors: 0, outErrors: 0 }],
      traffic: { inBps: 2.5e9, outBps: 1e9, measured: 1 },
      resources: { cpuPct: 33, memUsedBytes: 2 * 1024 ** 3, memTotalBytes: 8 * 1024 ** 3, memPct: 25 },
      neighbors: [{ protocol: 'lldp', localPort: 'Te1/1/1', remoteName: 'SW-2', remotePort: 'Te1/1/1', remoteIp: '10.0.0.11', remotePlatform: 'Cisco' }],
      warnings: [],
    }
    const ing = await invoke('/api/probe', 'POST', '/snapshots', { headers: auth, body: { probeId: 'seg/g1', snapshots: [snap] } })
    expect(ing).toMatchObject({ status: 200, body: { ok: true, n: 1 } })
    expect(V.getVendorHub().snapshot('sw1')?.result.kind).toBe('ok')

    const sum = await invoke('/api/twin', 'GET', '/summary')
    expect(sum.status).toBe(200)
    expect(sum.body.source).toBe('vendors')
    const det = await invoke('/api/twin', 'GET', '/devices/sw1')
    expect(det.status).toBe(200)
    expect(det.body.source).toBe('vendors')
    expect(det.body.stats.cpu).toBe(33)
    expect(det.body.stats.mem).toBe(25)
    expect(det.body.ports.rows[0].utilPct).toBe(25)

    const links = VM.vendorMetricsProvider.links({ topo: MI.readTopo(), live: {}, now: Date.now() })
    expect(links.find((l) => l.id === 'l1')?.capacityGbps).toBe(10)
  })
})
