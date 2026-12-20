import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'

// Uji integrasi MCP v2: resources, prompts, topology, trace_path, analyze_impact, get_live_status,
// get_device_details, suggest_fixes, list_versions, asciiMap, rectM, add_door, delete_door, update_link, delete_floor, update_room geometri.
const PORT = 5800 + Math.floor(Math.random() * 400)
const BASE = `http://127.0.0.1:${PORT}`
const dir = mkdtempSync(join(tmpdir(), 'netmap-mcp-v2-'))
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
async function newToken(sid: string, name: string, readOnly = false) {
  const r = await fetch(`${BASE}/api/account/tokens`, { method: 'POST', headers: { ...H, cookie: `netmap_sid=${sid}`, 'content-type': 'application/json' }, body: JSON.stringify({ name, days: 30, readOnly }) })
  expect(r.status).toBe(200)
  return await r.json() as { token: string }
}
async function mcpClient(token: string) {
  const client = new Client({ name: 'netmap-v2-test', version: '2.0.0' })
  await client.connect(new StreamableHTTPClientTransport(new URL(`${BASE}/mcp`), { requestInit: { headers: { authorization: `Bearer ${token}` } } }))
  return client
}
type R = { isError?: boolean; content: { type: string; text: string }[] }
const call = async (c: Client, name: string, args: Record<string, unknown> = {}) => {
  const r = await c.callTool({ name, arguments: args }) as R
  return { isError: !!r.isError, data: JSON.parse(r.content[0].text) as Record<string, unknown> }
}

let tok = ''

beforeAll(async () => {
  await start()
  const admin = (await login('admin', 'adminpass123'))!
  tok = (await newToken(admin, 'agent-v2')).token
}, 30_000)
afterAll(async () => { if (proc.exitCode === null) await stop(); rmSync(dir, { recursive: true, force: true }) })

