import { describe, expect, it } from 'vitest'
import { snapBox, spacingGuides } from '../src/guides'
import { unit } from '../src/format'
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

describe('spacingGuides (panduan jarak, F12)', () => {
  const M = { x: 1, y: 1 } // 1 satuan = 1 m supaya label mudah dibaca
  it('label meter gaya Indonesia ke tetangga kiri dan kanan', () => {
    const r = spacingGuides(box(4, 0, 6, 2), [box(0, 0, 2.5, 2), box(10, 0, 12, 2)], 0, M)
    expect(r.dx).toBe(0)
    expect(r.guides.map((g) => g.label)).toEqual([unit(1.5, 'm', 2), unit(4, 'm', 2)])
    expect(unit(1.5, 'm', 2).replace(/\s/g, ' ')).toBe('1,50 m')
    expect(r.guides[0]).toMatchObject({ kind: 'size', line: [[2.5, 1], [4, 1]] })
  })
  it('snap celah sama kiri-kanan dalam toleransi', () => {
    const r = spacingGuides(box(4.2, 0, 6.2, 2), [box(0, 0, 2, 2), box(8, 0, 10, 2)], 0.5, M)
    expect(r.dx).toBeCloseTo(-0.2) // celah 2,2 / 1,8 → 2 / 2
    expect(r.guides.map((g) => g.label)).toEqual([unit(2, 'm', 2), unit(2, 'm', 2)])
    const [a, b] = r.guides
    expect(a.line[1][0] - a.line[0][0]).toBeCloseTo(b.line[1][0] - b.line[0][0])
  })
  it('snap celah sama dengan celah tetangga ke tetangganya (deret)', () => {
    // A [0,2], B [3,5] (celah 1), yang digerakkan mulai 6,1 → menempel ke 6
    const r = spacingGuides(box(6.1, 0, 8.1, 2), [box(0, 0, 2, 2), box(3, 0, 5, 2)], 0.2, M)
    expect(r.dx).toBeCloseTo(-0.1)
    expect(r.guides).toHaveLength(2)
    expect(r.guides.every((g) => g.label === unit(1, 'm', 2))).toBe(true)
  })
  it('sumbu y: tetangga atas/bawah, garis tegak', () => {
    const r = spacingGuides(box(0, 3, 2, 5), [box(0, 0, 2, 1)], 0, M)
    expect(r.guides).toHaveLength(1)
    expect(r.guides[0]).toMatchObject({ line: [[1, 1], [1, 3]], label: unit(2, 'm', 2) })
  })
  it('kotak yang tidak sebaris atau menempel (celah 0) tidak diberi panduan', () => {
    expect(spacingGuides(box(4, 0, 6, 2), [box(0, 5, 2, 7), box(6, 0, 8, 2)], 0, M).guides).toEqual([])
  })
})
