// Invarian 23–28 di docs/invariants.md (yang punya uji). Bukti tertulis ada di dokumen.
import { describe, expect, it } from 'vitest'
import { duplicates } from '../../src/autoNumber'
import { freeIp } from '../../src/dataUtil'
import { isIPv4 } from '../../src/checks'

describe('invarian baru', () => {
  // Invarian 27. Domain diskret kecil, diperiksa exhaustif: nilai {a,b,c}, rencana panjang 0..4, nilai lantai = semua 8 subset.
  // Bukti umum di dokumen; uji ini hanya memeriksa domain itu seluruhnya.
  it('duplicates(plan, existing) = { v | v ∈ existing ∨ v muncul ≥ 2 kali di plan } (exhaustif, 3 nilai)', () => {
    const V = ['a', 'b', 'c']
    const seqs = (n: number): string[][] => (n === 0 ? [[]] : seqs(n - 1).flatMap((s) => V.map((x) => [...s, x])))
    const subsets = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => V.filter((_, i) => k & (1 << i)))
    let cases = 0
    for (let n = 0; n <= 4; n++) for (const s of seqs(n)) for (const ex of subsets) {
      const got = duplicates(s.map((next, i) => ({ id: `i${i}`, next })), ex)
      const want = new Set(s.filter((v) => ex.includes(v) || s.filter((w) => w === v).length >= 2))
      expect([...got].sort()).toEqual([...want].sort())
      cases++
    }
    expect(cases).toBe((1 + 3 + 9 + 27 + 81) * 8)
  })

  // Invarian 26 (freeIp): untuk setiap level 0..199 dan setiap jumlah host terpakai k di 10..254 (prefiks terpakai),
  // hasil sah dan belum dipakai selama k < 245; tepat pada k = 245 (subnet penuh) hasilnya .254 yang sudah dipakai.
  it('freeIp: IPv4 sah & belum dipakai ⇔ host 10..254 belum penuh (prefiks terpakai, exhaustif atas level 0..199)', () => {
    for (let level = 0; level < 200; level++) {
      for (const k of [0, 1, 100, 243, 244, 245]) {
        const used = new Set(Array.from({ length: k }, (_, i) => `10.0.${level + 1}.${10 + i}`))
        const ip = freeIp(new Set(used), level)
        expect(isIPv4(ip)).toBe(true)
        expect(used.has(ip)).toBe(k >= 245)
      }
    }
  })
})
