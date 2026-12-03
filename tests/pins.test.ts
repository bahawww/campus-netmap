import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it, vi } from 'vitest'
import * as Y from 'yjs'
import { KINDS, SERVER, idOf } from '../server/kinds'
import { attachValidator, checkEntity, makeWhoOf } from '../server/validate'
import { rectRing } from '../src/geo'
import type { SpatialPin } from '../src/pins'

vi.stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { useDataStore } = await import('../src/dataStore')
const { maps, provider, undo, redo, undoManager, ydoc } = await import('../src/collab')

const j = (f: string) => JSON.parse(readFileSync(`public/data/${f}`, 'utf8'))
const pub = {
  buildings: j('building.json'),
  rooms: j('rooms.geojson').features,
  devices: j('devices.geojson').features,
  links: j('links.json'),
  doors: j('doors.geojson').features,
  pins: [] as unknown[],
  views: [] as unknown[],
}
const tick = () => new Promise((r) => setTimeout(r, 0))

const mkPin = (overrides: Partial<SpatialPin> = {}): SpatialPin => ({
  id: 'p-1',
  building: pub.buildings[0].id,
  level: 0,
  pt: [110.434, -7.052],
  title: 'Shaft kabel penuh',
  note: 'Perlu jalur tray tambahan',
  status: 'open',
  author: 'Ed',
  createdAt: 1_700_000_000_000,
  ...overrides,
})

