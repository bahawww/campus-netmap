// Agregasi telemetri khusus halaman Pemantauan (dipakai screens/Monitoring.tsx dan screens/monitoringUi.tsx):
// deret per jam beberapa perangkat dari /api/nms digabung, dan status terburuk gedung per jam untuk garis waktu.
import type { HourPoint, Nms } from '../live'

/** Jumlahkan deret per jam beberapa perangkat menjadi satu deret (kunci = awal jam). Urutan mengikuti `frame` bila ada. */
export function sumHours(stats: Nms, ids: readonly string[], frame: readonly HourPoint[]): HourPoint[] {
  const acc = new Map<number, { n: number; up: number; rttSum: number; rttN: number }>()
  for (const id of ids) {
    for (const h of stats.devices[id]?.series ?? []) {
      const a = acc.get(h.t) ?? { n: 0, up: 0, rttSum: 0, rttN: 0 }
      a.n += h.n
      a.up += h.up
      if (h.avg !== null && h.n > 0) { a.rttSum += h.avg * h.n; a.rttN += h.n }
      acc.set(h.t, a)
    }
  }
  const ts = frame.length ? frame.map((h) => h.t) : [...acc.keys()].sort((a, b) => a - b)
  return ts.map((t) => {
    const a = acc.get(t)
    return { t, n: a?.n ?? 0, up: a?.up ?? 0, avg: a && a.rttN ? a.rttSum / a.rttN : null }
  })
}

export type Cell = 'up' | 'warn' | 'down' | 'none'

/** Status terburuk satu gedung per jam: ada perangkat tanpa satu ping berhasil = mati, ada ping gagal sebagian = peringatan. */
export function buildingCells(stats: Nms, ids: readonly string[], frame: readonly HourPoint[]): Cell[] {
  const at = new Map<number, Cell>()
  for (const id of ids) {
    for (const h of stats.devices[id]?.series ?? []) {
      if (!h.n) continue
      const c: Cell = h.up === 0 ? 'down' : h.up < h.n ? 'warn' : 'up'
      const prev = at.get(h.t)
      if (!prev || RANK[c] < RANK[prev]) at.set(h.t, c)
    }
  }
  return frame.map((h) => at.get(h.t) ?? 'none')
}
const RANK: Record<Cell, number> = { down: 0, warn: 1, up: 2, none: 3 }

export const CELL_LABEL: Record<Cell, string> = { up: 'Normal', warn: 'Peringatan', down: 'Mati', none: 'Tanpa data' }
