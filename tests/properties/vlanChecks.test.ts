import { findIssues } from '../../src/checks'
import { fixKind, ipFixes } from '../../src/checkFixes'
import { updateDevicesData } from '../../src/dataBulk'
import type { Data } from '../../src/dataStore'
import { close, mPerDeg, rectRing, type Pt } from '../../src/geo'
import type { DeviceProps, Link, VlanDef } from '../../src/types'

const LAT0 = -7.05
const LNG0 = 110.43
const M = mPerDeg(LAT0)
const ptM = (x: number, y: number): Pt => [LNG0 + x / M.x, LAT0 + y / M.y]

function baseData(devices: DeviceProps[], links: Link[] = [], vlans: VlanDef[] = []): Data {
  return {
    buildings: [
      {
        id: 'b1',
        name: 'G1',
        center: ptM(10, 10),
        outline: rectRing(ptM(0, 0), ptM(20, 20)),
        zoom: 19,
        floors: [{ level: 0, name: 'L1' }],
      },
    ],
    rooms: {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: { type: 'Polygon', coordinates: [close(rectRing(ptM(1, 1), ptM(19, 19)))] },
          properties: { id: 'r1', building: 'b1', level: 0, kind: 'room', name: 'Server' },
        },
      ],
    },
    devices: {
      type: 'FeatureCollection',
      features: devices.map((properties, i) => ({
        type: 'Feature' as const,
        geometry: { type: 'Point' as const, coordinates: ptM(3 + i * 2, 5) },
        properties,
      })),
    },
    links,
    doors: { type: 'FeatureCollection', features: [] },
    vlans,
  }
}

describe('VLAN checks, passive patch panel IP rule, and ipFixes CIDR support', () => {
  it('excludes passive patch panels from missing-IP warnings while still checking active devices', () => {
    const d = baseData([
      { id: 'pp1', building: 'b1', level: 0, type: 'patch', name: 'PP-1', ip: '', status: 'up', room: 'Server' },
      { id: 'sw1', building: 'b1', level: 0, type: 'switch', name: 'SW-1', ip: '', status: 'up', room: 'Server', ports: 24 },
    ])
    const issues = findIssues(d)
    expect(issues.some((i) => i.key === 'noip-pp1')).toBe(false)
    expect(issues.some((i) => i.key === 'noip-sw1')).toBe(true)
  })

  it('flags VLAN trunk/access mismatches, multi-VLAN access links, and undefined VLAN IDs', () => {
    const vlans: VlanDef[] = [
      { id: 'v10', vid: 10, name: 'Mgmt', cidr: '10.10.0.0/24' },
      { id: 'v20', vid: 20, name: 'Staff', cidr: '10.20.0.0/24' },
    ]
    const devices: DeviceProps[] = [
      {
        id: 'sw1', building: 'b1', level: 0, type: 'switch', name: 'SW1', ip: '10.10.0.10', status: 'up', room: 'Server', ports: 24, mgmtVlan: 10,
        portInfo: { 'ether1': { vlan: 'trunk 10,20' }, 'ether2': { vlan: 'access 10' } },
      },
      {
        id: 'sw2', building: 'b1', level: 0, type: 'switch', name: 'SW2', ip: '10.10.0.11', status: 'up', room: 'Server', ports: 24, mgmtVlan: 10,
        portInfo: { 'ether1': { vlan: 'access 10' } },
      },
      { id: 'ap1', building: 'b1', level: 0, type: 'ap', name: 'AP1', ip: '10.10.0.12', status: 'up', room: 'Server', mgmtVlan: 20 },
      { id: 'ap2', building: 'b1', level: 0, type: 'ap', name: 'AP2', ip: '10.10.0.13', status: 'up', room: 'Server', mgmtVlan: 99 },
    ]
    const links: Link[] = [
      { id: 'l-ta', a: 'sw1', b: 'sw2', kind: 'utp', portA: 'ether1', portB: 'ether1', mode: 'trunk', vlans: [10, 20] },
      { id: 'l-acc-multi', a: 'sw1', b: 'ap1', kind: 'utp', mode: 'access', vlans: [10, 20] },
      { id: 'l-acc-mgmt', a: 'sw1', b: 'ap1', kind: 'utp', portA: 'ether2', mode: 'access', vlans: [10] },
      { id: 'l-undef', a: 'sw2', b: 'ap2', kind: 'utp', mode: 'trunk', vlans: [10, 99] },
    ]
    const issues = findIssues(baseData(devices, links, vlans))
    expect(issues.some((i) => i.key === 'vlan-mismatch-l-ta')).toBe(true)
    expect(issues.some((i) => i.key === 'vlan-mode-l-acc-multi')).toBe(true)
    expect(issues.some((i) => i.key === 'vlan-mismatch-l-acc-mgmt')).toBe(true)
    expect(issues.some((i) => i.key === 'vlan-undef-l-undef')).toBe(true)
    expect(issues.some((i) => i.key === 'vlan-mismatch-l-undef')).toBe(false)
  })

  it('flags IP outside VLAN CIDR and fixes it with non-colliding freeIp inside that CIDR', () => {
    const vlans: VlanDef[] = [{ id: 'v10', vid: 10, name: 'Mgmt', cidr: '10.10.0.0/24' }]
    const devices: DeviceProps[] = [
      { id: 'sw1', building: 'b1', level: 0, type: 'switch', name: 'SW1', ip: '10.10.0.10', status: 'up', room: 'Server', ports: 24, mgmtVlan: 10 },
      { id: 'ap1', building: 'b1', level: 0, type: 'ap', name: 'AP1', ip: '192.168.1.50', status: 'up', room: 'Server', mgmtVlan: 10 },
      { id: 'ap2', building: 'b1', level: 0, type: 'ap', name: 'AP2', ip: ' 10.10.0.11 ', status: 'up', room: 'Server', mgmtVlan: 10 },
    ]
    const d = baseData(devices, [], vlans)
    const issues = findIssues(d)
    const cidrIssue = issues.find((i) => i.key === 'vlancidr-ap1')
    expect(cidrIssue).toBeDefined()
    expect(fixKind(cidrIssue!.key)).toBe('ip')

    const patches = ipFixes(d, cidrIssue!)
    expect(patches).toHaveLength(1)
    expect(patches[0][1].ip).toMatch(/^10\.10\.0\.\d+$/)
    expect(patches[0][1].ip).not.toBe('10.10.0.10')
    expect(patches[0][1].ip).not.toBe('10.10.0.11')

    const next = updateDevicesData(d, patches)
    expect(findIssues(next).some((i) => i.key === 'vlancidr-ap1')).toBe(false)
    expect(findIssues(next).some((i) => i.key.startsWith('dup-'))).toBe(false)
  })
})
