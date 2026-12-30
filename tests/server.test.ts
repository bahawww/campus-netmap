import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import WebSocket from 'ws'
import * as Y from 'yjs'
import { WebsocketProvider } from 'y-websocket'

// Uji integrasi server mandiri: jalankan node server/index.ts dengan database sementara (diisi dari public/data).
const PORT = 5300 + Math.floor(Math.random() * 500)
const BASE = `http://127.0.0.1:${PORT}`
const dir = mkdtempSync(join(tmpdir(), 'netmap-test-'))
let proc: ChildProcess

const start = () => new Promise<void>((ok, bad) => {
  proc = spawn(process.execPath, ['server/index.ts'], { env: { ...process.env, NETMAP_DATA: dir, PORT: String(PORT), HOST: '127.0.0.1', NETMAP_USER: 'admin', NETMAP_PASS: 'adminpass123', NETMAP_PROBE_TOKEN: 'probe-token-0123456789', NETMAP_COLLAB_RECHECK_MS: '200' }, stdio: ['ignore', 'pipe', 'pipe'] })
  const t = setTimeout(() => bad(new Error('server tidak start')), 15_000)
  proc.stdout!.on('data', (d) => { if (String(d).includes('netmap: http')) { clearTimeout(t); ok() } })
  proc.stderr!.on('data', (d) => { if (!/ExperimentalWarning|trace-warnings|tolak/.test(String(d))) process.stderr.write(d) })
})
const stop = (signal: NodeJS.Signals = 'SIGTERM') => new Promise<void>((ok) => { proc.once('exit', () => ok()); proc.kill(signal) })

const H = { origin: BASE }
async function login(user: string, pass: string) {
  const r = await fetch(`${BASE}/login`, { method: 'POST', headers: { ...H, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ user, pass }), redirect: 'manual' })
  return /netmap_sid=([0-9a-f]+)/.exec(r.headers.get('set-cookie') ?? '')?.[1]
}
const cookieOf = (sid: string) => ({ cookie: `netmap_sid=${sid}` })
const usersPost = (sid: string, body: unknown) => fetch(`${BASE}/api/users`, { method: 'POST', headers: { ...H, ...cookieOf(sid), 'content-type': 'application/json' }, body: JSON.stringify(body) })
const idOf = async (username: string) => ((await (await fetch(`${BASE}/api/users`, { headers: cookieOf(admin) })).json()) as { id: number; username: string }[]).find((u) => u.username === username)?.id ?? NaN

