import { describe, expect, it } from 'vitest'
import { migrateStairs, needsStairMigration, stairIndex, stairInfo, stairLines, stairParts, syncStairs } from '../src/stairs'
import { rectRing, type Pt } from '../src/geo'
import { stairPlan2d } from '../src/stairPlan2d'
import type { Building, Rooms } from '../src/types'

type Room = Rooms['features'][number]
const B: Building = { id: 'b1', name: 'G', center: [0, 0], outline: rectRing([0, 0], [1, 1]), zoom: 19, floors: [{ level: 0, name: 'L1' }, { level: 1, name: 'L2' }, { level: 2, name: 'L3' }] }
const BOX: Pt[] = [[0, 0], [0.001, 0], [0.001, 0.001], [0, 0.001]]
const room = (id: string, level: number, extra: Record<string, unknown> = {}, pts: Pt[] = BOX): Room => ({
  type: 'Feature', geometry: { type: 'Polygon', coordinates: [[...pts, pts[0]]] },
  properties: { id, building: 'b1', level, kind: 'stair', name: '', ...extra } as Room['properties'],
})
const norm = (rs: Room[]) => JSON.stringify([...rs].sort((p, q) => p.properties.id.localeCompare(q.properties.id)))
const shape = (rs: Room[]) => [...stairIndex(rs).values()].map((s) => s.map((f) => [f.properties.id, f.properties.level, f.properties.shape ?? 'straight']))

describe('migrasi tangga format lama (links/toLevel)', () => {
  const legacy = [room('a', 0, { links: ['b'] }), room('b', 1, { links: ['a', 'c'] }), room('c', 2, { links: ['b'] }), { ...room('r', 0), properties: { ...room('r', 0).properties, kind: 'room' as const, name: 'Lab' } }]

  it('satu tangga 3 lantai, sisa format lama dibuang', () => {
    expect(needsStairMigration(legacy)).toBe(true)
    const out = migrateStairs(legacy, [B])
    expect(shape(out)).toEqual([[['a', 0, 'straight'], ['b', 1, 'straight'], ['c', 2, 'straight']]])
    expect(out.some((f) => ['links', 'toLevel', 'seq', 'flat'].some((k) => k in f.properties && (f.properties as Record<string, unknown>)[k] !== undefined))).toBe(false)
    expect(needsStairMigration(out)).toBe(false)
    expect(out.find((f) => f.properties.id === 'r')).toBe(legacy[3]) // ruangan biasa tidak disentuh
    expect(out.find((f) => f.properties.id === 'a')!.properties.name).toBe('Tangga L1 – L3')
  })

  it('deterministik terhadap urutan masukan (aman untuk banyak klien)', () => {
    expect(norm(migrateStairs([...legacy].reverse(), [B]))).toBe(norm(migrateStairs(legacy, [B])))
  })

  it('lajur tunggal dengan toLevel mendapat salinan di lantai tujuan', () => {
    expect(shape(migrateStairs([room('s', 0, { toLevel: 1 })], [B]))).toEqual([[['s', 0, 'straight'], ['s-t', 1, 'straight']]])
  })
})

