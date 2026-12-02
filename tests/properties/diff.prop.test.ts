import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import type { Data } from '../../src/dataStore'
import { DIFF_KINDS, canonicalJson, diffData, diffLookup } from '../../src/diff'
import type { Building, DeviceType, Link, LinkKind } from '../../src/types'

const arbId = fc.constantFrom('a', 'b', 'c', 'd', 'e', 'f')
const arbPt: fc.Arbitrary<[number, number]> = fc.tuple(
  fc.double({ min: 110.42, max: 110.44, noNaN: true, noDefaultInfinity: true }),
  fc.double({ min: -7.06, max: -7.04, noNaN: true, noDefaultInfinity: true }),
)

const arbBuilding = (id: string): fc.Arbitrary<Building> =>
  fc.record({
    id: fc.constant(id),
    name: fc.constantFrom('Gedung A', 'Gedung B', 'Lab'),
    center: arbPt,
    outline: fc.array(arbPt, { minLength: 3, maxLength: 5 }),
    zoom: fc.integer({ min: 17, max: 20 }),
    floors: fc.constant([{ level: 0, name: 'Lantai 1' }]),
    color: fc.option(fc.constantFrom('#112233', '#445566'), { nil: undefined }),
  })

const arbRoom = (id: string) =>
  fc.record({
    type: fc.constant('Feature' as const),
    geometry: fc.record({
      type: fc.constant('Polygon' as const),
      coordinates: fc.constant([[[110.43, -7.05], [110.431, -7.05], [110.431, -7.051], [110.43, -7.05]]]),
    }),
    properties: fc.record({
      id: fc.constant(id),
      building: fc.constant('a'),
      level: fc.integer({ min: 0, max: 2 }),
      kind: fc.constantFrom('room' as const, 'corridor' as const, 'stair' as const, 'void' as const),
      name: fc.constantFrom('R101', 'R102', 'Koridor'),
      code: fc.option(fc.constantFrom('A.1', 'A.2'), { nil: undefined }),
    }),
  })

const arbDevice = (id: string) =>
  fc.record({
    type: fc.constant('Feature' as const),
    geometry: fc.record({
      type: fc.constant('Point' as const),
      coordinates: arbPt,
    }),
    properties: fc.record({
      id: fc.constant(id),
      building: fc.constant('a'),
      name: fc.constantFrom('SW-1', 'AP-1', 'RT-1'),
      type: fc.constantFrom<DeviceType>('router', 'switch', 'ap', 'server'),
      level: fc.integer({ min: 0, max: 2 }),
      ip: fc.constantFrom('10.0.1.10', '10.0.1.11', '10.0.1.12'),
      status: fc.constantFrom('up' as const, 'down' as const),
      room: fc.constantFrom('R101', 'R102'),
      notes: fc.option(fc.constantFrom('catatan 1', 'catatan 2'), { nil: undefined }),
    }),
  })

const arbLink = (id: string): fc.Arbitrary<Link> =>
  fc.record({
    id: fc.constant(id),
    a: arbId,
    b: arbId,
    kind: fc.constantFrom<LinkKind>('utp', 'fiber', 'wireless'),
    label: fc.option(fc.constantFrom('uplink', 'trunk'), { nil: undefined }),
  })

const arbDoor = (id: string) =>
  fc.record({
    type: fc.constant('Feature' as const),
    geometry: fc.record({
      type: fc.constant('LineString' as const),
      coordinates: fc.tuple(arbPt, arbPt),
    }),
    properties: fc.record({
      id: fc.constant(id),
      building: fc.constant('a'),
      level: fc.integer({ min: 0, max: 2 }),
      room: fc.constant('a'),
      width: fc.constantFrom(0.9, 1.2, 1.5),
      open: fc.option(fc.boolean(), { nil: undefined }),
    }),
  })

const uniqueById = <T>(gen: (id: string) => fc.Arbitrary<T>) =>
  fc.uniqueArray(arbId, { maxLength: 5 }).chain((ids) => fc.tuple(...ids.map(gen)))

