import { describe, expect, it } from 'vitest'
import { buildMockDevices, mockBps, mockOctets, MockWorld, reachableAt } from '../server/vendors/mock'
import { createAdapters, resolveVendor, vendorConfig, vendorFromModel } from '../server/vendors/registry'
import { compareTopology, VendorHub, type DeviceEntry } from '../server/vendors/hub'
import type { Neighbor, PollResult, Target, VendorId } from '../server/vendors/types'

// Topologi kecil: router MikroTik → switch Cisco → dua AP (generik dan LibreNMS)
const targets: Target[] = [
  { id: 'RT', name: 'RT-CORE', ip: '10.1.0.1', type: 'router' },
  { id: 'SW', name: 'SW-CORE', ip: '10.1.0.2', type: 'switch' },
  { id: 'AP1', name: 'AP-LOBI', ip: '10.1.0.11', type: 'ap' },
  { id: 'AP2', name: 'AP-AULA', ip: '10.1.0.12', type: 'ap', vendor: 'librenms' },
]
const links = [{ a: 'RT', b: 'SW' }, { a: 'SW', b: 'AP1' }, { a: 'SW', b: 'AP2' }]
const env = { NETMAP_VENDOR_MODE: 'mock', NETMAP_VENDOR_INTERVAL: '30' }
const source = { targets: () => targets, links: () => links }
// Waktu yang semua perangkatnya terjangkau di mock (gangguan mock berpola per 10 menit)
const now = (() => { let t = Date.parse('2026-12-11T06:00:00Z'); while (targets.some((x) => !reachableAt(x.id, t) || !reachableAt(x.id, t - 60_000))) t += 600_000; return t })()

