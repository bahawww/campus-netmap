import { MercatorCoordinate } from 'maplibre-gl'
import fc from 'fast-check'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { localFrame } from '../src/components/twin3dGeom'
import { mPerDeg, rectRing, type Pt } from '../src/geo'
import { migrateStairs, stairIndex } from '../src/stairs'
import type { Building, Rooms } from '../src/types'

// Regresi dari perbaikan lama yang belum punya uji (lihat docs/invariants.md, "Regresi dari perbaikan lama").
// collab.ts membuka WebSocket saat diimpor: beri location palsu ke port mati (store tetap jalan lokal di Y.Doc)
vi.stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { useDataStore } = await import('../src/dataStore')
const { useEditor, roomsHere, devicesHere } = await import('../src/editorStore')
const { useMapStore } = await import('../src/store')
const { maps, ydoc, provider, undoManager } = await import('../src/collab')
const { useToastStore } = await import('../src/components/ui/Toast')
const { useMetrics, refreshMetrics } = await import('../src/metrics/client')
provider.synced = true

const D = () => useDataStore.getState().data!
const ring = (pts: Pt[]) => [[...pts, pts[0]]]
const OUT = rectRing([0, 0], [0.002, 0.002])
const room = (id: string, level = 0, box: [Pt, Pt] = [[0.0001, 0.0001], [0.0003, 0.0003]]) => ({ type: 'Feature' as const, geometry: { type: 'Polygon' as const, coordinates: ring(rectRing(...box)) }, properties: { id, building: 'b1', level, kind: 'room' as const, name: id } })
const dev = (id: string, pt: Pt, level = 0) => ({ type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: pt }, properties: { id, building: 'b1', level, type: 'switch' as const, name: id, ip: '10.0.0.1', status: 'up' as const, room: '' } })
const put = (items: { id: string; v: unknown }[], m: Map<string, unknown>) => { m.clear(); items.forEach((i) => m.set(i.id, i.v)) }
function seed(rooms: ReturnType<typeof room>[], devices: ReturnType<typeof dev>[], links: unknown[] = []) {
  ydoc.transact(() => {
    put([{ id: 'b1', v: { id: 'b1', name: 'G', center: [0.001, 0.001], outline: OUT, zoom: 19, floors: [{ level: 0, name: 'L1' }, { level: 1, name: 'L2' }] } }], maps.buildings as never)
    put(rooms.map((v) => ({ id: v.properties.id, v })), maps.rooms as never)
    put(devices.map((v) => ({ id: v.properties.id, v })), maps.devices as never)
    put(links.map((v) => ({ id: (v as { id: string }).id, v })), maps.links as never)
    ;(maps.doors as never as Map<string, unknown>).clear()
  }, 'seed')
  useMapStore.setState({ buildingId: 'b1', level: 0 })
  undoManager.clear()
}

seed([room('r0')], [])
await useDataStore.getState().load() // pasang pengamat Yjs → store (dokumen sudah terisi, tanpa fetch)

describe('regresi perbaikan lama', () => {
  it('17a076e: localFrame sama dengan proyeksi Mercator (model = translate(jangkar)·scale(s,−s,s))', () => {
    fc.assert(fc.property(
      fc.double({ min: 110.40, max: 110.46, noNaN: true }), fc.double({ min: -7.08, max: -7.02, noNaN: true }),
      fc.double({ min: -300, max: 300, noNaN: true }), fc.double({ min: -300, max: 300, noNaN: true }),
      (lng, lat, mx, my) => {
        const anchor: Pt = [lng, lat], m = mPerDeg(lat)
        const p: Pt = [lng + mx / m.x, lat + my / m.y]
        const o = MercatorCoordinate.fromLngLat(anchor, 0), s = o.meterInMercatorCoordinateUnits()
        const q = MercatorCoordinate.fromLngLat(p, 0), [lx, ly] = localFrame(anchor)(p)
        // sebelum perbaikan (mPerDeg) meleset ~0,7% ≈ 0,7 m per 100 m; toleransi 1 mm
        expect(Math.abs(o.x + lx * s - q.x) / s).toBeLessThan(1e-3)
        expect(Math.abs(o.y - ly * s - q.y) / s).toBeLessThan(1e-3)
      }), { numRuns: 100 })
  })

  it('7b6d8bb: roomsHere/devicesHere diekspor dan hanya memuat lantai aktif', () => {
    seed([room('a', 0), room('b', 1)], [dev('d0', [0.0002, 0.0002]), dev('d1', [0.0002, 0.0002], 1)])
    expect(roomsHere().map((f) => f.properties.id)).toEqual(['a'])
    expect(devicesHere().map((f) => f.properties.id)).toEqual(['d0'])
    useMapStore.setState({ level: 1 })
    expect(roomsHere().map((f) => f.properties.id)).toEqual(['b'])
    expect(devicesHere().map((f) => f.properties.id)).toEqual(['d1'])
  })

  it('13a280c: tombol Urungkan di toast hanya membatalkan hapusnya sendiri', () => {
    const click = () => { const items = useToastStore.getState().items; items[items.length - 1].action!.onClick() }
    const has = (id: string) => D().rooms.features.some((f) => f.properties.id === id)
    // ada edit lain setelah hapus: jangan batalkan edit itu, hapus tetap berlaku
    seed([room('r1'), room('r2', 0, [[0.0005, 0.0005], [0.0007, 0.0007]])], [])
    useEditor.setState({ editing: true, mode: 'rooms', selectedIds: ['r2'] })
    useEditor.getState().deleteSelected()
    undoManager.stopCapturing()
    useDataStore.getState().updateRoom('r1', { name: 'X' })
    click()
    expect(D().rooms.features.find((f) => f.properties.id === 'r1')!.properties.name).toBe('X')
    expect(has('r2')).toBe(false)
    // tanpa edit lain: hapus dibatalkan
    seed([room('r1'), room('r2', 0, [[0.0005, 0.0005], [0.0007, 0.0007]])], [])
    useEditor.setState({ editing: true, mode: 'rooms', selectedIds: ['r2'] })
    useEditor.getState().deleteSelected()
    expect(has('r2')).toBe(false)
    click()
    expect(has('r2')).toBe(true)
  })

  it('81d712c: nudge ruangan beserta perangkat di dalamnya menggeser perangkat sekali, bukan dua kali', () => {
    seed([room('r1')], [dev('in', [0.0002, 0.0002]), dev('out', [0.0015, 0.0015])])
    useEditor.setState({ editing: true, mode: 'rooms', selectedIds: ['r1', 'in', 'out'] })
    const at = (id: string) => D().devices.features.find((f) => f.properties.id === id)!.geometry.coordinates as Pt
    const rx = () => D().rooms.features[0].geometry.coordinates[0][0][0]
    const [r0, i0, o0] = [rx(), at('in')[0], at('out')[0]]
    useEditor.getState().nudge(1, 0)
    const dr = rx() - r0
    expect(dr).toBeGreaterThan(0)
    expect(at('in')[0] - i0).toBeCloseTo(dr, 12) // ikut ruangan, tidak dobel
    expect(at('out')[0] - o0).toBeCloseTo(dr, 12) // perangkat bebas ikut tergeser sekali
  })

  it('b9bee66: straightenLink meluruskan titik belok nyaris lurus (<1,5 m) saja', () => {
    const m = mPerDeg(0.001)
    const a: Pt = [0.0002, 0.0002], b: Pt = [0.0012, 0.0012]
    // via1: 1 m melenceng ke timur dari a, jauh ke utara → x ikut a; via2: 5 m melenceng → tetap
    const v1: Pt = [a[0] + 1 / m.x, a[1] + 20 / m.y], v2: Pt = [v1[0] + 5 / m.x, v1[1] + 20 / m.y]
    seed([], [dev('A', a), dev('B', b)], [{ id: 'l1', a: 'A', b: 'B', kind: 'lan', via: [v1, v2] }])
    useDataStore.getState().straightenLink('l1')
    const via = D().links.find((l) => l.id === 'l1')!.via!
    expect(via[0]).toEqual([a[0], v1[1]])
    expect(via[1]).toEqual(v2)
  })
})

