import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import WebSocket from 'ws'
import * as Y from 'yjs'
import { WebsocketProvider } from 'y-websocket'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'

// Uji integrasi MCP /mcp: server mandiri dengan database sementara (diisi dari public/data), klien MCP resmi, dan klien Yjs editor.
const PORT = 5300 + Math.floor(Math.random() * 500)
const BASE = `http://127.0.0.1:${PORT}`
const dir = mkdtempSync(join(tmpdir(), 'netmap-mcp-'))
let proc: ChildProcess

const start = () => new Promise<void>((ok, bad) => {
  proc = spawn(process.execPath, ['server/index.ts'], { env: { ...process.env, NETMAP_DATA: dir, PORT: String(PORT), HOST: '127.0.0.1', NETMAP_USER: 'admin', NETMAP_PASS: 'adminpass123' }, stdio: ['ignore', 'pipe', 'pipe'] })
  const t = setTimeout(() => bad(new Error('server tidak start')), 15_000)
  proc.stdout!.on('data', (d) => { if (String(d).includes('netmap: http')) { clearTimeout(t); ok() } })
  proc.stderr!.on('data', (d) => { if (!/ExperimentalWarning|trace-warnings|tolak/.test(String(d))) process.stderr.write(d) })
})
const stop = () => new Promise<void>((ok) => { proc.once('exit', () => ok()); proc.kill('SIGTERM') })

const H = { origin: BASE }
async function login(user: string, pass: string) {
  const r = await fetch(`${BASE}/login`, { method: 'POST', headers: { ...H, 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ user, pass }), redirect: 'manual' })
  return /netmap_sid=([0-9a-f]+)/.exec(r.headers.get('set-cookie') ?? '')?.[1]
}
const cookieOf = (sid: string) => ({ cookie: `netmap_sid=${sid}` })
const api = (sid: string, path: string, init: RequestInit = {}) =>
  fetch(`${BASE}${path}`, { ...init, headers: { ...H, ...cookieOf(sid), 'content-type': 'application/json', ...(init.headers as Record<string, string> | undefined) } })
async function newToken(sid: string, name: string, readOnly = false) {
  const r = await api(sid, '/api/account/tokens', { method: 'POST', body: JSON.stringify({ name, days: 30, readOnly }) })
  expect(r.status).toBe(200)
  return await r.json() as { id: number; token: string; scope: string; prefix: string }
}

async function mcpClient(token: string) {
  const client = new Client({ name: 'netmap-test', version: '1.0.0' })
  await client.connect(new StreamableHTTPClientTransport(new URL(`${BASE}/mcp`), { requestInit: { headers: { authorization: `Bearer ${token}` } } }))
  return client
}
type R = { isError?: boolean; content: { type: string; text: string }[] }
const call = async (c: Client, name: string, args: Record<string, unknown> = {}) => {
  const r = await c.callTool({ name, arguments: args }) as R
  return { isError: !!r.isError, data: JSON.parse(r.content[0].text) as Record<string, unknown> & { [k: string]: never } }
}

function connect(sid: string) {
  const doc = new Y.Doc()
  class WS extends WebSocket { constructor(url: string) { super(url, { headers: cookieOf(sid), origin: BASE }) } }
  const provider = new WebsocketProvider(`ws://127.0.0.1:${PORT}`, 'collab', doc, { WebSocketPolyfill: WS as never, disableBc: true })
  const synced = new Promise<void>((ok) => provider.on('sync', (s: boolean) => { if (s) ok() }))
  return { doc, provider, synced }
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))
async function until(fn: () => boolean, ms = 3000) {
  const end = Date.now() + ms
  while (!fn()) { if (Date.now() > end) throw new Error('tidak terjadi'); await wait(25) }
}

let admin = '', editor = '', viewer = ''
let edTok = '', viTok = '', roTok = '', edTokId = 0
const LTB = 'r-mv3gdnl9icy9' // gedung LTB di public/data: 1 lantai, ada Router 1