describe('migrasi rantai segmen (seq/flat) → jejak + rentang + bentuk', () => {
  // U dibuat dua kali: L1–L2 (lajur selatan, bordes timur) dan L2–L3 (lajur utara), plus tangga dobel dan bordes yatim
  const S: Pt[] = rectRing([0, 0], [0.0004, 0.0002]), N: Pt[] = rectRing([0, 0.0002], [0.0004, 0.0004]), E: Pt[] = rectRing([0.0004, 0], [0.0005, 0.0004])
  const chain = [
    room('u1', 0, { stair: 's-a', seq: 1 }, S), room('ub', 0, { stair: 's-a', seq: 0, flat: true, name: 'Bordes' }, E), room('u2', 1, { stair: 's-a', seq: 2 }, N),
    room('v1', 1, { stair: 's-b', seq: 0 }, S), room('v2', 2, { stair: 's-b', seq: 1 }, N),
    room('d1', 1, { stair: 's-c', seq: 0 }, rectRing([0.0008, 0.0008], [0.0009, 0.0009])), room('d2', 2, { stair: 's-c', seq: 1 }, rectRing([0.0008, 0.0008], [0.0009, 0.0009])),
    room('e1', 1, { stair: 's-d', seq: 0 }, rectRing([0.0008, 0.0008], [0.0009, 0.0009])), room('e2', 2, { stair: 's-d', seq: 1 }, rectRing([0.0008, 0.0008], [0.0009, 0.0009])),
    room('lone', 2, { stair: 's-e', seq: 0, flat: true, name: 'Bordes' }, rectRing([0.0006, 0.0006], [0.0007, 0.0007])),
  ]
  const out = migrateStairs(chain, [B])

  it('U digabung jadi satu tangga L1–L3, satu salinan per lantai', () => {
    expect(shape(out)).toContainEqual([['u1', 0, 'u'], ['u2', 1, 'u'], ['v2', 2, 'u']])
    const fp = out.find((f) => f.properties.id === 'u1')!.geometry
    expect(out.find((f) => f.properties.id === 'v2')!.geometry).toEqual(fp)
  })

  it('tangga dobel jadi satu, bordes yatim jadi koridor', () => {
    expect(shape(out)).toContainEqual([['d1', 1, 'straight'], ['d2', 2, 'straight']])
    expect(out.some((f) => f.properties.id.startsWith('e'))).toBe(false)
    expect(out.find((f) => f.properties.id === 'lone')!.properties).toMatchObject({ kind: 'corridor', name: 'Bordes' })
    expect(out.find((f) => f.properties.id === 'lone')!.properties.stair).toBeUndefined()
  })

  it('deterministik dan idempoten', () => {
    expect(norm(migrateStairs([...chain].reverse(), [B]))).toBe(norm(out))
    expect(needsStairMigration(out)).toBe(false)
  })
})

describe('model tangga', () => {
  const t = [room('x0', 0, { stair: 's' }), room('x1', 1, { stair: 's' }), room('x2', 2, { stair: 's' })]

  it('lantai bawah/atas per salinan', () => {
    const info = stairInfo(t)
    expect([info.get('x0')!.below, info.get('x0')!.above]).toEqual([undefined, 1])
    expect([info.get('x1')!.below, info.get('x1')!.above]).toEqual([0, 2])
    expect(info.get('x2')!.above).toBeUndefined()
  })

  it('ubah satu salinan = salinan lain ikut (jejak + bentuk), salinan lain tidak menimpa balik', () => {
    const moved = { ...t[1], geometry: { type: 'Polygon' as const, coordinates: [[...rectRing([0, 0], [0.002, 0.001]), [0, 0]]] }, properties: { ...t[1].properties, shape: 'u' as const } }
    const out = syncStairs(t, [t[0], moved, t[2]])
    expect(out.every((f) => f.geometry === moved.geometry && f.properties.shape === 'u')).toBe(true)
    expect(out.map((f) => f.properties.level)).toEqual([0, 1, 2])
  })

  it('balik arah (rev) membalik panah tangga lurus', () => {
    const tip = (rev?: boolean) => { const f = room('r', 0, { stair: 'q', rev, shape: 'straight' }), g = room('g', 1, { stair: 'q', rev, shape: 'straight' }), it = stairInfo([f, g]).get('r'); expect(stairLines(f, it).length).toBeGreaterThan(0); return stairPlan2d(f, it).lines.find((l) => l.role === 'head')!.coords[0] } // ujung panah NAIK
    const [a, b] = [tip(), tip(true)]
    expect(a).not.toEqual(b)
    expect(a[0] + b[0]).toBeCloseTo(0.001) // simetris terhadap tengah kotak
  })

  it('bagian jejak per bentuk', () => {
    // urutan: lajur dulu (searah jalan naik), lalu bidang datar (bordes antara, sisa jejak setinggi lantai atas)
    const lanes = (shape?: 'straight' | 'landing' | 'u') => { const ps = stairParts(BOX, { shape }); return [ps.filter((p) => !p.flat).length, ps.some((p) => p.flat)] }
    expect(lanes('straight')).toEqual([1, true]) // jejak 111 m: sisa jejak rata di atas
    expect(lanes('landing')).toEqual([2, true])
    expect(lanes('u')).toEqual([2, true])
    expect(stairParts(BOX, {}).filter((p) => !p.flat).length).toBeGreaterThanOrEqual(1) // kosong = Otomatis
  })
})
