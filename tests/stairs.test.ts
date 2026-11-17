import { describe, expect, it } from 'vitest'
import { migrateStairs, needsStairMigration, stairDest, stairSegs } from '../src/stairs'
import { rectRing } from '../src/geo'
import type { Building, Rooms } from '../src/types'

type Room = Rooms['features'][number]
const B: Building = { id: 'b1', name: 'G', center: [0, 0], outline: rectRing([0, 0], [1, 1]), zoom: 19, floors: [{ level: 0, name: 'L1' }, { level: 1, name: 'L2' }, { level: 2, name: 'L3' }] }
const room = (id: string, level: number, extra: Record<string, unknown> = {}): Room => ({
  type: 'Feature', geometry: { type: 'Polygon', coordinates: [[[0, 0], [0.001, 0], [0.001, 0.001], [0, 0.001], [0, 0]]] },
  properties: { id, building: 'b1', level, kind: 'stair', name: '', ...extra } as Room['properties'],
})

describe('migrasi tangga format lama', () => {
  const legacy = [room('a', 0, { links: ['b'] }), room('b', 1, { links: ['a', 'c'] }), room('c', 2, { links: ['b'] }), { ...room('r', 0), properties: { ...room('r', 0).properties, kind: 'room' as const, name: 'Lab' } }]

  it('mendeteksi data lama', () => {
    expect(needsStairMigration(legacy)).toBe(true)
  })

  it('satu id tangga, urutan dari bawah, links/toLevel dibuang', () => {
    const out = migrateStairs(legacy, [B])
    const segs = stairSegs(out, out.find((f) => f.properties.id === 'a')!.properties.stair)
    expect(segs.map((f) => f.properties.id)).toEqual(['a', 'b', 'c'])
    expect(segs.map((f) => f.properties.seq)).toEqual([0, 1, 2])
    expect(out.some((f) => 'links' in f.properties || 'toLevel' in f.properties)).toBe(false)
    expect(needsStairMigration(out)).toBe(false)
    expect(out.find((f) => f.properties.id === 'r')).toBe(legacy[3]) // ruangan biasa tidak disentuh
    expect(stairDest(segs, 'a')).toBe(1)
  })

  it('deterministik terhadap urutan masukan (aman untuk banyak klien)', () => {
    const x = migrateStairs(legacy, [B])
    const y = migrateStairs([...legacy].reverse(), [B])
    const norm = (rs: Room[]) => JSON.stringify([...rs].sort((p, q) => p.properties.id.localeCompare(q.properties.id)))
    expect(norm(y)).toBe(norm(x))
  })

  it('lajur tunggal dengan toLevel mendapat kembaran di lantai tujuan', () => {
    const out = migrateStairs([room('s', 0, { toLevel: 1 })], [B])
    expect(out.map((f) => [f.properties.id, f.properties.level, f.properties.seq])).toEqual([['s', 0, 0], ['s-t', 1, 1]])
  })
})
