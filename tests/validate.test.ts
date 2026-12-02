import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { KINDS, idOf } from '../server/kinds'
import { checkEntity } from '../server/validate'

// Data peta nyata (public/data) harus lolos validator server; kalau tidak, edit sah akan ditolak.
const j = (f: string) => JSON.parse(readFileSync(`public/data/${f}`, 'utf8'))
const data = { buildings: j('building.json'), rooms: j('rooms.geojson').features, devices: j('devices.geojson').features, links: j('links.json'), doors: j('doors.geojson').features }

describe('validator server', () => {
  const doc = new Y.Doc()
  for (const k of KINDS) for (const v of data[k]) doc.getMap(k).set(idOf(k, v), v)

  it('semua entitas di public/data valid', () => {
    const bad = KINDS.flatMap((k) => data[k].map((v: unknown) => [k, idOf(k, v), checkEntity(doc as never, k, idOf(k, v), v)]).filter((x: unknown[]) => x[2]))
    expect(bad).toEqual([])
  })

  it('menolak data rusak', () => {
    const dev = data.devices[0]
    expect(checkEntity(doc as never, 'devices', 'x', dev)).toMatch(/kunci/)
    expect(checkEntity(doc as never, 'devices', dev.properties.id, { ...dev, properties: { ...dev.properties, type: 'toaster' } })).toBeTruthy()
    expect(checkEntity(doc as never, 'devices', dev.properties.id, { ...dev, geometry: { type: 'Point', coordinates: [999, 0] } })).toBeTruthy()
    expect(checkEntity(doc as never, 'devices', dev.properties.id, { ...dev, properties: { ...dev.properties, building: 'tidak-ada' } })).toMatch(/gedung/)
    const l = data.links[0]
    expect(checkEntity(doc as never, 'links', l.id, { ...l, b: 'hilang' })).toMatch(/ujung/)
    expect(checkEntity(doc as never, 'rooms', data.rooms[0].properties.id, { ...data.rooms[0], properties: { ...data.rooms[0].properties, name: 'x'.repeat(5000) } })).toBeTruthy()
  })
})

describe('validator: denah latar', () => {
  const doc = new Y.Doc()
  const b = data.buildings[0]
  const plan = { file: 'abc', center: [b.center[0], b.center[1]], width: 30, ratio: 0.7, rot: 0, opacity: 0.6 }
  const [x, y] = [b.center[0], b.center[1]], d = 0.0002
  const quad = [[x, y], [x + d, y], [x + d, y - d], [x, y - d]]
  const run = (p: Record<string, unknown>) => checkEntity(doc as never, 'buildings', b.id, { ...b, floors: [{ ...b.floors[0], plan: { ...plan, ...p } }, ...b.floors.slice(1)] })
  it('menerima denah wajar', () => {
    expect(run({})).toBeNull()
    expect(run({ hidden: true, locked: false, corners: quad })).toBeNull()
  })
  it('menolak opacity, hidden, ukuran di luar batas', () => {
    expect(run({ opacity: 5 })).toBeTruthy()
    expect(run({ opacity: -0.1 })).toBeTruthy()
    expect(run({ hidden: 'ya' })).toBeTruthy()
    expect(run({ width: 0 })).toBeTruthy()
    expect(run({ width: 1e9 })).toBeTruthy()
    expect(run({ ratio: 0 })).toBeTruthy()
    expect(run({ rot: 99999 })).toBeTruthy()
  })
  it('menolak sudut: luas nol atau saling silang', () => {
    expect(run({ corners: [[x, y], [x, y], [x, y], [x, y]] })).toBeTruthy()
    expect(run({ corners: [[x, y], [x + d, y], [x + 2 * d, y], [x + 3 * d, y]] })).toBeTruthy() // segaris
    expect(run({ corners: [quad[0], quad[2], quad[1], quad[3]] })).toBeTruthy() // dasi (self-intersect)
  })
})

describe('validator: pengirim transaksi (gagal tertutup)', async () => {
  const { attachValidator, makeWhoOf } = await import('../server/validate')
  const { SERVER } = await import('../server/kinds')
  const doc = new Y.Doc()
  for (const k of KINDS) for (const v of data[k]) doc.getMap(k).set(idOf(k, v), v)
  const editorConn = {}, viewerConn = {}
  const conns = new WeakMap<object, { name: string; role: string }>([[editorConn, { name: 'Ed', role: 'editor' }], [viewerConn, { name: 'Vi', role: 'viewer' }]])
  attachValidator(doc as never, makeWhoOf(conns), () => undefined)
  const devs = doc.getMap<{ properties: Record<string, unknown> }>('devices')
  const id = data.devices[0].properties.id
  const rename = (origin: unknown, name: string) => doc.transact(() => devs.set(id, { ...devs.get(id)!, properties: { ...devs.get(id)!.properties, name } }), origin)
  const tick = () => new Promise((r) => setTimeout(r, 0))

  it('editor: perubahan valid tetap', async () => { rename(editorConn, 'oleh editor'); await tick(); expect(devs.get(id)!.properties.name).toBe('oleh editor') })
  it('viewer: dikembalikan', async () => { rename(viewerConn, 'oleh viewer'); await tick(); expect(devs.get(id)!.properties.name).toBe('oleh editor') })
  it('origin tak dikenal (bukan koneksi, bukan server): dikembalikan', async () => {
    rename({}, 'asing'); await tick(); expect(devs.get(id)!.properties.name).toBe('oleh editor')
    rename(undefined, 'tanpa origin'); await tick(); expect(devs.get(id)!.properties.name).toBe('oleh editor')
    expect(doc.getArray<{ u: string; x: string }>('log').toArray().some((l) => l.x.includes('koneksi tak dikenal'))).toBe(true)
  })
  it('server: dipercaya', async () => { rename(SERVER, 'oleh server'); await tick(); expect(devs.get(id)!.properties.name).toBe('oleh server') })
})

