import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import WebSocket from 'ws'
import * as Y from 'yjs'
import { WebsocketProvider } from 'y-websocket'
import { stubGlobal } from './helpers/jestCompat'

stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { provider } = require('../src/collab') as typeof import('../src/collab')

const PORT = 5800 + Math.floor(Math.random() * 400)
const BASE = `http://127.0.0.1:${PORT}`
const dir = mkdtempSync(join(tmpdir(), 'netmap-persist-'))
let proc: ChildProcess
let admin = ''

const H = { origin: BASE }
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

const start = () => new Promise<void>((ok, bad) => {
  proc = spawn(process.execPath, ['server/index.ts'], {
    env: { ...process.env, NETMAP_DATA: dir, PORT: String(PORT), HOST: '127.0.0.1', NETMAP_USER: 'admin', NETMAP_PASS: 'adminpass123' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  const t = setTimeout(() => bad(new Error('server tidak start')), 20_000)
  proc.stdout!.on('data', (d) => { if (String(d).includes('netmap: http')) { clearTimeout(t); ok() } })
  proc.stderr!.on('data', (d) => { if (!/ExperimentalWarning|trace-warnings|tolak/.test(String(d))) process.stderr.write(d) })
})
const stop = () => new Promise<void>((ok) => { proc.once('exit', () => ok()); proc.kill('SIGTERM') })

async function login(user: string, pass: string) {
  const r = await fetch(`${BASE}/login`, { method: 'POST', headers: { ...H, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ user, pass }), redirect: 'manual' })
  return /netmap_sid=([0-9a-f]+)/.exec(r.headers.get('set-cookie') ?? '')?.[1]
}
const cookieOf = (sid: string) => ({ cookie: `netmap_sid=${sid}` })

function connect(sid: string, doc: Y.Doc) {
  class WS extends WebSocket { constructor(url: string) { super(url, { headers: cookieOf(sid), origin: BASE }) } }
  let bytesIn = 0
  const wsProvider = new WebsocketProvider(`ws://127.0.0.1:${PORT}`, 'collab', doc, { WebSocketPolyfill: WS as never, disableBc: true })
  const hook = () => {
    const sock = wsProvider.ws as (WebSocket & { __hooked?: boolean }) | null
    if (!sock || sock.__hooked) return
    sock.__hooked = true
    sock.addEventListener('message', (ev) => {
      const data = (ev as MessageEvent).data
      bytesIn += data instanceof ArrayBuffer ? data.byteLength : Buffer.byteLength(data as Buffer)
    })
  }
  const iv = setInterval(hook, 2)
  const synced = new Promise<void>((ok, bad) => {
    const t = setTimeout(() => bad(new Error('sync timeout')), 15_000)
    const done = (s: boolean) => { if (!s) return; clearTimeout(t); wsProvider.off('sync', done); hook(); clearInterval(iv); ok() }
    wsProvider.on('sync', done)
    if (wsProvider.synced) done(true)
  })
  return { provider: wsProvider, synced, bytes: () => bytesIn }
}

beforeAll(async () => {
  await start()
  admin = (await login('admin', 'adminpass123'))!
}, 30_000)
afterAll(async () => {
  provider.disconnect()
  if (proc.exitCode === null) await stop()
  rmSync(dir, { recursive: true, force: true })
})

describe('persist Y.Doc lalu sinkron inkremental /collab', () => {
  it('provider aplikasi tidak membuka /collab sebelum dokumen persist dimuat', () => {
    expect(provider.wsconnected).toBe(false)
    expect(provider.ws).toBeNull()
  })

  it('kunjungan pertama dokumen kosong tetap unduh penuh; muat ulang dari snapshot jauh lebih kecil', async () => {
    const first = new Y.Doc()
    const a = connect(admin, first)
    await a.synced
    await wait(150)
    const full = a.bytes()
    const snap = Y.encodeStateAsUpdate(first)
    const devices = first.getMap('devices').size
    a.provider.destroy()
    first.destroy()
    expect(full).toBeGreaterThan(10_000)
    expect(devices).toBeGreaterThan(0)

    const warm = new Y.Doc()
    Y.applyUpdate(warm, snap)
    const b = connect(admin, warm)
    await b.synced
    await wait(150)
    const incr = b.bytes()
    expect(warm.getMap('devices').size).toBe(devices)
    b.provider.destroy()
    warm.destroy()
    expect(incr).toBeLessThan(full / 10)
  }, 30_000)

  it('suntingan saat putus tetap sampai setelah sambung ulang, tanpa perangkat ganda', async () => {
    const doc = new Y.Doc()
    const c = connect(admin, doc)
    await c.synced
    const before = doc.getMap('devices').size
    const id = [...doc.getMap('devices').keys()][0]
    c.provider.disconnect()
    await wait(50)
    const cur = doc.getMap<{ properties: Record<string, unknown> }>('devices').get(id)!
    doc.getMap('devices').set(id, { ...cur, properties: { ...cur.properties, name: 'Offline Edit' } })
    const snap = Y.encodeStateAsUpdate(doc)
    c.provider.destroy()
    doc.destroy()

    const reloaded = new Y.Doc()
    Y.applyUpdate(reloaded, snap)
    const d = connect(admin, reloaded)
    await d.synced
    await wait(300)
    expect(reloaded.getMap('devices').size).toBe(before)
    expect((reloaded.getMap('devices').get(id) as { properties: { name: string } }).properties.name).toBe('Offline Edit')
    d.provider.destroy()
    reloaded.destroy()

    const check = new Y.Doc()
    const e = connect(admin, check)
    await e.synced
    expect(check.getMap('devices').size).toBe(before)
    expect((check.getMap('devices').get(id) as { properties: { name: string } }).properties.name).toBe('Offline Edit')
    e.provider.destroy()
    check.destroy()
  }, 30_000)

  it('restore versi (_restoreSeq / replaceAll) menang atas snapshot lokal basi', async () => {
    const live = new Y.Doc()
    const c = connect(admin, live)
    await c.synced
    const savedRes = await fetch(`${BASE}/api/versions`, { method: 'POST', headers: { ...H, ...cookieOf(admin), 'content-type': 'application/json' }, body: JSON.stringify({ label: 'persist-restore' }) })
    expect(savedRes.status).toBe(200)
    const saved = await savedRes.json() as { id: string }

    const id = [...live.getMap('devices').keys()][0]
    const cur = live.getMap<{ properties: Record<string, unknown> }>('devices').get(id)!
    live.getMap('devices').set(id, { ...cur, properties: { ...cur.properties, name: 'Setelah Versi' } })
    await wait(250)
    const stale = Y.encodeStateAsUpdate(live)
    const staleSeq = Number(live.getMap('site').get('_restoreSeq') ?? 0) || 0
    c.provider.destroy()
    live.destroy()

    const restored = await fetch(`${BASE}/api/versions/restore`, { method: 'POST', headers: { ...H, ...cookieOf(admin), 'content-type': 'application/json' }, body: JSON.stringify({ id: saved.id }) })
    expect(restored.status).toBe(200)
    await wait(250)

    const client = new Y.Doc()
    Y.applyUpdate(client, stale)
    expect((client.getMap('devices').get(id) as { properties: { name: string } }).properties.name).toBe('Setelah Versi')
    const d = connect(admin, client)
    await d.synced
    await wait(300)
    const seq = Number(client.getMap('site').get('_restoreSeq') ?? 0) || 0
    expect(seq).toBeGreaterThan(staleSeq)
    expect((client.getMap('devices').get(id) as { properties: { name: string } }).properties.name).not.toBe('Setelah Versi')
    d.provider.destroy()
    client.destroy()
  }, 30_000)
})
