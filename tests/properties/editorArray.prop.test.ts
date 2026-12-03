import fc from 'fast-check'
import { describe, expect, it, vi } from 'vitest'
import { mPerDeg, pointInRing, rectRing, rotatePt, type Pt } from '../../src/geo'
import { arbOrigin } from './_arb'

// editorArray mengimpor data store → collab membuka WebSocket: arahkan ke port mati
vi.stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { corridorApPoints } = await import('../../src/editorArray')

// Koridor persegi panjang berputar acak: panjang L ≥ 1,5× lebar supaya sisi terpanjang jelas
const arbCorridor = fc.tuple(
  arbOrigin,
  fc.double({ min: 1.5, max: 5, noNaN: true }),
  fc.double({ min: 8, max: 80, noNaN: true }),
  fc.double({ min: -180, max: 180, noNaN: true }),
  fc.double({ min: 2, max: 20, noNaN: true }),
).filter(([, , L, , X]) => { const r = L / X; return Math.abs(r - Math.round(r)) > 1e-6 }) // hindari L/X tepat bulat (galat pembulatan derajat↔meter)

const corridor = ([c, w, L, deg]: [Pt, number, number, number, number]): Pt[] => {
  const m = mPerDeg(c[1])
  return rectRing([c[0] - L / 2 / m.x, c[1] - w / 2 / m.y], [c[0] + L / 2 / m.x, c[1] + w / 2 / m.y]).map((p) => rotatePt(p, c, deg))
}

describe('corridorApPoints (properti)', () => {
  it('koridor kosong: jumlah titik = floor(L/X)', () => {
    fc.assert(fc.property(arbCorridor, (t) => {
      expect(corridorApPoints(corridor(t), t[4], [])).toHaveLength(Math.floor(t[2] / t[4]))
    }), { numRuns: 300 })
  })
  it('semua titik di dalam poligon dan berjarak ≈ X', () => {
    fc.assert(fc.property(arbCorridor, (t) => {
      const ring = corridor(t), pts = corridorApPoints(ring, t[4], [])
      const m = mPerDeg(t[0][1])
      pts.forEach((p, i) => {
        expect(pointInRing(p, ring)).toBe(true)
        if (i) expect(Math.hypot((p[0] - pts[i - 1][0]) * m.x, (p[1] - pts[i - 1][1]) * m.y)).toBeCloseTo(t[4], 3)
      })
    }), { numRuns: 300 })
  })
})
