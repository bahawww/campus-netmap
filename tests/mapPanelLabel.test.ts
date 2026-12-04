import { describe, expect, it } from 'vitest'
import { labelSpot } from '../src/mapPanelLabel'

// Denah persegi dalam piksel layar
const sq = (x: number, y: number, w: number, h: number): [number, number][][] => [[[x, y], [x + w, y], [x + w, y + h], [x, y + h]]]
const view = { w: 400, h: 300 }
const mid = (q: { x0: number; y0: number; x1: number; y1: number } | null) => q && [(q.x0 + q.x1) / 2, (q.y0 + q.y1) / 2]

describe('labelSpot: label gedung peta Ringkasan tidak pernah memotong garis gedung', () => {
  it('muat di denah sendiri dengan inset 2px: di tengah', () => {
    expect(mid(labelSpot([sq(100, 100, 80, 40)], 0, 40, 12, view, []))).toEqual([140, 120])
  })
  it('lebih lebar dari denah sendiri: pindah ke kiri di luar denah, berjarak 3px', () => {
    expect(mid(labelSpot([sq(100, 100, 30, 40)], 0, 40, 12, view, []))).toEqual([100 - 3 - 20, 120])
  })
  it('kiri tertutup gedung tetangga: pindah ke kanan', () => {
    const q = labelSpot([sq(100, 100, 30, 40), sq(40, 90, 50, 60)], 0, 40, 12, view, [])
    expect(mid(q)).toEqual([130 + 3 + 20, 120])
  })
  it('tengah denah berlubang (halaman dalam) tidak dihitung muat', () => {
    const ring = [...sq(100, 100, 100, 100), [[130, 130], [170, 130], [170, 170], [130, 170]] as [number, number][]]
    expect(mid(labelSpot([ring], 0, 30, 12, view, []))).toEqual([100 - 3 - 15, 150])
  })
  it('empat sisi tertutup tetapi serong kosong: label di sudut', () => {
    // gedung kecil di tengah, tetangga menempel di kiri, kanan, atas, bawah (hanya selebar gedung)
    const blds = [sq(200, 140, 20, 20), sq(150, 140, 46, 20), sq(224, 140, 46, 20), sq(200, 90, 20, 46), sq(200, 164, 20, 46)]
    expect(mid(labelSpot(blds, 0, 40, 12, view, []))).toEqual([200 - 3 - 20, 140 - 3 - 6])
  })
  it('terkepung gedung lain, label lain, dan tepi peta: tidak digambar', () => {
    const blds = [sq(2, 100, 20, 20), sq(26, 60, 100, 100)]
    const taken = [{ x0: 0, y0: 0, x1: 400, y1: 100 }, { x0: 0, y0: 120, x1: 400, y1: 300 }]
    expect(labelSpot(blds, 0, 40, 12, view, taken)).toBeNull()
  })
})
