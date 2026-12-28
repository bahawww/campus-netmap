// Rentang waktu halaman Pemantauan dan kisi titiknya. Dipakai server (/api/nms/series, /api/twin/throughput) dan klien,
// supaya semua grafik di satu tab memakai titik waktu yang sama.
export type Range = '1h' | '24h' | '7d' | '30d'
export const RANGES: readonly Range[] = ['1h', '24h', '7d', '30d']

const MIN = 60_000, H = 60 * MIN
export const RANGE_GRID: Record<Range, { step: number; n: number }> = {
  '1h': { step: 5 * MIN, n: 12 },
  '24h': { step: H, n: 24 },
  '7d': { step: H, n: 7 * 24 },
  '30d': { step: 4 * H, n: 30 * 6 },
}

/** Awal tiap titik (ms), lama ke baru; titik terakhir = jendela yang sedang berjalan. */
export const gridTimes = (range: Range, now: number): number[] => {
  const { step, n } = RANGE_GRID[range]
  const last = Math.floor(now / step) * step
  return Array.from({ length: n }, (_, i) => last - (n - 1 - i) * step)
}
