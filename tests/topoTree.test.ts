import { describe, expect, it } from 'vitest'
import { buildTree } from '../src/topology/tree'
import type { DeviceProps, Link } from '../src/types'

const d = (id: string, type: DeviceProps['type'], building: string): DeviceProps => ({ id, name: id, type, building, level: 0, ip: '', status: 'up', room: '' })
const l = (a: string, b: string, kind: Link['kind'] = 'utp'): Link => ({ id: `${a}-${b}`, a, b, kind })

describe('pohon topologi per gedung', () => {
  const devs = [d('r', 'router', 'x'), d('s1', 'switch', 'x'), d('s2', 'switch', 'y'), d('s3', 'switch', 'y'), d('a1', 'ap', 'x'), d('a2', 'ap', 'y'), d('lone', 'switch', 'y')]
  const links = [l('r', 's1', 'fiber'), l('r', 's2', 'fiber'), l('s2', 's3'), l('a1', 's1'), l('s3', 'a2'), l('s1', 's2')]
  const t = buildTree(devs, links)
  const col = (id: string) => t.columns.find((c) => c.id === id)!

  it('router di inti; tiap gedung berakar di uplink ke luar gedung', () => {
    expect(t.core.map((p) => p.id)).toEqual(['r'])
    expect(col('x').roots.map((n) => n.p.id)).toEqual(['s1'])
    expect(col('y').roots.map((n) => n.p.id)).toEqual(['s2', 'lone'])
  })
  it('switch bertingkat dan AP menempel ke induknya, dengan kabel induk', () => {
    const s2 = col('y').roots[0]!
    expect(s2.link?.kind).toBe('fiber')
    expect(s2.kids.map((n) => n.p.id)).toEqual(['s3'])
    expect(s2.kids[0]!.aps.map((n) => n.p.id)).toEqual(['a2'])
    expect(col('x').roots[0]!.aps.map((n) => n.p.id)).toEqual(['a1'])
  })
  it('kabel di luar pohon dilaporkan sebagai jalur cadangan; yang tak tersambung tanpa kabel', () => {
    expect(t.extra.map((x) => x.id)).toEqual(['s1-s2'])
    expect(col('y').roots[1]!.link).toBeUndefined()
  })
  it('perangkat yang tak terjangkau router tetap membentuk pohonnya sendiri', () => {
    const t2 = buildTree([d('s', 'switch', 'x'), d('a', 'ap', 'x')], [l('s', 'a')])
    expect(t2.core).toEqual([])
    expect(t2.columns[0]!.roots[0]!.aps.map((n) => n.p.id)).toEqual(['a'])
  })
  it('jembatan nirkabel AP ke AP meneruskan jalur, dan AP itu tampil sebagai simpul', () => {
    const t3 = buildTree([d('r', 'router', 'x'), d('a', 'ap', 'x'), d('b', 'ap', 'x'), d('s', 'switch', 'x')], [l('r', 'a'), l('a', 'b'), l('b', 's')])
    const a = t3.columns[0]!.roots[0]!
    expect([a.p.id, a.kids[0]!.p.id, a.kids[0]!.kids[0]!.p.id]).toEqual(['a', 'b', 's'])
  })
})
