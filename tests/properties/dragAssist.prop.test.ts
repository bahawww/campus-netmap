import fc from 'fast-check'
import { describe, expect, it, vi } from 'vitest'
import { mPerDeg, type Pt } from '../../src/geo'
import { arbRotatedRect } from './_arb'

// dragAssist mengimpor collab (WebSocket saat diimpor): arahkan ke port mati
vi.stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { pushEdge } = await import('../../src/dragAssist')

// Ring dalam meter lokal (proyeksi yang sama dengan pushEdge)
const toM = (r: Pt[], o: Pt) => { const m = mPerDeg(o[1]); return r.map((p): Pt => [(p[0] - o[0]) * m.x, (p[1] - o[1]) * m.y]) }
const area = (q: Pt[]) => Math.abs(q.reduce((s, p, i) => { const r = q[(i + 1) % q.length]; return s + p[0] * r[1] - r[0] * p[1] }, 0)) / 2
const len = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1])

describe('pushEdge (properti)', () => {
  it('persegi tetap persegi; luas berubah lebar sisi × offset', () => {
    fc.assert(fc.property(arbRotatedRect(2, 40), fc.integer({ min: 0, max: 3 }), fc.double({ min: -0.9, max: 3, noNaN: true }), (r, i, f) => {
      const q0 = toM(r, r[i])
      const w = len(q0[i], q0[(i + 1) % 4]), depth = len(q0[(i + 1) % 4], q0[(i + 2) % 4])
      const off = f * depth // tidak melewati sisi seberang
      const q = toM(pushEdge(r, i, off), r[i])
      for (let k = 0; k < 4; k++) { // semua sudut 90°
        const a = q[k], b = q[(k + 1) % 4], c = q[(k + 2) % 4]
        const dot = (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1])
        expect(Math.abs(dot) / (len(a, b) * len(b, c))).toBeLessThan(1e-6)
      }
      expect(len(q[i], q[(i + 1) % 4])).toBeCloseTo(w, 6) // lebar sisi yang didorong tetap
      expect(area(q)).toBeCloseTo(area(q0) + w * off, 4)
    }), { numRuns: 300 })
  })
  it('offset 0 = tanpa perubahan; sisi lain tidak bergerak', () => {
    fc.assert(fc.property(arbRotatedRect(), fc.integer({ min: 0, max: 3 }), fc.double({ min: -1, max: 5, noNaN: true }), (r, i, off) => {
      pushEdge(r, i, 0).forEach((p, k) => { expect(p[0]).toBeCloseTo(r[k][0], 12); expect(p[1]).toBeCloseTo(r[k][1], 12) })
      const out = pushEdge(r, i, off)
      for (let k = 0; k < 4; k++) if (k !== i && k !== (i + 1) % 4) expect(out[k]).toBe(r[k])
    }), { numRuns: 200 })
  })
})