beforeAll(async () => {
  await start()
  admin = (await login('admin', 'adminpass123'))!
  for (const [u, role] of [['ed', 'editor'], ['vi', 'viewer']]) {
    const r = await api(admin, '/api/users', { method: 'POST', body: JSON.stringify({ op: 'add', username: u, name: `Nama ${u}`, role, pass: 'password123' }) })
    expect(r.status).toBe(200)
  }
  editor = (await login('ed', 'password123'))!
  viewer = (await login('vi', 'password123'))!
  const t = await newToken(editor, 'claude')
  edTok = t.token; edTokId = t.id
  viTok = (await newToken(viewer, 'viewer')).token
  roTok = (await newToken(editor, 'baca saja', true)).token
}, 30_000)
afterAll(async () => { if (proc.exitCode === null) await stop(); rmSync(dir, { recursive: true, force: true }) })

describe('MCP /mcp', { timeout: 20_000 }, () => {
  it('token: dibuat per pengguna, viewer selalu baca, tanpa/salah token ditolak 401', async () => {
    expect(edTok).toMatch(/^nmt_[A-Za-z0-9_-]{43}$/)
    const list = await (await api(editor, '/api/account/tokens')).json() as { name: string; scope: string; prefix: string }[]
    expect(list.map((t) => [t.name, t.scope])).toEqual(expect.arrayContaining([['claude', 'write'], ['baca saja', 'read']]))
    expect(JSON.stringify(list)).not.toContain(edTok) // token mentah tidak pernah dikembalikan lagi
    expect((await api(viewer, '/api/account/tokens')).ok).toBe(true)
    const vl = await (await api(viewer, '/api/account/tokens')).json() as { scope: string }[]
    expect(vl[0].scope).toBe('read')
    const post = (h: Record<string, string>) => fetch(`${BASE}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...h }, body: '{"jsonrpc":"2.0","id":1,"method":"tools/list"}' })
    expect((await post({})).status).toBe(401)
    expect((await post({ authorization: 'Bearer nmt_salah' })).status).toBe(401)
    expect((await post({ authorization: `Bearer ${edTok}`, origin: 'http://evil.example' })).status).toBe(403)
    // tanpa cookie, token tidak membuka API lain
    expect((await fetch(`${BASE}/api/status`, { headers: { authorization: `Bearer ${edTok}` } })).status).toBe(401)
  })

  it('tool baca: gedung, lantai dengan satuan dan sistem koordinat, cari perangkat, kabel, validasi', async () => {
    const c = await mcpClient(viTok)
    const tools = (await c.listTools()).tools.map((t) => t.name)
    expect(tools).toEqual(expect.arrayContaining(['list_buildings', 'get_floor', 'find_devices', 'get_links', 'validate_map', 'plan_changes', 'apply_changes']))
    const lb = await call(c, 'list_buildings')
    expect((lb.data.buildings as { id: string }[]).some((b) => b.id === LTB)).toBe(true)
    const f = await call(c, 'get_floor', { buildingId: 'LTB', level: 0 })
    expect(f.isError).toBe(false)
    const coords = f.data.coords as { crs: string; units: { length: string }; localM: { axes: string } }
    expect(coords.crs).toContain('WGS84')
    expect(coords.units.length).toBe('meter')
    const rooms = f.data.rooms as { kind: string; polygon: number[][]; polygonM: number[][]; areaM2: number }[]
    expect(rooms.length).toBeGreaterThan(0)
    expect(rooms[0].polygon.length).toBe(rooms[0].polygonM.length)
    expect(rooms[0].areaM2).toBeGreaterThan(0)
    const fd = await call(c, 'find_devices', { query: 'Router 1' })
    expect((fd.data.devices as { id: string }[])[0].id).toBe('RT-1')
    const gl = await call(c, 'get_links', { deviceId: 'RT-1' })
    expect(Array.isArray(gl.data.links)).toBe(true)
    const v = await call(c, 'validate_map')
    expect(v.data.counts).toMatchObject({ devices: 28 })
    // gedung tidak ada: error dengan kandidat, bukan galat protokol
    const miss = await call(c, 'get_floor', { buildingId: 'Gedung Tidak Ada', level: 0 })
    expect(miss.isError).toBe(true)
    await c.close()
  })

  it('viewer dan token baca saja ditolak saat menulis', async () => {
    const op = { op: 'update_device', device: 'RT-1', set: { notes: 'x' } }
    for (const tok of [viTok, roTok]) {
      const c = await mcpClient(tok)
      const r = await call(c, 'plan_changes', { ops: [op] })
      expect(r.isError).toBe(true)
      expect(String(r.data.error)).toMatch(/viewer|baca saja/)
      const a = await call(c, 'apply_changes', { planToken: 'plan_apa_saja' })
      expect(a.isError).toBe(true)
      await c.close()
    }
  })

  it('op invalid ditolak: di luar ruangan, nama ambigu, ujung kabel tidak ada, lebih dari 200 op', async () => {
    const c = await mcpClient(edTok)
    const out = await call(c, 'plan_changes', { ops: [{ op: 'add_device', name: 'AP Luar', type: 'ap', building: LTB, level: 0, at: { localM: [-20, -20] } }] })
    expect(out.isError).toBe(true)
    expect(JSON.stringify(out.data.errors)).toContain('tidak berada di dalam ruangan')
    const amb = await call(c, 'plan_changes', { ops: [{ op: 'rename', kind: 'room', ref: 'Ruang Kelas', name: 'Kelas Baru', building: 'MST' }] })
    expect(amb.isError).toBe(true)
    const e = (amb.data.errors as { error: string; candidates: unknown[] }[])[0]
    expect(e.error).toContain('ambigu')
    expect(e.candidates.length).toBeGreaterThanOrEqual(2)
    const link = await call(c, 'plan_changes', { ops: [{ op: 'add_link', a: 'RT-1', b: 'Perangkat Hantu', kind: 'utp' }] })
    expect(link.isError).toBe(true)
    expect(JSON.stringify(link.data.errors)).toContain('tidak ditemukan')
    const many = Array.from({ length: 201 }, () => ({ op: 'update_device', device: 'RT-1', set: { notes: 'x' } }))
    const big = await c.callTool({ name: 'plan_changes', arguments: { ops: many } }).catch((err: unknown) => ({ isError: true, content: [{ type: 'text', text: String(err) }] })) as R
    expect(big.isError).toBe(true)
    await c.close()
  })

  it('dry run tidak mengubah dokumen; apply membuat versi, entri audit, dan editor online menerima lewat Yjs', async () => {
    const ed = connect(editor)
    await ed.synced
    const before = Y.encodeStateVector(ed.doc)
    const c = await mcpClient(edTok)
    const f = await call(c, 'get_floor', { buildingId: LTB, level: 0 })
    const room = (f.data.rooms as { id: string; name: string; kind: string }[]).find((r) => r.kind === 'room')!
    const ops = [
      { op: 'add_device', name: 'AP MCP Uji', type: 'ap', building: LTB, level: 0, at: { room: room.id }, model: 'U6-Lite' },
      { op: 'add_link', a: 'AP MCP Uji', b: 'RT-1', kind: 'utp', portB: 'ge-0/0/9' },
      { op: 'update_device', device: 'RT-1', set: { notes: 'diubah lewat MCP' } },
    ]
    const p = await call(c, 'plan_changes', { ops })
    expect(p.isError).toBe(false)
    expect(p.data.planToken).toMatch(/^plan_/)
    expect((p.data.diff as { action: string }[]).map((d) => d.action).sort()).toEqual(['tambah', 'tambah', 'ubah'])
    // dry run: tidak ada update Yjs sama sekali
    await wait(300)
    expect(Buffer.from(Y.encodeStateVector(ed.doc)).equals(Buffer.from(before))).toBe(true)
    expect([...ed.doc.getMap('devices').values()].some((d) => (d as { properties: { name: string } }).properties.name === 'AP MCP Uji')).toBe(false)

    const versions0 = await (await api(admin, '/api/versions')).json() as { label: string }[]
    const a = await call(c, 'apply_changes', { planToken: p.data.planToken })
    expect(a.isError).toBe(false)
    expect(a.data.applied).toBe(3)
    // editor online menerima perangkat baru, kabel, dan catatan lewat Yjs
    const dev = () => [...ed.doc.getMap('devices').values()].find((d) => (d as { properties: { name: string } }).properties.name === 'AP MCP Uji') as { properties: Record<string, unknown> } | undefined
    await until(() => !!dev())
    expect(dev()!.properties).toMatchObject({ building: LTB, level: 0, room: room.name, type: 'ap', model: 'U6-Lite' })
    expect(String(dev()!.properties.id)).toMatch(/^AP-\d+-/)
    await until(() => [...ed.doc.getMap('links').values()].some((l) => (l as { b: string; portB?: string }).b === 'RT-1' && (l as { portB?: string }).portB === 'ge-0/0/9'))
    expect((ed.doc.getMap('devices').get('RT-1') as { properties: { notes: string } }).properties.notes).toBe('diubah lewat MCP')
    const log = ed.doc.getArray('log').toArray() as { u: string; x: string }[]
    expect(log.at(-1)).toMatchObject({ u: 'Nama ed' })
    expect(log.at(-1)!.x).toContain('Agen MCP')
    // versi "Sebelum edit AI" dan entri audit
    const versions1 = await (await api(admin, '/api/versions')).json() as { label: string }[]
    expect(versions1.length).toBe(versions0.length + 1)
    expect(versions1.some((v) => v.label.startsWith('Sebelum edit AI:'))).toBe(true)
    const auditRes = await (await api(admin, '/api/audit')).json() as { entries?: { action: string; user: string }[] } | { action: string; user: string }[]
    const entries = Array.isArray(auditRes) ? auditRes : auditRes.entries ?? []
    expect(entries.some((x) => x.action === 'peta.edit.ai' && x.user === 'ed')).toBe(true)

    // idempoten: token rencana yang sama dijawab ulang tanpa menulis (tanpa versi baru)
    const again = await call(c, 'apply_changes', { planToken: p.data.planToken })
    expect(again.isError).toBe(false)
    expect(again.data.replayed).toBe(true)
    expect((await (await api(admin, '/api/versions')).json() as unknown[]).length).toBe(versions1.length)
    await c.close()
    ed.provider.destroy()
  })

  it('apply ditolak bila peta berubah setelah rencana dibuat', async () => {
    const c = await mcpClient(edTok)
    const p = await call(c, 'plan_changes', { ops: [{ op: 'update_device', device: 'SW-1', set: { notes: 'rencana' } }] })
    expect(p.isError).toBe(false)
    const ed = connect(editor)
    await ed.synced
    const sw = ed.doc.getMap('devices').get('SW-1') as { properties: Record<string, unknown> }
    ed.doc.getMap('devices').set('SW-1', { ...sw, properties: { ...sw.properties, notes: 'diubah manusia' } })
    await wait(300)
    const a = await call(c, 'apply_changes', { planToken: p.data.planToken })
    expect(a.isError).toBe(true)
    expect(String(a.data.error)).toContain('sudah berubah')
    ed.provider.destroy()
    await c.close()
  })

  it('token yang dicabut langsung ditolak', async () => {
    expect((await api(editor, `/api/account/tokens/${edTokId}`, { method: 'DELETE' })).status).toBe(200)
    await expect(mcpClient(edTok)).rejects.toThrow()
  })
})
