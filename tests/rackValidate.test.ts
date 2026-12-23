import { readFileSync } from 'node:fs'
import * as Y from 'yjs'
import { KINDS, idOf } from '../server/kinds'
import { attachValidator, checkEntity, makeWhoOf } from '../server/validate'

const j = (f: string) => JSON.parse(readFileSync(`public/data/${f}`, 'utf8'))
const seed = {
  buildings: j('building.json'),
  rooms: j('rooms.geojson').features,
  devices: j('devices.geojson').features,
  links: j('links.json'),
  doors: j('doors.geojson').features,
  pins: [] as unknown[],
  views: [] as unknown[],
}

const tick = () => new Promise((r) => setTimeout(r, 0))

describe('validator server: field rak perangkat (rack, uPos, uHeight, rackFace)', () => {
  const doc = new Y.Doc()
  for (const k of KINDS) for (const v of seed[k]) doc.getMap(k).set(idOf(k, v), v)
  const dev = seed.devices[0]
  const check = (patch: Record<string, unknown>) =>
    checkEntity(doc as never, 'devices', dev.properties.id, { ...dev, properties: { ...dev.properties, ...patch } })

  it('menerima nilai rak valid dan perangkat tanpa field rak', () => {
    expect(check({})).toBeNull()
    expect(check({ rack: 'MDF-A', uPos: 1, uHeight: 1, rackFace: 'front' })).toBeNull()
    expect(check({ rack: 'R'.repeat(40), uPos: 52, uHeight: 10, rackFace: 'rear' })).toBeNull()
    expect(check({ rack: 'IDF-Lt2', uPos: 24 })).toBeNull()
  })

  it('menolak nilai rak di luar batas atau tipe salah', () => {
    expect(check({ rack: 'R'.repeat(41) })).toBeTruthy()
    expect(check({ rack: 123 })).toBeTruthy()
    expect(check({ uPos: 0 })).toBeTruthy()
    expect(check({ uPos: 53 })).toBeTruthy()
    expect(check({ uPos: 1.5 })).toBeTruthy()
    expect(check({ uPos: '12' })).toBeTruthy()
    expect(check({ uHeight: 0 })).toBeTruthy()
    expect(check({ uHeight: 11 })).toBeTruthy()
    expect(check({ uHeight: 2.5 })).toBeTruthy()
    expect(check({ rackFace: 'side' })).toBeTruthy()
    expect(check({ mount: 'wall' })).toBeNull()
    expect(check({ mount: 'floor' })).toBeTruthy()
    expect(check({ rackFace: 1 })).toBeTruthy()
  })

  it('attachValidator: tulisan editor dengan field rak sah BERTAHAN, di luar batas & viewer DITOLAK', async () => {
    const d = new Y.Doc()
    for (const k of KINDS) for (const v of seed[k]) d.getMap(k).set(idOf(k, v), v)
    const editorConn = {}
    const viewerConn = {}
    const conns = new WeakMap<object, { name: string; role: string }>([
      [editorConn, { name: 'Ed', role: 'editor' }],
      [viewerConn, { name: 'Vi', role: 'viewer' }],
    ])
    delete (globalThis as { netmapValidator?: boolean }).netmapValidator
    attachValidator(d as never, makeWhoOf(conns), () => undefined)

    const devs = d.getMap<{ properties: Record<string, unknown> }>('devices')
    const id = dev.properties.id
    const write = (origin: unknown, patch: Record<string, unknown>) =>
      d.transact(() => devs.set(id, { ...devs.get(id)!, properties: { ...devs.get(id)!.properties, ...patch } }), origin)

    // Editor menulis field rak sah → bertahan
    write(editorConn, { rack: 'MDF-Utama', uPos: 10, uHeight: 2, rackFace: 'rear' })
    await tick()
    expect(devs.get(id)!.properties.rack).toBe('MDF-Utama')
    expect(devs.get(id)!.properties.uPos).toBe(10)
    expect(devs.get(id)!.properties.uHeight).toBe(2)
    expect(devs.get(id)!.properties.rackFace).toBe('rear')

    // Editor menulis nilai di luar batas → ditolak & dikembalikan ke nilai sah sebelumnya
    for (const bad of [
      { rack: 'X'.repeat(41) },
      { uPos: 0 },
      { uPos: 53 },
      { uHeight: 0 },
      { uHeight: 11 },
      { rackFace: 'top' },
    ]) {
      write(editorConn, bad)
      await tick()
      expect(devs.get(id)!.properties.rack).toBe('MDF-Utama')
      expect(devs.get(id)!.properties.uPos).toBe(10)
      expect(devs.get(id)!.properties.uHeight).toBe(2)
      expect(devs.get(id)!.properties.rackFace).toBe('rear')
    }

    // Viewer menulis field rak sah → ditolak
    write(viewerConn, { rack: 'IDF-2', uPos: 5 })
    await tick()
    expect(devs.get(id)!.properties.rack).toBe('MDF-Utama')
    expect(devs.get(id)!.properties.uPos).toBe(10)
  })
})