describe('MCP v2: panduan, digital twin, topologi, dan editor ramah model ringan', () => {
  it('menyediakan resources panduan/cookbook/summary dan prompts terpandu', async () => {
    const c = await mcpClient(tok)
    const resources = (await c.listResources()).resources.map((r) => r.uri)
    expect(resources).toEqual(expect.arrayContaining(['netmap://guide', 'netmap://cookbook', 'netmap://campus/summary']))
    const guide = await c.readResource({ uri: 'netmap://guide' })
    expect(String((guide.contents[0] as { text: string }).text)).toContain('rectM')
    const cookbook = await c.readResource({ uri: 'netmap://cookbook' })
    expect(String((cookbook.contents[0] as { text: string }).text)).toContain('add_door')
    const summary = await c.readResource({ uri: 'netmap://campus/summary' })
    expect(JSON.parse((summary.contents[0] as { text: string }).text).counts.buildings).toBeGreaterThan(0)

    const prompts = (await c.listPrompts()).prompts.map((p) => p.name)
    expect(prompts).toEqual(expect.arrayContaining(['design_floor_layout', 'troubleshoot_outage', 'audit_and_fix_map', 'plan_network_deployment']))
    const p = await c.getPrompt({ name: 'design_floor_layout', arguments: { building: 'LTB', level: '0', goal: 'Tambah ruang server' } })
    expect(String((p.messages[0].content as { text: string }).text)).toContain('get_floor')
    await c.close()
  }, 20_000)

  it('tool digital twin, topologi, trace_path, analyze_impact, get_live_status, get_device_details, suggest_fixes, list_versions', async () => {
    const c = await mcpClient(tok)
    const ov = await call(c, 'get_campus_overview')
    expect(ov.isError).toBe(false)
    expect((ov.data.counts as { devices: number }).devices).toBeGreaterThan(0)
    expect((ov.data.capabilities as { canWrite: boolean }).canWrite).toBe(true)

    const fl = await call(c, 'get_floor', { buildingId: 'LTB', level: 0, asciiMap: true })
    expect(fl.isError).toBe(false)
    expect(Array.isArray(fl.data.floorSizeM)).toBe(true)
    expect((fl.data.asciiMap as { grid: string[] }).grid.length).toBe(14)
    expect(((fl.data.rooms as { boundsM: { widthM: number } }[])[0]).boundsM.widthM).toBeGreaterThan(0)

    const topo = await call(c, 'get_topology', { includeEdges: true })
    expect(topo.isError).toBe(false)
    expect((topo.data.summary as { devices: number }).devices).toBeGreaterThan(0)
    expect(Array.isArray(topo.data.roots)).toBe(true)

    const detail = await call(c, 'get_device_details', { device: 'RT-1' })
    expect(detail.isError).toBe(false)
    expect(detail.data.id).toBe('RT-1')
    expect((detail.data.appUrls as { digitalTwin: string }).digitalTwin).toContain('/digital-twin?node=RT-1')

    const links = detail.data.links as { peer: { id: string } }[]
    if (links.length > 0) {
      const tr = await call(c, 'trace_path', { from: 'RT-1', to: links[0].peer.id })
      expect(tr.isError).toBe(false)
      expect(tr.data.reachable).toBe(true)
      expect(tr.data.hops).toBeGreaterThanOrEqual(1)
    }

    const imp = await call(c, 'analyze_impact', { devices: ['RT-1'] })
    expect(imp.isError).toBe(false)
    expect(typeof imp.data.affectedCount).toBe('number')

    const live = await call(c, 'get_live_status', { status: 'all' })
    expect(live.isError).toBe(false)
    expect((live.data.summary as { total: number }).total).toBeGreaterThan(0)

    const fix = await call(c, 'suggest_fixes')
    expect(fix.isError).toBe(false)
    expect(Array.isArray(fix.data.suggestedOps)).toBe(true)

    const ver = await call(c, 'list_versions', { limit: 5 })
    expect(ver.isError).toBe(false)
    expect(Array.isArray(ver.data.versions)).toBe(true)
    await c.close()
  }, 20_000)

  it('edit peta ramah model ringan: rectM, add_door, delete_door, update_room geometri, update_link, delete_floor + hint saat error', async () => {
    const c = await mcpClient(tok)
    // 1. Uji hint pemulihan saat posisi di luar ruangan
    const bad = await call(c, 'plan_changes', {
      ops: [{ op: 'add_device', name: 'AP Salah', type: 'ap', building: 'LTB', level: 0, at: { localM: [-50, -50] } }],
    })
    expect(bad.isError).toBe(true)
    expect(((bad.data.errors as { hint?: string }[])[0]).hint).toContain('at: { room:')

    // 2. Bangun gedung baru + ruangan rectM + koridor + pintu otomatis + perangkat + kabel + ubah kabel + ubah ukuran ruangan
    const plan1 = await call(c, 'plan_changes', {
      ops: [
        { op: 'add_building', name: 'Gedung MCP V2', rect: { center: [110.436, -7.053], widthM: 24, depthM: 14 }, floors: 3 },
        { op: 'add_room', building: 'Gedung MCP V2', level: 0, name: 'Koridor L1', kind: 'corridor', rectM: { x: 0, y: 6, widthM: 24, depthM: 3 } },
        { op: 'add_room', building: 'Gedung MCP V2', level: 0, name: 'Ruang Server V2', kind: 'room', wallMat: 'concrete', rectM: { x: 0, y: 0, widthM: 8, depthM: 6 } },
        { op: 'add_room', building: 'Gedung MCP V2', level: 0, name: 'Lab V2', kind: 'room', rectM: { x: 8, y: 0, widthM: 10, depthM: 6 } },
        { op: 'add_door', building: 'Gedung MCP V2', level: 0, room: 'Ruang Server V2', widthM: 1.0, open: true },
        { op: 'add_door', building: 'Gedung MCP V2', level: 0, room: 'Lab V2', wall: 'n', offsetFrac: 0.5, widthM: 1.2 },
        { op: 'add_stair', building: 'Gedung MCP V2', fromLevel: 0, toLevel: 1, name: 'Tangga V2', rectM: { x: 19, y: 0, widthM: 4, depthM: 6 } },
        { op: 'add_device', name: 'SW-V2-L1', type: 'switch', building: 'Gedung MCP V2', level: 0, at: { room: 'Ruang Server V2' }, ports: 24, poeBudgetW: 370 },
        { op: 'add_device', name: 'AP-V2-Lab', type: 'ap', building: 'Gedung MCP V2', level: 0, at: { room: 'Lab V2' }, poeDrawW: 12 },
        { op: 'add_link', a: 'SW-V2-L1', b: 'AP-V2-Lab', kind: 'utp', portA: 'ether1', route: 'orth' },
      ],
    })
    expect(plan1.isError).toBe(false)
    const app1 = await call(c, 'apply_changes', { planToken: plan1.data.planToken })
    expect(app1.isError).toBe(false)

    // Verifikasi hasil di get_floor + pintu + jalur
    const fl = await call(c, 'get_floor', { buildingId: 'Gedung MCP V2', level: 0, asciiMap: true })
    expect((fl.data.doors as unknown[]).length).toBe(2)
    const doorId = (fl.data.doors as { id: string }[])[0].id
    const tr = await call(c, 'trace_path', { from: 'SW-V2-L1', to: 'AP-V2-Lab' })
    expect(tr.data.reachable).toBe(true)
    expect(tr.data.hops).toBe(1)

    // 3. Uji update_room (rectM + name), update_link, delete_door, dan delete_floor
    const plan2 = await call(c, 'plan_changes', {
      ops: [
        { op: 'update_room', building: 'Gedung MCP V2', level: 0, room: 'Lab V2', set: { name: 'Lab V2 Besar', rectM: { x: 8, y: 0, widthM: 11, depthM: 6 } } },
        { op: 'update_link', a: 'SW-V2-L1', b: 'AP-V2-Lab', set: { kind: 'fiber', label: 'Uplink Lab V2', portB: 'sfp1' } },
        { op: 'delete_door', door: doorId },
        { op: 'delete_floor', building: 'Gedung MCP V2', level: 2, withContents: true },
      ],
    })
    expect(plan2.isError).toBe(false)
    const app2 = await call(c, 'apply_changes', { planToken: plan2.data.planToken })
    expect(app2.isError).toBe(false)

    const flAfter = await call(c, 'get_floor', { buildingId: 'Gedung MCP V2', level: 0 })
    expect((flAfter.data.doors as unknown[]).length).toBe(1)
    expect((flAfter.data.rooms as { name: string }[]).some((r) => r.name === 'Lab V2 Besar')).toBe(true)
    const linksAfter = await call(c, 'get_links', { deviceId: 'AP-V2-Lab' })
    expect((linksAfter.data.links as { kind: string; label: string }[])[0]).toMatchObject({ kind: 'fiber', label: 'Uplink Lab V2' })
    const blds = await call(c, 'list_buildings')
    const bV2 = (blds.data.buildings as { name: string; floors: unknown[] }[]).find((b) => b.name === 'Gedung MCP V2')
    expect(bV2?.floors.length).toBe(2)

    // Pastikan versi backup "Sebelum edit AI" tercatat di list_versions
    const vers = await call(c, 'list_versions', { limit: 5 })
    expect((vers.data.versions as { label: string }[]).some((v) => v.label.includes('Sebelum edit AI'))).toBe(true)

    await c.close()
  }, 25_000)
})
