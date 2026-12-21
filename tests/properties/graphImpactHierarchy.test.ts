import { readFileSync } from 'node:fs'
import fc from 'fast-check'
import { buildGraph, impactOf, rootCause } from '../../server/graph.ts'

type Dev = { properties: { id: string; type?: string; poweredBy?: string } }
type Link = { id: string; a: string; b: string; kind?: string }

const mkDev = (id: string, type?: string, poweredBy?: string): Dev => ({
  properties: { id, type, ...(poweredBy ? { poweredBy } : {}) },
})
const mkLink = (a: string, b: string, id = `${a}-${b}`, kind = 'utp'): Link => ({ id, a, b, kind })

describe('graph impact hierarchy, routerless components, poweredBy, and passive patch panels', () => {
  it('public/data: SW-5 failure affects AP-11 in disconnected routerless component', () => {
    const devs = JSON.parse(readFileSync('public/data/devices.geojson', 'utf8')) as { features: Dev[] }
    const links = JSON.parse(readFileSync('public/data/links.json', 'utf8')) as Link[]
    const g = buildGraph(devs, links)

    expect(impactOf(g, devs, ['SW-5']).affected).toEqual(['AP-11'])
    expect(impactOf(g, devs, ['AP-11']).affected).toEqual([])
    expect(impactOf(g, devs, ['RT-3']).affected).not.toContain('SW-5')
    expect(impactOf(g, devs, ['RT-3']).affected).not.toContain('AP-11')
    expect(impactOf(g, devs, ['RT-3']).affected).toContain('SW-3')
    expect(impactOf(g, devs, ['RT-3']).affected).toContain('SW-4')
  })

  it('routerless component root tier order is deterministic: switch > server > ap > ups, excluding patch', () => {
    const devs = {
      features: [
        mkDev('pp-1', 'patch'),
        mkDev('ups-1', 'ups'),
        mkDev('ap-1', 'ap'),
        mkDev('srv-1', 'server'),
        mkDev('sw-1', 'switch'),
      ],
    }
    const links = [
      mkLink('ups-1', 'ap-1'),
      mkLink('ap-1', 'srv-1'),
      mkLink('srv-1', 'pp-1'),
      mkLink('pp-1', 'sw-1'),
    ]
    const g = buildGraph(devs, links)
    expect(impactOf(g, devs, ['sw-1']).affected.sort()).toEqual(['ap-1', 'srv-1', 'ups-1'])
    // Server > AP when no switch or router exists
    const noSw = { features: [mkDev('ap-a', 'ap'), mkDev('srv-a', 'server')] }
    expect(impactOf(buildGraph(noSw, [mkLink('ap-a', 'srv-a')]), noSw, ['srv-a']).affected).toEqual(['ap-a'])
    // AP > UPS when no switch/server/router exists
    const apUps = { features: [mkDev('ups-a', 'ups'), mkDev('ap-a', 'ap')] }
    expect(impactOf(buildGraph(apUps, [mkLink('ups-a', 'ap-a')]), apUps, ['ap-a']).affected).toEqual(['ups-a'])
  })

  it('poweredBy propagates transitively in impactOf and rootCause, even without data links or with cycles', () => {
    const devs = {
      features: [
        mkDev('rt-1', 'router'),
        mkDev('ups-1', 'ups'),
        mkDev('ups-2', 'ups', 'ups-1'),
        mkDev('sw-1', 'switch', 'ups-2'),
        mkDev('ap-1', 'ap'),
      ],
    }
    const links = [mkLink('rt-1', 'sw-1', 'l1', 'fiber'), mkLink('sw-1', 'ap-1', 'l2', 'utp')]
    const g = buildGraph(devs, links)

    expect(impactOf(g, devs, ['ups-1']).affected.sort()).toEqual(['ap-1', 'sw-1', 'ups-2'])
    const rc = rootCause(g, devs, ['ups-1', 'sw-1', 'ap-1'])
    expect(rc.roots).toEqual(['ups-1'])
    expect(rc.parent.get('sw-1')).toBe('ups-1')
    expect(rc.parent.get('ap-1')).toBe('ups-1')

    // Cycles in poweredBy must terminate cleanly
    const cyclic = {
      features: [mkDev('u1', 'ups', 'u2'), mkDev('u2', 'ups', 'u1'), mkDev('sw-c', 'switch', 'u1')],
    }
    const cg = buildGraph(cyclic, [])
    expect(impactOf(cg, cyclic, ['u1']).affected.sort()).toEqual(['sw-c', 'u2'])
  })

  it('passive patch panel allows physical traversal, is excluded from roots and affected, and cuts downstream when dead', () => {
    const devs = {
      features: [
        mkDev('rt-1', 'router'),
        mkDev('pp-1', 'patch'),
        mkDev('sw-1', 'switch'),
        mkDev('ap-1', 'ap'),
      ],
    }
    const links = [mkLink('rt-1', 'pp-1'), mkLink('pp-1', 'sw-1'), mkLink('sw-1', 'ap-1')]
    const g = buildGraph(devs, links)

    expect(impactOf(g, devs, ['rt-1']).affected.sort()).toEqual(['ap-1', 'sw-1'])
    expect(impactOf(g, devs, ['pp-1']).affected.sort()).toEqual(['ap-1', 'sw-1'])

    const onlyPatch = { features: [mkDev('p1', 'patch'), mkDev('p2', 'patch')] }
    expect(impactOf(buildGraph(onlyPatch, [mkLink('p1', 'p2')]), onlyPatch, ['p1'])).toMatchObject({ affected: [], roots: 0 })
  })

  it('hierarchical multi-router chain: both routers down cuts downstream, single bridge router down cuts isolated branch', () => {
    const devs = {
      features: [
        mkDev('rt-a', 'router'),
        mkDev('rt-b', 'router'),
        mkDev('sw-mid', 'switch'),
        mkDev('sw-leaf', 'switch'),
        mkDev('ap-leaf', 'ap'),
      ],
    }
    const links = [
      mkLink('rt-a', 'sw-mid', 'l1', 'fiber'),
      mkLink('sw-mid', 'rt-b', 'l2', 'fiber'),
      mkLink('rt-b', 'sw-leaf', 'l3', 'fiber'),
      mkLink('sw-leaf', 'ap-leaf', 'l4', 'utp'),
    ]
    const g = buildGraph(devs, links)

    // Both routers dead: all switches and APs lose reachability
    expect(impactOf(g, devs, ['rt-a', 'rt-b']).affected.sort()).toEqual(['ap-leaf', 'sw-leaf', 'sw-mid'])
    // Only bridge router rt-b dead: branch behind rt-b loses reachability to rt-a
    expect(impactOf(g, devs, ['rt-b']).affected.sort()).toEqual(['ap-leaf', 'sw-leaf'])
    // Redundant middle switch cut: rt-a and rt-b remain independent roots
    expect(impactOf(g, devs, ['sw-mid']).affected).toEqual([])
  })

  it('property: affected never includes dead nodes or passive patch nodes, and always includes non-patch poweredBy dependents', () => {
    const types = ['router', 'switch', 'server', 'ap', 'ups', 'patch'] as const
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom(...types), { minLength: 2, maxLength: 10 }),
        fc.array(fc.tuple(fc.nat(9), fc.nat(9)), { maxLength: 16 }),
        fc.array(fc.tuple(fc.nat(9), fc.nat(9)), { maxLength: 8 }),
        fc.nat(9),
        (ts, rawLinks, rawPower, deadIdx) => {
          const n = ts.length
          const powerMap = new Map<string, string>()
          for (const [child, src] of rawPower) {
            const ci = child % n, si = src % n
            if (ci !== si) powerMap.set(`n${ci}`, `n${si}`)
          }
          const devs = { features: ts.map((t, i) => mkDev(`n${i}`, t, powerMap.get(`n${i}`))) }
          const links = rawLinks
            .filter(([a, b]) => a % n !== b % n)
            .map(([a, b], i) => mkLink(`n${a % n}`, `n${b % n}`, `l${i}`))
          const g = buildGraph(devs, links)
          const dead = `n${deadIdx % n}`
          const imp = impactOf(g, devs, [dead])
          const typeOf = new Map(devs.features.map((f) => [f.properties.id, f.properties.type]))

          expect(imp.affected).not.toContain(dead)
          for (const id of imp.affected) expect(typeOf.get(id)).not.toBe('patch')
          for (const [child, src] of powerMap) {
            if (src === dead && typeOf.get(child) !== 'patch') expect(imp.affected).toContain(child)
          }
        },
      ),
      { numRuns: 100 },
    )
  })
})
