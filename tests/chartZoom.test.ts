import { clampWindow, stepWindow } from '../src/formwork/chartZoom'

describe('jendela zoom grafik', () => {
  it('perbesar memusat, perkecil kembali penuh, tidak lebih sempit dari 3 titik', () => {
    expect(stepWindow([0, 23], 24, 'in')).toEqual([6, 17])
    expect(stepWindow([6, 17], 24, 'out')).toEqual([0, 23])
    expect(stepWindow([5, 7], 24, 'in')).toEqual([5, 7])
  })
  it('geser setengah jendela dan berhenti di tepi', () => {
    expect(stepWindow([6, 17], 24, 'right')).toEqual([12, 23])
    expect(stepWindow([12, 23], 24, 'right')).toEqual([12, 23])
    expect(stepWindow([2, 5], 24, 'left')).toEqual([0, 3])
  })
  it('jendela dijepit saat jumlah titik berkurang, termasuk data 0-2 titik', () => {
    expect(clampWindow([20, 23], 12)).toEqual([8, 11])
    expect(clampWindow([4, 4], 24)).toEqual([3, 5])
    expect(clampWindow([0, 1], 2)).toEqual([0, 1])
    expect(clampWindow([0, -1], 0)).toEqual([0, -1])
  })
})
