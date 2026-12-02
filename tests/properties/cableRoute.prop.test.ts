import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { cableGrid, routeOnGrid, type CableFloor } from '../../src/cableRoute'
import { mPerDeg, rectRing, type Pt } from '../../src/geo'
import { arbOrigin } from './_arb'

const RUNS = 80

describe('properti rute kabel (src/cableRoute.ts)', () => {
  it('cableGrid menandai void, holes, dan luar outline sebagai tak bisa dilewati (cost === 0)', () => {
    fc.assert(
      fc.property(arbOrigin, (o) => {
        const m = mPerDeg(o[1])
        const P = (x: number, y: number): Pt => [o[0] + x / m.x, o[1] + y / m.y]
        const floor: CableFloor = {
          outline: rectRing(P(0, 0), P(20, 20)),
          holes: [rectRing(P(8, 8), P(12, 12))],
          rooms: [
            { ring: rectRing(P(1, 1), P(6, 6)), kind: 'corridor' },
            { ring: rectRing(P(14, 14), P(18, 18)), kind: 'void' },
          ],
        }
        const g = cableGrid(floor, 0.5)!
        expect(g).not.toBeNull()

        // Titik tengah lubang dan void harus berbiaya 0
        const cellAt = (p: Pt) => {
          const mp = g.toM(p)
          const c = Math.floor((mp[0] - g.minX) / g.cellM)
          const r = Math.floor((mp[1] - g.minY) / g.cellM)
          return g.cost[r * g.cols + c]
        }
        expect(cellAt(P(10, 10))).toBe(0)
        expect(cellAt(P(16, 16))).toBe(0)
        expect(cellAt(P(3.5, 3.5))).toBe(1) // koridor
      }),
      { numRuns: RUNS },
    )
  })

  it('routeOnGrid menghasilkan lintasan ortogonal (untuk pusat sel) tanpa simpul kolinear berurutan (commit 344727d, cf61bd3)', () => {
    fc.assert(
      fc.property(
        arbOrigin,
        fc.integer({ min: 2, max: 35 }),
        fc.integer({ min: 2, max: 35 }),
        fc.integer({ min: 2, max: 35 }),
        fc.integer({ min: 2, max: 35 }),
        (o, c1, r1, c2, r2) => {
          const m = mPerDeg(o[1])
          const P = (x: number, y: number): Pt => [o[0] + x / m.x, o[1] + y / m.y]
          const floor: CableFloor = {
            outline: rectRing(P(0, 0), P(20, 20)),
            rooms: [
              { ring: rectRing(P(0.5, 0.5), P(19.5, 19.5)), kind: 'corridor' },
              { ring: rectRing(P(8, 8), P(12, 12)), kind: 'void' },
            ],
          }
          const g = cableGrid(floor, 0.5)!
          const idx1 = r1 * g.cols + c1
          const idx2 = r2 * g.cols + c2
          if (idx1 >= g.cost.length || idx2 >= g.cost.length) return
          if (g.cost[idx1] === 0 || g.cost[idx2] === 0) return

          // Gunakan pusat sel persis agar kedua ujung berada tepat di sumbu sel
          const a = g.toDeg(g.minX + (c1 + 0.5) * g.cellM, g.minY + (r1 + 0.5) * g.cellM)
          const b = g.toDeg(g.minX + (c2 + 0.5) * g.cellM, g.minY + (r2 + 0.5) * g.cellM)
          const via = routeOnGrid(g, a, b, 5000)
          expect(via).not.toBeNull()
          const path = [a, ...via!, b]

          for (let i = 1; i < path.length; i++) {
            const p0 = g.toM(path[i - 1]), p1 = g.toM(path[i])
            const dx = Math.abs(p1[0] - p0[0]), dy = Math.abs(p1[1] - p0[1])
            // Jika beda sel & beda ujung, segmen harus ortogonal (dx ≈ 0 atau dy ≈ 0)
            if (idx1 !== idx2) {
              expect(Math.min(dx, dy)).toBeLessThan(1e-4)
              expect(Math.max(dx, dy)).toBeGreaterThan(1e-4)
            }
          }

          // Tidak ada 3 titik kolinear berurutan pada hasil
          for (let i = 1; i < path.length - 1; i++) {
            const p0 = g.toM(path[i - 1]), p1 = g.toM(path[i]), p2 = g.toM(path[i + 1])
            const sameX = Math.abs(p0[0] - p1[0]) < 1e-4 && Math.abs(p1[0] - p2[0]) < 1e-4
            const sameY = Math.abs(p0[1] - p1[1]) < 1e-4 && Math.abs(p1[1] - p2[1]) < 1e-4
            expect(sameX || sameY).toBe(false)
          }
        },
      ),
      { numRuns: RUNS },
    )
  })

  // BUG/PERILAKU TEPI di src/cableRoute.ts:113-116 (simplifyPath cabang pts.length === 2):
  // Jika dua titik (a, b) berada pada baris sel sama (sr === gr) tetapi koordinat y berbeda dalam satu sel (< 0.5 m),
  // mergeCollinear mereduksi raw ke 2 titik lalu simplifyPath mengembalikan via = [],
  // sehingga jalur [a, b] miring (diagonal) sebesar selisih y (mis. 0.2 m) alih-alih ortogonal.
  // Contoh balasan minimal: lantai 20x20m, a = P(2, 2.1), b = P(5, 2.3) (baris sel sama, selisih y = 0.2 m).
  it.fails('BUG: routeOnGrid pada titik bebas di baris sel sama tetap menghasilkan segmen tidak ortogonal', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.05, max: 0.2, noNaN: true }),
        fc.double({ min: -0.2, max: -0.05, noNaN: true }),
        (dy1, dy2) => {
          const m = mPerDeg(-7.05)
          const P = (x: number, y: number): Pt => [110.43 + x / m.x, -7.05 + y / m.y]
          const floor: CableFloor = { outline: rectRing(P(0, 0), P(10, 10)), rooms: [] }
          const g = cableGrid(floor, 0.5)!
          const a = P(2.25, 2.25 + dy1)
          const b = P(6.25, 2.25 + dy2)
          const via = routeOnGrid(g, a, b, 5000)!
          const path = [a, ...via, b]
          for (let i = 1; i < path.length; i++) {
            const p0 = g.toM(path[i - 1]), p1 = g.toM(path[i])
            expect(Math.min(Math.abs(p1[0] - p0[0]), Math.abs(p1[1] - p0[1]))).toBeLessThan(1e-4)
          }
        },
      ),
      { numRuns: 10 },
    )
  })
})
