import { describe, expect, it, vi } from 'vitest'
import { areaM2, distToRing, mPerDeg, pointInRing, polysOverlap, rectRing, type Pt } from '../src/geo'
import { cutTargets, splitPolygon, splitPreview } from '../src/split'

vi.stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { useDataStore } = await import('../src/dataStore')
const { useEditor } = await import('../src/editorStore')
const { useMapStore } = await import('../src/store')
const { splitActions } = await import('../src/splitActions')
const { maps, ydoc, provider, undo } = await import('../src/collab')

// meter → derajat di lintang 0 (cincin uji berada di sekitar khatulistiwa)
const m = mPerDeg(0)
const P = (x: number, y: number): Pt => [x / m.x, y / m.y]
const ring = (...pts: [number, number][]) => pts.map(([x, y]) => P(x, y))
const sumArea = (rs: Pt[][]) => rs.reduce((s, r) => s + areaM2(r), 0)

describe('cutTargets / splitPreview', () => {
  const g = (r: Pt[]) => ({ coordinates: [[...r, r[0]]] })
  const rs = [
    { geometry: g(ring([0, 0], [4, 0], [4, 2], [0, 2])), properties: { id: 'a', kind: 'room' } },
    { geometry: g(ring([0, 3], [4, 3], [4, 5], [0, 5])), properties: { id: 'k', kind: 'room', locked: true } },
  ]
  const a = P(2, -1), b = P(2, 6)
  it('pilihan tanpa ruangan (mis. perangkat) = semua yang ditembus, kecuali terkunci', () => {
    expect(cutTargets(rs, a, b, ['dev1'])).toEqual(['a'])
  })
  it('ruangan terkunci terpilih tetap jadi sasaran (dilaporkan), tapi tidak ditinting', () => {
    expect(cutTargets(rs, a, b, ['k'])).toEqual(['k'])
    expect(splitPreview(rs, a, b, ['k'])).toEqual([])
    expect(splitPreview(rs, a, b, [])).toHaveLength(2)
  })
})

describe('splitPolygon', () => {
  const rect = ring([0, 0], [4, 0], [4, 2], [0, 2])
  it('persegi panjang → 2 bagian, luas total tetap', () => {
    const r = splitPolygon(rect, P(2, -1), P(2, 3))!
    expect(r).toHaveLength(2)
    expect(sumArea(r)).toBeCloseTo(areaM2(rect), 4)
    expect(areaM2(r[0])).toBeCloseTo(4, 4)
  })
  it('bentuk L → 3 bagian', () => {
    const L = ring([0, 0], [4, 0], [4, 1], [1, 1], [1, 4], [0, 4])
    const r = splitPolygon(L, P(4, -1), P(-1, 4))!
    expect(r).toHaveLength(3)
    expect(sumArea(r)).toBeCloseTo(areaM2(L), 4)
  })
  it('ruas tidak menembus → null', () => {
    expect(splitPolygon(rect, P(1, 1), P(3, 1))).toBeNull() // di dalam, tak menyentuh tepi
    expect(splitPolygon(rect, P(1, 1), P(2, 5))).toBeNull() // baru satu titik potong
    expect(splitPolygon(rect, P(5, 0), P(6, 3))).toBeNull() // di luar
  })
  it('lewat dua sudut (diagonal) → 2 segitiga', () => {
    const r = splitPolygon(rect, P(-1, -0.5), P(5, 2.5))!
    expect(r).toHaveLength(2)
    expect(r.every((x) => x.length === 3)).toBe(true)
  })
  it('sejajar dan berimpit dengan tepi → null', () => {
    expect(splitPolygon(rect, P(-1, 0), P(5, 0))).toBeNull()
  })
  it('serpihan < 0,25 m² dibuang → null bila tersisa satu', () => {
    expect(splitPolygon(rect, P(0.05, -1), P(0.05, 3))).toBeNull()
  })
})

