import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import fc from 'fast-check'
import * as Y from 'yjs'
import { KINDS, idOf, type Kind } from '../../server/kinds'
import { checkEntity } from '../../server/validate'

// Audit 2026-12 (docs/audit-2026-12.md): properti tambahan untuk validator server (server/validate.ts, server/pins.ts).
// Data nyata public/data dipakai sebagai dokumen acuan supaya relasi (gedung, perangkat, ruangan) bisa dicek.
const j = (f: string) => JSON.parse(readFileSync(`public/data/${f}`, 'utf8'))
const data: Record<Kind, Record<string, unknown>[]> = { buildings: j('building.json'), rooms: j('rooms.geojson').features, devices: j('devices.geojson').features, links: j('links.json'), doors: j('doors.geojson').features, pins: [], views: [] }
const doc = new Y.Doc()
for (const k of KINDS) for (const v of data[k]) doc.getMap(k).set(idOf(k, v), v)

type Obj = Record<string, unknown>
const b0 = data.buildings[0] as Obj & { id: string; center: number[]; floors: { level: number }[] }
const dev0 = data.devices[0] as Obj & { properties: Obj; geometry: { coordinates: number[] } }
const devId = dev0.properties.id as string

const lng = fc.double({ min: -180, max: 180, noNaN: true })
const lat = fc.double({ min: -90, max: 90, noNaN: true })
// Titik dengan elemen ketiga opsional bertipe apa saja: validator harus menolak yang bukan angka
const third = fc.oneof(fc.double(), fc.string({ maxLength: 20 }), fc.object({ maxDepth: 1 }), fc.constant(null), fc.boolean())
const anyPt = fc.oneof(fc.tuple(lng, lat), fc.tuple(lng, lat, third))
const deviceWith = (coords: unknown, props: Obj = {}) => ({ ...dev0, geometry: { type: 'Point', coordinates: coords }, properties: { ...dev0.properties, ...props } })
const isNum = (x: unknown) => typeof x === 'number' && Number.isFinite(x)
const pinWith = (pt: unknown) => ({ id: 'p1', building: b0.id, level: 0, pt, title: 'Isu', note: '', status: 'open', author: 'Ed', createdAt: 1 })

describe('properti audit 2026-12: validator server', () => {
  it('checkEntity total: nilai JSON sembarang tidak pernah melempar galat, untuk semua jenis', () => {
    fc.assert(fc.property(fc.constantFrom(...KINDS), fc.string({ maxLength: 20 }), fc.jsonValue(), (kind, key, v) => {
      expect(() => checkEntity(doc as never, kind, key, v)).not.toThrow()
    }), { numRuns: 400 })
  })

  it('checkEntity total: objek berbentuk entitas dengan isi acak tidak melempar galat', () => {
    fc.assert(fc.property(fc.constantFrom(...KINDS), fc.anything({ maxDepth: 3 }), fc.anything({ maxDepth: 3 }), (kind, props, geom) => {
      const p = typeof props === 'object' && props !== null ? props : {}
      const v = { id: 'x', type: 'Feature', properties: { ...p, id: 'x', building: b0.id, level: 0 }, geometry: geom, floors: props, a: props, b: geom }
      expect(() => checkEntity(doc as never, kind, 'x', v)).not.toThrow()
    }), { numRuns: 300 })
  })

  it('titik perangkat dan pin yang diterima: semua komponen koordinat adalah angka hingga', () => {
    fc.assert(fc.property(anyPt, (p) => {
      if (checkEntity(doc as never, 'devices', devId, deviceWith(p)) === null) expect((p as unknown[]).every(isNum)).toBe(true)
      if (checkEntity(doc as never, 'pins', 'p1', pinWith(p)) === null) expect((p as unknown[]).every(isNum)).toBe(true)
    }), { numRuns: 300 })
  })

  it('titik 2D/3D sah tetap diterima (perbaikan tidak terlalu ketat)', () => {
    fc.assert(fc.property(lng, lat, fc.option(fc.double({ min: -1000, max: 1000, noNaN: true }), { nil: undefined }), (x, y, z) => {
      const p = z === undefined ? [x, y] : [x, y, z]
      expect(checkEntity(doc as never, 'devices', devId, deviceWith(p))).toBeNull()
      expect(checkEntity(doc as never, 'pins', 'p1', pinWith(p))).toBeNull()
    }), { numRuns: 200 })
  })

  it('perangkat sah (nama, IP, status, jenis acak dalam batas) selalu diterima', () => {
    fc.assert(fc.property(fc.string({ maxLength: 200 }), fc.string({ maxLength: 100 }), fc.constantFrom('up', 'down'), fc.constantFrom('router', 'switch', 'ap', 'server'), (name, ip, status, type) => {
      expect(checkEntity(doc as never, 'devices', devId, deviceWith(dev0.geometry.coordinates, { name, ip, status, type }))).toBeNull()
    }), { numRuns: 200 })
  })

  it('entitas yang diterima tidak pernah melebihi 256 KiB JSON', () => {
    fc.assert(fc.property(fc.string({ maxLength: 5000 }), fc.dictionary(fc.string({ maxLength: 8 }), fc.string({ maxLength: 8000 }), { maxKeys: 60 }), (notes, extra) => {
      const v = deviceWith(dev0.geometry.coordinates, { ...extra, notes, id: devId })
      if (checkEntity(doc as never, 'devices', devId, v) === null) expect(JSON.stringify(v).length).toBeLessThanOrEqual(256 * 1024)
    }), { numRuns: 100 })
  })

  it('gedung: level lantai yang diterima (gedung lama sudah kontigu) selalu tepat 0..n-1', () => {
    fc.assert(fc.property(fc.array(fc.integer({ min: -3, max: 8 }), { minLength: 1, maxLength: 6 }), (levels) => {
      const v = { ...b0, floors: levels.map((level, i) => ({ level, name: `L${i}` })) }
      if (checkEntity(doc as never, 'buildings', b0.id, v, b0) === null) expect([...levels].sort((x, y) => x - y)).toEqual(levels.map((_, i) => i))
    }), { numRuns: 300 })
  })
})

