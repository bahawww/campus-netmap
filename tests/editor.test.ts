import { describe, expect, it, vi } from 'vitest'
import { pointInBuilding, inBuilding, rectRing, type Pt } from '../src/geo'

// collab.ts membuka WebSocket saat diimpor: beri location palsu ke port mati (store tetap jalan lokal di Y.Doc)
vi.stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { useDataStore } = await import('../src/dataStore')
const { useEditor } = await import('../src/editorStore')
const { useMapStore } = await import('../src/store')
const { maps, ydoc, provider } = await import('../src/collab')

// outline 0..0.002 dengan halaman dalam di tengah (pusat jatuh di lubang)
const OUT = rectRing([0, 0], [0.002, 0.002])
const HOLE = rectRing([0.0005, 0.0005], [0.0015, 0.0015])
const ring = (pts: Pt[]) => [[...pts, pts[0]]]
const room = (id: string, locked?: boolean) => ({ type: 'Feature' as const, geometry: { type: 'Polygon' as const, coordinates: ring(rectRing([0.0001, 0.0001], [0.0003, 0.0003])) }, properties: { id, building: 'b1', level: 0, kind: 'room' as const, name: 'Lab', ...(locked ? { locked } : {}) } })
const dev = (id: string, pt: Pt) => ({ type: 'Feature' as const, geometry: { type: 'Point' as const, coordinates: pt }, properties: { id, building: 'b1', level: 0, type: 'switch' as const, name: id, ip: '10.0.0.1', status: 'up' as const, room: '' } })

// Isi dokumen Yjs langsung; load() lalu memasang pengamat yang mengisi store dari dokumen itu
const put = (items: { id: string; v: unknown }[], m: Map<string, unknown>) => { m.clear(); items.forEach((i) => m.set(i.id, i.v)) }
function seed() {
  ydoc.transact(() => {
    put([{ id: 'b1', v: { id: 'b1', name: 'G', center: [0.001, 0.001], outline: OUT, holes: [HOLE], zoom: 19, floors: [{ level: 0, name: 'L1' }] } }], maps.buildings as never)
    put([room('r1', true), room('r2')].map((v) => ({ id: v.properties.id, v })), maps.rooms as never)
    put([dev('d1', [0.0018, 0.0018]), dev('d2', [0.0018, 0.0012])].map((v) => ({ id: v.properties.id, v })), maps.devices as never)
    ;(maps.links as never as Map<string, unknown>).clear()
    ;(maps.doors as never as Map<string, unknown>).clear()
  }, 'seed')
}
const D = () => useDataStore.getState().data!

provider.synced = true // tanpa server: anggap sudah sinkron
provider.disconnect()
seed()
await useDataStore.getState().load()

describe('pointInBuilding', () => {
  it('pusat di halaman dalam: titik pengganti tetap di dalam gedung', () => {
    const b = { outline: OUT, holes: [HOLE] }
    const p = pointInBuilding(b)!
    expect(p).not.toBeNull()
    expect(inBuilding(p, b)).toBe(true)
  })
})

describe('editor store', () => {
  it('moveDevices semua atau tidak sama sekali', () => {
    seed()
    const before = JSON.stringify(D().devices)
    expect(useDataStore.getState().moveDevices([['d1', [0.0018, 0.0019]], ['d2', [0.5, 0.5]]])).toBe(false)
    expect(JSON.stringify(D().devices)).toBe(before)
    expect(useDataStore.getState().moveDevices([['d1', [0.0018, 0.0019]], ['d2', [0.0018, 0.0013]]])).toBe(true)
    expect(D().devices.features[0].geometry.coordinates).toEqual([0.0018, 0.0019])
  })

  it('updateRoom: terkunci menolak ubahan, tetap boleh buka kunci', () => {
    seed()
    useDataStore.getState().updateRoom('r1', { name: 'X' })
    expect(D().rooms.features[0].properties.name).toBe('Lab')
    useDataStore.getState().updateRoom('r1', { locked: undefined })
    useDataStore.getState().updateRoom('r1', { name: 'X' })
    expect(D().rooms.features[0].properties.name).toBe('X')
  })

  it('nudge melewati ruangan terkunci dan memberi catatan', () => {
    seed()
    useMapStore.setState({ buildingId: 'b1', level: 0 })
    useEditor.setState({ editing: true, mode: 'rooms', selectedIds: ['r1', 'r2'] })
    const x = (id: string) => D().rooms.features.find((f) => f.properties.id === id)!.geometry.coordinates[0][0][0]
    const [x1, x2] = [x('r1'), x('r2')]
    useEditor.getState().nudge(1, 0)
    expect(x('r1')).toBe(x1)
    expect(x('r2')).toBeGreaterThan(x2)
    expect(useEditor.getState().notice).toMatch(/terkunci dilewati/)
  })
})
