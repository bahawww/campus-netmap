import { describe, expect, it } from 'vitest'
import { snapBox } from '../src/guides'
import { pointBox } from '../src/geo'

const box = (minX: number, minY: number, maxX: number, maxY: number) => ({ minX, minY, maxX, maxY })

describe('panduan pintar (snapBox)', () => {
  it('menempel ke tepi kotak lain dalam toleransi dan memberi garis bantu', () => {
    const r = snapBox(box(10.04, 0, 12.04, 2), [box(0, 5, 10, 8)], 0.1)
    expect(r.hitX).toBe(true)
    expect(r.dx).toBeCloseTo(-0.04)
    expect(r.hitY).toBe(false)
    expect(r.guides.some((g) => g.kind === 'align' && g.line[0][0] === 10)).toBe(true)
  })
  it('menempel ke titik tengah', () => {
    const r = snapBox(box(4.95, 20, 6.05, 21), [box(0, 0, 10, 10)], 0.1)
    expect(r.hitX).toBe(true) // tepi kiri 4.95 menempel ke titik tengah target (5)
    expect(r.dx).toBeCloseTo(0.05)
  })
  it('di luar toleransi: tidak ada snap dan tidak ada garis', () => {
    const r = snapBox(box(20, 20, 22, 22), [box(0, 0, 10, 10)], 0.1)
    expect(r).toMatchObject({ dx: 0, dy: 0, hitX: false, hitY: false, guides: [] })
  })
  it('perangkat (titik) sebagai target: sejajar sumbu x dan y', () => {
    const r = snapBox(pointBox([3.02, 7.97]), [pointBox([3, 8])], 0.1)
    expect(r.hitX && r.hitY).toBe(true)
    expect(r.dx).toBeCloseTo(-0.02)
    expect(r.dy).toBeCloseTo(0.03)
    expect(r.guides.length).toBeGreaterThan(0)
  })
  it('tanpa target: kosong', () => {
    expect(snapBox(pointBox([1, 1]), [], 0.1).guides).toEqual([])
  })
})

describe('guideFeatures', () => {
  it('garis per panduan; label = titik dim di tengah garis', async () => {
    const { guideFeatures } = await import('../src/guides')
    const f = guideFeatures([{ kind: 'align', line: [[0, 0], [0, 2]] }, { kind: 'size', line: [[0, 0], [4, 0]], label: '1,50 m' }])
    expect(f.map((x) => x.properties.k)).toEqual(['align', 'size', 'dim'])
    expect(f[2]).toMatchObject({ properties: { text: '1,50 m' }, geometry: { type: 'Point', coordinates: [2, 0] } })
    expect(f[0].geometry).toEqual({ type: 'LineString', coordinates: [[0, 0], [0, 2]] })
  })
})