function connect(sid: string) {
  const doc = new Y.Doc()
  class WS extends WebSocket { constructor(url: string) { super(url, { headers: cookieOf(sid), origin: BASE }) } }
  const provider = new WebsocketProvider(`ws://127.0.0.1:${PORT}`, 'collab', doc, { WebSocketPolyfill: WS as never, disableBc: true })
  const synced = new Promise<void>((ok) => provider.on('sync', (s: boolean) => { if (s) ok() }))
  return { doc, provider, synced }
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
const exportNow = async (sid: string) => { const c = connect(sid); await c.synced; const d = c.doc.getMap('devices').toJSON(); const log = c.doc.getArray('log').toArray(); c.provider.destroy(); return { devices: d as Record<string, { properties: Record<string, unknown> }>, log: log as { u: string; x: string }[] } }

let admin = '', editor = '', viewer = ''

beforeAll(async () => {
  await start()
  admin = (await login('admin', 'adminpass123'))!
  for (const [u, role] of [['ed', 'editor'], ['vi', 'viewer']]) {
    const r = await usersPost(admin, { op: 'add', username: u, name: `Nama ${u}`, role, pass: 'password123' })
    expect(r.status).toBe(200)
  }
  editor = (await login('ed', 'password123'))!
  viewer = (await login('vi', 'password123'))!
}, 30_000)
afterAll(async () => { if (proc.exitCode === null) await stop(); rmSync(dir, { recursive: true, force: true }) })

describe('server mandiri', () => { // scrypt login + server nyata: >5 dtk saat suite paralel
  it('auth: tanpa sesi ditolak, /api/me sesuai peran', async () => {
    expect((await fetch(`${BASE}/api/status`)).status).toBe(401)
    expect(await (await fetch(`${BASE}/api/me`, { headers: cookieOf(viewer) })).json()).toMatchObject({ username: 'vi', role: 'viewer' })
    expect(await login('ed', 'salah-salah')).toBeUndefined()
    expect((await fetch(`${BASE}/healthz`)).status).toBe(200)
  }, 20_000)

  it('metrik: butuh login, sumber dummy, range divalidasi, ID dari peta', async () => {
    expect((await fetch(`${BASE}/api/metrics/summary`)).status).toBe(401)
    const s = await (await fetch(`${BASE}/api/twin/summary`, { headers: cookieOf(viewer) })).json() as { source: string; total: number }
    expect(s.source).toBe('dummy')
    expect(s.total).toBeGreaterThan(0)
    expect((await fetch(`${BASE}/api/metrics/throughput?range=1y`, { headers: cookieOf(viewer) })).status).toBe(400)
    const devs = await (await fetch(`${BASE}/api/metrics/devices`, { headers: cookieOf(viewer) })).json() as { id: string }[]
    expect(devs).toHaveLength(s.total)
    expect((await fetch(`${BASE}/api/metrics/devices/${encodeURIComponent(devs[0].id)}`, { headers: cookieOf(viewer) })).status).toBe(200)
    expect((await fetch(`${BASE}/api/metrics/devices/tidak-ada`, { headers: cookieOf(viewer) })).status).toBe(404)
  }, 20_000)

  it('/collab handshake menegosiasikan permessage-deflate', async () => {
    const ext = await new Promise<string | null>((ok, bad) => {
      const ws = new WebSocket(`ws://127.0.0.1:${PORT}/collab`, { headers: { ...cookieOf(admin), origin: BASE } })
      const t = setTimeout(() => { ws.terminate(); bad(new Error('handshake /collab')) }, 5000)
      ws.on('upgrade', (res) => { clearTimeout(t); const e = res.headers['sec-websocket-extensions']; ws.close(); ok(e == null ? null : String(e)) })
      ws.on('error', (e) => { clearTimeout(t); bad(e) })
    })
    expect(ext).toMatch(/permessage-deflate/)
    expect(ext).toMatch(/server_no_context_takeover/)
    expect(ext).toMatch(/client_no_context_takeover/)
  }, 20_000)

  it('logout menutup socket /collab yang sedang terbuka dan mencabut sesi', async () => {
    const sid = (await login('ed', 'password123'))!
    const c = connect(sid)
    await c.synced
    const closed = new Promise<void>((ok) => c.provider.on('connection-close', (e: { code?: number } | null) => { if (e?.code === 4401) ok() }))
    const r = await fetch(`${BASE}/logout`, { method: 'POST', headers: { ...H, ...cookieOf(sid) }, redirect: 'manual' })
    expect(r.status).toBe(303)
    await Promise.race([closed, wait(3000).then(() => { throw new Error('socket tidak ditutup') })])
    c.provider.destroy()
    expect((await fetch(`${BASE}/api/status`, { headers: cookieOf(sid) })).status).toBe(401)
  }, 20_000)

  it('sesi kedaluwarsa (tanpa logout) menutup socket /collab dalam satu putaran cek ulang (audit S5)', async () => {
    expect((await usersPost(admin, { op: 'add', username: 'kedaluwarsa', name: 'Exp', role: 'editor', pass: 'password123' })).status).toBe(200)
    const sid = (await login('kedaluwarsa', 'password123'))!
    const c = connect(sid)
    await c.synced
    const closed = new Promise<void>((ok) => c.provider.on('connection-close', (e: { code?: number } | null) => { if (e?.code === 4401) ok() }))
    await wait(500)
    expect(c.provider.wsconnected).toBe(true) // sesi masih sah: tetap tersambung melewati beberapa cek ulang
    const { DatabaseSync } = await import('node:sqlite')
    const sq = new DatabaseSync(join(dir, 'netmap.db'))
    sq.prepare("UPDATE sessions SET expires = 0 WHERE user_id = (SELECT id FROM users WHERE username = 'kedaluwarsa')").run()
    sq.close()
    await Promise.race([closed, wait(3000).then(() => { throw new Error('socket tidak ditutup setelah sesi kedaluwarsa') })])
    c.provider.destroy()
    expect((await usersPost(admin, { op: 'delete', id: await idOf('kedaluwarsa') })).status).toBe(200)
  }, 20_000)

  it('POST dari origin lain ditolak', async () => {
    const r = await fetch(`${BASE}/api/versions`, { method: 'POST', headers: { origin: 'http://evil.example', ...cookieOf(admin) }, body: '{}' })
    expect(r.status).toBe(403)
  }, 20_000)

  it('admin: hapus pengguna, sesinya ikut hilang; akun sendiri tidak bisa dihapus', async () => {
    expect((await usersPost(admin, { op: 'add', username: 'tmp', name: 'Tmp', role: 'editor', pass: 'password123' })).status).toBe(200)
    const tmp = (await login('tmp', 'password123'))!
    expect((await fetch(`${BASE}/api/status`, { headers: cookieOf(tmp) })).status).toBe(200)

    const self = await usersPost(admin, { op: 'delete', id: await idOf('admin') })
    expect(self.status).toBe(400)
    expect(await self.json()).toEqual({ ok: false, message: 'Tidak bisa menghapus akun sendiri' })

    expect((await usersPost(admin, { op: 'delete', id: await idOf('tmp') })).status).toBe(200)
    expect((await fetch(`${BASE}/api/status`, { headers: cookieOf(tmp) })).status).toBe(401)
    expect(await login('tmp', 'password123')).toBeUndefined()
    expect(await idOf('tmp')).toBeNaN()
  }, 20_000)

  it('/api/users: hanya admin, daftar tanpa hash, semua op lewat adminAction, aturan lastAdmin tetap', async () => {
    expect((await fetch(`${BASE}/api/users`, { headers: cookieOf(editor) })).status).toBe(403)
    expect((await usersPost(viewer, { op: 'add', username: 'x1', name: 'X', role: 'viewer', pass: 'password123' })).status).toBe(403)
    const list = await (await fetch(`${BASE}/api/users`, { headers: cookieOf(admin) })).json() as Record<string, unknown>[]
    expect(list.map((u) => u.username)).toContain('admin')
    expect(list.every((u) => !('hash' in u))).toBe(true)

    // Validasi lama tetap berlaku
    expect(await (await usersPost(admin, { op: 'add', username: 'a b', name: 'X', role: 'viewer', pass: 'password123' })).json()).toMatchObject({ ok: false })
    expect((await usersPost(admin, { op: 'add', username: 'pendek', name: 'X', role: 'viewer', pass: 'pendek' })).status).toBe(400)
    expect((await usersPost(admin, ['bukan', 'objek'])).status).toBe(400)
    expect((await fetch(`${BASE}/api/users`, { method: 'POST', headers: { ...H, ...cookieOf(admin), 'content-type': 'application/json' }, body: '{rusak' })).status).toBe(400)

    expect(await (await usersPost(admin, { op: 'add', username: 'w6', name: 'Uji W6', role: 'viewer', pass: 'password123' })).json()).toEqual({ ok: true, message: 'Pengguna w6 ditambahkan' })
    const id = await idOf('w6')
    expect((await usersPost(admin, { op: 'role', id, role: 'editor' })).status).toBe(200)
    expect((await usersPost(admin, { op: 'pass', id, pass: 'sandibaru123' })).status).toBe(200)
    expect(await login('w6', 'sandibaru123')).toBeDefined()
    expect((await usersPost(admin, { op: 'disable', id })).status).toBe(200)
    expect(await login('w6', 'sandibaru123')).toBeUndefined()
    expect((await usersPost(admin, { op: 'enable', id })).status).toBe(200)
    expect((await usersPost(admin, { op: 'delete', id })).status).toBe(200)
    expect(await idOf('w6')).toBeNaN()

    // admin satu-satunya: tidak bisa diturunkan, dinonaktifkan, atau dihapus
    const adminId = await idOf('admin')
    expect(await (await usersPost(admin, { op: 'role', id: adminId, role: 'viewer' })).json()).toEqual({ ok: false, message: 'Harus ada minimal satu admin aktif' })
    expect((await usersPost(admin, { op: 'disable', id: adminId })).status).toBe(400)
    expect((await usersPost(admin, { op: 'delete', id: adminId })).status).toBe(400)
  }, 20_000)

  it('/api/account/password: sandi lama salah 400, sukses mencabut sesi; /admin & /account diarahkan ke SPA', async () => {
    expect(await (await usersPost(admin, { op: 'add', username: 'w6pw', name: 'Uji Sandi', role: 'viewer', pass: 'password123' })).json()).toMatchObject({ ok: true })
    const sid = (await login('w6pw', 'password123'))!
    const change = (body: unknown) => fetch(`${BASE}/api/account/password`, { method: 'POST', headers: { ...H, ...cookieOf(sid), 'content-type': 'application/json' }, body: JSON.stringify(body) })
    const bad = await change({ old: 'salah-salah', pass: 'sandibaru123' })
    expect(bad.status).toBe(400)
    expect(await bad.json()).toEqual({ ok: false, message: 'Kata sandi sekarang salah' })
    expect((await change({ old: 'password123', pass: 'pendek' })).status).toBe(400)
    const ok = await change({ old: 'password123', pass: 'sandibaru123' })
    expect(ok.status).toBe(200)
    expect(ok.headers.get('set-cookie')).toContain('netmap_sid=; Path=/; Max-Age=0')
    expect((await fetch(`${BASE}/api/status`, { headers: cookieOf(sid) })).status).toBe(401)
    expect(await login('w6pw', 'sandibaru123')).toBeDefined()
    expect((await fetch(`${BASE}/api/account/password`, { method: 'POST', headers: { origin: 'http://evil.example', ...cookieOf(admin), 'content-type': 'application/json' }, body: '{}' })).status).toBe(403)

    for (const [from, to] of [['/admin', '/akses?tab=pengguna'], ['/account', '/akun']]) {
      const r = await fetch(`${BASE}${from}`, { headers: cookieOf(admin), redirect: 'manual' })
      expect(r.status).toBe(302)
      expect(r.headers.get('location')).toBe(to)
    }
    expect((await usersPost(admin, { op: 'delete', id: await idOf('w6pw') })).status).toBe(200)
  }, 20_000)

  it('/api/account/password: tebakan sandi lama dibatasi 10 per 15 menit per akun', async () => {
    expect(await (await usersPost(admin, { op: 'add', username: 'w6rl', name: 'Uji Batas', role: 'viewer', pass: 'password123' })).json()).toMatchObject({ ok: true })
    const sid = (await login('w6rl', 'password123'))!
    const change = (old: string) => fetch(`${BASE}/api/account/password`, { method: 'POST', headers: { ...H, ...cookieOf(sid), 'content-type': 'application/json' }, body: JSON.stringify({ old, pass: 'sandibaru123' }) })
    for (let i = 0; i < 10; i++) expect((await change(`salah-${i}`)).status).toBe(400)
    expect((await change('salah-lagi')).status).toBe(429)
    expect((await change('password123')).status).toBe(429) // sandi benar pun ditahan selama jendela berjalan
    expect((await usersPost(admin, { op: 'delete', id: await idOf('w6rl') })).status).toBe(200)
  }, 20_000)

  it('izin API per peran', async () => {
    const post = (sid: string, path: string, body: unknown) => fetch(`${BASE}${path}`, { method: 'POST', headers: { ...H, ...cookieOf(sid) }, body: JSON.stringify(body) })
    expect((await post(viewer, '/api/versions', { label: 'x' })).status).toBe(403)
    expect((await post(editor, '/api/versions', { label: 'x' })).status).toBe(200)
    expect((await post(editor, '/api/versions/restore', { id: '1' })).status).toBe(403)
    expect((await fetch(`${BASE}/api/users`, { headers: cookieOf(editor) })).status).toBe(403)
  }, 20_000)

  it('snapshot versi (GET /api/versions/:id/data): butuh login, hanya-baca, id ketat, tidak ubah Y.Doc live', async () => {
    const saved = await (await fetch(`${BASE}/api/versions`, { method: 'POST', headers: { ...H, ...cookieOf(editor) }, body: JSON.stringify({ label: 'v-diff-test' }) })).json() as { id: string }
    expect(saved.id).toMatch(/^\d+$/)
    // Tanpa login → 401
    expect((await fetch(`${BASE}/api/versions/${saved.id}/data`)).status).toBe(401)
    // ID jahat / tidak valid → 400
    for (const badId of ['..%2Fetc%2Fpasswd', 'abc', "1' OR '1'='1", '123456789012345678901']) {
      expect((await fetch(`${BASE}/api/versions/${badId}/data`, { headers: cookieOf(viewer) })).status).toBe(400)
    }
    // ID valid tetapi tidak ada → 404
    expect((await fetch(`${BASE}/api/versions/999999999999/data`, { headers: cookieOf(viewer) })).status).toBe(404)
    // Ubah satu perangkat di live Y.Doc sesudah snapshot disimpan
    const beforeLive = await exportNow(admin)
    const devId = Object.keys(beforeLive.devices)[0]
    const origName = beforeLive.devices[devId].properties.name
    const c = connect(editor)
    await c.synced
    const devs = c.doc.getMap<{ properties: Record<string, unknown> }>('devices')
    const curDev = devs.get(devId)!
    devs.set(devId, { ...curDev, properties: { ...curDev.properties, name: 'Sesudah Snapshot' } })
    await wait(300)
    c.provider.destroy()
    // Viewer boleh baca snapshot (konsisten dengan GET /api/versions) dan mendapat data LAMA
    const res = await fetch(`${BASE}/api/versions/${saved.id}/data`, { headers: cookieOf(viewer) })
    expect(res.status).toBe(200)
    const snap = await res.json() as { id: string; label: string; data: { devices: { properties: { id: string; name: string } }[] } }
    expect(snap.id).toBe(saved.id)
    expect(snap.label).toBe('v-diff-test')
    expect(snap.data.devices.find((d) => d.properties.id === devId)?.properties.name).toBe(origName)
    // Live Y.Doc TIDAK berubah akibat membaca snapshot lama
    const afterLive = await exportNow(admin)
    expect(afterLive.devices[devId].properties.name).toBe('Sesudah Snapshot')
  }, 20_000)

  it('editor: edit valid tersimpan, edit rusak dikembalikan, nama log dari sesi', async () => {
    const c = connect(editor)
    await c.synced
    const devs = c.doc.getMap<{ properties: Record<string, unknown> }>('devices')
    const [id, d] = [...devs.entries()][0]
    c.doc.transact(() => {
      devs.set(id, { ...d, properties: { ...d.properties, name: 'Diubah editor' } })
      devs.set('rusak', { type: 'Feature', geometry: { type: 'Point', coordinates: [0, 0] }, properties: { id: 'rusak', building: 'tidak-ada', level: 0, type: 'toaster' } })
      c.doc.getArray('log').push([{ t: Date.now(), u: 'Orang Lain', x: 'palsu' }])
    })
    await wait(500)
    c.provider.destroy()
    const s = await exportNow(admin)
    expect(s.devices[id].properties.name).toBe('Diubah editor')
    expect(s.devices.rusak).toBeUndefined()
    expect(s.log.find((l) => l.x === 'palsu')?.u).toBe('Nama ed')
    expect(s.log.some((l) => l.u === 'server' && l.x.includes('menolak'))).toBe(true)
  }, 20_000)

  it('editor: hapus perangkat berkabel dan hapus log dikembalikan', async () => {
    const c = connect(editor)
    await c.synced
    const l = [...c.doc.getMap<{ a: string }>('links').values()][0]
    const logLen = c.doc.getArray('log').length
    c.doc.transact(() => { c.doc.getMap('devices').delete(l.a); c.doc.getArray('log').delete(0, 1) })
    await wait(500)
    c.provider.destroy()
    const s = await exportNow(admin)
    expect(s.devices[l.a]).toBeDefined()
    expect(s.log.length).toBeGreaterThanOrEqual(logLen)
  }, 20_000)

  it('viewer: perubahan tidak sampai ke server', async () => {
    const c = connect(viewer)
    await c.synced
    const devs = c.doc.getMap<{ properties: Record<string, unknown> }>('devices')
    const [id, d] = [...devs.entries()][0]
    devs.set(id, { ...d, properties: { ...d.properties, name: 'Diubah viewer' } })
    devs.delete([...devs.keys()][1])
    await wait(500)
    c.provider.destroy()
    const s = await exportNow(admin)
    expect(s.devices[id].properties.name).not.toBe('Diubah viewer')
    expect(Object.keys(s.devices).length).toBe(Object.keys(devs.toJSON()).length + 1)
  }, 20_000)

  it('kill -9 lalu start ulang: data dan sesi tetap', async () => {
    const before = await exportNow(admin)
    await stop('SIGKILL')
    await start()
    const after = await exportNow(admin) // sesi lama masih berlaku
    expect(after.devices).toEqual(before.devices)
  }, 30_000)

  it('probe: token wajib, laporan dipakai', async () => {
    expect((await fetch(`${BASE}/api/probe/targets`)).status).toBe(401)
    const auth = { authorization: 'Bearer probe-token-0123456789' }
    const t = await (await fetch(`${BASE}/api/probe/targets`, { headers: auth })).json() as { targets: { id: string }[] }
    expect(t.targets.length).toBeGreaterThan(0)
    const results = t.targets.map((x, i) => ({ id: x.id, ok: i > 0, rtt: 1.5 }))
    expect((await fetch(`${BASE}/api/probe/report`, { method: 'POST', headers: { ...auth, 'content-type': 'application/json' }, body: JSON.stringify({ results }) })).status).toBe(200)
    const st = await (await fetch(`${BASE}/api/status`, { headers: cookieOf(viewer) })).json() as { source: string; stale: boolean; devices: Record<string, { status: string }> }
    expect(st.source).toBe('probe')
    expect(st.stale).toBe(false)
    expect(st.devices[t.targets[1].id].status).toBe('up')
    const h = await (await fetch(`${BASE}/api/history/${encodeURIComponent(t.targets[1].id)}`, { headers: cookieOf(viewer) })).json() as { up: number; avg: number }[]
    expect(h.at(-1)).toMatchObject({ up: 1, avg: 1.5 })
    const n = await (await fetch(`${BASE}/api/nms`, { headers: cookieOf(viewer) })).json() as { hours: { n: number; up: number }[]; devices: Record<string, { up24: number; rtt24: number; series: unknown[] }> }
    expect(n.hours).toHaveLength(24)
    expect(n.hours.at(-1)!.n).toBe(results.length)
    expect(n.hours.at(-1)!.up).toBe(results.length - 1)
    expect(n.devices[t.targets[1].id]).toMatchObject({ up24: 1, rtt24: 1.5 })
    expect(n.devices[t.targets[0].id].up24).toBe(0)
    expect((await fetch(`${BASE}/api/nms`)).status).toBe(401)
    // Ringkasan hanya butuh deret jam; tanpa peta perangkat
    const slimRes = await fetch(`${BASE}/api/nms?hours=1`, { headers: cookieOf(viewer) })
    const slimText = await slimRes.text()
    const slim = JSON.parse(slimText) as { hours: { n: number; up: number }[]; devices?: unknown; now: number }
    expect(slimRes.status).toBe(200)
    expect(slim.hours).toEqual(n.hours)
    expect(slim.devices).toBeUndefined()
    expect(slimText.length).toBeLessThan(JSON.stringify(n).length)
    expect((await fetch(`${BASE}/api/nms?hours=1`)).status).toBe(401)
    // Deret grafik: laporan yang sama muncul di titik terakhir semua rentang; gedung tak dikenal kosong
    for (const [range, count] of [['1h', 12], ['24h', 24], ['7d', 168], ['30d', 180]] as const) {
      const s = await (await fetch(`${BASE}/api/nms/series?range=${range}`, { headers: cookieOf(viewer) })).json() as { n: number; up: number; avg: number; resp: number }[]
      expect(s).toHaveLength(count)
      expect(s.at(-1)).toMatchObject({ n: results.length, up: results.length - 1, avg: 1.5, resp: results.length - 1 })
    }
    const one = await (await fetch(`${BASE}/api/nms/series?range=7d&building=tidak-ada`, { headers: cookieOf(viewer) })).json() as { n: number }[]
    expect(one.at(-1)!.n).toBe(0)
    expect((await fetch(`${BASE}/api/nms/series?range=1y`, { headers: cookieOf(viewer) })).status).toBe(400)
    expect((await fetch(`${BASE}/api/nms/series`)).status).toBe(401)
  }, 20_000)

  it('alarm: probe DOWN membuka, viewer ditolak ack, editor ack dari sesi, UP menutup', async () => {
    const auth = { authorization: 'Bearer probe-token-0123456789', 'content-type': 'application/json' }
    const t = await (await fetch(`${BASE}/api/probe/targets`, { headers: auth })).json() as { targets: { id: string }[] }
    const id = t.targets[1].id
    const report = (ok: boolean) => fetch(`${BASE}/api/probe/report`, { method: 'POST', headers: auth, body: JSON.stringify({ results: [{ id, ok }] }) })
    await report(false); await report(false) // probe: DOWN setelah 2 kali gagal
    type A = { id: number; device: string; state: string; ack_by: string | null; note: string | null }
    const list = async (q: string) => await (await fetch(`${BASE}/api/alarms?${q}`, { headers: cookieOf(viewer) })).json() as A[]
    const a = (await list('state=open')).find((x) => x.device === id)!
    expect(a).toBeDefined()
    expect((await fetch(`${BASE}/api/alarms?state=x`, { headers: cookieOf(viewer) })).status).toBe(400)
    expect((await fetch(`${BASE}/api/alarms?limit=0`, { headers: cookieOf(viewer) })).status).toBe(400)
    const post = (sid: string, path: string, b: unknown) => fetch(`${BASE}/api/alarms/${path}`, { method: 'POST', headers: { ...H, ...cookieOf(sid) }, body: JSON.stringify(b) })
    expect((await post(viewer, `${a.id}/ack`, {})).status).toBe(403)
    expect((await post(editor, `${a.id}/unknown`, {})).status).toBe(404)
    expect((await post(editor, `${a.id}/note`, { note: 'x' })).status).toBe(200)
    expect((await post(editor, '999999/ack', {})).status).toBe(404)
    expect(await (await post(editor, `${a.id}/ack`, { ack_by: 'palsu' })).json()).toMatchObject({ state: 'ack', ack_by: 'Nama ed' })
    expect((await post(editor, `${a.id}/ack`, {})).status).toBe(409)
    await report(true)
    expect((await list('state=resolved')).find((x) => x.id === a.id)).toMatchObject({ state: 'resolved' })
    expect((await list('state=open,ack')).some((x) => x.device === id)).toBe(false)
  }, 20_000)

  it('audit: login gagal tanpa sandi, aksi tercatat, hanya admin yang boleh baca', async () => {
    expect(await login('ed', 'RahasiaSalah-xyz')).toBeUndefined()
    expect(await login('RahasiaSalah xyz!', 'apa saja')).toBeUndefined() // bukan bentuk username: tidak disimpan apa adanya
    type E = { seq: number; user: string | null; action: string; target: string | null; detail: string | null }
    const get = (sid: string, q = '') => fetch(`${BASE}/api/audit${q}`, { headers: cookieOf(sid) })
    expect((await get(viewer)).status).toBe(403)
    expect((await get(editor)).status).toBe(403)
    expect((await get(viewer, '/users')).status).toBe(403)
    expect((await get(admin, '?limit=0')).status).toBe(400)
    expect((await get(admin, '?before=x')).status).toBe(400)
    const log = await (await get(admin, '?limit=500')).json() as E[]
    expect(JSON.stringify(log)).not.toContain('RahasiaSalah')
    expect(log).toContainEqual(expect.objectContaining({ user: 'ed', action: 'login.gagal' }))
    expect(log).toContainEqual(expect.objectContaining({ user: '(tidak valid)', action: 'login.gagal' }))
    expect(log).toContainEqual(expect.objectContaining({ user: 'admin', action: 'pengguna.tambah', target: 'vi', detail: 'viewer' }))
    expect(log).toContainEqual(expect.objectContaining({ user: 'ed', action: 'alarm.ack' }))
    expect(log).toContainEqual(expect.objectContaining({ user: 'ed', action: 'logout' }))
    expect(log.some((e) => e.action === 'peta.edit' && /perubahan/.test(e.detail ?? ''))).toBe(true)
    const page = await (await get(admin, `?limit=2&before=${log[0].seq}`)).json() as E[]
    expect(page.map((e) => e.seq)).toEqual(log.slice(1, 3).map((e) => e.seq))
    const u = await (await get(admin, '/users')).json() as { users: { username: string; last: number | null }[]; failed: number }
    expect(u.users.map((x) => x.username).sort()).toEqual(['admin', 'ed', 'vi'])
    expect(u.failed).toBeGreaterThanOrEqual(2)
  }, 20_000)

  it('login gagal berulang dibatasi', async () => {
    const codes = await Promise.all(Array.from({ length: 11 }, () => fetch(`${BASE}/login`, { method: 'POST', headers: { ...H, 'content-type': 'application/x-www-form-urlencoded' }, body: 'user=vi&pass=salah', redirect: 'manual' }).then((r) => r.status)))
    expect(codes.filter((c) => c === 401).length).toBe(10)
    expect(await login('vi', 'password123')).toBeUndefined() // username terkunci 15 menit
  }, 20_000)
})

// Batas versi otomatis (MAX_AUTO = 100). Versi otomatis hanya lahir tiap 5 menit, jadi lewat HTTP tidak bisa
// diuji; saveVersion dipanggil langsung di database sementara. Versi manual tidak dipangkas.
describe('riwayat versi: batas 100 versi otomatis', () => {
  const dirV = mkdtempSync(join(tmpdir(), 'netmap-ver-'))
  let saveVersion: typeof import('../server/versions.ts').saveVersion
  let readVersion: typeof import('../server/versions.ts').readVersion
  let db: typeof import('../server/db.ts').db
  const EMPTY = { buildings: [], rooms: [], devices: [], links: [], doors: [], pins: [], views: [] } as never

  beforeAll(async () => {
    process.env.NETMAP_DATA = dirV // sebelum db.ts dimuat: lokasi database ditentukan saat impor
    ;({ saveVersion, readVersion } = await import('../server/versions.ts'))
    ;({ db } = await import('../server/db.ts'))
  })
  afterAll(() => { db.close(); rmSync(dirV, { recursive: true, force: true }) })

  it('101 versi otomatis: tersisa 100, yang terlama dibuang; versi manual tetap', () => {
    const manual = ['Manual 1', 'Manual 2', 'Manual 3'].map((l) => saveVersion(l, false, EMPTY))
    const auto: string[] = []
    for (let i = 0; i < 101; i++) auto.push(saveVersion('Otomatis', true, EMPTY))

    const rows = db.prepare('SELECT id, auto FROM versions').all() as { id: string; auto: number }[]
    const ids = rows.map((r) => r.id)
    expect(rows.filter((r) => r.auto === 1).length).toBe(100)
    expect(ids).not.toContain(auto[0]) // yang terlama dibuang
    expect(ids).toContain(auto[1])
    expect(ids).toContain(auto[100])
    expect(rows.filter((r) => r.auto === 0).map((r) => r.id).sort()).toEqual([...manual].sort())
    expect(readVersion(auto[100])).not.toBeNull()
  })
})
