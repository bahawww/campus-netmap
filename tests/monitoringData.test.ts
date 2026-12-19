import { buildingCells, sumHours } from '../src/screens/monitoringData'
import type { Nms } from '../src/live'

// Pemantauan: deret per jam gedung = jumlah deret perangkatnya; sel garis waktu = status terburuk gedung pada jam itu
const H = 3_600_000
const frame = [0, 1, 2].map((i) => ({ t: i * H, n: 0, up: 0, avg: null }))
const stats: Nms = {
  now: 3 * H,
  hours: frame,
  devices: {
    a: { up24: null, up7: null, rtt24: null, series: [{ t: 0, n: 4, up: 4, avg: 2 }, { t: H, n: 4, up: 2, avg: 4 }, { t: 2 * H, n: 4, up: 0, avg: null }] },
    b: { up24: null, up7: null, rtt24: null, series: [{ t: 0, n: 4, up: 4, avg: 6 }, { t: H, n: 4, up: 4, avg: 4 }] },
  },
}

describe('monitoringData', () => {
  it('sumHours menjumlahkan n/up dan merata-rata RTT tertimbang mengikuti bingkai jam', () => {
    const h = sumHours(stats, ['a', 'b'], frame)
    expect(h.map((x) => [x.n, x.up])).toEqual([[8, 8], [8, 6], [4, 0]])
    expect(h[0].avg).toBe(4)
    expect(h[2].avg).toBeNull()
  })
  it('buildingCells: tanpa satu ping berhasil = mati, gagal sebagian = peringatan, tanpa data = none', () => {
    expect(buildingCells(stats, ['a', 'b'], frame)).toEqual(['up', 'warn', 'down'])
    expect(buildingCells(stats, ['b'], frame)).toEqual(['up', 'up', 'none'])
    expect(buildingCells(stats, [], frame)).toEqual(['none', 'none', 'none'])
  })
})