describe('mode mock dan registry vendor', () => {
  it('env: mati secara bawaan, mock, live dengan sebagian vendor tetap mock', () => {
    expect(vendorConfig({}).mode).toBe('off')
    const m = vendorConfig(env)
    expect(m).toMatchObject({ mode: 'mock', intervalMs: 30_000, fallback: 'generic', byType: { router: 'mikrotik', switch: 'cisco', ap: 'generic' } })
    expect(Object.values(m.modes).every((x) => x === 'mock')).toBe(true)
    const l = vendorConfig({ NETMAP_VENDOR_MODE: 'live', NETMAP_VENDOR_MOCK: 'cisco,librenms', NETMAP_VENDOR_INTERVAL: '2' })
    expect(l.modes).toEqual({ generic: 'live', mikrotik: 'live', cisco: 'mock', librenms: 'mock' })
    expect(l.intervalMs).toBe(10_000) // minimal 10 detik
    expect(l.byType).toEqual({})
    expect(l.problems.join()).toMatch(/NETMAP_MIKROTIK_USER/)
    expect(vendorConfig({ NETMAP_VENDOR_MODE: 'simulasi' }).problems.join()).toMatch(/tidak dikenal/)
  })

  it('urutan penentuan vendor: properti vendor → model → jenis → bawaan', () => {
    const cfg = vendorConfig({ NETMAP_VENDOR_MODE: 'live', NETMAP_VENDOR_BY_TYPE: 'switch=cisco, ap=mikrotik', NETMAP_VENDOR_DEFAULT: 'librenms' })
    const r = (t: Partial<Target>) => resolveVendor({ id: 'x', name: 'x', ip: '', ...t }, cfg)
    expect(r({ vendor: 'generic', model: 'CCR2004', type: 'switch' })).toBe('generic')
    expect(r({ model: 'MikroTik CRS326-24G-2S+', type: 'switch' })).toBe('mikrotik')
    expect(r({ model: 'Catalyst C9200L', type: 'ap' })).toBe('cisco')
    expect(r({ type: 'ap' })).toBe('mikrotik')
    expect(r({ type: 'server' })).toBe('librenms')
    expect(vendorFromModel('hAP ax3')).toBe('mikrotik')
    expect(vendorFromModel('HPE 1920S')).toBeNull()
  })

  it('data dummy deterministik: waktu sama → nilai sama; counter oktet naik terus', () => {
    const w = new MockWorld()
    w.set(targets, links, (t) => resolveVendor(t, vendorConfig(env)))
    const a = buildMockDevices(w, now), b = buildMockDevices(w, now)
    expect(JSON.stringify([...a])).toBe(JSON.stringify([...b]))
    const p = a.get('SW')!.ports.find((x) => x.operUp)!
    let prev = -1
    for (let t = now; t < now + 86_400_000; t += 3_600_000) { const o = mockOctets(p, 'in', t); expect(o).toBeGreaterThan(prev); prev = o }
    // pola harian: siang (13.00 WIB) lebih ramai dari dini hari (03.00 WIB)
    expect(mockBps(p, 'in', Date.parse('2026-12-11T06:00:00Z'))).toBeGreaterThan(mockBps(p, 'in', Date.parse('2026-12-10T20:00:00Z')))
  })

  it('poll mock: tiap vendor lewat adapter aslinya, neighbor cocok dengan kabel di peta', async () => {
    const hub = new VendorHub(env, source)
    const round = (await hub.pollOnce(now))!
    const kinds = Object.fromEntries([...round.entries.values()].map((e) => [e.id, [e.vendor, e.mode, e.result.kind]]))
    expect(kinds).toEqual({ RT: ['mikrotik', 'mock', 'ok'], SW: ['cisco', 'mock', 'ok'], AP1: ['generic', 'mock', 'ok'], AP2: ['librenms', 'mock', 'ok'] })
    const snap = (id: string) => { const r = round.entries.get(id)!.result; if (r.kind !== 'ok') throw new Error(id); return r.snapshot }
    expect(snap('RT').identity).toMatchObject({ manufacturer: 'MikroTik', os: 'RouterOS' })
    expect(snap('SW').identity).toMatchObject({ manufacturer: 'Cisco', os: 'IOS-XE' })
    expect(snap('SW').neighbors.map((n: Neighbor) => n.protocol)).toContain('cdp')
    // mock sudah memberi sampel sebelumnya, jadi laju langsung terisi di poll pertama
    expect(snap('SW').traffic.measured).toBeGreaterThan(0)
    expect(snap('RT').resources.cpuPct).not.toBeNull()
    const diff = compareTopology(round.entries, targets, links)
    expect(diff.confirmed).toHaveLength(3)
    expect(diff.missingInNetwork).toEqual([])
    expect(diff.notOnMap).toEqual([])
    const sum = hub.summary()
    expect(sum).toMatchObject({ enabled: true, mode: 'mock', counts: { generic: 1, mikrotik: 1, cisco: 1, librenms: 1 }, duplicateIps: [] })
    expect(JSON.stringify(sum)).not.toMatch(/community|password|NETMAP_/i)
  })

  it('perbandingan topologi menangkap kabel yang hilang dan neighbor yang tidak ada di peta', () => {
    const nb = (remoteName: string, remoteIp: string | null): Neighbor => ({ protocol: 'lldp', localPort: 'p1', remoteName, remotePort: null, remoteIp, remotePlatform: null })
    const ok = (id: string, neighbors: Neighbor[]): DeviceEntry => ({ id, name: id, vendor: 'generic' as VendorId, mode: 'mock', at: 0, result: { kind: 'ok', snapshot: { neighbors } } as unknown as PollResult })
    const entries = new Map([
      ['RT', ok('RT', [nb('SW-CORE.kampus', null), nb('tamu', null)])],
      ['SW', ok('SW', [nb('apa saja', '10.1.0.1')])],
      ['AP1', ok('AP1', [])],
    ])
    const d = compareTopology(entries, targets, links)
    expect(d.confirmed).toEqual([{ a: 'RT', b: 'SW' }])
    expect(d.missingInNetwork).toEqual([{ a: 'SW', b: 'AP1' }]) // AP2 tidak terpoll: kabelnya tidak dinilai
    expect(d.notOnMap).toEqual([{ device: 'RT', localPort: 'p1', remote: 'tamu', remoteDevice: null, protocol: 'lldp' }])
  })

  it('mode off tidak membuat adapter dan tidak mem-poll', async () => {
    const hub = new VendorHub({}, source)
    expect(hub.enabled).toBe(false)
    expect(await hub.pollOnce(now)).toBeNull()
    expect(createAdapters(vendorConfig(env), env, new MockWorld()).cisco.mode).toBe('mock')
  })
})
