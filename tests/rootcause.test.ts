import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeAll, describe, expect, it } from 'vitest'
import { buildGraph, rootCause } from '../server/graph.ts'

const devs = (ids: string[]) => ({ features: ids.map((id) => ({ properties: { id, type: id.startsWith('router') ? 'router' : 'switch' } })) })
const cable = (a: string, b: string) => ({ id: `${a}-${b}`, a, b })
const rc = (ids: string[], links: ReturnType<typeof cable>[], down: string[]) => {
  const d = devs(ids), r = rootCause(buildGraph(d, links), d, down)
  return { roots: [...r.roots].sort(), parent: Object.fromEntries(r.parent) }
}

describe('rootCause', () => {
  const ids = ['router', 'sw1', 'sw2', 'ap']
  const chain = [cable('router', 'sw1'), cable('sw1', 'sw2'), cable('sw2', 'ap')]
  it('rantai router-sw1-sw2-ap: sw1 down membuat sw2 dan ap jadi anak', () => {
    expect(rc(ids, chain, ['ap', 'sw2', 'sw1'])).toEqual({ roots: ['sw1'], parent: { sw2: 'sw1', ap: 'sw1' } })
  })
  it('hanya ujung yang down: akar sendiri tanpa anak', () => {
    expect(rc(ids, chain, ['ap'])).toEqual({ roots: ['ap'], parent: {} })
  })
  it('dua akar independen', () => {
    const t = ['router', 'a1', 'a2', 'b1', 'b2']
    expect(rc(t, [cable('router', 'a1'), cable('a1', 'a2'), cable('router', 'b1'), cable('b1', 'b2')], ['a1', 'a2', 'b1', 'b2']))
      .toEqual({ roots: ['a1', 'b1'], parent: { a2: 'a1', b2: 'b1' } })
  })
  it('perangkat terisolasi tanpa kabel menjadi akar sendiri', () => {
    expect(rc([...ids, 'solo'], chain, ['sw1', 'sw2', 'solo'])).toEqual({ roots: ['solo', 'sw1'], parent: { sw2: 'sw1' } })
  })
  it('router down: router akar, semua di bawahnya anak', () => {
    expect(rc(ids, chain, ['router', 'sw1', 'ap'])).toEqual({ roots: ['router'], parent: { sw1: 'router', ap: 'router' } })
  })
})

// correlate(): kolom alarms.parent dari alarm aktif + topologi dokumen Yjs
describe('correlate', () => {
  let A: typeof import('../server/alarms.ts')
  beforeAll(async () => {
    process.env.NETMAP_DATA = mkdtempSync(join(tmpdir(), 'netmap-rc-'))
    A = await import('../server/alarms.ts')
    const { doc } = await import('../server/doc.ts')
    for (const id of ['router', 'sw1', 'sw2', 'ap']) doc.getMap('devices').set(id, { properties: { id, name: id, type: id === 'router' ? 'router' : 'switch' } })
    for (const [a, b] of [['router', 'sw1'], ['sw1', 'sw2'], ['sw2', 'ap']]) doc.getMap('links').set(`${a}-${b}`, { id: `${a}-${b}`, a, b, kind: 'utp' })
  })
  const active = () => Object.fromEntries(A.listAlarms(['open', 'ack'], 500).map((a) => [a.device, a]))

  it('anak menunjuk id alarm akar; akar pulih = anak jadi akar baru', () => {
    for (const d of ['sw1', 'sw2', 'ap']) A.onStatus(d, d, 'down', 1000)
    A.correlate()
    let a = active()
    expect([a.sw1.parent, a.sw2.parent, a.ap.parent]).toEqual([null, a.sw1.id, a.sw1.id])
    A.onStatus('sw1', 'sw1', 'up', 2000)
    A.correlate()
    a = active()
    expect([a.sw2.parent, a.ap.parent]).toEqual([null, a.sw2.id])
  })
  it('akar yang mati jauh sesudah anak bukan penyebabnya', () => {
    A.onStatus('router', 'router', 'down', 9 * 86_400_000)
    const r = A.correlate()
    const a = active()
    expect([a.sw2.parent, a.ap.parent]).toEqual([null, null])
    expect(r.parent.has('sw2')).toBe(false)
  })
})
