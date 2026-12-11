// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest'
import { alarmBucket, alarmCounts, anomalyCounts, matchesTriage, type TriageFilter } from '../src/alarmCounts'
import { isOpen } from '../src/alarms'

const a = (state: 'open' | 'ack', suppressed = 0, parent: number | null = null) => ({ state, suppressed, parent })
// Sampel mirip temuan H7: 33 terbuka, 110 terdampak, total 143
const sample = [
  ...Array.from({ length: 33 }, () => a('open')),
  ...Array.from({ length: 110 }, () => a('open', 0, 1)),
  a('ack'), a('ack', 0, 2), a('open', 1), a('ack', 1, 3),
]

describe('alarmCounts (F6)', () => {
  it('setiap alarm masuk tepat satu kelompok, jumlahnya sama dengan semua', () => {
    const c = alarmCounts(sample)
    expect(c).toEqual({ semua: 147, terbuka: 33, ditangani: 1, terdampak: 111, diredam: 2 })
    expect(c.terbuka + c.ditangani + c.terdampak + c.diredam).toBe(c.semua)
  })
  it('label filter dan isi daftar memakai angka yang sama', () => {
    const c = alarmCounts(sample)
    const want: Record<TriageFilter, number> = { semua: c.semua, open: c.terbuka, ack: c.ditangani, suppressed: c.diredam }
    for (const f of Object.keys(want) as TriageFilter[]) expect(sample.filter((x) => matchesTriage(x, f)).length).toBe(want[f])
  })
  it('badge sidebar (isOpen) = kelompok terbuka', () => {
    expect(sample.filter(isOpen).length).toBe(alarmCounts(sample).terbuka)
    expect(alarmBucket(a('open', 0, 5))).toBe('terdampak')
  })
})

describe('anomalyCounts (F6)', () => {
  it('total, kritis, dan peringatan dari daftar yang sama', () => {
    const items = [
      { state: 'aktif' as const, severity: 'critical' as const },
      { state: 'ditutup' as const, severity: 'warning' as const },
      { state: 'ditangani' as const, severity: 'critical' as const },
    ]
    expect(anomalyCounts(items)).toEqual({ aktif: 1, total: 3, kritis: 2, peringatan: 1 })
  })
})