describe('validator server: pins (attachValidator)', () => {
  const setup = () => {
    const doc = new Y.Doc()
    for (const k of KINDS) for (const v of pub[k]) doc.getMap(k).set(idOf(k, v), v)
    const edConn = {}, viConn = {}, ed2Conn = {}
    const conns = new WeakMap<object, { name: string; role: string }>([
      [edConn, { name: 'Ed', role: 'editor' }],
      [ed2Conn, { name: 'Budi', role: 'editor' }],
      [viConn, { name: 'Vi', role: 'viewer' }],
    ])
    delete (globalThis as { netmapValidator?: boolean }).netmapValidator
    const logs: string[] = []
    attachValidator(doc as never, makeWhoOf(conns), (s) => logs.push(s))
    return { doc, edConn, ed2Conn, viConn, logs }
  }

  it('editor menulis pin valid (dengan dan tanpa view) bertahan', async () => {
    const { doc, edConn } = setup()
    const p1 = mkPin({ id: 'p-ok', view: { center: [110.434, -7.052], zoom: 19.5, pitch: 60, bearing: 30, explode: 1.5 } })
    doc.transact(() => doc.getMap('pins').set(p1.id, p1), edConn)
    await tick()
    expect(doc.getMap('pins').get('p-ok')).toEqual(p1)
  })

  it('viewer ditolak saat menambah, mengubah, atau menghapus pin', async () => {
    const { doc, edConn, viConn } = setup()
    const p1 = mkPin({ id: 'p-1' })
    doc.transact(() => doc.getMap('pins').set(p1.id, p1), edConn)
    await tick()

    // Viewer coba tambah
    doc.transact(() => doc.getMap('pins').set('p-vi', mkPin({ id: 'p-vi', author: 'Vi' })), viConn)
    await tick()
    expect(doc.getMap('pins').has('p-vi')).toBe(false)

    // Viewer coba ubah
    doc.transact(() => doc.getMap('pins').set('p-1', { ...p1, status: 'resolved' }), viConn)
    await tick()
    expect((doc.getMap('pins').get('p-1') as SpatialPin).status).toBe('open')

    // Viewer coba hapus
    doc.transact(() => doc.getMap('pins').delete('p-1'), viConn)
    await tick()
    expect(doc.getMap('pins').has('p-1')).toBe(true)
  })

  it('field kebesaran / tidak valid ditolak', async () => {
    const { doc, edConn } = setup()
    const cases: [string, SpatialPin][] = [
      ['title > 120', mkPin({ id: 'p-t', title: 'a'.repeat(121) })],
      ['title kosong', mkPin({ id: 'p-t0', title: '' })],
      ['note > 1000', mkPin({ id: 'p-n', note: 'b'.repeat(1001) })],
      ['status salah', mkPin({ id: 'p-s', status: 'closed' as SpatialPin['status'] })],
      ['gedung tidak ada', mkPin({ id: 'p-b', building: 'gedung-gaib' })],
      ['lantai tidak ada', mkPin({ id: 'p-l', level: 99 })],
      ['pitch di luar batas', mkPin({ id: 'p-v1', view: { center: [110.43, -7.05], zoom: 19, pitch: 90, bearing: 0, explode: 1 } })],
      ['explode di luar batas', mkPin({ id: 'p-v2', view: { center: [110.43, -7.05], zoom: 19, pitch: 60, bearing: 0, explode: 9 } })],
    ]
    for (const [label, p] of cases) {
      doc.transact(() => doc.getMap('pins').set(p.id, p), edConn)
      await tick()
      expect(doc.getMap('pins').has(p.id), label).toBe(false)
    }
  })

  it('author dipaksa dari sesi server (saat tambah & saat ubah)', async () => {
    const { doc, edConn, ed2Conn } = setup()
    // Editor Ed mengirim author palsu 'Admin'
    const spoofed = mkPin({ id: 'p-auth', author: 'Admin' })
    doc.transact(() => doc.getMap('pins').set(spoofed.id, spoofed), edConn)
    await tick()
    expect((doc.getMap('pins').get('p-auth') as SpatialPin).author).toBe('Ed')

    // Editor lain (Budi) menyelesaikan pin & mencoba ganti author: author asli 'Ed' dipertahankan
    const cur = doc.getMap('pins').get('p-auth') as SpatialPin
    doc.transact(() => doc.getMap('pins').set('p-auth', { ...cur, status: 'resolved', author: 'SiapaSaja' }), ed2Conn)
    await tick()
    const after = doc.getMap('pins').get('p-auth') as SpatialPin
    expect(after.status).toBe('resolved')
    expect(after.author).toBe('Ed')
  })

  it('hapus gedung / lantai yang masih dirujuk pin ditolak, dan kaskade flush membuang pin gedung baru yang ditolak', async () => {
    const { doc, edConn } = setup()
    const bid = pub.buildings[0].id as string
    const p = mkPin({ id: 'p-ref', building: bid, level: 0 })
    doc.transact(() => doc.getMap('pins').set(p.id, p), SERVER)

    // Hapus gedung tanpa menghapus pin -> ditolak (stillReferenced)
    doc.transact(() => {
      for (const k of ['rooms', 'devices', 'doors'] as const) {
        doc.getMap(k).forEach((v, key) => {
          if ((v as { properties: { building: string } }).properties.building === bid) doc.getMap(k).delete(key)
        })
      }
      doc.getMap('links').clear()
      doc.getMap('buildings').delete(bid)
    }, edConn)
    await tick()
    expect(doc.getMap('buildings').has(bid)).toBe(true)

    // Transaksi campuran: gedung baru ditolak (nama > 200) + pin sah merujuk gedung itu -> pin ikut dibuang berantai di flush
    doc.transact(() => {
      doc.getMap('buildings').set('b-bad', { ...pub.buildings[0], id: 'b-bad', name: 'x'.repeat(201), floors: [{ level: 0, name: 'L1' }] })
      doc.getMap('pins').set('p-orphan', mkPin({ id: 'p-orphan', building: 'b-bad', level: 0 }))
    }, edConn)
    await tick()
    expect(doc.getMap('buildings').has('b-bad')).toBe(false)
    expect(doc.getMap('pins').has('p-orphan')).toBe(false)
  })

  it('checkEntity menerima pin valid dan menolak kunci tidak cocok', () => {
    const doc = new Y.Doc()
    for (const k of KINDS) for (const v of pub[k]) doc.getMap(k).set(idOf(k, v), v)
    const p = mkPin({ id: 'p-chk' })
    expect(checkEntity(doc as never, 'pins', 'p-chk', p)).toBeNull()
    expect(checkEntity(doc as never, 'pins', 'lain', p)).toMatch(/kunci/)
  })
})

