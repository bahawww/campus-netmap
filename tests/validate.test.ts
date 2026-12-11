import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { KINDS, idOf } from '../server/kinds'
import { checkEntity } from '../server/validate'

// Data peta nyata (public/data) harus lolos validator server; kalau tidak, edit sah akan ditolak.
const j = (f: string) => JSON.parse(readFileSync(`public/data/${f}`, 'utf8'))
const data = { buildings: j('building.json'), rooms: j('rooms.geojson').features, devices: j('devices.geojson').features, links: j('links.json'), doors: j('doors.geojson').features, pins: [] as unknown[], views: [] as unknown[] }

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

  it('angka di luar rentang ditolak: zoom gedung, kapasitas ruangan (audit R7)', () => {
    const b = data.buildings[0], r = data.rooms[0]
    for (const zoom of [1e300, 0, 23, -1]) expect(checkEntity(doc as never, 'buildings', b.id, { ...b, zoom })).toBeTruthy()
    expect(checkEntity(doc as never, 'buildings', b.id, { ...b, zoom: 18.5 })).toBeNull()
    for (const capacity of [-5, 1e9]) expect(checkEntity(doc as never, 'rooms', r.properties.id, { ...r, properties: { ...r.properties, capacity } })).toBeTruthy()
    expect(checkEntity(doc as never, 'rooms', r.properties.id, { ...r, properties: { ...r.properties, capacity: 40 } })).toBeNull()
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
describe('validator: hapus lantai', async () => {
  const { attachValidator, makeWhoOf } = await import('../server/validate')
  const { SERVER } = await import('../server/kinds')
  const tick = () => new Promise((r) => setTimeout(r, 0))
  const mkDoc = () => {
    const doc = new Y.Doc()
    const conn = {}
    delete (globalThis as { netmapValidator?: boolean }).netmapValidator
    const logs: string[] = []
    attachValidator(doc as never, makeWhoOf(new WeakMap([[conn, { name: 'Ed', role: 'editor' }]])), (s) => logs.push(s))
    const b = { ...data.buildings[0], id: 'b-test', floors: [{ level: 0, name: 'Lt 1' }, { level: 1, name: 'Lt 2' }, { level: 2, name: 'Lt 3' }] }
    const room0 = { ...data.rooms[0], properties: { ...data.rooms[0].properties, id: 'r-0', building: 'b-test', level: 0 } }
    const room1 = { ...data.rooms[0], properties: { ...data.rooms[0].properties, id: 'r-1', building: 'b-test', level: 2 } }
    const dev1 = { ...data.devices[0], properties: { ...data.devices[0].properties, id: 'd-1', building: 'b-test', level: 2 } }
    const door1 = { ...data.doors[0], properties: { ...data.doors[0].properties, id: 'dr-1', building: 'b-test', level: 2, room: 'r-0' } }
    doc.transact(() => {
      doc.getMap('buildings').set('b-test', b)
      doc.getMap('rooms').set('r-0', room0)
    }, SERVER)
    // hanya lantai teratas yang dibuang di tes ini: level tetap 0..n-1 (validator menolak lompatan)
    const dropFloor = (lvl: number) => {
      const cur = doc.getMap<{ floors: { level: number; name: string }[] }>('buildings').get('b-test')!
      doc.getMap('buildings').set('b-test', { ...cur, floors: cur.floors.filter((f) => f.level !== lvl) })
    }
    const levels = () => doc.getMap<{ floors: { level: number }[] }>('buildings').get('b-test')!.floors.map((f) => f.level)
    return { doc, conn, logs, room1, dev1, door1, dropFloor, levels }
  }

  it('hapus lantai yang masih punya ruangan: dikembalikan', async () => {
    const { doc, conn, logs, room1, dropFloor, levels } = mkDoc()
    doc.transact(() => doc.getMap('rooms').set('r-1', room1), SERVER)
    doc.transact(() => dropFloor(2), conn)
    await tick()
    expect(levels()).toContain(2)
    expect(logs.some((s) => s.includes('lantai masih dirujuk'))).toBe(true)
  })

  it('hapus lantai yang masih punya perangkat: dikembalikan', async () => {
    const { doc, conn, dev1, dropFloor, levels } = mkDoc()
    doc.transact(() => doc.getMap('devices').set('d-1', dev1), SERVER)
    doc.transact(() => dropFloor(2), conn)
    await tick()
    expect(levels()).toContain(2)
  })

  it('hapus lantai yang masih punya pintu: dikembalikan', async () => {
    const { doc, conn, door1, dropFloor, levels } = mkDoc()
    doc.transact(() => doc.getMap('doors').set('dr-1', door1), SERVER)
    doc.transact(() => dropFloor(2), conn)
    await tick()
    expect(levels()).toContain(2)
  })

  it('hapus lantai berantai bersama ruangan/perangkat/pintu dalam satu transaksi: tetap', async () => {
    const { doc, conn, room1, dev1, door1, dropFloor, levels } = mkDoc()
    doc.transact(() => {
      doc.getMap('rooms').set('r-1', room1)
      doc.getMap('devices').set('d-1', dev1)
      doc.getMap('doors').set('dr-1', door1)
    }, SERVER)
    doc.transact(() => {
      doc.getMap('doors').delete('dr-1')
      doc.getMap('rooms').delete('r-1')
      doc.getMap('devices').delete('d-1')
      dropFloor(2)
    }, conn)
    await tick()
    expect(levels()).not.toContain(2)
  })

  it('hapus lantai kosong: tetap', async () => {
    const { doc, conn, dropFloor, levels } = mkDoc()
    doc.transact(() => dropFloor(2), conn)
    await tick()
    expect(levels()).not.toContain(2)
  })
})

describe('validator: level lantai', () => {
  const b = data.buildings[0]
  const doc = new Y.Doc()
  for (const k of KINDS) for (const v of data[k]) doc.getMap(k).set(idOf(k, v), v)
  it('level ganda di floors ditolak', () => {
    expect(checkEntity(doc as never, 'buildings', b.id, { ...b, floors: [...b.floors, { ...b.floors[0] }] })).toMatch(/level lantai ganda/)
  })
  it('ruangan, perangkat, dan pintu di level yang tidak ada di floors gedung ditolak', () => {
    const r = data.rooms[0], d = data.devices[0], dr = data.doors[0]
    const at = (v: { properties: object }, level: number) => ({ ...v, properties: { ...v.properties, level } })
    expect(checkEntity(doc as never, 'rooms', r.properties.id, at(r, 99))).toMatch(/lantai tidak ada/)
    expect(checkEntity(doc as never, 'devices', d.properties.id, at(d, 99))).toMatch(/lantai tidak ada/)
    expect(checkEntity(doc as never, 'doors', dr.properties.id, at(dr, 99))).toMatch(/lantai tidak ada/)
  })

  it('data lama berlevel yatim tetap boleh diedit di tempat (escape hatch); pindah ke level yatim ditolak', () => {
    const d = data.devices[0]
    const at = (level: number, name = d.properties.name) => ({ ...d, properties: { ...d.properties, level, name } })
    expect(checkEntity(doc as never, 'devices', d.properties.id, at(99, 'baru'), at(99))).toBeNull()
    expect(checkEntity(doc as never, 'devices', d.properties.id, at(99), at(d.properties.level))).toMatch(/lantai tidak ada/)
  })
})

describe('validator: field PoE (attachValidator)', async () => {
  const { attachValidator, makeWhoOf } = await import('../server/validate')
  const doc = new Y.Doc()
  for (const k of KINDS) for (const v of data[k]) doc.getMap(k).set(idOf(k, v), v)
  const conn = {}
  delete (globalThis as { netmapValidator?: boolean }).netmapValidator
  attachValidator(doc as never, makeWhoOf(new WeakMap([[conn, { name: 'Ed', role: 'editor' }]])), () => undefined)
  const devs = doc.getMap<{ properties: Record<string, unknown> }>('devices')
  const id = data.devices[0].properties.id
  const tick = () => new Promise((r) => setTimeout(r, 0))
  const setPoe = (patch: Record<string, unknown>) =>
    doc.transact(() => devs.set(id, { ...devs.get(id)!, properties: { ...devs.get(id)!.properties, ...patch } }), conn)

  it('tulisan editor dengan poeBudgetW (0..2000) dan poeDrawW (0..100) bertahan', async () => {
    setPoe({ poeBudgetW: 370, poeDrawW: 15 })
    await tick()
    expect(devs.get(id)!.properties.poeBudgetW).toBe(370)
    expect(devs.get(id)!.properties.poeDrawW).toBe(15)

    setPoe({ poeBudgetW: 2000, poeDrawW: 100 })
    await tick()
    expect(devs.get(id)!.properties.poeBudgetW).toBe(2000)
    expect(devs.get(id)!.properties.poeDrawW).toBe(100)

    setPoe({ poeBudgetW: 0, poeDrawW: 0 })
    await tick()
    expect(devs.get(id)!.properties.poeBudgetW).toBe(0)
    expect(devs.get(id)!.properties.poeDrawW).toBe(0)
  })

  it('tulisan editor dengan poeBudgetW / poeDrawW di luar batas ditolak (dikembalikan)', async () => {
    for (const bad of [{ poeBudgetW: -1 }, { poeBudgetW: 2001 }, { poeBudgetW: '370' }, { poeDrawW: -0.1 }, { poeDrawW: 100.1 }, { poeDrawW: '15' }]) {
      setPoe(bad)
      await tick()
      expect(devs.get(id)!.properties.poeBudgetW).toBe(0)
      expect(devs.get(id)!.properties.poeDrawW).toBe(0)
    }
  })
})

describe('validator: field RF baru (attachValidator)', async () => {
  const { attachValidator, makeWhoOf } = await import('../server/validate')
  const doc = new Y.Doc()
  for (const k of KINDS) for (const v of data[k]) doc.getMap(k).set(idOf(k, v), v)
  const conn = {}
  delete (globalThis as { netmapValidator?: boolean }).netmapValidator
  attachValidator(doc as never, makeWhoOf(new WeakMap([[conn, { name: 'Ed', role: 'editor' }]])), () => undefined)
  const tick = () => new Promise((r) => setTimeout(r, 0))

  it('band, channel, wallMat, slabDb sah dari editor bertahan; di luar batas ditolak', async () => {
    const devs = doc.getMap<{ properties: Record<string, unknown> }>('devices')
    const rooms = doc.getMap<{ properties: Record<string, unknown> }>('rooms')
    const blds = doc.getMap<{ floors: Record<string, unknown>[] }>('buildings')
    const did = data.devices[0].properties.id as string
    const rid = data.rooms[0].properties.id as string
    const bid = data.buildings[0].id as string

    // Edit sah: band='5', channel=36, wallMat='concrete', slabDb=18
    doc.transact(() => {
      devs.set(did, { ...devs.get(did)!, properties: { ...devs.get(did)!.properties, band: '5', channel: 36 } })
      rooms.set(rid, { ...rooms.get(rid)!, properties: { ...rooms.get(rid)!.properties, wallMat: 'concrete' } })
      const b = blds.get(bid)!
      blds.set(bid, { ...b, floors: [{ ...b.floors[0], slabDb: 18 }, ...b.floors.slice(1)] })
    }, conn)
    await tick()
    expect(devs.get(did)!.properties.band).toBe('5')
    expect(devs.get(did)!.properties.channel).toBe(36)
    expect(rooms.get(rid)!.properties.wallMat).toBe('concrete')
    expect(blds.get(bid)!.floors[0].slabDb).toBe(18)

    // Edit di luar batas: ditolak & dikembalikan
    doc.transact(() => {
      devs.set(did, { ...devs.get(did)!, properties: { ...devs.get(did)!.properties, band: '99', channel: 999 } })
      rooms.set(rid, { ...rooms.get(rid)!, properties: { ...rooms.get(rid)!.properties, wallMat: 'kardus' } })
      const b = blds.get(bid)!
      blds.set(bid, { ...b, floors: [{ ...b.floors[0], slabDb: 99 }, ...b.floors.slice(1)] })
    }, conn)
    await tick()
    expect(devs.get(did)!.properties.band).toBe('5')
    expect(devs.get(did)!.properties.channel).toBe(36)
    expect(rooms.get(rid)!.properties.wallMat).toBe('concrete')
    expect(blds.get(bid)!.floors[0].slabDb).toBe(18)
  })

  it('ruangan walls3d boolean bertahan; nilai lain ditolak', async () => {
    const rooms = doc.getMap<{ properties: Record<string, unknown> }>('rooms')
    const [rid] = rooms.keys()
    const set = async (walls3d: unknown) => {
      doc.transact(() => {
        const r = rooms.get(rid)!
        rooms.set(rid, { ...r, properties: { ...r.properties, walls3d } })
      }, conn)
      await tick()
      return rooms.get(rid)!.properties.walls3d
    }
    expect(await set(true)).toBe(true)
    expect(await set(false)).toBe(false)
    expect(await set('yes')).toBe(false)
  })

  it('gedung facade dan columns sah bertahan; nilai di luar daftar ditolak', async () => {
    const blds = doc.getMap<Record<string, unknown>>('buildings')
    const bid = data.buildings[0].id as string

    for (const [facade, columns] of [['auto', 'auto'], ['glass', 'corners'], ['none', 'none']] as const) {
      doc.transact(() => {
        blds.set(bid, { ...blds.get(bid)!, facade, columns })
      }, conn)
      await tick()
      expect(blds.get(bid)!.facade).toBe(facade)
      expect(blds.get(bid)!.columns).toBe(columns)
    }

    doc.transact(() => {
      blds.set(bid, { ...blds.get(bid)!, facade: 'wood', columns: 'all' })
    }, conn)
    await tick()
    expect(blds.get(bid)!.facade).toBe('none')
    expect(blds.get(bid)!.columns).toBe('none')
  })
})