// --- dataStore ---
const OUT = rectRing(P(-10, -10), P(30, 30))
const rgeo = (pts: Pt[]) => ({ type: 'Polygon' as const, coordinates: [[...pts, pts[0]]] })
const room = (id: string, kind: 'room' | 'stair' | 'void' | 'corridor' = 'room', extra: object = {}) => ({ type: 'Feature' as const, geometry: rgeo(ring([0, 0], [4, 0], [4, 2], [0, 2])), properties: { id, building: 'b1', level: 0, kind, name: id === 'a' ? 'Lab' : id, code: 'B.1', color: '#abc', ...extra } })
const door = (id: string, room: string, at: Pt) => ({ type: 'Feature' as const, geometry: { type: 'LineString' as const, coordinates: [[at[0] - 1e-6, at[1]], [at[0] + 1e-6, at[1]]] }, properties: { id, building: 'b1', level: 0, room, width: 0.9 } })
const dev = (id: string, pt: Pt, roomName: string) => ({ type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: pt }, properties: { id, building: 'b1', level: 0, type: 'switch' as const, name: id, ip: '10.0.0.1', status: 'up' as const, room: roomName } })
const put = (items: { id: string; v: unknown }[], mp: Map<string, unknown>) => { mp.clear(); items.forEach((i) => mp.set(i.id, i.v)) }
function seed() {
  ydoc.transact(() => {
    put([{ id: 'b1', v: { id: 'b1', name: 'G', center: P(5, 5), outline: OUT, zoom: 19, floors: [{ level: 0, name: 'L1' }] } }], maps.buildings as never)
    put([room('a'), room('lock', 'room', { locked: true }), room('st', 'stair'), room('vd', 'void')].map((v) => ({ id: v.properties.id, v })), maps.rooms as never)
    put([dev('d1', P(1, 1), 'Lab'), dev('d2', P(3, 1), 'Lab'), dev('d3', P(3, 1), 'Lain')].map((v) => ({ id: v.properties.id, v })), maps.devices as never)
    put([door('o1', 'a', P(0.5, 0)), door('o2', 'a', P(3.5, 2))].map((v) => ({ id: v.properties.id, v })), maps.doors as never)
    ;(maps.links as never as Map<string, unknown>).clear()
  }, 'seed')
}
const D = () => useDataStore.getState().data!
provider.synced = true
provider.disconnect()
seed()
await useDataStore.getState().load()
const S = () => useDataStore.getState()
const cut = { a: P(2, -1), b: P(2, 3) }

describe('splitRooms', () => {
  it('bagian pertama pakai id & sifat; lain id baru, nama (2), tanpa kode; pintu & perangkat mengikuti; satu undo', () => {
    seed()
    const before = JSON.stringify([D().rooms, D().doors, D().devices])
    const [r] = S().splitRooms([{ id: 'a', ...cut }])
    expect(r.ok).toBe(true)
    const ids = r.ok ? r.ids : []
    expect(ids).toHaveLength(2)
    expect(ids[0]).toBe('a')
    const [p1, p2] = ids.map((id) => D().rooms.features.find((f) => f.properties.id === id)!)
    expect(p1.properties.code).toBe('B.1')
    expect(p2.properties).toMatchObject({ name: 'Lab (2)', color: '#abc' })
    expect(p2.properties.code).toBeUndefined()
    // tiap pintu berpindah ke bagian yang tepinya memuat pintu itu
    for (const [id, at] of [['o1', P(0.5, 0)], ['o2', P(3.5, 2)]] as [string, Pt][]) {
      const rm = D().rooms.features.find((f) => f.properties.id === D().doors.features.find((x) => x.properties.id === id)!.properties.room)!
      expect(distToRing(at, rm.geometry.coordinates[0].slice(0, -1) as Pt[])).toBeLessThan(1e-7)
    }
    expect(D().doors.features.find((f) => f.properties.id === 'o1')!.properties.room).not.toBe(D().doors.features.find((f) => f.properties.id === 'o2')!.properties.room)
    const room = (id: string) => D().devices.features.find((f) => f.properties.id === id)!.properties.room
    for (const [id, at] of [['d1', P(1, 1)], ['d2', P(3, 1)]] as [string, Pt][]) {
      const owner = [p1, p2].find((p) => pointInRing(at, p.geometry.coordinates[0].slice(0, -1) as Pt[]))!
      expect(room(id)).toBe(owner.properties.name)
    }
    expect(room('d3')).toBe('Lain')
    undo()
    expect(JSON.stringify([D().rooms, D().doors, D().devices])).toBe(before)
  })
  it('menolak terkunci, tangga, void, tak tertembus; sisanya tetap jalan', () => {
    seed()
    const res = S().splitRooms([{ id: 'lock', ...cut }, { id: 'st', ...cut }, { id: 'vd', ...cut }, { id: 'a', a: P(1, 1), b: P(3, 1) }])
    expect(res.every((r) => !r.ok)).toBe(true)
    expect(res.map((r) => (r.ok ? '' : r.reason)).slice(0, 3)).toEqual([expect.stringContaining('terkunci'), expect.stringContaining('tangga'), expect.stringContaining('void')])
    expect(D().rooms.features).toHaveLength(4)
  })
  it('banyak ruangan = satu undo', () => {
    seed()
    ydoc.transact(() => (maps.rooms as never as Map<string, unknown>).set('c', { ...room('c'), geometry: rgeo(ring([5, 0], [9, 0], [9, 2], [5, 2])) }), 'seed')
    const n = D().rooms.features.length
    const res = S().splitRooms([{ id: 'a', ...cut }, { id: 'c', a: P(7, -1), b: P(7, 3) }])
    expect(res.every((r) => r.ok)).toBe(true)
    expect(D().rooms.features).toHaveLength(n + 2)
    undo()
    expect(D().rooms.features).toHaveLength(n)
  })
})