describe('regresi migrasi tangga', () => {
  const B: Building = { id: 'b1', name: 'G', center: [0, 0], outline: rectRing([0, 0], [1, 1]), zoom: 19, floors: [{ level: 0, name: 'L1' }, { level: 1, name: 'L2' }] }
  const flight = (id: string, level: number, box: [Pt, Pt]) => ({
    type: 'Feature' as const, geometry: { type: 'Polygon' as const, coordinates: ring(rectRing(...box)) },
    properties: { id, building: 'b1', level, kind: 'stair', name: '', stair: 's', seq: level } as unknown as Rooms['features'][number]['properties'],
  })
  it('081475f: salinan lantai yang selisih beberapa cm tetap satu tangga lurus', () => {
    fc.assert(fc.property(fc.double({ min: -2e-7, max: 2e-7, noNaN: true }), fc.double({ min: -2e-7, max: 2e-7, noNaN: true }), (dx, dy) => {
      const out = migrateStairs([flight('a', 0, [[0, 0], [0.0004, 0.0002]]), flight('b', 1, [[dx, dy], [0.0004 + dx, 0.0002 + dy]])], [B])
      const groups = [...stairIndex(out).values()]
      expect(groups).toHaveLength(1)
      expect(groups[0].map((f) => f.properties.shape ?? 'straight')).toEqual(['straight', 'straight'])
    }), { numRuns: 60 })
  })
  it('081475f: lajur berdampingan (tak bertumpuk) tetap U', () => {
    const out = migrateStairs([flight('a', 0, [[0, 0], [0.0004, 0.0002]]), flight('b', 1, [[0, 0.0002], [0.0004, 0.0004]])], [B])
    expect([...stairIndex(out).values()][0].map((f) => f.properties.shape)).toEqual(['u', 'u'])
  })
})

describe('ba29861: metrik coba lagi tiap 5 detik saat polling gagal', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' }) })
  it('gagal → ulang setelah 5 dtk (bukan 30), satu timer saja, dan berhenti saat berhasil', async () => {
    vi.useFakeTimers()
    let ok = false
    const f = vi.fn(async () => (ok ? { ok: true, status: 200, headers: new Headers(), json: async () => ({ source: 'snmp' }) } : { ok: false, status: 503, headers: new Headers(), json: async () => ({}) }))
    vi.stubGlobal('fetch', f)
    await refreshMetrics(); await refreshMetrics() // dua kegagalan beruntun tidak menumpuk timer
    expect(useMetrics.getState().error).toMatch(/503/)
    const n1 = f.mock.calls.length
    await vi.advanceTimersByTimeAsync(4_900)
    expect(f.mock.calls.length).toBe(n1)
    await vi.advanceTimersByTimeAsync(200)
    expect(f.mock.calls.length).toBeGreaterThan(n1) // coba lagi
    const n2 = f.mock.calls.length
    ok = true
    await vi.advanceTimersByTimeAsync(5_100)
    expect(f.mock.calls.length).toBeGreaterThan(n2)
    await vi.advanceTimersByTimeAsync(20_000)
    const n3 = f.mock.calls.length
    await vi.advanceTimersByTimeAsync(20_000)
    expect(f.mock.calls.length).toBe(n3) // sukses: tak ada percobaan ulang lagi
    expect(useMetrics.getState().error).toBeUndefined()
  })
})