describe('properti audit 2026-12: log bersama hanya menerima entri kecil dari klien', async () => {
  const { attachValidator, makeWhoOf } = await import('../../server/validate')
  delete (globalThis as { netmapValidator?: boolean }).netmapValidator // attachValidator hanya sekali per proses
  const ldoc = new Y.Doc()
  const conn = {}
  attachValidator(ldoc as never, makeWhoOf(new WeakMap([[conn, { name: 'Ed', role: 'editor', username: 'ed' }]])), () => undefined)
  const logArr = ldoc.getArray<Record<string, unknown>>('log')
  const tick = () => new Promise((r) => setTimeout(r, 0))
  const plain = <T,>(e: T): T => JSON.parse(JSON.stringify(e)) // fc.record membuat objek tanpa prototipe; Yjs hanya menerima objek biasa
  const good = fc.record({ t: fc.integer({ min: 0, max: 2e12 }), u: fc.string({ maxLength: 20 }), x: fc.string({ maxLength: 300 }) }).map(plain)
  const junk = fc.oneof(
    fc.record({ t: fc.integer(), u: fc.constant('Ed'), x: fc.string({ minLength: 501, maxLength: 3000 }) }), // teks terlalu panjang
    fc.record({ t: fc.integer(), u: fc.constant('Ed'), x: fc.constant('a'), blob: fc.string({ minLength: 1100, maxLength: 3000 }) }), // entri besar
    fc.record({ t: fc.constant('kemarin'), u: fc.constant('Ed'), x: fc.constant('a') }), // t bukan angka
    fc.record({ t: fc.integer(), u: fc.constant('Ed'), x: fc.object({ maxDepth: 1 }) }), // x bukan teks
  ).map(plain)

  it('entri sah dari editor tetap tersimpan (penulis dipaksa dari sesi)', async () => {
    await fc.assert(fc.asyncProperty(fc.array(good, { minLength: 1, maxLength: 5 }), async (entries) => {
      const before = logArr.length
      ldoc.transact(() => logArr.push(entries), conn)
      await tick()
      const added = logArr.toArray().slice(before)
      expect(added.map((e) => e.x)).toEqual(entries.map((e) => e.x))
      expect(added.every((e) => e.u === 'Ed')).toBe(true)
    }), { numRuns: 50 })
  })

  it('entri rusak atau besar dari klien tidak pernah tersimpan', async () => {
    await fc.assert(fc.asyncProperty(fc.array(fc.oneof(good, junk), { minLength: 1, maxLength: 5 }), async (entries) => {
      ldoc.transact(() => logArr.push(entries), conn)
      await tick()
      for (const e of logArr.toArray()) {
        if (e.u === 'server') continue
        expect(typeof e.x === 'string' && (e.x as string).length <= 500 && typeof e.t === 'number').toBe(true)
        expect(JSON.stringify(e).length).toBeLessThanOrEqual(1024)
      }
    }), { numRuns: 80 })
  })
})
