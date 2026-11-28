import { describe, expect, it } from 'vitest'
import { buildGraph, findSpof, spofRisks } from '../src/analysis'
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
})
