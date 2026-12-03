import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import * as Y from 'yjs'
import { KINDS, idOf } from '../server/kinds'
import { attachValidator, makeWhoOf } from '../server/validate'

const j = (f: string) => JSON.parse(readFileSync(`public/data/${f}`, 'utf8'))
const devices = j('devices.geojson').features as { properties: { id: string; name: string } }[]
const tick = () => new Promise((r) => setTimeout(r, 0))

describe('log penolakan: by dan k', () => {
  it('edit viewer ditolak dan entri server membawa username + entitas yang direvert', async () => {
    const doc = new Y.Doc()
    const data: Record<string, unknown[]> = { buildings: j('building.json'), rooms: j('rooms.geojson').features, devices, links: j('links.json'), doors: j('doors.geojson').features, pins: [], views: [] }
    for (const k of KINDS) for (const v of data[k]) doc.getMap(k).set(idOf(k, v as never), v)
    const viConn = {}
    delete (globalThis as { netmapValidator?: boolean }).netmapValidator
    const logs: string[] = []
    attachValidator(doc as never, makeWhoOf(new WeakMap([[viConn, { name: 'Vi Ewer', role: 'viewer', username: 'vi' }]])), (s) => logs.push(s))
    const d = devices[0].properties
    const before = doc.getMap('devices').get(d.id)
    doc.transact(() => doc.getMap('devices').set(d.id, { ...devices[0], properties: { ...d, name: 'diubah' } }), viConn)
    await tick()
    expect(doc.getMap('devices').get(d.id)).toEqual(before)
    const entries = doc.getArray<{ u: string; x: string; by?: string; k?: [string, string][] }>('log').toArray()
    const srv = entries.filter((e) => e.u === 'server')
    expect(srv).toHaveLength(1)
    expect(srv[0].by).toBe('vi')
    expect(srv[0].k).toEqual([['devices', d.id]])
    expect(srv[0].x).toContain('dari Vi Ewer')
  })
})
