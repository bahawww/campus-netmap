import { describe, expect, it } from 'vitest'
import { areaM2, distM, fitsBuilding, inBuilding, pointInRing, polysOverlap, rectAround, rectRing, rotatePt, sizeM, zRoute, type Pt } from '../src/geo'

const C: Pt = [110.4343, -7.0528]

describe('geo', () => {
  it('rectAround menghasilkan ukuran dan luas yang diminta (meter)', () => {
    const r = rectAround(C, 40, 30)
    const s = sizeM(r)
    expect(s.w).toBeCloseTo(40, 1)
    expect(s.h).toBeCloseTo(30, 1)
    expect(areaM2(r)).toBeCloseTo(1200, -1)
  })

  it('distM sesuai jarak meter lokal', () => {
    const r = rectAround(C, 100, 10)
    expect(distM(r[0], r[1])).toBeCloseTo(100, 0)
  })

  it('pointInRing membedakan dalam dan luar', () => {
    const sq = rectRing([0, 0], [1, 1])
    expect(pointInRing([0.5, 0.5], sq)).toBe(true)
    expect(pointInRing([1.5, 0.5], sq)).toBe(false)
  })

  it('polysOverlap: tumpang tindih vs terpisah', () => {
    const a = rectRing([0, 0], [1, 1])
    expect(polysOverlap(a, rectRing([0.5, 0.5], [2, 2]))).toBe(true)
    expect(polysOverlap(a, rectRing([3, 3], [4, 4]))).toBe(false)
  })

  it('rotatePt 360° kembali ke titik awal', () => {
    const p: Pt = [C[0] + 0.0001, C[1]]
    const q = rotatePt(p, C, 360)
    expect(q[0]).toBeCloseTo(p[0], 9)
    expect(q[1]).toBeCloseTo(p[1], 9)
  })

  it('zRoute bersiku: tiap ruas mendatar atau tegak', () => {
    expect(zRoute([0, 0], [2, 0])).toEqual([]) // sudah lurus
    const r = [[0, 0] as Pt, ...zRoute([0, 0], [2, 1]), [2, 1] as Pt]
    expect(r).toHaveLength(4)
    for (let i = 1; i < r.length; i++) expect(r[i][0] === r[i - 1][0] || r[i][1] === r[i - 1][1]).toBe(true)
  })

  it('gedung donat: titik di halaman dalam bukan bagian gedung', () => {
    const b = { outline: rectRing([0, 0], [10, 10]), holes: [rectRing([4, 4], [6, 6])] }
    expect(inBuilding([1, 1], b)).toBe(true)
    expect(inBuilding([5, 5], b)).toBe(false)
    expect(fitsBuilding(rectRing([1, 1], [2, 2]), b)).toBe(true)
    expect(fitsBuilding(rectRing([3, 3], [5, 5]), b)).toBe(false)
  })
})
