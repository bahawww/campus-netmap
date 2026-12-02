// Contoh balasan terdokumentasi untuk docs/invariants.md (status CONTOH BALASAN).
// Tiap `it.fails` menegaskan invarian seperti tertulis; tes ini lolos karena invarian GAGAL pada input di dalamnya.
// Bila suatu saat kode diperbaiki, `it.fails` menjadi merah: ganti ke `it` dan perbarui status di dokumen.
import { describe, expect, it, vi } from 'vitest'
import fc from 'fast-check'
import * as Y from 'yjs'
import { attachValidator, makeWhoOf } from '../../server/validate'
import { fitsBuilding, floorShape, mPerDeg, open, polysOverlap, rectRing, ringInRing, simpleRing, type Pt } from '../../src/geo'
import { cableGrid, routeOnGrid } from '../../src/cableRoute'
import { stairIndex } from '../../src/stairs'

vi.stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { useDataStore } = await import('../../src/dataStore')
const { maps, provider, undoManager, ydoc } = await import('../../src/collab')

provider.synced = true
provider.disconnect()

const tick = () => new Promise((r) => setTimeout(r, 0))
const O: Pt = [110.43, -7.05]
const m = mPerDeg(O[1])
const P = (x: number, y: number): Pt => [O[0] + x / m.x, O[1] + y / m.y]
const close = (pts: Pt[]) => [...pts, pts[0]]
const put = (items: { id: string; v: unknown }[], mp: Map<string, unknown>) => { mp.clear(); items.forEach((i) => mp.set(i.id, i.v)) }

