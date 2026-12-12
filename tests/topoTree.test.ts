import { describe, expect, it } from 'vitest'
import { CELL, NODE_H, NODE_W, tidy, type LNode } from '../src/topology/tidy'
import { buildTree, fold, linkSpeed, type TreeNode } from '../src/topology/tree'
import type { DeviceProps, Link } from '../src/types'

const d = (id: string, type: DeviceProps['type'], building: string): DeviceProps => ({ id, name: id, type, building, level: 0, ip: '', status: 'up', room: '' })
const l = (a: string, b: string, kind: Link['kind'] = 'utp'): Link => ({ id: `${a}-${b}`, a, b, kind })
const ids = (n: TreeNode[]) => n.map((k) => k.p.id)

describe('pohon topologi dari gateway', () => {
  // r2 menghubungkan dua gedung lain; r1 punya lebih banyak router tetapi satu gedung
  const devs = [d('r1', 'router', 'x'), d('r2', 'router', 'core'), d('r3', 'router', 'y'), d('r4', 'router', 'x'), d('r5', 'router', 'x'), d('s', 'switch', 'y'), d('a', 'ap', 'y'), d('dc', 'router', 'z'), d('lone', 'switch', 'y')]
  const links = [l('r2', 'r1', 'fiber'), l('r2', 'r3', 'fiber'), l('r1', 'r4'), l('r1', 'r5'), l('r3', 's'), l('s', 'a'), l('r4', 'r5')]
  const t = buildTree(devs, links)

  it('gateway jadi akar, router bertingkat di bawahnya', () => {
    expect(t.roots[0]!.p.id).toBe('r2')
    expect(ids(t.roots[0]!.kids)).toEqual(['r1', 'r3'])
    expect(ids(t.roots[0]!.kids[0]!.kids)).toEqual(['r4', 'r5'])
    expect(t.extra.map((x) => x.id)).toEqual(['r4-r5'])
  })
  it('jaringan terpisah punya akar sendiri, terbesar di kiri', () => {
    expect(ids(t.roots).sort()).toEqual(['dc', 'lone', 'r2'])
    expect(t.roots[0]!.p.id).toBe('r2')
  })
  it('jembatan nirkabel AP ke AP tetap meneruskan', () => {
    const t3 = buildTree([d('r', 'router', 'x'), d('a', 'ap', 'x'), d('b', 'ap', 'x'), d('s', 'switch', 'x')], [l('r', 'a'), l('a', 'b'), l('b', 's')])
    const a = t3.roots[0]!.kids[0]!
    expect([a.p.id, a.kids[0]!.p.id, a.kids[0]!.kids[0]!.p.id]).toEqual(['a', 'b', 's'])
  })
  it('perangkat tanpa router tetap membentuk pohon', () => {
    expect(ids(buildTree([d('a', 'ap', 'x'), d('s', 'switch', 'x')], [l('s', 'a')]).roots[0]!.kids)).toEqual(['a'])
  })
  it('sorot: gedung lain dilipat, jalur ke gateway tetap tampil', () => {
    const f = fold(t.roots, (p) => p.building === 'y')
    expect(ids(f.shown)).toEqual(['r2', 'lone'])
    expect(ids(f.shown[0]!.kids)).toEqual(['r3'])
    expect(f.folded.map((x) => [x.building, x.parent, x.devices.map((p) => p.id).sort()])).toEqual([['x', 'r2', ['r1', 'r4', 'r5']], ['z', undefined, ['dc']]])
    expect(t.gateway).toBe('r2')
  })
  it('gedung terlipat menempel ke perangkat tampil terdekat, bukan ke gateway', () => {
    const t4 = buildTree([d('g', 'router', 'y'), d('s', 'switch', 'y'), d('z', 'switch', 'z')], [l('g', 's'), l('s', 'z')])
    expect(fold(t4.roots, (p) => p.building === 'y').folded.map((x) => [x.building, x.parent])).toEqual([['z', 's']])
  })
  it('kecepatan hanya dari label atau nama port', () => {
    expect(linkSpeed({ ...l('a', 'b'), label: '1000 Mbps' })).toBe('1000 Mbps')
    expect(linkSpeed({ ...l('a', 'b'), portA: 'Gi1/0/1', portB: 'Te1/1/1' })).toBe('1 GbE')
    expect(linkSpeed({ ...l('a', 'b'), portA: 'Te1/1/1' })).toBe('10 GbE')
    expect(linkSpeed({ ...l('a', 'b'), portB: 'Gi1/0/2' })).toBe('1 GbE')
    expect(linkSpeed({ ...l('a', 'b'), label: 'Backbone 10Gbps' })).toBe('10 GbE')
    expect(linkSpeed({ ...l('a', 'b'), portA: 'port9' })).toBeNull()
    expect(linkSpeed(l('a', 'b', 'fiber'))).toBeNull()
  })
})

describe('tata letak pohon', () => {
  const n = (id: string, kids: LNode[] = []): LNode => ({ id, kids })
  const root = n('g', [n('r', [n('s1', [n('a'), n('b'), n('c'), n('d'), n('e')]), n('s2', [n('f')]), n('h')]), n('i'), n('j'), n('k')])
  const at = tidy([root, n('solo', [n('z')])])

  it('semua simpul ditempatkan tanpa tumpang tindih', () => {
    const all = [...at.values()]
    expect(all).toHaveLength(16)
    for (const [i, a] of all.entries()) for (const b of all.slice(i + 1)) expect(Math.abs(a.x - b.x) >= NODE_W || Math.abs(a.y - b.y) >= NODE_H).toBe(true)
  })
  it('daun banyak disusun dua kolom dengan batang di tengahnya', () => {
    expect(at.get('a')!.trunk).toBe(at.get('b')!.trunk)
    expect(at.get('a')!.y).toBe(at.get('b')!.y)
    expect(at.get('c')!.y).toBeGreaterThan(at.get('a')!.y)
    expect(at.get('b')!.x - at.get('a')!.x).toBe(CELL)
    expect(at.get('f')!.trunk).toBeUndefined()
  })
})
