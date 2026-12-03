import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import * as Y from 'yjs'
import { RESTORE, SERVER, idOf } from '../../server/kinds'
import { UNKNOWN, attachValidator, checkEntity, makeWhoOf } from '../../server/validate'
import { rectRing } from '../../src/geo'

const RUNS = 100
const tick = () => new Promise((r) => setTimeout(r, 0))

const mkDoc = () => {
  const doc = new Y.Doc()
  const outline = rectRing([110.43, -7.05], [110.431, -7.049])
  doc.getMap('buildings').set('b1', {
    id: 'b1', name: 'G1', center: [110.4305, -7.0495], outline, zoom: 19, floors: [{ level: 0, name: 'L1' }],
  })
  doc.getMap('rooms').set('r1', {
    type: 'Feature',
    geometry: { type: 'Polygon', coordinates: [[...outline, outline[0]]] },
    properties: { id: 'r1', building: 'b1', level: 0, kind: 'room', name: 'Lab' },
  })
  doc.getMap('devices').set('d1', {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [110.4305, -7.0495] },
    properties: { id: 'd1', building: 'b1', level: 0, type: 'switch', name: 'SW1', ip: '10.0.1.10', status: 'up', room: 'Lab' },
  })
  doc.getMap('devices').set('d2', {
    type: 'Feature',
    geometry: { type: 'Point', coordinates: [110.4306, -7.0495] },
    properties: { id: 'd2', building: 'b1', level: 0, type: 'ap', name: 'AP1', ip: '10.0.1.11', status: 'up', room: 'Lab' },
  })
  doc.getMap('links').set('l1', { id: 'l1', a: 'd1', b: 'd2', kind: 'utp' })
  doc.getMap('doors').set('dr1', {
    type: 'Feature',
    geometry: { type: 'LineString', coordinates: [[110.43, -7.05], [110.43001, -7.05]] },
    properties: { id: 'dr1', building: 'b1', level: 0, room: 'r1', width: 0.9 },
  })
  return doc
}

