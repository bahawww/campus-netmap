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
