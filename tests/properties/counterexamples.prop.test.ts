// Contoh balasan terdokumentasi untuk docs/invariants.md (status CONTOH BALASAN).
// Tiap `it.fails` menegaskan invarian seperti tertulis; tes ini lolos karena invarian GAGAL pada input di dalamnya.
// Bila suatu saat kode diperbaiki, `it.fails` menjadi merah: ganti ke `it` dan perbarui status di dokumen.
import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { attachValidator, makeWhoOf } from '../../server/validate'
import { mPerDeg, polysOverlap, rectRing, type Pt } from '../../src/geo'
import { cableGrid, routeOnGrid } from '../../src/cableRoute'

const tick = () => new Promise((r) => setTimeout(r, 0))
const O: Pt = [110.43, -7.05]
const m = mPerDeg(O[1])
const P = (x: number, y: number): Pt => [O[0] + x / m.x, O[1] + y / m.y]

describe('contoh balasan invarian', () => {
  // Invarian 2. Validator memeriksa tiap entitas terhadap isi dokumen SETELAH transaksi, lalu mengembalikan yang gagal satu per satu.
  // Ruangan yang menunjuk gedung baru lolos (gedung ada saat diperiksa); gedungnya sendiri ditolak (nama > 200 karakter) lalu dihapus.
  const mk = () => {
    const doc = new Y.Doc()
    const ed = {}
    delete (globalThis as { netmapValidator?: boolean }).netmapValidator
    attachValidator(doc as never, makeWhoOf(new WeakMap([[ed, { name: 'Ed', role: 'editor' }]])), () => undefined)
    return { doc, ed }
  }
  const outline = rectRing([110.43, -7.05], [110.431, -7.049])
  const building = (id: string, name: string) => ({ id, name, center: [110.4305, -7.0495], outline, zoom: 19, floors: [{ level: 0, name: 'L1' }] })
  const room = (id: string, b: string) => ({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [[...outline, outline[0]]] }, properties: { id, building: b, level: 0, kind: 'room', name: 'R' } })
  const device = (id: string, type: string) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [110.4305, -7.0495] }, properties: { id, building: 'b1', level: 0, type, name: id, ip: '', status: 'up', room: 'R' } })

  it('REGRESI: inv 2: gedung ditolak + ruangan sah yang menunjuknya dalam satu transaksi meninggalkan ruangan yatim', async () => {
    const { doc, ed } = mk()
    doc.transact(() => {
      doc.getMap('buildings').set('b2', building('b2', 'x'.repeat(201)))
      doc.getMap('rooms').set('r2', room('r2', 'b2'))
    }, ed)
    await tick()
    expect(doc.getMap('buildings').has('b2')).toBe(false) // gedung memang ditolak
    doc.getMap('rooms').forEach((r) => expect(doc.getMap('buildings').has((r as { properties: { building: string } }).properties.building)).toBe(true))
  })

  it('REGRESI: inv 2: perangkat ditolak + kabel sah ke perangkat itu dalam satu transaksi meninggalkan kabel menggantung', async () => {
    const { doc, ed } = mk()
    doc.transact(() => {
      doc.getMap('buildings').set('b1', building('b1', 'G'))
      doc.getMap('devices').set('d1', device('d1', 'switch'))
    }, ed)
    await tick()
    doc.transact(() => {
      doc.getMap('devices').set('d9', device('d9', 'toaster'))
      doc.getMap('links').set('l9', { id: 'l9', a: 'd1', b: 'd9', kind: 'utp' })
    }, ed)
    await tick()
    expect(doc.getMap('devices').has('d9')).toBe(false)
    doc.getMap('links').forEach((l) => { const x = l as { a: string; b: string }; expect(doc.getMap('devices').has(x.a) && doc.getMap('devices').has(x.b)).toBe(true) })
  })

  // Invarian 7(c). Ruangan 10 m × 2 cm: luas 0,2 m² > 0, tetapi semua titik uji polysOverlap berada dalam toleransi tepi 2e-7° (~2,2 cm),
  // dan titik "5 cm ke dalam" jatuh di luar ruangan sendiri lalu dibuang.
  it.fails('inv 7c: polysOverlap(A, A) untuk ruangan tipis 10 m × 2 cm', () => {
    const A = rectRing(P(0, 0), P(10, 0.02))
    expect(polysOverlap(A, A)).toBe(true)
  })

  // Invarian 10. Perangkat di dalam void (addDevices hanya memeriksa floorShape; void bukan lubang gedung) di-snap ke sel terdekat
  // yang bisa dilewati, tetapi segmen pertama a → via[0] tidak diluruskan (aInCell = false), jadi miring dan memotong void.
  it('REGRESI: inv 10: rute kabel dari perangkat di dalam void tetap ortogonal', () => {
    const floor = { outline: rectRing(P(0, 0), P(10, 10)), rooms: [{ ring: rectRing(P(0, 0), P(10, 10)), kind: 'corridor' as const }, { ring: rectRing(P(4, 4), P(6, 6)), kind: 'void' as const }] }
    const g = cableGrid(floor, 0.5)!
    const a = P(4.3, 5.7), b = P(8.25, 1.25)
    const via = routeOnGrid(g, a, b)
    expect(via).not.toBeNull()
    const path = [a, ...via!, b].map((p) => g.toM(p))
    for (let i = 1; i < path.length; i++) {
      const dx = Math.abs(path[i][0] - path[i - 1][0]), dy = Math.abs(path[i][1] - path[i - 1][1])
      expect(Math.min(dx, dy)).toBeLessThan(1e-6)
    }
  })
})
