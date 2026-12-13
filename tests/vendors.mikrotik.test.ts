import { describe, expect, it } from 'vitest'
import { mikrotikAdapter, mikrotikConfigFromEnv, parseRosSpeed, type FetchLike } from '../server/vendors/mikrotik'
import { parseRosUptime } from '../server/vendors/util'
import type { Target } from '../server/vendors/types'
import { fixture } from './vendorFixtures'

const rt: Target = { id: 'RT-1', name: 'RT-CORE', ip: '10.0.0.1', type: 'router' }
const cfg = { scheme: 'https' as const, user: 'netmap-ro', pass: 'rahasia', timeoutMs: 1000 }

// fetch palsu yang menjawab dari fixture REST; mencatat URL dan header
function fakeRouter(data: Record<string, unknown>, opts: { status?: (menu: string) => number; fail?: boolean } = {}) {
  const calls: { url: string; auth: string }[] = []
  const f: FetchLike = async (url, init) => {
    calls.push({ url, auth: init.headers.authorization })
    if (opts.fail) throw new TypeError('fetch failed (connect ECONNREFUSED)')
    const menu = url.replace(/^.*\/rest\//, '')
    const status = opts.status?.(menu) ?? (menu in data ? 200 : 404)
    return { ok: status === 200, status, json: async () => data[menu] }
  }
  return { f, calls }
}

describe('adapter MikroTik (RouterOS REST API)', () => {
  it('menormalkan /rest system, interface, ethernet, ip/neighbor', async () => {
    const { f, calls } = fakeRouter(fixture('mikrotik-rest.json'))
    const r = (await mikrotikAdapter({ mode: 'live', config: cfg, fetch: f }).poll([rt], 0)).get('RT-1')!
    expect(r.kind).toBe('ok')
    if (r.kind !== 'ok') return
    const s = r.snapshot
    expect(s.identity).toMatchObject({ sysName: 'RT-CORE', manufacturer: 'MikroTik', model: 'CCR2004-1G-12S+2XS', os: 'RouterOS', version: '7.16.2', serial: 'HE10ABCDEF1', uptimeSec: 2 * 604800 + 3 * 86400 + 4 * 3600 + 5 * 60 + 6 })
    expect(s.resources).toEqual({ cpuPct: 7, memUsedBytes: 1073741824, memTotalBytes: 4294967296, memPct: 25 })
    expect(s.interfaces.map((i) => [i.name, i.adminUp, i.operUp, i.speedBps, i.description])).toEqual([
      ['ether1', true, true, 1e9, 'uplink ISP'], ['sfp-sfpplus1', true, true, 1e10, null], ['sfp-sfpplus2', false, false, 1e10, null],
    ])
    expect(s.interfaces[1].inErrors).toBe(2)
    expect(s.neighbors).toEqual([
      { protocol: 'lldp', localPort: 'sfp-sfpplus1', remoteName: 'SW-LAB-1', remotePort: 'Gi1/0/1', remoteIp: '10.0.0.2', remotePlatform: 'HPE' },
      { protocol: 'cdp', localPort: 'ether1', remoteName: 'RT-CABANG', remotePort: 'ether1', remoteIp: '10.0.0.3', remotePlatform: 'MikroTik RB4011iGS+ 7.15' },
    ])
    expect(s.warnings).toEqual([])
    // Basic auth ke https://<ip>/rest/…; kredensial hanya di header permintaan server
    expect(calls[0]).toEqual({ url: 'https://10.0.0.1/rest/system/identity', auth: 'Basic ' + Buffer.from('netmap-ro:rahasia').toString('base64') })
    expect(JSON.stringify(s)).not.toContain('rahasia')
  })

  it('laju dari rx-byte/tx-byte antar poll', async () => {
    const data = fixture<Record<string, unknown>>('mikrotik-rest.json')
    const a = mikrotikAdapter({ mode: 'live', config: cfg, fetch: (u, i) => fakeRouter(data).f(u, i) })
    await a.poll([rt], 0)
    data.interface = (data.interface as Record<string, string>[]).map((x) => ({ ...x, 'rx-byte': String(Number(x['rx-byte']) + 1_250_000), 'tx-byte': String(Number(x['tx-byte']) + 125_000) }))
    const r = (await a.poll([rt], 10_000)).get('RT-1')!
    if (r.kind !== 'ok') throw new Error(r.kind)
    expect(r.snapshot.interfaces[0]).toMatchObject({ inBps: 1_000_000, outBps: 100_000 })
  })

  it('router tidak menjawab = down; HTTP 401 = error (terjangkau tapi data tidak ada); menu opsional gagal = peringatan', async () => {
    const down = await mikrotikAdapter({ mode: 'live', config: cfg, fetch: fakeRouter({}, { fail: true }).f }).poll([rt], 0)
    expect(down.get('RT-1')).toMatchObject({ kind: 'down', error: expect.stringMatching(/ECONNREFUSED/) })
    const unauth = await mikrotikAdapter({ mode: 'live', config: cfg, fetch: fakeRouter({}, { status: () => 401 }).f }).poll([rt], 0)
    expect(unauth.get('RT-1')).toEqual({ kind: 'error', error: 'RouterOS /rest/system/identity: HTTP 401' })
    const partial = await mikrotikAdapter({ mode: 'live', config: cfg, fetch: fakeRouter({ 'system/identity': { name: 'hEX' }, interface: [] }).f }).poll([rt], 0)
    const p = partial.get('RT-1')!
    if (p.kind !== 'ok') throw new Error(p.kind)
    expect(p.snapshot.identity.sysName).toBe('hEX')
    expect(p.snapshot.warnings).toEqual(expect.arrayContaining(['/rest/system/resource: RouterOS /rest/system/resource: HTTP 404', '/rest/ip/neighbor: RouterOS /rest/ip/neighbor: HTTP 404']))
  })

  it('env, kecepatan port, dan format uptime RouterOS', () => {
    expect(mikrotikConfigFromEnv({ NETMAP_MIKROTIK_USER: 'u', NETMAP_MIKROTIK_PASS: 'p', NETMAP_MIKROTIK_SCHEME: 'http', NETMAP_MIKROTIK_PORT: '8080' })).toEqual({ scheme: 'http', port: 8080, user: 'u', pass: 'p', timeoutMs: 5000 })
    expect(mikrotikConfigFromEnv({}).scheme).toBe('https')
    expect(parseRosSpeed('100Mbps')).toBe(1e8)
    expect(parseRosSpeed('2.5Gbps')).toBe(2.5e9)
    expect(parseRosSpeed(undefined)).toBeNull()
    expect(parseRosUptime('1d02:03:04')).toBe(86400 + 7384)
    expect(parseRosUptime('3h20m')).toBe(12000)
    expect(parseRosUptime('')).toBeNull()
  })
})

describe('format uptime RouterOS', () => {
  it('campuran satuan dan jam', () => {
    expect(parseRosUptime('2w3d04:05:06')).toBe(2 * 604800 + 3 * 86400 + 14706)
    expect(parseRosUptime('03:04:05')).toBe(11045)
    expect(parseRosUptime('1w2d3h4m5s')).toBe(604800 + 172800 + 10800 + 245)
    expect(parseRosUptime('kemarin')).toBeNull()
  })
})
