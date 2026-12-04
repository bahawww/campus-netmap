import { describe, expect, it } from 'vitest'
import { placeLabels } from '../src/bldLabel'

// Kotak persegi panjang (derajat) di sekitar lintang kampus; 1e-5 derajat ≈ 1,1 m
const rect = (x: number, y: number, w: number, h: number): [number, number][] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]
const X = 112.7, Y = -7.28

describe('placeLabels', () => {
  it('gedung lapang: label di tengah', () => {
    const p = placeLabels([{ id: 'a', name: 'GKT', outline: rect(X, Y, 6e-4, 4e-4) }])
    expect(p.get('a')).toEqual({ anchor: 'center', radial: 0 })
  })
  it('gedung kecil dempet tetangga di kanan: label pindah ke kiri (anchor right)', () => {
    const p = placeLabels([
      { id: 'm', name: 'Mushola', outline: rect(X, Y, 1e-4, 1e-4) },
      { id: 'g', name: 'GKT', outline: rect(X + 1.3e-4, Y - 3e-4, 6e-4, 6e-4) },
    ])
    expect(p.get('m')?.anchor).toBe('right')
    expect(p.get('m')?.radial).toBeGreaterThan(0)
    expect(p.get('g')?.anchor).toBe('center')
  })
  it('nama lebih lebar dari denah sendiri: label di luar meski tak ada tetangga dempet', () => {
    const p = placeLabels([{ id: 'l', name: 'Gd. AB Lama', outline: rect(X, Y, 2e-4, 1.5e-4) }])
    expect(p.get('l')?.anchor).toBe('right')
  })
  it('terkepung di semua sisi: tetap di tengah', () => {
    const c = { id: 'c', name: 'Kandok', outline: rect(X, Y, 1e-4, 1e-4) }
    const ring = [
      rect(X - 6e-4, Y - 6e-4, 5.9e-4, 13e-4), rect(X + 1.1e-4, Y - 6e-4, 6e-4, 13e-4),
      rect(X, Y + 1.1e-4, 1e-4, 6e-4), rect(X, Y - 6.1e-4, 1e-4, 6e-4),
    ].map((outline, i) => ({ id: `n${i}`, name: 'N', outline }))
    expect(placeLabels([c, ...ring]).get('c')).toEqual({ anchor: 'center', radial: 0 })
  })
})
