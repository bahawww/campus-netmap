/** @jest-environment @happy-dom/jest-environment */
import { alarmBucket, alarmCounts, matchesTriage, type TriageFilter } from '../src/alarmCounts'
import { isOpen } from '../src/alarms'

const a = (state: 'open' | 'ack', parent: number | null = null) => ({ state, parent })
// Sampel mirip temuan H7: 33 terbuka, 110 terdampak
const sample = [
  ...Array.from({ length: 33 }, () => a('open')),
  ...Array.from({ length: 110 }, () => a('open', 1)),
  a('ack'), a('ack', 2),
]

describe('alarmCounts (F6)', () => {
  it('setiap alarm masuk tepat satu kelompok, jumlahnya sama dengan semua', () => {
    const c = alarmCounts(sample)
    expect(c).toEqual({ semua: 145, terbuka: 33, ditangani: 1, terdampak: 111 })
    expect(c.terbuka + c.ditangani + c.terdampak).toBe(c.semua)
  })
  it('label filter dan isi daftar memakai angka yang sama', () => {
    const c = alarmCounts(sample)
    const want: Record<TriageFilter, number> = { semua: c.semua, open: c.terbuka, ack: c.ditangani }
    for (const f of Object.keys(want) as TriageFilter[]) expect(sample.filter((x) => matchesTriage(x, f)).length).toBe(want[f])
  })
  it('badge sidebar (isOpen) = kelompok terbuka', () => {
    expect(sample.filter(isOpen).length).toBe(alarmCounts(sample).terbuka)
    expect(alarmBucket(a('open', 5))).toBe('terdampak')
  })
})
