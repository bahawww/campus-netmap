import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { checkPin } from '../../server/pins'
import { PIN_NOTE_MAX, PIN_TITLE_MAX, clampPinNote, clampPinTitle, pinsToGeoJSON, sortPins, type SpatialPin } from '../../src/pins'

const pinArb: fc.Arbitrary<SpatialPin> = fc.record({
  id: fc.string({ minLength: 1, maxLength: 16 }),
  building: fc.constantFrom('b1', 'b2'),
  level: fc.integer({ min: 0, max: 5 }),
  pt: fc.tuple(fc.double({ min: -180, max: 180, noNaN: true }), fc.double({ min: -90, max: 90, noNaN: true })),
  title: fc.string({ minLength: 1, maxLength: PIN_TITLE_MAX }),
  note: fc.string({ maxLength: PIN_NOTE_MAX }),
  status: fc.constantFrom<'open' | 'resolved'>('open', 'resolved'),
  author: fc.string({ maxLength: 40 }),
  createdAt: fc.integer({ min: 0, max: 2_000_000_000_000 }),
})

describe('properti murni: pin isu spasial', () => {
  it('clampPinTitle selalu menghasilkan string non-kosong <= 120 karakter', () => {
    fc.assert(fc.property(fc.string({ maxLength: 300 }), (s) => {
      const out = clampPinTitle(s)
      expect(out.length).toBeGreaterThan(0)
      expect(out.length).toBeLessThanOrEqual(PIN_TITLE_MAX)
    }), { numRuns: 100 })
  })

  it('clampPinNote selalu <= 1000 karakter', () => {
    fc.assert(fc.property(fc.string({ maxLength: 1500 }), (s) => {
      expect(clampPinNote(s).length).toBeLessThanOrEqual(PIN_NOTE_MAX)
    }), { numRuns: 100 })
  })

  it('sortPins idempoten, permutasi, open selalu sebelum resolved, dan createdAt menurun', () => {
    fc.assert(fc.property(fc.array(pinArb, { maxLength: 30 }), (pins) => {
      const s1 = sortPins(pins)
      const s2 = sortPins(s1)
      expect(s2).toEqual(s1)
      expect(s1.length).toBe(pins.length)
      for (let i = 1; i < s1.length; i++) {
        const prev = s1[i - 1], cur = s1[i]
        if (prev.status === cur.status) expect(prev.createdAt).toBeGreaterThanOrEqual(cur.createdAt)
        else expect(prev.status).toBe('open')
      }
    }), { numRuns: 100 })
  })

  it('pinsToGeoJSON menjaga jumlah dan koordinat semua pin yang lolos filter', () => {
    fc.assert(fc.property(fc.array(pinArb, { maxLength: 20 }), (pins) => {
      const fcGeo = pinsToGeoJSON(pins, (p) => p.status === 'open')
      const expected = pins.filter((p) => p.status === 'open')
      expect(fcGeo.features.length).toBe(expected.length)
      fcGeo.features.forEach((f, i) => {
        expect(f.geometry.coordinates).toEqual(expected[i].pt)
        expect(f.properties?.id).toBe(expected[i].id)
      })
    }), { numRuns: 80 })
  })

  it('checkPin selalu menolak title > 120 atau note > 1000 dan menerima pin sah', () => {
    fc.assert(fc.property(pinArb, (p) => {
      expect(checkPin(p as unknown as Record<string, unknown>)).toBeNull()
      expect(checkPin({ ...p, title: 'x'.repeat(PIN_TITLE_MAX + 1) } as unknown as Record<string, unknown>)).toBeTruthy()
      expect(checkPin({ ...p, note: 'y'.repeat(PIN_NOTE_MAX + 1) } as unknown as Record<string, unknown>)).toBeTruthy()
    }), { numRuns: 100 })
  })
})
