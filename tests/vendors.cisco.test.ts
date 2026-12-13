import { describe, expect, it } from 'vitest'
import { ciscoAdapter, mergeNeighbors, parseCiscoDescr } from '../server/vendors/cisco'
import { FixtureSnmpClient } from '../server/vendors/snmp/client'
import type { Neighbor, Target } from '../server/vendors/types'
import { snmpFixture } from './vendorFixtures'

const core: Target = { id: 'SW-CORE', name: 'SW-CORE', ip: '10.0.1.1', type: 'switch' }

describe('adapter Cisco (SNMP + MIB Cisco)', () => {
  it('membaca IOS-XE: versi dari sysDescr, CPU/memori dari CISCO-PROCESS/MEMORY-POOL, neighbor dari CDP', async () => {
    const a = ciscoAdapter({ mode: 'live', open: async () => new FixtureSnmpClient(snmpFixture('snmp-cisco-ios.json')) })
    const r = (await a.poll([core], Date.parse('2026-12-11T03:00:00Z'))).get('SW-CORE')!
    expect(r.kind).toBe('ok')
    if (r.kind !== 'ok') return
    const s = r.snapshot
    expect(s.vendor).toBe('cisco')
    expect(s.identity).toMatchObject({ sysName: 'SW-CORE.kampus.local', manufacturer: 'Cisco', model: 'C9200L-24P-4G', serial: 'FOC2233X0YZ', os: 'IOS-XE', version: '17.9.4a', uptimeSec: 3600 })
    // CPU 1 menit; memori hanya pool "Processor" (I/O tidak ikut)
    expect(s.resources).toEqual({ cpuPct: 23, memUsedBytes: 300_000_000, memTotalBytes: 1_000_000_000, memPct: 30 })
    expect(s.interfaces.map((i) => i.name)).toEqual(['Gi1/0/1', 'Gi1/0/2'])
    expect(s.neighbors).toEqual([{ protocol: 'cdp', localPort: 'Gi1/0/1', remoteName: 'AP-LOBI.kampus.local', remotePort: 'GigabitEthernet0', remoteIp: '10.0.1.11', remotePlatform: 'cisco C9120AXI-F' }])
    // IOS tidak mengisi HOST-RESOURCES dan LLDP mati: bukan masalah, tidak jadi peringatan
    expect(s.warnings).toEqual([])
  })

  it('tanpa CDP dan tanpa MIB CPU Cisco: tetap ok dengan peringatan', async () => {
    const t = Object.fromEntries(Object.entries(snmpFixture('snmp-cisco-ios.json')).filter(([k]) => !k.startsWith('1.3.6.1.4.1.9.')))
    const r = (await ciscoAdapter({ mode: 'live', open: async () => new FixtureSnmpClient(t) }).poll([core], 0)).get('SW-CORE')!
    if (r.kind !== 'ok') throw new Error(r.kind)
    expect(r.snapshot.resources.cpuPct).toBeNull()
    expect(r.snapshot.neighbors).toEqual([])
    expect(r.snapshot.warnings.some((w) => w.startsWith('CISCO-PROCESS/MEMORY-POOL-MIB'))).toBe(true)
  })

  it('mengenali keluarga OS dari sysDescr', () => {
    expect(parseCiscoDescr('Cisco NX-OS(tm) n9000, Software (n9000-dk9), Version 9.3(8), RELEASE SOFTWARE')).toEqual({ os: 'NX-OS', version: '9.3(8)' })
    expect(parseCiscoDescr('Cisco IOS Software, C2960 Software (C2960-LANBASEK9-M), Version 15.0(2)SE11, RELEASE SOFTWARE (fc3)')).toEqual({ os: 'IOS', version: '15.0(2)SE11' })
    expect(parseCiscoDescr('Cisco IOS XR Software, Version 7.5.2')).toEqual({ os: 'IOS-XR', version: '7.5.2' })
    expect(parseCiscoDescr(null)).toEqual({ os: null, version: null })
  })

  it('link yang terlihat lewat CDP dan LLDP disimpan sekali, CDP menang', () => {
    const n = (protocol: Neighbor['protocol'], remoteName: string): Neighbor => ({ protocol, localPort: 'Gi1/0/1', remoteName, remotePort: null, remoteIp: null, remotePlatform: null })
    expect(mergeNeighbors([n('lldp', 'ap-lobi'), n('lldp', 'lain')], [n('cdp', 'AP-LOBI.kampus.local')]).map((x) => `${x.protocol}:${x.remoteName}`)).toEqual(['cdp:AP-LOBI.kampus.local', 'lldp:lain'])
  })
})
