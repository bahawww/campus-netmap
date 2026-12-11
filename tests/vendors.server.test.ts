import { spawn, type ChildProcess } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'

// Server utuh dengan lapisan vendor mode mock sebagai sumber status monitor (data awal dari public/data)
describe('server netmap dengan NETMAP_MONITOR_SOURCE=vendors (mock)', () => {
  const PORT = 7600 + Math.floor(Math.random() * 300), BASE = `http://127.0.0.1:${PORT}`
  const dir = mkdtempSync(join(tmpdir(), 'netmap-vendors-'))
  let proc: ChildProcess, sid = '', out = ''
  beforeAll(async () => {
    await new Promise<void>((ok, bad) => {
      proc = spawn(process.execPath, ['server/index.ts'], { env: { ...process.env, NETMAP_DATA: dir, PORT: String(PORT), HOST: '127.0.0.1', NETMAP_USER: 'admin', NETMAP_PASS: 'adminpass123', NETMAP_VENDOR_MODE: 'mock', NETMAP_MONITOR_SOURCE: 'vendors', NETMAP_VENDOR_INTERVAL: '10', NETMAP_SNMP_COMMUNITY: 'RAHASIA-COMMUNITY' }, stdio: ['ignore', 'pipe', 'pipe'] })
      const t = setTimeout(() => bad(new Error('server tidak start')), 15_000)
      proc.stderr!.on('data', (d) => { out += String(d) })
      proc.stdout!.on('data', (d) => { out += String(d); if (String(d).includes('netmap: http')) { clearTimeout(t); ok() } })
    })
    const r = await fetch(`${BASE}/login`, { method: 'POST', headers: { origin: BASE, 'content-type': 'application/x-www-form-urlencoded' }, body: 'user=admin&pass=adminpass123', redirect: 'manual' })
    sid = /netmap_sid=([0-9a-f]+)/.exec(r.headers.get('set-cookie') ?? '')![1]
    await new Promise((r2) => setTimeout(r2, 2500)) // poll pertama 1 dtk setelah start
  }, 30_000)
  afterAll(() => { proc.kill(); rmSync(dir, { recursive: true, force: true }) })
  const get = async (p: string, auth = true) => fetch(`${BASE}${p}`, { headers: auth ? { cookie: `netmap_sid=${sid}` } : {} })

  it('/api/vendors butuh login dan tidak membocorkan kredensial', async () => {
    expect((await get('/api/vendors', false)).status).toBe(401)
    const raw = await (await get('/api/vendors')).text()
    expect(raw).not.toMatch(/RAHASIA/)
    const v = JSON.parse(raw)
    expect(v).toMatchObject({ enabled: true, mode: 'mock', interval: 10_000 })
    expect(v.devices.length).toBeGreaterThan(5)
    expect(Object.values(v.counts as Record<string, number>).filter((n) => n > 0).length).toBeGreaterThanOrEqual(3) // demo menampilkan beberapa vendor
    expect(out).toMatch(/lapisan vendor aktif \(mock/)
  })

  it('status monitor berasal dari lapisan vendor', async () => {
    const st = await (await get('/api/status')).json() as { source: string; stale: boolean; devices: Record<string, { status: string }> }
    expect(st.source).toBe('vendors')
    expect(st.stale).toBe(false)
    const states = Object.values(st.devices).map((d) => d.status)
    expect(states.length).toBeGreaterThan(5)
    expect(states.filter((s) => s === 'up').length).toBeGreaterThan(states.length / 2)
  })

  it('detail satu perangkat dan perbandingan topologi', async () => {
    const v = await (await get('/api/vendors')).json() as { devices: { id: string; state: string }[] }
    const id = v.devices.find((d) => d.state === 'ok')!.id
    const one = await (await get(`/api/vendors/${encodeURIComponent(id)}`)).json()
    expect(one).toMatchObject({ id, result: { kind: 'ok', snapshot: { targetId: id } } })
    expect((await get('/api/vendors/TIDAK-ADA')).status).toBe(404)
    const topo = await (await get('/api/vendors/topology')).json() as { confirmed: unknown[]; missingInNetwork: unknown[]; notOnMap: unknown[] }
    expect(topo.confirmed.length).toBeGreaterThan(0)
  })
})