describe('alat pisau', () => {
  it('cutRooms memilih bagian hasil dan kembali ke alat pilih; tanpa pilihan memotong semua yang ditembus', () => {
    seed()
    useMapStore.setState({ buildingId: 'b1', level: 0 })
    useEditor.setState({ tool: 'split', selectedIds: [], draft: [] })
    useEditor.getState().cutRooms(cut.a, cut.b)
    expect(useEditor.getState().tool).toBe('select')
    expect(useEditor.getState().selectedIds).toHaveLength(2)
    expect(D().rooms.features.length).toBe(5) // terkunci, tangga, void juga tertembus tapi diabaikan saat tanpa pilihan
  })
  it('undo setelah potong: id potongan yang hilang dibuang dari pilihan', () => {
    seed()
    useMapStore.setState({ buildingId: 'b1', level: 0 })
    useEditor.setState({ tool: 'split', selectedIds: ['a'], draft: [] })
    useEditor.getState().cutRooms(cut.a, cut.b)
    expect(useEditor.getState().selectedIds).toHaveLength(2)
    undo()
    expect(D().rooms.features.map((f) => f.properties.id).sort()).toEqual(['a', 'lock', 'st', 'vd'])
    expect(useEditor.getState().selectedIds).toEqual(['a'])
  })
  it('aksi room-split aktif hanya untuk ruangan biasa terpilih dan memasang alat', () => {
    seed()
    const act = splitActions.find((a) => a.id === 'room-split')!
    useEditor.setState({ tool: 'select', selectedIds: ['st'] })
    expect(act.enabled()).toBe(false)
    useEditor.setState({ selectedIds: ['a'] })
    expect(act.enabled()).toBe(true)
    act.run()
    expect(useEditor.getState()).toMatchObject({ tool: 'split', selectedIds: ['a'] })
  })
})

// Regresi: garis potong segaris dengan dinding dalam L → potongan atas dulu berduri nol-luas (titik ganda + sisi balik)
describe('splitPolygon garis potong menyusuri dinding', () => {
  // Titik segaris searah boleh tinggal (sambungan-T dengan bagian tetangga); yang dibuang hanya titik ganda dan duri bolak-balik
  it('potongan bersih tanpa titik ganda/duri, tidak saling menimpa', () => {
    const L: [number, number][] = [[110.4, -7.02], [110.40005430577096, -7.02], [110.40005430577096, -7.019972867943639], [110.40001357644275, -7.019972867943639], [110.40001357644275, -7.019945737696022], [110.4, -7.019945737696022]]
    const y = -7.019972867943639
    const ps = splitPolygon(L, [110.3999, y], [110.4002, y])!
    expect(ps).toHaveLength(2)
    expect(ps.map((r) => r.length).sort()).toEqual([4, 5])
    for (const r of ps) r.forEach((p, i) => {
      const a = r[(i + r.length - 1) % r.length], b = r[(i + 1) % r.length]
      expect(Math.hypot(p[0] - a[0], p[1] - a[1])).toBeGreaterThan(1e-9) // tidak ada titik ganda
      expect((p[0] - a[0]) * (b[0] - p[0]) + (p[1] - a[1]) * (b[1] - p[1])).toBeGreaterThan(-1e-18) // tidak ada duri berbalik arah
    })
    expect(polysOverlap(ps[0], ps[1])).toBe(false)
  })
})

// fast-check CI (seed 789636317): talang ~0,1 mm (= EPS) dari dinding dalam bentuk L → dulu titik potong disisipkan lalu dibuang clean() di satu bagian saja
it('REGRESI: talang sejajar dinding dalam sejauh EPS tidak membuat bagian saling menimpa', () => {
  const poly: [number, number][] = [[110.4, -7.02], [110.40005430577096, -7.02], [110.40005430577096, -7.019972869752383], [110.40001357644275, -7.019972869752383], [110.40001357644275, -7.019945737696022], [110.4, -7.019945737696022]]
  const y = -7.019972868848011
  const pieces = splitPolygon(poly, [110.3999, y], [110.4001, y])!
  expect(pieces.length).toBeGreaterThanOrEqual(2)
  for (let i = 0; i < pieces.length; i++) for (let j = i + 1; j < pieces.length; j++) expect(polysOverlap(pieces[i], pieces[j])).toBe(false)
})

// fast-check 30k (seed -1476160700, 322809119): bagian setipis 0,1 mm / talang 0,025 mm dari dinding → dulu dilaporkan menimpa
it.each([
  [-7.019986433519633, -7.0199864344240055],
  [-7.0199864344240055, -7.019986434197913],
])('REGRESI: talang sangat dekat dinding dalam (dinding %d, talang %d) tidak membuat bagian saling menimpa', (stepY, y) => {
  const poly: [number, number][] = [[110.4, -7.02], [110.40005430577096, -7.02], [110.40005430577096, stepY], [110.40001357644275, stepY], [110.40001357644275, -7.019945737696022], [110.4, -7.019945737696022]]
  const pieces = splitPolygon(poly, [110.3999, y], [110.4001, y])!
  expect(pieces.length).toBeGreaterThanOrEqual(2)
  for (let i = 0; i < pieces.length; i++) for (let j = i + 1; j < pieces.length; j++) expect(polysOverlap(pieces[i], pieces[j])).toBe(false)
  expect(pieces.reduce((s, q) => s + areaM2(q), 0)).toBeLessThanOrEqual(areaM2(poly) + 1e-2)
})