async function seedStore(b: unknown, rooms: unknown[] = []) {
  ydoc.transact(() => {
    put([{ id: (b as { id: string }).id, v: b }], maps.buildings as never)
    put(rooms.map((v) => ({ id: (v as { properties: { id: string } }).properties.id, v })), maps.rooms as never)
    put([], maps.devices as never)
    ;(maps.links as never as Map<string, unknown>).clear()
    ;(maps.doors as never as Map<string, unknown>).clear()
  }, 'seed')
  await useDataStore.getState().load()
}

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

  // Invarian 7(c). Toleransi tepi 2e-7° (~2,2 cm) yang disengaja di strictIn: persegi panjang dengan sisi terpendek <= 4e-7° (~4,42 cm)
  // berpusat <= 2e-7° dari tepi dan inwardPts (5e-7°) di luar ruangan sendiri sehingga polysOverlap(A, A) === false; di atas 4e-7° bernilai true.
  it('inv 7c: polysOverlap(A, A) menghormati batas toleransi tepi 2e-7° (<= 4e-7° false, > 4e-7° true)', () => {
    expect(polysOverlap(rectRing(P(0, 0), P(10, 0.02)), rectRing(P(0, 0), P(10, 0.02)))).toBe(false)
    expect(polysOverlap(rectRing(P(0, 0), P(10, 0.044)), rectRing(P(0, 0), P(10, 0.044)))).toBe(false)
    expect(polysOverlap(rectRing(P(0, 0), P(10, 0.045)), rectRing(P(0, 0), P(10, 0.045)))).toBe(true)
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

  // Invarian 19. ringInRing dulu hanya mengecek satu titik tengah sisi dan cross ketat (< 0), jadi sisi yang menyentuh
  // dua sudut takik gedung cekung tanpa cross ketat lolos; simpleRing dulu juga menerima poligon terjepit / lipat balik 180°.
  it('REGRESI: inv 19: ringInRing menolak sisi yang memotong takik gedung cekung lewat titik sudut takik', () => {
    const outer: Pt[] = [P(0, 0), P(20, 0), P(20, 2), P(10, 2), P(5, 4), P(10, 6), P(20, 6), P(20, 14), P(0, 14)]
    const inner = rectRing(P(0, 0), P(10, 14))
    expect(ringInRing(inner, outer)).toBe(false)
  })

  it('REGRESI: inv 19: simpleRing menolak poligon terjepit, simpul ganda, dan lipat balik 180°, tetapi menerima titik tengah kolinear', () => {
    expect(simpleRing([P(0, 0), P(10, 0), P(10, 10), P(5, 0), P(0, 10)])).toBe(false) // sudut menyentuh sisi lain
    expect(simpleRing([P(0, 0), P(10, 0), P(5, 5), P(10, 10), P(0, 10), P(5, 5)])).toBe(false) // angka-8 di simpul berulang
    expect(simpleRing([P(0, 0), P(10, 0), P(5, 0), P(5, 5), P(0, 5)])).toBe(false) // lipat balik 180°
    expect(simpleRing([P(0, 0), P(5, 0), P(10, 0), P(10, 5), P(0, 5)])).toBe(true) // titik tengah kolinear searah tetap sah
  })

  // Invarian 3 & 20. setPts pada satu salinan tangga menyebarkan jejak baru ke semua lantai lewat syncStairs,
  // sehingga canPlace wajib memeriksa floorShape di seluruh lantai yang dilalui tangga itu.
  it('REGRESI: inv 3 & 20: setPts salinan tangga menolak pindah bila salinan lantai lain keluar dari Floor.outline', async () => {
    await seedStore({
      id: 'b1', name: 'G', center: P(10, 10), outline: rectRing(P(0, 0), P(20, 20)), zoom: 19,
      floors: [{ level: 0, name: 'L1' }, { level: 1, name: 'L2', outline: rectRing(P(0, 0), P(10, 10)) }],
    })
    const st0 = useDataStore.getState().addStair('b1', 0, 1, { pts: rectRing(P(2, 2), P(4, 4)) })!
    expect(st0).toBeTruthy()
    useDataStore.getState().setPts([[st0, rectRing(P(12, 12), P(15, 15))]])
    const d = useDataStore.getState().data!
    const b = d.buildings[0]
    for (const r of d.rooms.features) {
      expect(fitsBuilding(open(r.geometry.coordinates[0]), floorShape(b, r.properties.level))).toBe(true)
    }
  })

  // Invarian 3 & 20. mergeRooms memakai unionPolys yang membuang lubang dalam, sehingga penggabungan ruangan yang mengelilingi
  // halaman dalam gedung harus memeriksa fitsBuilding terhadap floorShape lantainya.
  it('REGRESI: inv 3 & 20: mergeRooms mengelilingi lubang gedung menolak hasil yang menutupi lubang', async () => {
    const cRoom: Pt[] = [P(1, 1), P(9, 1), P(9, 4), P(4, 4), P(4, 6), P(9, 6), P(9, 9), P(1, 9)]
    const bar = rectRing(P(6, 4), P(9, 6))
    await seedStore(
      { id: 'b1', name: 'G', center: P(10, 10), outline: rectRing(P(0, 0), P(20, 20)), holes: [rectRing(P(4, 4), P(6, 6))], zoom: 19, floors: [{ level: 0, name: 'L1' }] },
      [
        { type: 'Feature', geometry: { type: 'Polygon', coordinates: [close(cRoom)] }, properties: { id: 'r1', building: 'b1', level: 0, kind: 'room', name: 'R1' } },
        { type: 'Feature', geometry: { type: 'Polygon', coordinates: [close(bar)] }, properties: { id: 'r2', building: 'b1', level: 0, kind: 'room', name: 'R2' } },
      ],
    )
    expect(useDataStore.getState().mergeRooms(['r1', 'r2'])).toBeNull()
    const d = useDataStore.getState().data!
    for (const r of d.rooms.features) {
      expect(fitsBuilding(open(r.geometry.coordinates[0]), floorShape(d.buildings[0], r.properties.level))).toBe(true)
    }
  })

  // Invarian 4. swapFloors dan addFloor(at, shapeFrom) menolak perubahan bila lantai tengah ber-Floor.outline sempit
  // tidak memuat jejak tangga yang melintasinya, sehingga data dan undo tidak berubah dan rentang tangga tetap kontigu.
  it('REGRESI: inv 4: swapFloors menolak memindahkan Floor.outline sempit ke tengah rentang tangga', async () => {
    await seedStore({
      id: 'b1', name: 'G', center: P(10, 10), outline: rectRing(P(0, 0), P(20, 20)), zoom: 19,
      floors: [{ level: 0, name: 'L1' }, { level: 1, name: 'L2' }, { level: 2, name: 'L3', outline: rectRing(P(0, 0), P(10, 10)) }],
    })
    undoManager.clear()
    useDataStore.getState().addStair('b1', 0, 1, { pts: rectRing(P(12, 12), P(15, 15)) })
    const before = JSON.stringify(useDataStore.getState().data)
    const undoBefore = undoManager.undoStack.length
    expect(useDataStore.getState().swapFloors('b1', 1, 2)).toBe(false)
    expect(JSON.stringify(useDataStore.getState().data)).toBe(before)
    expect(undoManager.undoStack.length).toBe(undoBefore)
    const segs = [...stairIndex(useDataStore.getState().data!.rooms.features).values()][0]
    const levels = segs.map((f) => f.properties.level)
    expect(levels).toEqual([0, 1])
  })

  it('REGRESI: inv 4: addFloor(at, shapeFrom) menolak menyisipkan Floor.outline sempit di tengah rentang tangga', async () => {
    await seedStore({
      id: 'b1', name: 'G', center: P(10, 10), outline: rectRing(P(0, 0), P(20, 20)), zoom: 19,
      floors: [{ level: 0, name: 'L1' }, { level: 1, name: 'L2' }, { level: 2, name: 'L3', outline: rectRing(P(0, 0), P(10, 10)) }],
    })
    undoManager.clear()
    useDataStore.getState().addStair('b1', 0, 1, { pts: rectRing(P(12, 12), P(15, 15)) })
    const before = JSON.stringify(useDataStore.getState().data)
    const undoBefore = undoManager.undoStack.length
    expect(useDataStore.getState().addFloor('b1', 'Sisipan', undefined, 1, 2)).toBeNull()
    expect(JSON.stringify(useDataStore.getState().data)).toBe(before)
    expect(undoManager.undoStack.length).toBe(undoBefore)
    const segs = [...stairIndex(useDataStore.getState().data!.rooms.features).values()][0]
    const levels = segs.map((f) => f.properties.level)
    expect(levels).toEqual([0, 1])
  })

  it('inv 4: setelah urutan acak operasi lantai, level setiap grup tangga selalu kontigu dan tanpa duplikat', async () => {
    type Op =
      | { k: 'swap'; a: number; b: number }
      | { k: 'add'; copy: boolean; atTop: boolean; at: number; shape: boolean; shapeFrom: number }
      | { k: 'remove'; l: number }
      | { k: 'merge'; a: number; b: number }

    const opArb: fc.Arbitrary<Op> = fc.oneof(
      fc.record({ k: fc.constant('swap' as const), a: fc.nat(5), b: fc.nat(5) }),
      fc.record({ k: fc.constant('add' as const), copy: fc.boolean(), atTop: fc.boolean(), at: fc.nat(5), shape: fc.boolean(), shapeFrom: fc.nat(5) }),
      fc.record({ k: fc.constant('remove' as const), l: fc.nat(5) }),
      fc.record({ k: fc.constant('merge' as const), a: fc.nat(5), b: fc.nat(5) }),
    )

    await fc.assert(
      fc.asyncProperty(fc.array(opArb, { minLength: 1, maxLength: 20 }), async (ops) => {
        await seedStore({
          id: 'b1', name: 'G', center: P(10, 10), outline: rectRing(P(0, 0), P(20, 20)), zoom: 19,
          floors: [
            { level: 0, name: 'L1' },
            { level: 1, name: 'L2' },
            { level: 2, name: 'L3', outline: rectRing(P(0, 0), P(10, 10)) },
            { level: 3, name: 'L4' },
          ],
        })
        const st = useDataStore.getState()
        st.addStair('b1', 0, 1, { pts: rectRing(P(12, 12), P(15, 15)) }) // hanya muat di lantai penuh
        st.addStair('b1', 1, 3, { pts: rectRing(P(2, 2), P(5, 5)) }) // muat di semua lantai termasuk L3 sempit

        for (const op of ops) {
          const cur = useDataStore.getState()
          const fl = cur.data!.buildings[0].floors
          const n = fl.length
          if (op.k === 'swap') {
            cur.swapFloors('b1', op.a % n, op.b % n)
          } else if (op.k === 'add' && n < 8) {
            const copyLevel = op.copy ? op.at % n : undefined
            const at = op.atTop ? undefined : op.at % (n + 1)
            const shapeFrom = op.shape ? op.shapeFrom % n : undefined
            cur.addFloor('b1', `L${n + 1}`, copyLevel, at, shapeFrom)
          } else if (op.k === 'remove') {
            cur.removeFloor('b1', op.l % n)
          } else if (op.k === 'merge') {
            cur.mergeFloors('b1', [op.a % n, op.b % n])
          }

          const rooms = useDataStore.getState().data!.rooms.features
          for (const segs of stairIndex(rooms).values()) {
            const levels = segs.map((f) => f.properties.level)
            expect(new Set(levels).size).toBe(levels.length)
            for (let i = 1; i < levels.length; i++) {
              expect(levels[i] - levels[i - 1]).toBe(1)
            }
          }
        }
      }),
      { numRuns: 50 },
    )
  })
})
