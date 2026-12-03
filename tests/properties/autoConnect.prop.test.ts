import fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { planUplinks, fillPorts } from '../../src/autoConnect'
import { addLinksData } from '../../src/dataBulk'
import { portKey } from '../../src/links'
import { portUsage } from '../../src/ports'
import type { Data } from '../../src/dataStore'
import type { DeviceType, Link, LinkKind } from '../../src/types'

// Peta acak: switch/router/AP dengan jumlah port acak (kosong/0 = tanpa data) dan kabel lama berlabel campur, tanpa label, wireless
const arbDev = fc.record({
  type: fc.constantFrom<DeviceType>('ap', 'ap', 'switch', 'router', 'server'),
  level: fc.integer({ min: 0, max: 2 }),
  x: fc.integer({ min: 0, max: 60 }),
  y: fc.integer({ min: 0, max: 60 }),
  ports: fc.option(fc.integer({ min: 0, max: 6 }), { nil: undefined }),
})
const arbLink = fc.record({
  a: fc.nat(), b: fc.nat(),
  kind: fc.constantFrom<LinkKind>('utp', 'utp', 'fiber', 'wireless'),
  portA: fc.option(fc.constantFrom('ether1', 'ether2', 'Gi0/1', 'Gi1/0/1', '3', 'port 4', 'eth5'), { nil: undefined }),
  portB: fc.option(fc.constantFrom('ether1', 'ether3', 'Gi0/2', '1', 'ETHER2'), { nil: undefined }),
})
const arbMap = fc.record({ devs: fc.array(arbDev, { minLength: 1, maxLength: 12 }), links: fc.array(arbLink, { maxLength: 14 }), pick: fc.array(fc.nat(), { maxLength: 12 }) })

type Spec = typeof arbMap extends fc.Arbitrary<infer T> ? T : never
function build(s: Spec) {
  const features = s.devs.map((d, i) => ({ type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: [110.43 + d.x * 1e-5, -7.05 + d.y * 1e-5] }, properties: { id: `d${i}`, building: 'b1', name: `D${i}`, type: d.type, level: d.level, ip: '', status: 'up' as const, room: '', ...(d.ports !== undefined ? { ports: d.ports } : {}) } }))
  const n = features.length
  const links: Link[] = s.links.map((l, i) => ({ id: `l${i}`, a: `d${l.a % n}`, b: `d${l.b % n}`, kind: l.kind, ...(l.portA ? { portA: l.portA } : {}), ...(l.portB ? { portB: l.portB } : {}) })).filter((l) => l.a !== l.b)
  return { devices: { type: 'FeatureCollection' as const, features }, links } as unknown as Data
}
const num = (s: string) => { const m = /(\d+)\s*$/.exec(s); return m ? Number(m[1]) : null }
// Label baru tidak sama dengan label lama, tidak menunjuk kotak port (nomor akhir) yang sudah terpakai, dan tidak bentrok sesamanya
function noReuse(old: string[], fresh: string[]) {
  const oldNums = new Set(old.map(num))
  for (const key of fresh) { expect(old).not.toContain(key); expect(oldNums.has(num(key))).toBe(false) }
  expect(new Set(fresh).size).toBe(fresh.length)
  expect(new Set(fresh.map(num)).size).toBe(fresh.length)
}
const ends = (links: Link[], id: string) => links.filter((l) => l.kind !== 'wireless' && (l.a === id || l.b === id)).map((l) => (l.a === id ? l.portA : l.portB)).filter(Boolean).map((p) => portKey(p))

describe('autoConnect: properti', () => {
  it('planUplinks tidak pernah melebihi kapasitas port dan tidak memakai ulang port terpakai', () => {
    fc.assert(fc.property(arbMap, (s) => {
      const d = build(s)
      const ids = s.pick.map((i) => `d${i % s.devs.length}`)
      const plan = planUplinks(d, ids)
      expect(planUplinks(d, [...ids].reverse())).toEqual(plan) // deterministik
      let k = 0
      const after = addLinksData(d, plan.items, () => `n${k++}`)
      expect(after.ids.length).toBe(plan.items.length) // tidak ada pasangan yang ditolak addLinks
      for (const f of d.devices.features) {
        const p = f.properties
        const was = portUsage(p, d.links), now = portUsage(p, after.data.links)
        const added = plan.items.filter((i) => i.a === p.id || i.b === p.id).length
        if (added) {
          if (was.total === null) for (const i of plan.items) if (i.b === p.id) expect(i.portB).toBeUndefined() // hulu tanpa data port: tanpa label
          if (was.total !== null) expect(now.used).toBeLessThanOrEqual(Math.max(was.total, was.used))
          if (was.total !== null) expect(added).toBeLessThanOrEqual(was.free!)
        }
        const newKeys = plan.items.flatMap((i) => (i.a === p.id ? [i.portA] : i.b === p.id ? [i.portB] : [])).filter(Boolean).map((x) => portKey(x))
        noReuse(ends(d.links, p.id), newKeys)
      }
      // tiap perangkat paling banyak dapat satu uplink
      expect(new Set(plan.items.map((i) => i.a)).size).toBe(plan.items.length)
    }), { numRuns: 300 })
  })

  it('fillPorts tidak menambah port terpakai, tidak bentrok label, dan hanya mengisi sisi kosong', () => {
    fc.assert(fc.property(arbMap, (s) => {
      const d = build(s)
      const ids = d.links.map((l) => l.id)
      const patches = fillPorts(d, ids)
      const byId = new Map(patches)
      const links = d.links.map((l) => ({ ...l, ...byId.get(l.id) }))
      for (const [id, p] of patches) {
        const l = d.links.find((x) => x.id === id)!
        expect(l.kind).not.toBe('wireless')
        if (p.portA) expect(l.portA).toBeUndefined()
        if (p.portB) expect(l.portB).toBeUndefined()
      }
      for (const f of d.devices.features) {
        const p = f.properties
        const was = portUsage(p, d.links), now = portUsage(p, links)
        expect(now.used).toBeLessThanOrEqual(was.used)
        const newKeys = patches.flatMap(([id, x]) => { const l = d.links.find((y) => y.id === id)!; return [l.a === p.id ? x.portA : undefined, l.b === p.id ? x.portB : undefined] }).filter(Boolean).map((x) => portKey(x))
        noReuse(ends(d.links, p.id), newKeys)
        for (const key of newKeys) { const n = num(key)!; expect(n).toBeGreaterThanOrEqual(1); expect(n).toBeLessThanOrEqual(p.ports!) }
      }
    }), { numRuns: 300 })
  })
})
