import { describe, expect, it } from 'vitest'
import { flatNote, hhmm } from '../src/availNote'
import { pct } from '../src/format'
import type { HourPoint } from '../src/live'

const mk = (ups: [number, number][]): HourPoint[] =>
  ups.map(([up, n], i) => ({ t: new Date(2026, 11, 3, 13 + i).getTime(), n, up, avg: 10 }))

describe('flatNote: anotasi availability datar', () => {
  it('seri 50% stabil sejak jam tertentu diberi anotasi dengan jam mulai', () => {
    const hours = mk([[9, 10], [4, 10], [2, 4], [3, 6], [4, 8]])
    // 90 lalu 40, lalu 50 berulang sampai akhir: anotasi mulai dari indeks 2
    expect(flatNote(hours)).toBe(`stabil ${pct(50, 1)} sejak ${hhmm(hours[2].t)}`)
  })

  it('seri datar sepanjang periode memakai teks periode', () => {
    const hours = mk([[1, 2], [1, 2], [1, 2], [1, 2]])
    expect(flatNote(hours)).toBe(`stabil ${pct(50, 1)} sepanjang periode ini`)
  })

  it('seri yang berubah atau terlalu pendek tidak dianotasi', () => {
    expect(flatNote(mk([[1, 2], [2, 2], [1, 2], [0, 2]]))).toBeNull()
    expect(flatNote(mk([[1, 2], [1, 2]]))).toBeNull()
    expect(flatNote(mk([[0, 0], [0, 0], [0, 0]]))).toBeNull()
  })
})