describe('validator: hapus, log, tipe root', async () => {
  const { attachValidator, makeWhoOf } = await import('../server/validate')
  const doc = new Y.Doc()
  for (const k of KINDS) for (const v of data[k]) doc.getMap(k).set(idOf(k, v), v)
  const conn = {}
  delete (globalThis as { netmapValidator?: boolean }).netmapValidator // attachValidator hanya sekali per proses
  attachValidator(doc as never, makeWhoOf(new WeakMap([[conn, { name: 'Ed', role: 'editor' }]])), () => undefined)
  const tick = () => new Promise((r) => setTimeout(r, 0))
  const logArr = doc.getArray<{ t: number; u: string; x: string }>('log')
  const bid = data.buildings[0].id as string
  const inB = (k: 'rooms' | 'devices' | 'doors') => data[k].filter((f: { properties: { building: string } }) => f.properties.building === bid)

  it('hapus perangkat yang masih punya kabel: dikembalikan', async () => {
    const l = data.links[0]
    doc.transact(() => doc.getMap('devices').delete(l.a), conn)
    await tick()
    expect(doc.getMap('devices').has(l.a)).toBe(true)
  })
  it('hapus ruangan yang masih punya pintu: dikembalikan', async () => {
    const d = data.doors[0]
    doc.transact(() => doc.getMap('rooms').delete(d.properties.room), conn)
    await tick()
    expect(doc.getMap('rooms').has(d.properties.room)).toBe(true)
  })
  it('hapus gedung tanpa anak-anaknya: dikembalikan', async () => {
    doc.transact(() => doc.getMap('buildings').delete(bid), conn)
    await tick()
    expect(doc.getMap('buildings').has(bid)).toBe(true)
  })
  it('hapus berantai dalam satu transaksi: tetap', async () => {
    const devIds = new Set(inB('devices').map((f: { properties: { id: string } }) => f.properties.id))
    doc.transact(() => {
      inB('doors').forEach((f: { properties: { id: string } }) => doc.getMap('doors').delete(f.properties.id))
      inB('rooms').forEach((f: { properties: { id: string } }) => doc.getMap('rooms').delete(f.properties.id))
      inB('devices').forEach((f: { properties: { id: string } }) => doc.getMap('devices').delete(f.properties.id))
      data.links.filter((l: { a: string; b: string }) => devIds.has(l.a) || devIds.has(l.b)).forEach((l: { id: string }) => doc.getMap('links').delete(l.id))
      doc.getMap('buildings').delete(bid)
    }, conn)
    await tick()
    expect(doc.getMap('buildings').has(bid)).toBe(false)
  })

  it('log: tambah di ujung sah, hapus / sisip di tengah dikembalikan', async () => {
    doc.transact(() => logArr.push([{ t: 1, u: 'Ed', x: 'a' }, { t: 2, u: 'Ed', x: 'b' }]), conn)
    await tick()
    const before = logArr.toJSON()
    doc.transact(() => logArr.delete(0, 1), conn)
    await tick()
    expect(logArr.toJSON().slice(0, before.length)).toEqual(before)
    doc.transact(() => logArr.insert(0, [{ t: 3, u: 'Ed', x: 'sisip' }]), conn)
    await tick()
    expect(logArr.toJSON().some((e) => e.x === 'sisip')).toBe(false)
    expect(logArr.toJSON().some((e) => e.u === 'server' && e.x.includes('hanya boleh ditambah'))).toBe(true)
  })
  it('log: dipangkas server bila > 500', async () => {
    doc.transact(() => logArr.push(Array.from({ length: 520 }, (_, i) => ({ t: i, u: 'Ed', x: `n${i}` }))), conn)
    await tick()
    expect(logArr.length).toBeLessThanOrEqual(401)
  })

  it('root Yjs tak dikenal dikosongkan', async () => {
    doc.transact(() => doc.getMap('liar').set('k', 1), conn)
    await tick(); await tick()
    expect((doc.share.get('liar') as unknown as { _map: Map<string, { deleted: boolean }> })._map.get('k')!.deleted).toBe(true)
  })
})
