import { describe, expect, it } from 'vitest'
import { buildGraph, impactOf, impactWaves } from '../src/analysis'
import type { Devices, Link } from '../src/types'

const dev = (id: string, type = 'switch', x = 110.43): Devices['features'][number] => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [x, -7.05] },
  properties: { id, type: type as 'router' | 'switch' | 'ap' | 'server', building: 'A', level: 0, name: id, ip: '', status: 'up', room: '' },
})
const devices: Devices = {
  type: 'FeatureCollection',
  features: [
    dev('R', 'router', 110.43),
    dev('S1', 'switch', 110.431),
    dev('S2', 'ap', 110.432),
    dev('S3', 'ap', 110.433),
    dev('X', 'switch', 110.434),
    dev('Y', 'ap', 110.435),
  ],
}
const links: Link[] = [
  { id: 'l1', a: 'R', b: 'S1', kind: 'fiber' },
  { id: 'l2', a: 'S2', b: 'S1', kind: 'utp' }, // sengaja dibalik b=S1 -> aliran dari S1 ke S2 harus dir=true
  { id: 'l3', a: 'R', b: 'S3', kind: 'utp' },
  { id: 'l4', a: 'X', b: 'Y', kind: 'utp' },
]

describe('impactWaves BFS', () => {
  it('menghitung hop perangkat dan arah gelombang kabel keluar dari simpul sumber', () => {
    const g = buildGraph(devices, links)
    const imp = impactOf(g, devices, ['R'])
    const w = impactWaves(g, links, ['R'], [], ['R', ...imp.affected], imp.lostLinks)

    expect(w.deviceHop.get('R')).toBe(0)
    expect(w.deviceHop.get('S1')).toBe(1)
    expect(w.deviceHop.get('S3')).toBe(1)
    expect(w.deviceHop.get('S2')).toBe(2)
    expect(w.deviceHop.has('X')).toBe(false)
    expect(w.deviceHop.has('Y')).toBe(false)

    expect(w.linkHop.get('l1')).toBe(1)
    expect(w.linkHop.get('l3')).toBe(1)
    expect(w.linkHop.get('l2')).toBe(2)
    expect(w.linkDir.get('l1')).toBe(false) // R(a) -> S1(b)
    expect(w.linkDir.get('l2')).toBe(true) // S1(b) -> S2(a)
    expect(w.maxHop).toBe(2)
  })

  it('memulai hop 0 pada kabel yang diputus langsung', () => {
    const g = buildGraph(devices, links)
    const imp = impactOf(g, devices, [], ['l1'])
    const w = impactWaves(g, links, [], ['l1'], imp.affected, imp.lostLinks)

    expect(w.linkHop.get('l1')).toBe(0)
    expect(w.deviceHop.get('S1')).toBe(0)
    expect(w.deviceHop.get('S2')).toBe(1)
  })
})
