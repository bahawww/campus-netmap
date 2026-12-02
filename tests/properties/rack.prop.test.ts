import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { findIssues } from '../../src/checks'
import { DEFAULT_RACK_U, groupRacks, rackIssues, rackName, slotsOverlap, uRange } from '../../src/rack'
import type { Data } from '../../src/dataStore'
import type { DeviceProps } from '../../src/types'

const RUNS = 150

const arbFace = fc.constantFrom<'front' | 'rear' | undefined>(undefined, 'front', 'rear')
const arbRackSlot = fc.record({
  uPos: fc.option(fc.integer({ min: 1, max: 52 }), { nil: undefined }),
  uHeight: fc.option(fc.integer({ min: 1, max: 10 }), { nil: undefined }),
  rackFace: arbFace,
})

const arbDevice = (idx: number) =>
  fc.record({
    building: fc.constantFrom('b1', 'b2'),
    rack: fc.constantFrom<string | undefined>(undefined, '', '  ', 'MDF-A', 'mdf-a', 'IDF-1'),
    uPos: fc.option(fc.integer({ min: 1, max: 46 }), { nil: undefined }),
    uHeight: fc.option(fc.integer({ min: 1, max: 6 }), { nil: undefined }),
    rackFace: arbFace,
  }).map((r): DeviceProps => ({
    id: `d-${idx}`,
    building: r.building,
    level: 0,
    type: 'switch',
    name: `SW-${idx}`,
    ip: `10.0.1.${10 + idx}`,
    status: 'up',
    room: 'Ruang server',
    rack: r.rack,
    uPos: r.uPos,
    uHeight: r.uHeight,
    rackFace: r.rackFace,
  }))

const arbDeviceList = fc.integer({ min: 0, max: 12 }).chain((n) =>
  fc.tuple(...Array.from({ length: n }, (_, i) => arbDevice(i))),
)