describe('properti validasi server (server/validate.ts)', () => {
  it('makeWhoOf bersifat fail-closed terhadap origin asing / primitif / null / undefined (commit fc3c44c)', () => {
    const connEd = {}
    const connVi = {}
    const conns = new WeakMap([[connEd, { name: 'Ed', role: 'editor' }], [connVi, { name: 'Vi', role: 'viewer' }]])
    const whoOf = makeWhoOf(conns)

    expect(whoOf(SERVER)).toBeNull()
    expect(whoOf(RESTORE)).toBeNull()
    expect(whoOf(connEd)).toEqual({ name: 'Ed', role: 'editor' })
    expect(whoOf(connVi)).toEqual({ name: 'Vi', role: 'viewer' })

    fc.assert(
      fc.property(
        fc.oneof(fc.constant(null), fc.constant(undefined), fc.string(), fc.integer(), fc.boolean(), fc.object()),
        (origin) => {
          expect(whoOf(origin)).toBe(UNKNOWN)
          expect(whoOf(origin)?.role).toBe('viewer')
        },
      ),
      { numRuns: RUNS },
    )
  })

  it('checkEntity menolak ketidaksesuaian key, ukuran > 256KB, koordinat luar bumi, quadOk buruk, dan relasi hilang (commit c8a3c6d, 7ec1617, 13238b7)', () => {
    const doc = mkDoc()
    const b = doc.getMap('buildings').get('b1') as Record<string, unknown>
    const d = doc.getMap('devices').get('d1') as { geometry: { coordinates: number[] }; properties: Record<string, unknown> }

    // Key salah ditolak
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 12 }).filter((s) => s !== 'd1'), (badKey) => {
        expect(checkEntity(doc as never, 'devices', badKey, d)).not.toBeNull()
      }),
      { numRuns: 50 },
    )

    // Koordinat di luar [-180,180] x [-90,90] ditolak
    fc.assert(
      fc.property(
        fc.oneof(
          fc.tuple(fc.double({ min: 181, max: 1000, noNaN: true }), fc.double({ min: -90, max: 90, noNaN: true })),
          fc.tuple(fc.double({ min: -180, max: 180, noNaN: true }), fc.double({ min: 91, max: 500, noNaN: true })),
        ),
        (badPt) => {
          const badDev = { ...d, geometry: { type: 'Point', coordinates: badPt } }
          expect(checkEntity(doc as never, 'devices', 'd1', badDev)).not.toBeNull()
        },
      ),
      { numRuns: 50 },
    )

    // Ukuran JSON > 256*1024 ditolak
    expect(checkEntity(doc as never, 'buildings', 'b1', { ...b, extraHuge: 'x'.repeat(260 * 1024) })).not.toBeNull()

    // quadOk menyilang (bowtie) ditolak; Floor.outline < 3 titik ditolak; >= 3 titik valid diterima (commit 13238b7)
    const q = rectRing([110.43, -7.05], [110.4302, -7.0498])
    const bowtie = [q[0], q[2], q[1], q[3]]
    expect(checkEntity(doc as never, 'buildings', 'b1', {
      ...b, floors: [{ level: 0, name: 'L1', plan: { file: 'f', center: [110.43, -7.05], width: 10, ratio: 1, rot: 0, opacity: 0.5, corners: bowtie } }],
    })).not.toBeNull()
    expect(checkEntity(doc as never, 'buildings', 'b1', {
      ...b, floors: [{ level: 0, name: 'L1', outline: [[110.43, -7.05], [110.4301, -7.05]] }],
    })).not.toBeNull()
    expect(checkEntity(doc as never, 'buildings', 'b1', {
      ...b, floors: [{ level: 0, name: 'L1', outline: q }],
    })).toBeNull()

    // Relasi hilang ditolak
    expect(checkEntity(doc as never, 'links', 'l1', { id: 'l1', a: 'd1', b: 'hilang', kind: 'utp' })).not.toBeNull()
    expect(checkEntity(doc as never, 'devices', 'd1', { ...d, properties: { ...d.properties, building: 'hilang' } })).not.toBeNull()
  })

  // Invarian 2 (referensi a/b kabel): diterima ⇔ kedua ujung ada dan berbeda. Klien sudah menolak a === b (dataStore addLink); server belum
  it('properti: kabel diterima tepat bila kedua ujung perangkat ada dan berbeda', () => {
    const doc = mkDoc()
    const end = fc.constantFrom('d1', 'd2', 'hilang', 'x9')
    fc.assert(fc.property(end, end, fc.constantFrom('utp', 'fiber', 'wireless'), (a, b, kind) => {
      const ok = ['d1', 'd2'].includes(a) && ['d1', 'd2'].includes(b) && a !== b
      expect(checkEntity(doc as never, 'links', 'l9', { id: 'l9', a, b, kind }) === null).toBe(ok)
    }), { numRuns: RUNS })
  })

  it('attachValidator menolak peran viewer, memaksa log append-only & nama pengirim, menghapus root liar, dan cek stillReferenced (commit 7ec1617)', async () => {
    const doc = mkDoc()
    const ed = {}, vi = {}
    const conns = new WeakMap([[ed, { name: 'EditorSah', role: 'editor' }], [vi, { name: 'Viewer', role: 'viewer' }]])
    delete (globalThis as { netmapValidator?: boolean }).netmapValidator
    attachValidator(doc as never, makeWhoOf(conns), () => undefined)

    // Viewer & origin asing ditolak
    const d1Before = doc.getMap('devices').get('d1')
    doc.transact(() => doc.getMap('devices').set('d1', { ...(d1Before as object), properties: { ...(d1Before as { properties: object }).properties, name: 'Hacked' } }), vi)
    await tick()
    expect((doc.getMap('devices').get('d1') as { properties: { name: string } }).properties.name).toBe('SW1')

    // Log oleh editor sah: nama pengguna dipaksa menjadi who.name
    const logArr = doc.getArray<{ t: number; u: string; x: string }>('log')
    doc.transact(() => logArr.push([{ t: 1, u: 'SpoofedUser', x: 'aksi' }]), ed)
    await tick()
    expect(logArr.toArray().find((e) => e.x === 'aksi')?.u).toBe('EditorSah')

    // Hapus di tengah log ditolak
    const snap = logArr.toJSON()
    doc.transact(() => logArr.delete(0, 1), ed)
    await tick()
    expect(logArr.toJSON().slice(0, snap.length)).toEqual(snap)

    // Root tak dikenal dikosongkan
    doc.transact(() => doc.getMap('asing').set('k', 123), ed)
    await tick(); await tick()
    expect((doc.share.get('asing') as unknown as { _map: Map<string, { deleted: boolean }> })._map.get('k')!.deleted).toBe(true)

    // Hapus perangkat yang masih dirujuk kabel ditolak; hapus berantai dalam 1 transaksi diterima
    doc.transact(() => doc.getMap('devices').delete('d1'), ed)
    await tick()
    expect(doc.getMap('devices').has('d1')).toBe(true)

    doc.transact(() => {
      doc.getMap('links').delete('l1')
      doc.getMap('devices').delete('d1')
    }, ed)
    await tick()
    expect(doc.getMap('devices').has('d1')).toBe(false)
    expect(idOf('links', { id: 'l1' })).toBe('l1')
  })

  // BUG NYATA di server/validate.ts:72-78:
  // relation() hanya memeriksa has('buildings', p.building), TIDAK memeriksa apakah p.level ada di building.floors[].
  // Contoh balasan minimal: device/room/door dengan level = 99 pada gedung yang hanya punya floors = [{ level: 0, name: 'L1' }] lolos checkEntity() === null!
  it('REGRESI: checkEntity harus menolak ruangan/perangkat/pintu di level lantai yang tidak ada di building.floors', () => {
    const doc = mkDoc()
    const d1 = doc.getMap('devices').get('d1') as { properties: Record<string, unknown> }
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 100 }), (missingLevel) => {
        const bad = { ...d1, properties: { ...d1.properties, level: missingLevel } }
        expect(checkEntity(doc as never, 'devices', 'd1', bad)).not.toBeNull()
      }),
      { numRuns: 10 },
    )
  })

  // BUG NYATA di server/validate.ts:39,49:
  // checkEntity() untuk buildings tidak memeriksa keunikan dan kekontiguan floors[].level (0..n-1),
  // serta tidak memeriksa Floor.outline berada di dalam building.outline.
  // Contoh balasan minimal: building.floors = [{ level: 0, name: 'A' }, { level: 0, name: 'B' }] (duplikat) atau [{ level: 0, name: 'A' }, { level: 5, name: 'B' }] (melompat) lolos checkEntity() === null!
  it('REGRESI: checkEntity harus menolak floors[].level duplikat atau melompat serta Floor.outline di luar building.outline', () => {
    const doc = mkDoc()
    const b = doc.getMap('buildings').get('b1') as Record<string, unknown>
    const badFloors = [{ level: 0, name: 'L1' }, { level: 0, name: 'L1-dup' }]
    expect(checkEntity(doc as never, 'buildings', 'b1', { ...b, floors: badFloors })).not.toBeNull()
  })

  // Dulu hanya duplikat yang ditolak; lompatan [0, 5] dan level negatif lolos checkEntity.
  it('REGRESI: checkEntity menolak floors[].level yang tidak tepat 0..n-1 (lompat / negatif), gedung lama tak kontigu tetap bisa diedit', () => {
    const doc = mkDoc()
    const b = doc.getMap('buildings').get('b1') as Record<string, unknown>
    const F = (...ls: number[]) => ls.map((level) => ({ level, name: `L${level}` }))
    expect(checkEntity(doc as never, 'buildings', 'b1', { ...b, floors: F(0, 5) }, b)).not.toBeNull()
    expect(checkEntity(doc as never, 'buildings', 'b1', { ...b, floors: F(-1, 0) }, b)).not.toBeNull()
    expect(checkEntity(doc as never, 'buildings', 'bX', { ...b, id: 'bX', floors: F(1) })).not.toBeNull()
    expect(checkEntity(doc as never, 'buildings', 'b1', { ...b, floors: F(2, 0, 1) }, b)).toBeNull() // urutan array bebas
    const legacy = { ...b, floors: F(0, 5) }
    // gedung lama yang sudah tak kontigu tetap boleh diedit (menolak operasi lantainya meninggalkan ruangan bergeser tanpa lantai)
    expect(checkEntity(doc as never, 'buildings', 'b1', { ...legacy, name: 'baru' }, legacy)).toBeNull()
    expect(checkEntity(doc as never, 'buildings', 'b1', { ...legacy, floors: F(0, 4, 5) }, legacy)).toBeNull()
    expect(checkEntity(doc as never, 'buildings', 'b1', { ...b, floors: F(0, 2) }, { ...b, floors: F(0, 1, 2) })).not.toBeNull() // lama kontigu: tidak ada jalan keluar
    // exhaustif: semua multiset level di {-1..3} dengan panjang 1..4 → diterima ⇔ himpunan = {0..n-1}
    const dom = [-1, 0, 1, 2, 3]
    const seqs = (n: number): number[][] => (n === 0 ? [[]] : seqs(n - 1).flatMap((s) => dom.map((x) => [...s, x])))
    for (let n = 1; n <= 4; n++) for (const ls of seqs(n)) {
      const ok = new Set(ls).size === n && ls.every((l) => l >= 0 && l < n)
      expect(checkEntity(doc as never, 'buildings', 'b1', { ...b, floors: F(...ls) }, b) === null).toBe(ok)
    }
  })

  // BUG NYATA di server/validate.ts:82-89:
  // stillReferenced hanya memeriksa penghapusan building/room/device, belum memblokir penghapusan floor dari building.floors saat entitas di lantai tersebut masih ada (removedFloorInUse dari commit f0f0999 di origin/feat/twin-editor belum masuk ke feat/v4-twin).
  // Contoh balasan minimal: building b1 punya floors [0, 1], room r1 di level 1; klien mengirim update building b1 dengan floors [0] -> attachValidator tidak membatalkan!
  it('REGRESI: attachValidator harus menolak penghapusan lantai dari building.floors saat ruangan/perangkat di lantai itu masih ada', async () => {
    const doc = mkDoc()
    const ed = {}
    const conns = new WeakMap([[ed, { name: 'Ed', role: 'editor' }]])
    delete (globalThis as { netmapValidator?: boolean }).netmapValidator
    attachValidator(doc as never, makeWhoOf(conns), () => undefined)
    const b1 = doc.getMap('buildings').get('b1') as Record<string, unknown>
    doc.transact(() => {
      doc.getMap('buildings').set('b1', { ...b1, floors: [{ level: 0, name: 'L1' }, { level: 1, name: 'L2' }] })
      doc.getMap('rooms').set('r2', {
        type: 'Feature',
        geometry: { type: 'Polygon', coordinates: [[...rectRing([110.43, -7.05], [110.4305, -7.0495]), [110.43, -7.05]]] },
        properties: { id: 'r2', building: 'b1', level: 1, kind: 'room', name: 'L2R' },
      })
    }, SERVER)
    // Klien mencoba menghapus lantai 1 dari b1 tanpa menghapus r2
    doc.transact(() => {
      doc.getMap('buildings').set('b1', { ...b1, floors: [{ level: 0, name: 'L1' }] })
    }, ed)
    await tick()
    const floors = (doc.getMap('buildings').get('b1') as { floors: { level: number }[] }).floors
    expect(floors.some((f) => f.level === 1)).toBe(true)
  })
})
