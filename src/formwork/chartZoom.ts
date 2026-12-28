// Jendela zoom grafik garis: [awal, akhir] indeks titik yang tampil (inklusif). Dipakai AreaChart.
export type ZoomWindow = readonly [number, number]
export const MIN_POINTS = 3

const fit = (start: number, len: number, n: number): ZoomWindow => {
  const a = Math.min(Math.max(0, start), n - len)
  return [a, a + len - 1]
}

/** Jepit jendela ke jumlah titik terkini, paling sempit MIN_POINTS titik. */
export const clampWindow = ([a, b]: ZoomWindow, n: number): ZoomWindow => {
  const len = Math.min(n, Math.max(MIN_POINTS, b - a + 1))
  return fit(Math.floor((a + b + 1 - len) / 2), len, n)
}

export function stepWindow([a, b]: ZoomWindow, n: number, step: 'in' | 'out' | 'left' | 'right'): ZoomWindow {
  const len = b - a + 1
  if (step === 'left' || step === 'right') return fit(a + Math.max(1, Math.floor(len / 2)) * (step === 'left' ? -1 : 1), len, n)
  const next = Math.min(n, Math.max(MIN_POINTS, step === 'in' ? Math.ceil(len / 2) : len * 2))
  return fit(a + Math.floor((len - next) / 2), next, n)
}
