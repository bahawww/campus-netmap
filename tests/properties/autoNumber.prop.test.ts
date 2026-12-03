import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { duplicates, formatPattern, planNumbering, readingOrder } from '../../src/autoNumber'
import { mPerDeg, type Pt } from '../../src/geo'
import { ORIGIN } from './_arb'

const RUNS = 150

describe('properti penomoran otomatis (src/autoNumber.ts)', () => {
  it('readingOrder selalu permutasi id input dan deterministik saat pusat terpisah jelas (commit 344727d)', () => {
    const m = mPerDeg(ORIGIN[1])
    // Item di grid baris/kolom dengan jarak antar baris >= 3 m (> rowTolM = 2 m) dan antar kolom >= 1 m
    const arbItems = fc.uniqueArray(
      fc.tuple(fc.integer({ min: 0, max: 5 }), fc.integer({ min: 0, max: 8 })),
      { minLength: 1, maxLength: 20, selector: ([r, c]) => `${r}:${c}` },
    ).map((coords) =>
      coords.map(([row, col], i) => ({
        id: `item-${i}`,
        c: [ORIGIN[0] + (col * 2) / m.x, ORIGIN[1] - (row * 3) / m.y] as Pt,
      })),
    )

    fc.assert(
      fc.property(
        arbItems,
        fc.infiniteStream(fc.integer({ min: 0, max: 1000 })),
        (items, rng) => {
          const ord1 = readingOrder(items, 2)
          expect([...ord1].sort()).toEqual(items.map((x) => x.id).sort())

          const shuffled = [...items]
          for (let i = shuffled.length - 1; i > 0; i--) {
            const j = rng.next().value % (i + 1)
            ;[shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]]
          }
          expect(readingOrder(shuffled, 2)).toEqual(ord1)
        },
      ),
      { numRuns: RUNS },
    )
  })

  it('readingOrder pada satu baris lintang sama persis mengikuti c[0] menaik', () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.double({ min: 110.40, max: 110.46, noNaN: true }), { minLength: 1, maxLength: 15 }),
        (xs) => {
          const items = xs.map((x, i) => ({ id: `id-${i}`, c: [x, ORIGIN[1]] as Pt }))
          const ord = readingOrder(items, 2)
          const expected = [...items].sort((a, b) => a.c[0] - b.c[0]).map((x) => x.id)
          expect(ord).toEqual(expected)
        },
      ),
      { numRuns: RUNS },
    )
  })

  it('formatPattern mengganti semua token resmi dan mempertahankan token tak dikenal', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 999 }),
        fc.integer({ min: 0, max: 10 }),
        fc.string({ minLength: 1, maxLength: 12 }).filter((s) => !/[{}]/.test(s)),
        fc.string({ minLength: 1, maxLength: 12 }).filter((s) => !/[{}]/.test(s)),
        (num, level, floor, building) => {
          const out = formatPattern('{gedung}-{lantai}-L{l}-{n}-{nn}-{nnn}-{asing}', num, { level, floor, building })
          expect(out).toBe(
            `${building}-${floor}-L${level + 1}-${num}-${String(num).padStart(2, '0')}-${String(num).padStart(3, '0')}-{asing}`,
          )
        },
      ),
      { numRuns: RUNS },
    )
  })

  it('planNumbering memetakan id 1-ke-1 dan duplicates kosong bila step != 0 dengan {n}/{nn}/{nnn}', () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(fc.string({ minLength: 1, maxLength: 8 }), { minLength: 1, maxLength: 20 }),
        fc.integer({ min: 1, max: 50 }),
        fc.integer({ min: 1, max: 10 }),
        fc.constantFrom('R.{l}.{nn}', 'AP-{l}-{nnn}', 'SW-{n}'),
        (ids, start, step, pattern) => {
          const ctx = { level: 0, floor: 'L1', building: 'G1' }
          const plan = planNumbering(ids, { pattern, start, step, ctx })
          expect(plan.map((p) => p.id)).toEqual(ids)
          expect(duplicates(plan, []).size).toBe(0)
        },
      ),
      { numRuns: RUNS },
    )
  })
})
