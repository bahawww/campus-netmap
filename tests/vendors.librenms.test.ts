import { createServer, type Server } from 'node:http'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { librenmsAdapter, liveLnmsLoader } from '../server/vendors/librenms'
import type { Target } from '../server/vendors/types'
import { fixture } from './vendorFixtures'

// Tiruan LibreNMS API v0 yang menjawab dari fixture; links bisa dimatikan untuk menguji panggilan opsional
const data = fixture<{ devices: unknown[]; alerts: unknown[]; ports: unknown[]; links: unknown[] }>('librenms-api.json')
const TOKEN = 'lnms-fixture-token'
let linksFail = false
const paths: string[] = []
const api: Server = createServer((req, res) => {
  const url = new URL(req.url!, 'http://x')
  paths.push(url.pathname + url.search)
  if (req.headers.authorization !== `Bearer ${TOKEN}`) { res.writeHead(401); return void res.end('{}') }
  const send = (o: object) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ status: 'ok', ...o })) }
  if (url.pathname === '/api/v0/devices') return send({ devices: data.devices })
  if (url.pathname === '/api/v0/alerts') return send({ alerts: data.alerts })
  if (url.pathname === '/api/v0/ports') return send({ ports: data.ports })
  if (url.pathname === '/api/v0/resources/links' && !linksFail) return send({ links: data.links })
  res.writeHead(500); res.end('{}')
})
let URL_ = ''
beforeAll(() => new Promise<void>((ok) => api.listen(0, '127.0.0.1', () => { URL_ = `http://127.0.0.1:${(api.address() as { port: number }).port}`; ok() })))
afterAll(() => new Promise<void>((ok) => api.close(() => ok())))

const targets: Target[] = [
  { id: 'RT-B', name: 'Router Gedung B', ip: '10.0.3.1' },
  { id: 'SW-B', name: 'sw-gedung-b', ip: '' }, // cocok lewat nama
  { id: 'AP-X', name: 'AP lama', ip: '10.0.3.3' }, // disabled di LibreNMS
  { id: 'AP-Y', name: 'AP baru', ip: '10.0.3.99' }, // belum ada di LibreNMS
]

describe('adapter LibreNMS (membungkus server/librenms.ts)', () => {
  it('perangkat up jadi snapshot dengan port dan neighbor; down, disabled, dan tidak cocok dibedakan', async () => {
    linksFail = false
    const a = librenmsAdapter({ mode: 'live', load: liveLnmsLoader({ url: URL_, token: TOKEN, publicUrl: URL_ }) })
    const r = await a.poll(targets, 1000)
    const rt = r.get('RT-B')!
    expect(rt.kind).toBe('ok')
    if (rt.kind !== 'ok') return
    expect(rt.snapshot.identity).toMatchObject({ sysName: 'rt-gedung-b', model: 'RB4011iGS+', os: 'routeros', uptimeSec: 86400, mgmtIp: '10.0.3.1' })
    expect(rt.snapshot.rttMs).toBe(2.5)
    // ifInOctets_rate LibreNMS dalam byte/detik → bit/detik
    expect(rt.snapshot.interfaces.map((i) => [i.name, i.operUp, i.inBps, i.outBps, i.description])).toEqual([['ether1', true, 10_000_000, 2_000_000, 'ke ISP'], ['ether2', false, 0, 0, null]])
    expect(rt.snapshot.traffic).toEqual({ inBps: 10_000_000, outBps: 2_000_000, measured: 2 })
    expect(rt.snapshot.neighbors).toEqual([{ protocol: 'lldp', localPort: 'ether1', remoteName: 'isp-gw', remotePort: 'xe-0/0/1', remoteIp: null, remotePlatform: 'Juniper MX204' }])
    expect(rt.snapshot.resources.cpuPct).toBeNull()
    expect(r.get('SW-B')).toEqual({ kind: 'down', error: 'LibreNMS: down (icmp)', rttMs: 0 })
    expect(r.get('AP-X')).toMatchObject({ kind: 'unmanaged', reason: expect.stringMatching(/disabled/) })
    expect(r.get('AP-Y')).toMatchObject({ kind: 'unmanaged', reason: expect.stringMatching(/tidak cocok/) })
    expect(paths.some((p) => p.startsWith('/api/v0/ports?columns=port_id,device_id,ifName,ifAlias'))).toBe(true)
  })

  it('endpoint links gagal: tetap ok, peringatan dicatat', async () => {
    linksFail = true
    const r = (await librenmsAdapter({ mode: 'live', load: liveLnmsLoader({ url: URL_, token: TOKEN, publicUrl: URL_ }) }).poll(targets, 0)).get('RT-B')!
    if (r.kind !== 'ok') throw new Error(r.kind)
    expect(r.snapshot.neighbors).toEqual([])
    expect(r.snapshot.warnings.some((w) => /LibreNMS links: HTTP 500/.test(w))).toBe(true)
  })

  it('LibreNMS tidak terjangkau: semua perangkat "error" (status tidak diketahui), bukan down massal', async () => {
    const r = await librenmsAdapter({ mode: 'live', load: liveLnmsLoader({ url: URL_, token: 'salah', publicUrl: URL_ }) }).poll(targets, 0)
    expect([...r.values()].every((x) => x.kind === 'error')).toBe(true)
  })
})
