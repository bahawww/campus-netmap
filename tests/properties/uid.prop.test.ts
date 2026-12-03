import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import { uid } from '../../src/uid'
import { deviceId, newId } from '../../src/dataUtil'
import { newStairId } from '../../src/stairs'

// Invarian 13: ID entitas unik. Dulu Date.now + 3–4 karakter Math.random tanpa cek bentrok → dua panggilan di milidetik yang sama
// bisa menghasilkan kunci Y.Map sama (entitas lain tertimpa diam-diam)
describe('uid', () => {
  it('REGRESI: 50.000 ID di satu tik waktu semuanya unik (penghitung sesi)', () => {
    const now = Date.now
    Date.now = () => 1_700_000_000_000
    try {
      const ids = Array.from({ length: 50_000 }, () => uid('r'))
      expect(new Set(ids).size).toBe(ids.length)
    } finally { Date.now = now }
  })
  it('properti: awalan dipertahankan dan semua pembuat ID memakai uid', () => {
    fc.assert(fc.property(fc.stringMatching(/^[a-z]{1,4}$/), (p) => { expect(uid(p).startsWith(p + '-')).toBe(true) }), { numRuns: 100 })
    expect(newId()).toMatch(/^r-[0-9a-z]{14,}$/)
    expect(newStairId()).toMatch(/^s-[0-9a-z]{14,}$/)
    expect(deviceId('ap', 7)).toMatch(/^ap-7-[0-9a-z]{14,}$/)
  })
})
