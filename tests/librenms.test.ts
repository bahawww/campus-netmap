import { spawn, type ChildProcess } from 'node:child_process'
import { createServer, type Server } from 'node:http'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { fetchLnms, matchDevices, type LnmsDevice } from '../server/librenms'

// Tiruan API LibreNMS v0 dengan bentuk respons seperti source LibreNMS (Device resource, list_alerts, get_all_ports).
// Field rahasia (community, authpass) sengaja diisi: tidak boleh pernah sampai ke klien netmap.
const TOKEN = 'lnms-test-token'
const dev = (id: number, hostname: string, ip: string, status: number, extra: Record<string, unknown> = {}) => ({
  device_id: id, hostname, sysName: hostname.toUpperCase(), ip, overwrite_ip: null, community: 'RAHASIA-COMMUNITY', authpass: 'RAHASIA-PASS',
  status, status_reason: status ? '' : 'icmp', disabled: 0, ignore: 0, uptime: 90061, last_polled: '2026-10-22 09:00:00', last_ping_timetaken: 1.25,
  os: 'routeros', hardware: 'RB941', ...extra,
})
let fail = false, noList = false
const seenAuth: string[] = []
const mock: Server = createServer((req, res) => {
  seenAuth.push(String(req.headers.authorization))
  if (req.headers.authorization !== `Bearer ${TOKEN}` || fail) { res.writeHead(fail ? 500 : 401); return void res.end('{}') }
  const url = new URL(req.url!, 'http://x')
  const send = (o: unknown) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ status: 'ok', message: '', ...(o as object) })) }
  if (url.pathname === '/api/v0/devices' && noList) return send({})
  if (url.pathname === '/api/v0/devices') return send({ count: 4, devices: [dev(1, '10.0.1.16', '10.0.1.16', 1), dev(2, 'sw-ltb', '10.0.1.10', 0), dev(3, 'ap-lain', '10.9.9.9', 1), dev(4, 'mati', '10.9.9.8', 0, { disabled: 1 })] })
  if (url.pathname === '/api/v0/alerts') return send({ count: 1, alerts: [{ id: 7, device_id: 2, rule_id: 3, hostname: 'sw-ltb', state: 1, severity: 'critical', name: 'Devices up/down', timestamp: '2026-10-22 08:59:00' }] })
  if (url.pathname === '/api/v0/ports') return send({ ports: [
    { port_id: 1, device_id: 2, ifName: 'ether1', ifAdminStatus: 'up', ifOperStatus: 'up', ifInOctets_rate: 1000, ifOutOctets_rate: 500 },
    { port_id: 2, device_id: 2, ifName: 'ether2', ifAdminStatus: 'up', ifOperStatus: 'down', ifInOctets_rate: 0, ifOutOctets_rate: 0 },
    { port_id: 3, device_id: 2, ifName: 'ether3', ifAdminStatus: 'down', ifOperStatus: 'down', ifInOctets_rate: 0, ifOutOctets_rate: 0 },
  ] })
  res.writeHead(404); res.end('{}')
})
let MOCK = ''
beforeAll(() => new Promise<void>((ok) => mock.listen(0, '127.0.0.1', () => { MOCK = `http://127.0.0.1:${(mock.address() as { port: number }).port}`; ok() })))
afterAll(() => new Promise<void>((ok) => mock.close(() => ok())))

describe('adapter LibreNMS', () => {
  it('mengambil perangkat, alert, port; token lewat Bearer; field rahasia tidak ikut', async () => {
    const r = await fetchLnms({ url: MOCK, token: TOKEN, publicUrl: 'https://nms.kampus' })
    expect(seenAuth.at(-1)).toBe(`Bearer ${TOKEN}`)
    expect(r.devices.map((d) => [d.device_id, d.up, d.disabled])).toEqual([[1, true, false], [2, false, false], [3, true, false], [4, false, true]])
    expect(r.devices[0]).toMatchObject({ ip: '10.0.1.16', rtt: 1.25, uptime: 90061, os: 'routeros' })
    expect(JSON.stringify(r.devices)).not.toMatch(/RAHASIA/)
    expect(r.alerts).toMatchObject([{ device_id: 2, severity: 'critical', name: 'Devices up/down' }])
    expect(r.ports.get(2)).toMatchObject({ total: 3, up: 1, down: 1, downNames: ['ether2'], inBps: 8000, outBps: 4000 })
  })
  it('token salah = error jelas', async () => {
    await expect(fetchLnms({ url: MOCK, token: 'salah', publicUrl: '' })).rejects.toThrow(/HTTP 401/)
  })
  it('respons tanpa daftar perangkat = error, bukan daftar kosong', async () => {
    noList = true
    try { await expect(fetchLnms({ url: MOCK, token: TOKEN, publicUrl: '' })).rejects.toThrow(/tanpa daftar perangkat/) } finally { noList = false }
  })
  it('pencocokan: kolom librenms > IP > nama; satu perangkat LibreNMS hanya dipakai sekali', () => {
    const L = (id: number, hostname: string, ip: string | null, sysName: string | null = null) => ({ device_id: id, hostname, ip, sysName, up: true, disabled: false } as LnmsDevice)
    const lnms = [L(1, 'core', '10.0.0.1'), L(2, 'sw-a', '10.0.0.2', 'Switch A'), L(3, 'ap-x', null), L(4, 'sisa', '10.0.0.4')]
    const m = matchDevices([
      { id: 'a', name: 'Router', ip: '10.0.0.9', librenms: 'core' }, // eksplisit menang walau IP beda
      { id: 'b', name: 'X', ip: '10.0.0.2' }, // IP
      { id: 'c', name: 'switch a', ip: '' }, // nama, tapi sw-a sudah dipakai b
      { id: 'd', name: 'AP-X', ip: '' }, // nama = hostname
      { id: 'e', name: 'Tak ada', ip: '10.1.1.1' },
    ], lnms)
    expect(Object.fromEntries([...m.byNet].map(([k, v]) => [k, v.device_id]))).toEqual({ a: 1, b: 2, d: 3 })
    expect(m.unmatchedNet).toEqual(['c', 'e'])
    expect(m.unmatchedLnms.map((d) => d.device_id)).toEqual([4])
  })
  it('IP ganda di peta: perangkat LibreNMS berikutnya dengan IP sama tetap bisa dipakai, tidak dobel', () => {
    const L = (id: number, ip: string) => ({ device_id: id, hostname: `h${id}`, ip, sysName: null, up: true, disabled: false } as LnmsDevice)
    const m = matchDevices([{ id: 'a', name: 'A', ip: '10.0.0.1' }, { id: 'b', name: 'B', ip: '10.0.0.1' }, { id: 'c', name: 'C', ip: '10.0.0.1' }], [L(1, '10.0.0.1'), L(2, '10.0.0.1')])
    expect(Object.fromEntries([...m.byNet].map(([k, v]) => [k, v.device_id]))).toEqual({ a: 1, b: 2 })
    expect(m.unmatchedNet).toEqual(['c'])
  })
})

