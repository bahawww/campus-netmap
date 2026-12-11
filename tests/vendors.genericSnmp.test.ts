import { describe, expect, it } from 'vitest'
import { genericSnmpAdapter, manufacturerOf, OID } from '../server/vendors/generic-snmp'
import { FixtureSnmpClient, toIp, toNum, toStr } from '../server/vendors/snmp/client'
import { RateTracker } from '../server/vendors/util'
import type { Target } from '../server/vendors/types'
import { bump, snmpFixture } from './vendorFixtures'

const sw: Target = { id: 'SW-1', name: 'SW-LAB-1', ip: '10.0.0.2', type: 'switch' }
const t0 = Date.parse('2026-12-11T03:00:00Z')

describe('adapter SNMP generik (IF-MIB, HOST-RESOURCES, ENTITY, LLDP)', () => {
  it('menormalkan identitas, interface, CPU/memori, dan neighbor LLDP dari fixture switch HPE', async () => {
    const a = genericSnmpAdapter({ mode: 'live', open: async () => new FixtureSnmpClient(snmpFixture('snmp-generic-hpe.json')) })
    const r = (await a.poll([sw], t0)).get('SW-1')!
    expect(r.kind).toBe('ok')
    if (r.kind !== 'ok') return
    const s = r.snapshot
    expect(s.vendor).toBe('generic')
    expect(s.identity).toMatchObject({ sysName: 'SW-LAB-1', manufacturer: 'HPE', model: 'JL381A', serial: 'CN12KX0ABC', uptimeSec: 86400, mgmtIp: '10.0.0.2' })
    expect(s.identity.description).toMatch(/1920S/)
    // nama dari ifName, alias jadi deskripsi, kecepatan dari ifHighSpeed (Mbit/s)
    expect(s.interfaces.map((i) => [i.index, i.name, i.adminUp, i.operUp, i.speedBps])).toEqual([
      ['1', 'Gi1/0/1', true, true, 1e9], ['2', 'Gi1/0/2', true, false, 1e9], ['25', 'Te1/0/25', false, false, 1e10],
    ])
    expect(s.interfaces[0]).toMatchObject({ description: 'uplink ke core', inErrors: 3, outErrors: 0 })
    expect(s.interfaces[1].description).toBeNull()
    // sampel pertama: laju belum diketahui (butuh dua sampel counter)
    expect(s.interfaces.every((i) => i.inBps === null && i.outBps === null)).toBe(true)
    expect(s.traffic).toEqual({ inBps: 0, outBps: 0, measured: 0 })
    // CPU rata-rata dua core; RAM dari baris hrStorageRam (bukan flash), dikali allocation unit
    expect(s.resources).toEqual({ cpuPct: 15, memUsedBytes: 131072 * 1024, memTotalBytes: 524288 * 1024, memPct: 25 })
    expect(s.neighbors).toEqual([{ protocol: 'lldp', localPort: 'Gi1/0/1', remoteName: 'RT-CORE', remotePort: 'sfp-sfpplus1', remoteIp: '10.0.0.1', remotePlatform: 'MikroTik RouterOS 7.16.2 (stable) CCR2004-1G-12S+2XS' }])
    expect(s.warnings).toEqual([])
  })

  it('menghitung bit/detik dari selisih counter 64-bit antar poll', async () => {
    const tracker = new RateTracker()
    let table = snmpFixture('snmp-generic-hpe.json')
    const a = genericSnmpAdapter({ mode: 'live', tracker, open: async () => new FixtureSnmpClient(table) })
    await a.poll([sw], t0)
    table = bump(table, [OID.ifHCInOctets, OID.ifHCOutOctets], 7_500_000) // 7,5 MB dalam 60 dtk = 1 Mbit/s
    const r = (await a.poll([sw], t0 + 60_000)).get('SW-1')!
    if (r.kind !== 'ok') throw new Error(r.kind)
    expect(r.snapshot.interfaces[0].inBps).toBe(1_000_000)
    expect(r.snapshot.interfaces[0].outBps).toBe(1_000_000)
    expect(r.snapshot.traffic).toEqual({ inBps: 1_000_000, outBps: 1_000_000, measured: 3 })
  })

  it('counter turun (reboot) tidak menghasilkan laju negatif', async () => {
    const tracker = new RateTracker()
    expect(tracker.rate('k', 1000, 0)).toBeNull()
    expect(tracker.rate('k', 500, 1000)).toBeNull()
    expect(tracker.rate('k', 1500, 2000)).toBe(8000)
  })

  it('tanpa ifXTable memakai Counter32 dan memberi peringatan; MIB opsional yang hilang jadi peringatan', async () => {
    const t = Object.fromEntries(Object.entries(snmpFixture('snmp-generic-hpe.json')).filter(([k]) => !k.startsWith('1.3.6.1.2.1.31.') && !k.startsWith('1.3.6.1.2.1.25.') && !k.startsWith('1.0.8802.')))
    const a = genericSnmpAdapter({ mode: 'live', open: async () => new FixtureSnmpClient(t) })
    const r = (await a.poll([sw], t0)).get('SW-1')!
    if (r.kind !== 'ok') throw new Error(r.kind)
    expect(r.snapshot.interfaces.map((i) => i.name)).toEqual(['1/1', '1/2', '1/25'])
    expect(r.snapshot.interfaces[2].speedBps).toBe(4294967295)
    expect(r.snapshot.resources.cpuPct).toBeNull()
    expect(r.snapshot.neighbors).toEqual([])
    expect(r.snapshot.warnings.join('\n')).toMatch(/Counter32[\s\S]*HOST-RESOURCES-MIB: tidak tersedia[\s\S]*LLDP-MIB: tidak tersedia/)
  })

  it('timeout jadi down, grup system kosong jadi down, perangkat tanpa IP tidak dikelola', async () => {
    const a = genericSnmpAdapter({ mode: 'live', open: async (t) => new FixtureSnmpClient(t.id === 'kosong' ? {} : {}, t.id === 'mati' ? 'Request timed out' : undefined) })
    const r = await a.poll([{ id: 'mati', name: 'x', ip: '10.9.9.9' }, { id: 'kosong', name: 'y', ip: '10.9.9.8' }, { id: 'noip', name: 'z', ip: '' }], t0)
    expect(r.get('mati')).toEqual({ kind: 'down', error: 'Request timed out' })
    expect(r.get('kosong')).toMatchObject({ kind: 'down', error: expect.stringMatching(/grup system kosong/) })
    expect(r.get('noip')).toEqual({ kind: 'unmanaged', reason: 'tanpa IP' })
  })

  it('konversi nilai SNMP: Counter64 Buffer, octet string biner, IP, sysObjectID → pembuat', () => {
    expect(toNum(Buffer.from('0100000000', 'hex'))).toBe(4294967296)
    expect(toStr(Buffer.from('d4ca6d112233', 'hex'))).toBe('d4:ca:6d:11:22:33')
    expect(toStr(Buffer.from('Gi1/0/1'))).toBe('Gi1/0/1')
    expect(toIp(Buffer.from([10, 0, 1, 11]))).toBe('10.0.1.11')
    expect(manufacturerOf('1.3.6.1.4.1.14988.1')).toBe('MikroTik')
    expect(manufacturerOf('.1.3.6.1.4.1.99999.1')).toBe('enterprise 99999')
    expect(manufacturerOf(null)).toBeNull()
  })
})
