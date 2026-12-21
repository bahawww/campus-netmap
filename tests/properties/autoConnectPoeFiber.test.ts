import fc from 'fast-check'
import { planUplinks } from '../../src/autoConnect'
import type { Data } from '../../src/dataStore'
import { mPerDeg, type Pt } from '../../src/geo'
import type { DeviceProps, DeviceType } from '../../src/types'

const LAT0 = -7.05
const LNG0 = 110.43
const M = mPerDeg(LAT0)
const ptM = (x: number, y: number): Pt => [LNG0 + x / M.x, LAT0 + y / M.y]

function dev(
  id: string,
  type: DeviceType,
  x: number,
  y: number,
  extra: Partial<DeviceProps> = {},
) {
  return {
    type: 'Feature' as const,
    geometry: { type: 'Point' as const, coordinates: ptM(x, y) },
    properties: {
      id,
      building: 'b1',
      name: id.toUpperCase(),
      type,
      level: 0,
      ip: '',
      status: 'up' as const,
      room: '',
      ...extra,
    },
  }
}

describe('autoConnect PoE budget preference and fiber distance threshold', () => {
  it('selects fiber when distance exceeds 90 m and utp at or below 90 m', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 10, max: 180 }),
        (dist) => {
          const d = {
            devices: {
              type: 'FeatureCollection' as const,
              features: [
                dev('ap1', 'ap', 0, 0),
                dev('sw1', 'switch', dist, 0, { ports: 24 }),
              ],
            },
            links: [],
          } as unknown as Data
          const plan = planUplinks(d, ['ap1'])
          expect(plan.items).toHaveLength(1)
          const item = plan.items[0]
          expect(item.kind).toBe(item.meters > 90 ? 'fiber' : 'utp')
        },
      ),
      { numRuns: 50 },
    )
  })

  it('includes vertical floor rise in the 90 m fiber threshold', () => {
    const d = {
      devices: {
        type: 'FeatureCollection' as const,
        features: [
          dev('ap1', 'ap', 0, 0, { level: 0 }),
          dev('sw1', 'switch', 88, 0, { level: 1, ports: 24 }),
        ],
      },
      links: [],
    } as unknown as Data
    const plan = planUplinks(d, ['ap1'])
    expect(plan.items).toHaveLength(1)
    expect(plan.items[0].meters).toBeGreaterThan(90)
    expect(plan.items[0].kind).toBe('fiber')
  })

  it('prefers switches with sufficient remaining PoE budget for PoE devices', () => {
    const d = {
      devices: {
        type: 'FeatureCollection' as const,
        features: [
          dev('ap1', 'ap', 0, 0, { poeDrawW: 20 }),
          dev('ap2', 'ap', 2, 0, { poeDrawW: 20 }),
          dev('sw-low', 'switch', 5, 0, { ports: 24, poeBudgetW: 15 }),
          dev('sw-one', 'switch', 15, 0, { ports: 24, poeBudgetW: 25 }),
          dev('sw-big', 'switch', 30, 0, { ports: 24, poeBudgetW: 120 }),
        ],
      },
      links: [],
    } as unknown as Data
    const plan = planUplinks(d, ['ap1', 'ap2'])
    expect(plan.items).toHaveLength(2)
    // ap1 takes sw-one (closer than sw-big and has 25 W >= 20 W); after deducting 20 W, sw-one has 5 W left so ap2 picks sw-big
    const byA = new Map(plan.items.map((it) => [it.a, it.b]))
    expect(byA.get('ap1')).toBe('sw-one')
    expect(byA.get('ap2')).toBe('sw-big')
  })

  it('skips passive ups and patch devices with router skip reason', () => {
    const d = {
      devices: {
        type: 'FeatureCollection' as const,
        features: [
          dev('sw1', 'switch', 0, 0, { ports: 24 }),
          dev('ups1', 'ups', 2, 0),
          dev('pp1', 'patch', 3, 0),
        ],
      },
      links: [],
    } as unknown as Data
    const plan = planUplinks(d, ['ups1', 'pp1'])
    expect(plan.items).toHaveLength(0)
    expect(plan.skipped).toEqual([
      { id: 'pp1', reason: 'router' },
      { id: 'ups1', reason: 'router' },
    ])
  })
})