const arbData: fc.Arbitrary<Data> = fc.record({
  buildings: uniqueById(arbBuilding),
  rooms: uniqueById(arbRoom).map((features) => ({ type: 'FeatureCollection' as const, features })),
  devices: uniqueById(arbDevice).map((features) => ({ type: 'FeatureCollection' as const, features })),
  links: uniqueById(arbLink),
  doors: uniqueById(arbDoor).map((features) => ({ type: 'FeatureCollection' as const, features })),
})

function reverseKeys<T>(v: T): T {
  if (v === null || typeof v !== 'object') return v
  if (Array.isArray(v)) return v.map(reverseKeys) as T
  const entries = Object.entries(v as Record<string, unknown>).reverse()
  return Object.fromEntries(entries.map(([k, val]) => [k, reverseKeys(val)])) as T
}

describe('properti diffData (src/diff.ts)', () => {
  it('refleksif: diffData(x, x) selalu kosong untuk semua jenis', () => {
    fc.assert(
      fc.property(arbData, (x) => {
        const d = diffData(x, x)
        expect(d.counts).toEqual({ added: 0, removed: 0, modified: 0, total: 0 })
        for (const k of DIFF_KINDS) {
          expect(d[k]).toEqual({ added: [], removed: [], modified: [] })
        }
      }),
      { numRuns: 100 },
    )
  })

  it('simetri: diffData(a, b) dan diffData(b, a) menukar added <-> removed dan mempertahankan modified', () => {
    fc.assert(
      fc.property(arbData, arbData, (a, b) => {
        const ab = diffData(a, b)
        const ba = diffData(b, a)
        for (const k of DIFF_KINDS) {
          expect(ab[k].added).toEqual(ba[k].removed)
          expect(ab[k].removed).toEqual(ba[k].added)
          expect(ab[k].modified).toEqual(ba[k].modified)
        }
        expect(ab.counts.added).toBe(ba.counts.removed)
        expect(ab.counts.removed).toBe(ba.counts.added)
        expect(ab.counts.modified).toBe(ba.counts.modified)
        expect(ab.counts.total).toBe(ba.counts.total)
      }),
      { numRuns: 100 },
    )
  })

  it('partisi & keanggotaan: entitas di kedua set tidak pernah di added/removed, dan ketiga himpunan saling lepas', () => {
    fc.assert(
      fc.property(arbData, arbData, (a, b) => {
        const d = diffData(a, b)
        const lk = diffLookup(d)
        const idsOf = (data: Data) => ({
          buildings: new Set(data.buildings.map((x) => x.id)),
          rooms: new Set(data.rooms.features.map((x) => x.properties.id)),
          devices: new Set(data.devices.features.map((x) => x.properties.id)),
          links: new Set(data.links.map((x) => x.id)),
          doors: new Set(data.doors.features.map((x) => x.properties.id)),
        })
        const ia = idsOf(a), ib = idsOf(b)
        for (const k of DIFF_KINDS) {
          const addSet = new Set(d[k].added)
          const remSet = new Set(d[k].removed)
          const modSet = new Set(d[k].modified)
          for (const id of ia[k]) {
            if (ib[k].has(id)) {
              expect(addSet.has(id)).toBe(false)
              expect(remSet.has(id)).toBe(false)
            }
          }
          for (const id of addSet) {
            expect(remSet.has(id)).toBe(false)
            expect(modSet.has(id)).toBe(false)
            expect(lk[k].get(id)).toBe('added')
          }
          for (const id of remSet) {
            expect(modSet.has(id)).toBe(false)
            expect(lk[k].get(id)).toBe('removed')
          }
          for (const id of modSet) {
            expect(lk[k].get(id)).toBe('modified')
          }
        }
      }),
      { numRuns: 100 },
    )
  })

  it('invarian urutan kunci: membalik urutan properti objek tidak dianggap modified', () => {
    fc.assert(
      fc.property(arbData, (x) => {
        const reordered = reverseKeys(x)
        expect(canonicalJson(x)).toBe(canonicalJson(reordered))
        expect(diffData(x, reordered).counts.total).toBe(0)
      }),
      { numRuns: 80 },
    )
  })
})
