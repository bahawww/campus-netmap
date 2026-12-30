import { buildGraph, findSpof, impactOf, spofRisks, useAnalysis } from '../src/analysis'
import type { Devices, Link } from '../src/types'

const devs = (ids: string[], router = ids[0]) => ({
  type: 'FeatureCollection',
  features: ids.map((id, i) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [110 + i * 1e-4, -7] }, properties: { id, name: id, type: id === router ? 'router' : 'switch', building: 'b', level: 0 } })),
}) as unknown as Devices
const cable = (a: string, b: string, id = `${a}-${b}`): Link => ({ id, a, b, kind: 'utp' } as Link)
const sorted = (r: { devices: string[]; links: string[] }) => ({ devices: [...r.devices].sort(), links: [...r.links].sort() })

describe('findSpof', () => {
  it('rantai linear: semua simpul tengah dan semua kabel SPOF', () => {
    const g = buildGraph(devs(['a', 'b', 'c', 'd']), [cable('a', 'b'), cable('b', 'c'), cable('c', 'd')])
    expect(sorted(findSpof(g))).toEqual({ devices: ['b', 'c'], links: ['a-b', 'b-c', 'c-d'] })
  })
  it('cincin: tidak ada SPOF', () => {
    const g = buildGraph(devs(['a', 'b', 'c', 'd']), [cable('a', 'b'), cable('b', 'c'), cable('c', 'd'), cable('d', 'a')])
    expect(findSpof(g)).toEqual({ devices: [], links: [] })
  })
  it('dua kabel paralel bukan bridge', () => {
    const g = buildGraph(devs(['a', 'b', 'c']), [cable('a', 'b', 'l1'), cable('a', 'b', 'l2'), cable('b', 'c', 'l3')])
    expect(sorted(findSpof(g))).toEqual({ devices: ['b'], links: ['l3'] })
  })
  it('graf terputus: tiap komponen dianalisis', () => {
    const g = buildGraph(devs(['a', 'b', 'c', 'x', 'y', 'z', 'solo']), [cable('a', 'b'), cable('b', 'c'), cable('x', 'y'), cable('y', 'z'), cable('z', 'x')])
    expect(sorted(findSpof(g))).toEqual({ devices: ['b'], links: ['a-b', 'b-c'] })
  })
  it('rantai panjang tidak meluap stack', () => {
    const ids = Array.from({ length: 20000 }, (_, i) => `n${i}`)
    const g = buildGraph(devs(ids), ids.slice(1).map((id, i) => cable(ids[i], id)))
    expect(findSpof(g).devices.length).toBe(ids.length - 2)
  })
})

describe('spofRisks', () => {
  it('urut dari dampak terbesar, kabel ke perangkat ujung dilewati', () => {
    // r - core - sw1 - (ap1, ap2) ; core - sw2 - ap3
    const d = devs(['r', 'core', 'sw1', 'sw2', 'ap1', 'ap2', 'ap3'], 'r')
    const g = buildGraph(d, [cable('r', 'core'), cable('core', 'sw1'), cable('sw1', 'ap1'), cable('sw1', 'ap2'), cable('core', 'sw2'), cable('sw2', 'ap3')])
    const r = spofRisks(g, d)
    expect(r[0]).toMatchObject({ kind: 'device', id: 'core' })
    expect(r[0].impact.affected.length).toBe(5)
    expect(r.map((x) => x.id)).not.toContain('sw1-ap1')
    expect(r.find((x) => x.id === 'core-sw1')?.impact.affected.sort()).toEqual(['ap1', 'ap2', 'sw1'])
  })
  it('dampak tiap risiko sama dengan impactOf, termasuk poweredBy', () => {
    const d = {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', geometry: { type: 'Point', coordinates: [110, -7] }, properties: { id: 'r', name: 'r', type: 'router', building: 'b', level: 0 } },
        { type: 'Feature', geometry: { type: 'Point', coordinates: [110, -7] }, properties: { id: 'core', name: 'core', type: 'switch', building: 'b', level: 0 } },
        { type: 'Feature', geometry: { type: 'Point', coordinates: [110, -7] }, properties: { id: 'ups', name: 'ups', type: 'ups', building: 'b', level: 0 } },
        { type: 'Feature', geometry: { type: 'Point', coordinates: [110, -7] }, properties: { id: 'sw1', name: 'sw1', type: 'switch', building: 'b', level: 0, poweredBy: 'ups' } },
        { type: 'Feature', geometry: { type: 'Point', coordinates: [110, -7] }, properties: { id: 'ap1', name: 'ap1', type: 'ap', building: 'b', level: 0, poweredBy: 'sw1' } },
        { type: 'Feature', geometry: { type: 'Point', coordinates: [110, -7] }, properties: { id: 'x', name: 'x', type: 'switch', building: 'c', level: 0 } },
        { type: 'Feature', geometry: { type: 'Point', coordinates: [110, -7] }, properties: { id: 'y', name: 'y', type: 'ap', building: 'c', level: 0 } },
      ],
    } as unknown as Devices
    const g = buildGraph(d, [cable('r', 'core'), cable('core', 'ups'), cable('core', 'sw1'), cable('sw1', 'ap1'), cable('x', 'y')])
    const risks = spofRisks(g, d)
    expect(risks.length).toBeGreaterThan(0)
    for (const risk of risks) {
      const expected = risk.kind === 'device' ? impactOf(g, d, [risk.id]) : impactOf(g, d, [], [risk.id])
      expect(risk.impact).toEqual(expected)
    }
  })
})

describe('impactOf dengan kabel putus (simulasi)', () => {
  const d = devs(['r', 'a', 'b'], 'r')
  it('putus satu dari dua kabel paralel: tanpa dampak', () => {
    const g = buildGraph(d, [cable('r', 'a', 'l1'), cable('r', 'a', 'l2'), cable('a', 'b', 'l3')])
    expect(impactOf(g, d, [], ['l1'])).toMatchObject({ affected: [], lostLinks: ['l1'] })
  })
  it('putus bridge: perangkat di baliknya terdampak', () => {
    const g = buildGraph(d, [cable('r', 'a', 'l1'), cable('a', 'b', 'l3')])
    expect(impactOf(g, d, [], ['l1']).affected.sort()).toEqual(['a', 'b'])
  })
  it('pemanggil lama (tanpa deadLinks) tetap jalan', () => {
    const g = buildGraph(d, [cable('r', 'a', 'l1'), cable('a', 'b', 'l3')])
    expect(impactOf(g, d, ['a'])).toMatchObject({ affected: ['b'], lostLinks: ['l1', 'l3'] })
  })
  it('state simulasi: toggle, reset, keluar membersihkan sorotan', () => {
    const s = useAnalysis.getState()
    s.setSim(true); s.toggleSimDevice('a'); s.toggleSimLink('l1'); s.toggleSimLink('l1')
    expect(useAnalysis.getState()).toMatchObject({ sim: true, simDevices: ['a'], simLinks: [] })
    s.set({ kind: 'impact', devices: ['a'], links: [] })
    s.setSim(false)
    expect(useAnalysis.getState()).toMatchObject({ sim: false, simDevices: [], simLinks: [], hl: null })
  })
})
