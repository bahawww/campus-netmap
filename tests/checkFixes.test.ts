import { describe, expect, it } from 'vitest'
import { findIssues, type Issue } from '../src/checks'
import { fixKind, ipFixes } from '../src/checkFixes'
import { updateDevicesData } from '../src/dataBulk'
import type { Data } from '../src/dataStore'
import { mPerDeg, rectRing, type Pt } from '../src/geo'

const m = mPerDeg(-7.05)
const P = (x: number, y: number): Pt => [110.43 + x / m.x, -7.05 + y / m.y]
const dev = (id: string, ip: string, level = 0) => ({ type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: P(4, 4) }, properties: { id, building: 'b1', level, type: 'ap' as const, name: id.toUpperCase(), ip, status: 'up' as const, room: 'R' } })
const DATA: Data = {
  buildings: [{ id: 'b1', name: 'G', center: P(10, 10), outline: rectRing(P(0, 0), P(20, 20)), zoom: 19, floors: [{ level: 0, name: 'L1' }, { level: 1, name: 'L2' }] }],
  rooms: { type: 'FeatureCollection', features: [
    { type: 'Feature', geometry: { type: 'Polygon', coordinates: [[...rectRing(P(2, 2), P(8, 8)), P(2, 2)]] }, properties: { id: 'r1', building: 'b1', level: 0, kind: 'room', name: 'R' } },
    { type: 'Feature', geometry: { type: 'Polygon', coordinates: [[...rectRing(P(10, 2), P(16, 8)), P(10, 2)]] }, properties: { id: 'r2', building: 'b1', level: 0, kind: 'room', name: '' } },
  ] },
  devices: { type: 'FeatureCollection', features: [dev('a', '10.0.1.10'), dev('b', '10.0.1.10'), dev('c', '10.0.1.10'), dev('d', '10.0.1.300'), dev('e', '')] },
  links: [],
  doors: { type: 'FeatureCollection', features: [] },
}
const byKey = (d: Data, k: string) => findIssues(d).find((x) => x.key === k)

describe('checkFixes', () => {
  it('jenis perbaikan menurut awalan kunci isu', () => {
    expect(fixKind('dup-10.0.1.10')).toBe('ip')
    expect(fixKind('badip-d')).toBe('ip')
    expect(fixKind('noip-e')).toBe('ip')
    expect(fixKind('nm-r2')).toBe('rename')
    expect(fixKind('ov-r1-r2')).toBeNull()
    expect(fixKind('out-a')).toBeNull()
  })

  for (const key of ['dup-10.0.1.10', 'badip-d', 'noip-e']) {
    it(`perbaikan IP ${key} menghapus isunya dan tidak membuat IP ganda baru`, () => {
      const iss = byKey(DATA, key) as Issue
      expect(iss).toBeTruthy()
      const next = updateDevicesData(DATA, ipFixes(DATA, iss))
      expect(byKey(next, key)).toBeUndefined()
      expect(findIssues(next).some((x) => x.key.startsWith('dup-') && x.key !== 'dup-10.0.1.10')).toBe(false)
    })
  }

  it('IP ganda: perangkat pertama tetap, sisanya dapat IP bebas di subnet lantainya', () => {
    const e = ipFixes(DATA, byKey(DATA, 'dup-10.0.1.10')!)
    expect(e.map(([id]) => id)).toEqual(['b', 'c'])
    expect(new Set(e.map(([, p]) => p.ip)).size).toBe(2)
    for (const [, p] of e) expect(p.ip).toMatch(/^10\.0\.1\.\d+$/)
  })

  it('ruangan tanpa nama hilang dari isu setelah diberi nama (alur ganti nama)', () => {
    const iss = byKey(DATA, 'nm-r2')!
    expect(fixKind(iss.key)).toBe('rename')
    const named: Data = { ...DATA, rooms: { ...DATA.rooms, features: DATA.rooms.features.map((f) => (f.properties.id === 'r2' ? { ...f, properties: { ...f.properties, name: 'Lab' } } : f)) } }
    expect(byKey(named, 'nm-r2')).toBeUndefined()
  })
})
