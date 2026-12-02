import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import * as Y from 'yjs'
import { checkPin, expectedPinAuthor } from '../../server/pins'
import { attachValidator, makeWhoOf } from '../../server/validate'
import { rectRing } from '../../src/geo'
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

  it('expectedPinAuthor memaksa nama sesi saat tambah dan mempertahankan penulis asli saat ubah', () => {
    fc.assert(fc.property(
      fc.string({ minLength: 1, maxLength: 40 }),
      fc.string({ minLength: 1, maxLength: 40 }),
      (origAuthor, sessionUser) => {
        expect(expectedPinAuthor('add', undefined, sessionUser)).toBe(sessionUser)
        expect(expectedPinAuthor('update', { author: origAuthor }, sessionUser)).toBe(origAuthor)
      },
    ), { numRuns: 100 })
  })

  it('validator server pins: rujukan gedung/lantai tak valid ditolak, author dipaksa sesi, dan viewer ditolak', async () => {
    const tick = () => new Promise((r) => setTimeout(r, 0))
    const mkDoc = () => {
      const doc = new Y.Doc()
      doc.getMap('buildings').set('b1', {
        id: 'b1', name: 'Gedung 1', center: [110.43, -7.05], zoom: 19,
        outline: rectRing([110.43, -7.05], [110.431, -7.049]),
        floors: [{ level: 0, name: 'L1' }, { level: 1, name: 'L2' }],
      })
      const edConn = {}, viConn = {}
      delete (globalThis as { netmapValidator?: boolean }).netmapValidator
      attachValidator(doc as never, makeWhoOf(new WeakMap([
        [edConn, { name: 'EditorSesi', role: 'editor' }],
        [viConn, { name: 'ViewerSesi', role: 'viewer' }],
      ])), () => undefined)
      return { doc, edConn, viConn }
    }
    await fc.assert(
      fc.asyncProperty(
        fc.string({ minLength: 1, maxLength: 30 }),
        fc.integer({ min: 2, max: 20 }),
        fc.string({ maxLength: 40 }),
        async (spoofAuthor, badLevel, titleRaw) => {
          const { doc, edConn, viConn } = mkDoc()
          const title = clampPinTitle(titleRaw)
          const validPin: SpatialPin = {
            id: 'p1', building: 'b1', level: 0, pt: [110.4305, -7.0495],
            title, note: '', status: 'open', author: spoofAuthor, createdAt: 1000,
          }
          // Viewer ditolak
          doc.transact(() => doc.getMap('pins').set('p1', validPin), viConn)
          await tick()
          expect(doc.getMap('pins').has('p1')).toBe(false)

          // Gedung atau lantai tidak ada ditolak
          doc.transact(() => {
            doc.getMap('pins').set('p-bad-b', { ...validPin, id: 'p-bad-b', building: 'b-gaib' })
            doc.getMap('pins').set('p-bad-l', { ...validPin, id: 'p-bad-l', level: badLevel })
          }, edConn)
          await tick()
          expect(doc.getMap('pins').has('p-bad-b')).toBe(false)
          expect(doc.getMap('pins').has('p-bad-l')).toBe(false)

          // Editor sah: author dipaksa ke 'EditorSesi'
          doc.transact(() => doc.getMap('pins').set('p1', validPin), edConn)
          await tick()
          expect((doc.getMap('pins').get('p1') as SpatialPin).author).toBe('EditorSesi')
        },
      ),
      { numRuns: 30 },
    )
  })
})
