import { pointLabel, timeTicks } from '../src/formwork/chartTime'
import { gridTimes, RANGE_GRID, RANGES } from '../shared/ranges'

const now = Date.UTC(2026, 11, 23, 12, 34)
describe('waktu grafik mengikuti rentang', () => {
  it('kisi: jumlah titik sesuai, berjarak tetap, titik terakhir memuat sekarang', () => {
    for (const r of RANGES) {
      const t = gridTimes(r, now), { step, n } = RANGE_GRID[r]
      expect(t).toHaveLength(n)
      expect(t[1] - t[0]).toBe(step)
      expect(now - t[n - 1]).toBeGreaterThanOrEqual(0)
      expect(now - t[n - 1]).toBeLessThan(step)
    }
  })
  it('24 jam: label jam di tiap titik; 7 hari dan 1 bulan: satu label tanggal per hari', () => {
    expect(timeTicks(gridTimes('24h', now), 0, 23)).toHaveLength(24)
    const week = gridTimes('7d', now), days = timeTicks(week, 0, week.length - 1)
    expect(days.length).toBeGreaterThanOrEqual(6)
    expect(days.length).toBeLessThanOrEqual(8)
    expect(new Set(days.map((d) => d.label)).size).toBe(days.length)
    const month = gridTimes('30d', now)
    expect(timeTicks(month, 0, month.length - 1).length).toBeGreaterThanOrEqual(29)
  })
  it('7 hari yang diperbesar ke beberapa jam kembali memakai label jam, tooltip tetap bertanggal', () => {
    const week = gridTimes('7d', now)
    expect(timeTicks(week, 10, 20)).toHaveLength(11)
    expect(pointLabel(week[0], week)).toMatch(/Des/)
    expect(pointLabel(now, gridTimes('24h', now))).not.toMatch(/Des/)
  })
  it('tanpa titik tidak gagal', () => expect(timeTicks([], 0, -1)).toEqual([]))
})
