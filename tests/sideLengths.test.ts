import { describe, expect, it, vi } from 'vitest'
import { distM, mPerDeg, simpleRing, type Pt } from '../src/geo'

// komponen mengimpor dataStore → collab membuka WebSocket saat diimpor
vi.stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { withSideLength } = await import('../src/components/editor/SideLengths')

const m = mPerDeg(-7.05)
const P = (x: number, y: number): Pt => [110.43 + x / m.x, -7.05 + y / m.y]

describe('withSideLength', () => {
  // segi lima L: sisi 0 = (0,0)→(10,0)
  const L = [P(0, 0), P(10, 0), P(10, 4), P(4, 4), P(4, 10), P(0, 10)]

  it('panjang sisi baru tepat; titik awal dan arah tetap, titik lain tidak bergeser', () => {
    const r = withSideLength(L, 0, 7.25)!
    expect(r).not.toBeNull()
    expect(distM(r[0], r[1])).toBeCloseTo(7.25, 6)
    expect(r[0]).toEqual(L[0])
    expect(r[1][1]).toBeCloseTo(L[1][1], 12) // tetap di garis sisi yang sama
    expect(r.slice(2)).toEqual(L.slice(2))
    expect(simpleRing(r)).toBe(true)
  })

  it('sisi terakhir (penutup ring) memindahkan titik pertama', () => {
    const r = withSideLength(L, 5, 12)!
    expect(distM(r[5], r[0])).toBeCloseTo(12, 6)
    expect(r.slice(1)).toEqual(L.slice(1))
  })

  it('menolak bila ring jadi berpotongan sendiri', () => {
    const square = [P(0, 0), P(10, 0), P(10, 10), P(0, 10)]
    expect(withSideLength(L, 2, 12)).toBeNull() // (10,4)→(-2,4) memotong sisi (0,10)→(0,0)
    expect(withSideLength(L, 2, 5)).not.toBeNull() // (10,4)→(5,4) masih sederhana
    expect(withSideLength(square, 0, 0)).toBeNull() // panjang 0 ditolak
    expect(withSideLength(square, 0, -3)).toBeNull()
  })
})