describe('properti rak (src/rack.ts & src/checks.ts)', () => {
  it('slotsOverlap simetris untuk semua pasangan (uPos, uHeight, rackFace)', () => {
    fc.assert(
      fc.property(arbRackSlot, arbRackSlot, (a, b) => {
        expect(slotsOverlap(a, b)).toEqual(slotsOverlap(b, a))
      }),
      { numRuns: RUNS },
    )
  })

  it('perangkat tanpa uPos tidak pernah bertabrakan dengan perangkat mana pun', () => {
    fc.assert(
      fc.property(
        fc.record({ uHeight: fc.option(fc.integer({ min: 1, max: 10 }), { nil: undefined }), rackFace: arbFace }),
        arbRackSlot,
        (noPos, other) => {
          const a = { uPos: undefined, ...noPos }
          expect(uRange(a)).toBeNull()
          expect(slotsOverlap(a, other)).toBeNull()
          expect(slotsOverlap(other, a)).toBeNull()
        },
      ),
      { numRuns: RUNS },
    )
  })

  it('perangkat di sisi berbeda (front vs rear) tidak pernah bertabrakan', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 52 }),
        fc.integer({ min: 1, max: 10 }),
        fc.integer({ min: 1, max: 52 }),
        fc.integer({ min: 1, max: 10 }),
        (u1, h1, u2, h2) => {
          expect(slotsOverlap({ uPos: u1, uHeight: h1, rackFace: 'front' }, { uPos: u2, uHeight: h2, rackFace: 'rear' })).toBeNull()
          expect(slotsOverlap({ uPos: u1, uHeight: h1, rackFace: undefined }, { uPos: u2, uHeight: h2, rackFace: 'rear' })).toBeNull()
        },
      ),
      { numRuns: RUNS },
    )
  })

  it('groupRacks mempartisi perangkat berrak, menandai overlap & overflow konsisten, dan invarian terhadap permutasi', () => {
    fc.assert(
      fc.property(arbDeviceList, fc.integer({ min: 12, max: 52 }), (devs, maxU) => {
        const groups = groupRacks(devs, maxU)
        const expectedRacked = devs.filter((d) => rackName(d).length > 0).length
        const totalInGroups = groups.reduce((s, g) => s + g.placed.length + g.unplaced.length, 0)
        expect(totalInGroups).toBe(expectedRacked)

        for (const g of groups) {
          // Perangkat tanpa uPos selalu di unplaced dan tidak pernah di overlaps/overflows
          const unplacedIds = new Set(g.unplaced.map((d) => d.id))
          for (const d of g.unplaced) expect(d.uPos).toBeUndefined()
          for (const ov of g.overlaps) {
            expect(unplacedIds.has(ov.a.id)).toBe(false)
            expect(unplacedIds.has(ov.b.id)).toBe(false)
            expect(slotsOverlap(ov.a, ov.b)).not.toBeNull()
          }
          for (const hi of g.overflows) {
            expect(unplacedIds.has(hi.dev.id)).toBe(false)
            expect(hi.uTop).toBeGreaterThan(maxU)
          }
          // Tanda overlap & overflow pada RackSlot cocok dengan daftar overlaps & overflows
          const ovIds = new Set(g.overlaps.flatMap((o) => [o.a.id, o.b.id]))
          const hiIds = new Set(g.overflows.map((o) => o.dev.id))
          for (const s of g.placed) {
            expect(s.overlap).toBe(ovIds.has(s.dev.id))
            expect(s.overflow).toBe(hiIds.has(s.dev.id))
          }
        }

        // Permutasi input menghasilkan jumlah grup, overlap, dan overflow yang sama
        const rev = groupRacks([...devs].reverse(), maxU)
        expect(rev.map((g) => g.key)).toEqual(groups.map((g) => g.key))
        expect(rev.map((g) => g.overlaps.length)).toEqual(groups.map((g) => g.overlaps.length))
        expect(rev.map((g) => g.overflows.length)).toEqual(groups.map((g) => g.overflows.length))
      }),
      { numRuns: RUNS },
    )
  })

  it('rackIssues & findIssues: semua isu rak berlevel err, tanpa field rak tidak menghasilkan isu rak', () => {
    fc.assert(
      fc.property(arbDeviceList, (devs) => {
        const issues = rackIssues(devs, DEFAULT_RACK_U)
        for (const is of issues) {
          expect(is.sev).toBe('err')
          expect(is.key.startsWith('rack-')).toBe(true)
        }
        const stripped = devs.map((d) => ({ ...d, rack: undefined, uPos: undefined, uHeight: undefined, rackFace: undefined }))
        expect(rackIssues(stripped)).toEqual([])

        const data: Data = {
          buildings: [
            { id: 'b1', name: 'G1', center: [110, -7], outline: [[110, -7], [110.001, -7], [110.001, -7.001], [110, -7.001]], zoom: 19, floors: [{ level: 0, name: 'Lt 1' }] },
            { id: 'b2', name: 'G2', center: [110.01, -7], outline: [[110.01, -7], [110.011, -7], [110.011, -7.001], [110.01, -7.001]], zoom: 19, floors: [{ level: 0, name: 'Lt 1' }] },
          ],
          rooms: { type: 'FeatureCollection', features: [] },
          devices: {
            type: 'FeatureCollection',
            features: devs.map((p) => ({ type: 'Feature', properties: p, geometry: { type: 'Point', coordinates: [110.0005, -7.0005] } })),
          },
          links: [],
          doors: { type: 'FeatureCollection', features: [] },
        }
        const all = findIssues(data)
        let seenWarn = false
        for (const is of all) {
          if (is.sev === 'warn') seenWarn = true
          if (is.sev === 'err') expect(seenWarn).toBe(false)
        }
        expect(all.filter((x) => x.key.startsWith('rack-')).length).toBe(issues.length)
      }),
      { numRuns: 80 },
    )
  })
})