describe('server netmap dalam mode LibreNMS', () => {
  // 7100–7599: bebas dari daftar "bad ports" fetch (dulu 5800–6299 memuat 6000/X11 → 'bad port', gagal acak 1:500)
  const PORT = 7100 + Math.floor(Math.random() * 500), BASE = `http://127.0.0.1:${PORT}`
  const dir = mkdtempSync(join(tmpdir(), 'netmap-lnms-'))
  let proc: ChildProcess, sid = ''
  beforeAll(async () => {
    await new Promise<void>((ok, bad) => {
      proc = spawn(process.execPath, ['server/index.ts'], { env: { ...process.env, NETMAP_DATA: dir, PORT: String(PORT), HOST: '127.0.0.1', NETMAP_USER: 'admin', NETMAP_PASS: 'adminpass123', NETMAP_LIBRENMS_URL: MOCK, NETMAP_LIBRENMS_TOKEN: TOKEN, NETMAP_LIBRENMS_PUBLIC_URL: 'https://nms.kampus/', NETMAP_LIBRENMS_INTERVAL: '1' }, stdio: ['ignore', 'pipe', 'pipe'] })
      const t = setTimeout(() => bad(new Error('server tidak start')), 15_000)
      proc.stdout!.on('data', (d) => { if (String(d).includes('netmap: http')) { clearTimeout(t); ok() } })
    })
    const r = await fetch(`${BASE}/login`, { method: 'POST', headers: { origin: BASE, 'content-type': 'application/x-www-form-urlencoded' }, body: 'user=admin&pass=adminpass123', redirect: 'manual' })
    sid = /netmap_sid=([0-9a-f]+)/.exec(r.headers.get('set-cookie') ?? '')![1]
    await new Promise((r2) => setTimeout(r2, 1500))
  }, 30_000)
  afterAll(() => { proc.kill(); rmSync(dir, { recursive: true, force: true }) })
  const get = async (p: string) => (await fetch(`${BASE}${p}`, { headers: { cookie: `netmap_sid=${sid}` } })).json()

  it('status perangkat peta berasal dari LibreNMS (cocok lewat IP)', async () => {
    const st = await get('/api/status') as { source: string; stale: boolean; devices: Record<string, { status: string; rtt?: number }> }
    expect(st.source).toBe('librenms')
    expect(st.stale).toBe(false)
    expect(st.devices['RT-1']).toMatchObject({ status: 'up', rtt: 1.25 }) // 10.0.1.16
    expect(st.devices['SW-1']).toMatchObject({ status: 'down' }) // 10.0.1.10, langsung DOWN tanpa menunggu 2 kali
    expect(st.devices['AP-1']).toBeUndefined() // tidak ada di LibreNMS = tidak dipantau (bukan status lama / ping)
  })
  it('/api/librenms: alert terpetakan ke perangkat peta, tautan publik, tanpa rahasia', async () => {
    const raw = await (await fetch(`${BASE}/api/librenms`, { headers: { cookie: `netmap_sid=${sid}` } })).text()
    expect(raw).not.toMatch(/RAHASIA|lnms-test-token/)
    const l = JSON.parse(raw)
    expect(l).toMatchObject({ enabled: true, url: 'https://nms.kampus', error: '', stale: false })
    expect(l.alerts[0]).toMatchObject({ netmap: 'SW-1', severity: 'critical' })
    expect(l.devices['SW-1']).toMatchObject({ device_id: 2, url: 'https://nms.kampus/device/device=2/', ports: { down: 1 } })
    expect(l.unmatchedLnms.map((d: { hostname: string }) => d.hostname)).toEqual(['ap-lain']) // yang disabled tidak didaftar
  })
  it('LibreNMS gagal: error terlihat, lalu status menjadi tidak diketahui (bukan DOWN massal)', async () => {
    fail = true
    await new Promise((r) => setTimeout(r, 1500))
    expect((await get('/api/librenms')).error).toMatch(/HTTP 500/)
    await new Promise((r) => setTimeout(r, 3000)) // stale = 3,5 × interval (1 dtk)
    const st = await get('/api/status') as { stale: boolean; devices: object }
    expect(st.stale).toBe(true)
    expect(st.devices).toEqual({})
    fail = false
  }, 15_000)
})
