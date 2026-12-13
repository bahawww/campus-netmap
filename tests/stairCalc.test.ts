import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { STAIR, idealFootprint, riserCount, stairLayout, stairNote, type StairPref } from '../server/stairCalc.ts'

const EPS = 1e-6
const shapes: StairPref[] = ['auto', 'straight', 'landing', 'u']

describe('riserCount', () => {
  it('tinggi tanjakan 15–18 cm untuk tinggi lantai umum', () => {
    for (const rise of [2.8, 3, 3.2, 3.5, 3.6, 4, 4.5, 5]) {
      const n = riserCount(rise), r = rise / n
      expect(r).toBeLessThanOrEqual(STAIR.R_MAX + EPS)
      expect(r).toBeGreaterThanOrEqual(STAIR.R_MIN - EPS)
    }
  })
  it('lantai 3,5 m = 21 tanjakan @16,7 cm (Blondel 2R+G ≈ 63 dengan injakan 30 cm)', () => {
    expect(riserCount(3.5)).toBe(21)
    const g = 2 * (350 / 21) + 30
    expect(g).toBeGreaterThanOrEqual(60)
    expect(g).toBeLessThanOrEqual(65)
  })
  it('tinggi nol atau negatif = tanpa tanjakan', () => {
    expect(riserCount(0)).toBe(0)
    expect(riserCount(-1)).toBe(0)
  })
})

describe('stairLayout', () => {
  it('jejak ideal selalu nyaman (fit ok, injakan 30 cm)', () => {
    for (const rise of [3, 3.5, 4, 4.5]) for (const pref of ['u', 'landing', 'straight'] as const) {
      const f = idealFootprint(rise, pref)
      const l = stairLayout(f.lenM, f.widthM, rise, pref)
      // lurus satu lantai penuh > 16 tanjakan tanpa bordes: injakan tetap 30 cm, tetapi kelasnya 'compact' (bordes dianjurkan)
      expect(l.fit).toBe(pref === 'straight' && riserCount(rise) > STAIR.FLIGHT_MAX ? 'compact' : 'ok')
      expect(l.tread).toBeGreaterThanOrEqual(STAIR.G_IDEAL - EPS)
      expect(l.shape).toBe(pref)
    }
  })
  it('Otomatis memilih U untuk jejak lebar, lurus untuk jejak panjang dan sempit', () => {
    expect(stairLayout(4.2, 2.5, 3.5).shape).toBe('u')
    expect(stairLayout(6.5, 1.2, 3.5).shape).not.toBe('u')
  })
  it('jejak kecil = tight dengan catatan dan ukuran saran; jejak cukup = tanpa catatan', () => {
    const small = stairLayout(2, 1.2, 3.5)
    expect(small.fit).toBe('tight')
    expect(stairNote(small)).toMatch(/terlalu kecil/)
    expect(small.need.lenM).toBeGreaterThan(2)
    expect(stairNote(stairLayout(4.2, 2.5, 3.5))).toBe('')
  })
  it('U: lajur kedua kembali ke ujung awal, bordes di tengah setinggi lajur pertama', () => {
    const l = stairLayout(4.2, 2.5, 3.5, 'u')
    expect(l.flights).toHaveLength(2)
    const [a, b] = l.flights
    expect(a.tA).toBe(0)
    expect(b.tB).toBeLessThan(b.tA)
    expect(a.w1).toBeLessThanOrEqual(b.w0)
    const mid = l.landings.find((x) => x.kind === 'mid')!
    expect(mid.z).toBeCloseTo(a.zB)
    expect(a.risers).toBeGreaterThanOrEqual(b.risers) // sisa ganjil di lajur pertama
  })
  it('landai: tanpa anak tangga, kemiringan dinilai terhadap 1:12', () => {
    const l = stairLayout(12, 1.5, 1, 'straight', true)
    expect(l.risers).toBe(0)
    expect(l.slope).toBeLessThanOrEqual(STAIR.RAMP_MAX + EPS)
    expect(l.fit).toBe('ok')
    expect(stairLayout(4, 1.5, 1, 'straight', true).fit).toBe('tight')
  })

  it('properti: tanjakan sah, jumlah tanjakan lajur = total, tinggi bersambung, semua di dalam jejak', () => {
    fc.assert(fc.property(
      fc.double({ min: 0.8, max: 10, noNaN: true }), fc.double({ min: 0.6, max: 6, noNaN: true }),
      fc.double({ min: 2.4, max: 6, noNaN: true }), fc.constantFrom(...shapes),
      (lenM, widthM, rise, pref) => {
        const l = stairLayout(lenM, widthM, rise, pref)
        expect(l.riser).toBeLessThanOrEqual(STAIR.R_MAX + EPS)
        expect(l.riser).toBeGreaterThanOrEqual(STAIR.R_MIN - EPS)
        expect(l.tread).toBeLessThanOrEqual(STAIR.G_MAX + EPS)
        expect(l.flights.reduce((s, f) => s + f.risers, 0)).toBe(l.risers)
        // naik terus: tiap lajur mulai dari tinggi akhir lajur sebelumnya, terakhir sampai lantai atas
        let z = 0
        for (const f of l.flights) {
          expect(f.zA).toBeCloseTo(z, 6)
          expect(f.zB - f.zA).toBeCloseTo(f.risers * l.riser, 6)
          z = f.zB
        }
        expect(z).toBeCloseTo(rise, 6)
        for (const f of l.flights) for (const v of [f.tA, f.tB, f.w0, f.w1]) { expect(v).toBeGreaterThanOrEqual(-EPS); expect(v).toBeLessThanOrEqual(1 + EPS) }
        for (const d of l.landings) for (const v of [d.t0, d.t1, d.w0, d.w1]) { expect(v).toBeGreaterThanOrEqual(-EPS); expect(v).toBeLessThanOrEqual(1 + EPS) }
        // Otomatis = salah satu bentuk tetap, dan tidak pernah lebih buruk kelasnya dari bentuk tetap mana pun
        if (pref === 'auto') {
          expect(stairLayout(lenM, widthM, rise, l.shape).tread).toBeCloseTo(l.tread, 9)
          const rank = { ok: 0, compact: 1, tight: 2 } as const
          const best = Math.min(...(['u', 'landing', 'straight'] as const).map((s) => rank[stairLayout(lenM, widthM, rise, s).fit]))
          expect(rank[l.fit]).toBe(best)
        }
      },
    ), { numRuns: 300 })
  })

  it('properti: memperbesar jejak ke ukuran saran membuat tangga tidak lagi tight', () => {
    fc.assert(fc.property(
      fc.double({ min: 0.8, max: 4, noNaN: true }), fc.double({ min: 0.6, max: 2, noNaN: true }),
      fc.double({ min: 2.6, max: 5, noNaN: true }), fc.constantFrom('u', 'landing', 'straight' as const),
      (lenM, widthM, rise, pref) => {
        const l = stairLayout(lenM, widthM, rise, pref)
        const g = stairLayout(Math.max(lenM, l.need.lenM), Math.max(widthM, l.need.widthM), rise, pref)
        expect(g.fit).not.toBe('tight')
      },
    ), { numRuns: 300 })
  })
})