describe('dataStore: aksi pin + undo/redo + konsistensi gedung/lantai', () => {
  const OUT = rectRing([110.43, -7.05], [110.432, -7.048])
  const put = (items: { id: string; v: unknown }[], m: Map<string, unknown>) => { m.clear(); items.forEach((i) => m.set(i.id, i.v)) }
  const seed = () => {
    ydoc.transact(() => {
      put([{ id: 'b1', v: { id: 'b1', name: 'Gedung A', center: [110.431, -7.049], outline: OUT, zoom: 19, floors: [{ level: 0, name: 'Lantai 1' }, { level: 1, name: 'Lantai 2' }] } }], maps.buildings as never)
      ;(maps.rooms as never as Map<string, unknown>).clear()
      ;(maps.devices as never as Map<string, unknown>).clear()
      ;(maps.links as never as Map<string, unknown>).clear()
      ;(maps.doors as never as Map<string, unknown>).clear()
      ;(maps.pins as never as Map<string, unknown>).clear()
    }, 'seed')
  }

  beforeAll(async () => {
    provider.synced = true
    provider.disconnect()
    seed()
    await useDataStore.getState().load()
  })

  it('addPin, updatePin, resolvePin, removePin bekerja dan dapat di-undo/redo', () => {
    seed()
    undoManager.clear()
    const ds = useDataStore.getState()

    undoManager.stopCapturing()
    const id = ds.addPin({ building: 'b1', level: 0, pt: [110.431, -7.049], title: 'AP mati', note: 'Lampu LED padam' })
    expect(id).toBeTruthy()
    expect(useDataStore.getState().data?.pins?.length).toBe(1)

    undoManager.stopCapturing()
    ds.updatePin(id!, { title: 'AP plafon mati', note: 'Cek PoE switch' })
    expect(useDataStore.getState().data?.pins?.[0].title).toBe('AP plafon mati')

    undoManager.stopCapturing()
    ds.resolvePin(id!, true)
    expect(useDataStore.getState().data?.pins?.[0].status).toBe('resolved')

    undoManager.stopCapturing()
    ds.removePin(id!)
    expect(useDataStore.getState().data?.pins?.length).toBe(0)

    // Undo hapus -> kembali ada (resolved)
    undo()
    expect(useDataStore.getState().data?.pins?.length).toBe(1)
    expect(useDataStore.getState().data?.pins?.[0].status).toBe('resolved')

    // Undo resolve -> kembali open
    undo()
    expect(useDataStore.getState().data?.pins?.[0].status).toBe('open')

    // Undo update -> kembali judul awal
    undo()
    expect(useDataStore.getState().data?.pins?.[0].title).toBe('AP mati')

    // Undo add -> kosong
    undo()
    expect(useDataStore.getState().data?.pins?.length).toBe(0)

    // Redo add -> ada lagi
    redo()
    expect(useDataStore.getState().data?.pins?.length).toBe(1)
  })

  it('addPin menolak gedung atau lantai yang tidak ada', () => {
    seed()
    const ds = useDataStore.getState()
    expect(ds.addPin({ building: 'tidak-ada', level: 0, pt: [110.431, -7.049], title: 'X' })).toBeNull()
    expect(ds.addPin({ building: 'b1', level: 5, pt: [110.431, -7.049], title: 'X' })).toBeNull()
  })

  it('removeFloor dan removeBuilding ikut membersihkan/menggeser pin', () => {
    seed()
    const ds = useDataStore.getState()
    const p0 = ds.addPin({ building: 'b1', level: 0, pt: [110.431, -7.049], title: 'Pin L1' })!
    const p1 = ds.addPin({ building: 'b1', level: 1, pt: [110.431, -7.049], title: 'Pin L2' })!

    // Hapus lantai 0 -> p0 terhapus, p1 turun ke level 0
    ds.removeFloor('b1', 0)
    const afterFloor = useDataStore.getState().data?.pins ?? []
    expect(afterFloor.map((p) => [p.id, p.level])).toEqual([[p1, 0]])
    expect(afterFloor.some((p) => p.id === p0)).toBe(false)

    // Hapus gedung -> semua pin gedung ikut hilang
    ds.removeBuilding('b1')
    expect(useDataStore.getState().data?.pins ?? []).toEqual([])
  })
})
