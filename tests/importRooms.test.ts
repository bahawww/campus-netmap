import { describe, expect, it, vi } from 'vitest'
import { rectRing, type Pt } from '../src/geo'
import { MAX_GEOJSON_FEATURES, parseRoomsGeoJSON } from '../src/importRooms'

const closed = (pts: Pt[]) => [...pts, pts[0]]
const fc = (features: unknown[]) => JSON.stringify({ type: 'FeatureCollection', features })
const polyFeat = (ring: unknown, name?: unknown) => ({
  type: 'Feature',
  properties: name === undefined ? {} : { name },
  geometry: { type: 'Polygon', coordinates: [ring] },
})

const OUT = rectRing([0, 0], [0.002, 0.002])
const HOLE = rectRing([0.0005, 0.0005], [0.0015, 0.0015])
const IN_A = rectRing([0.0001, 0.0001], [0.0004, 0.0004])
const IN_B = rectRing([0.0016, 0.0016], [0.0019, 0.0019])
const OUTSIDE = rectRing([0.01, 0.01], [0.02, 0.02])
const IN_HOLE = rectRing([0.0007, 0.0007], [0.0012, 0.0012])

describe('parseRoomsGeoJSON', () => {
  it('mem-parse Polygon dengan nama opsional dan membuka ring tertutup', () => {
    const r = parseRoomsGeoJSON(fc([
      polyFeat(closed(IN_A).map(([x, y]) => [x, y, 10]), '  Lab 1  '),
      polyFeat(closed(IN_B)),
    ]))
    expect(r.skipped).toBe(0)
    expect(r.rooms).toHaveLength(2)
    expect(r.rooms[0]).toEqual({ pts: IN_A, name: 'Lab 1' })
    expect(r.rooms[1]).toEqual({ pts: IN_B })
  })

  it('mem-parse MultiPolygon menjadi beberapa ruangan', () => {
    const r = parseRoomsGeoJSON(fc([{
      type: 'Feature',
      properties: { name: 'Sayap Timur' },
      geometry: { type: 'MultiPolygon', coordinates: [[closed(IN_A)], [closed(IN_B)]] },
    }]))
    expect(r.skipped).toBe(0)
    expect(r.rooms).toEqual([
      { pts: IN_A, name: 'Sayap Timur' },
      { pts: IN_B, name: 'Sayap Timur' },
    ])
  })

  it('memotong nama melebihi 200 karakter', () => {
    const r = parseRoomsGeoJSON(fc([polyFeat(closed(IN_A), 'A'.repeat(250))]))
    expect(r.rooms[0].name).toHaveLength(200)
  })

  it('melewati fitur non-poligon dan ring tak valid lalu menghitungnya', () => {
    const r = parseRoomsGeoJSON(fc([
      { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [0.0002, 0.0002] } },
      { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: [[0, 0], [1, 1]] } },
      polyFeat([[0, 0], [0.001, 0], [0, 0]]), // < 3 titik setelah dibuka
      polyFeat([[999, 0], [0, 0], [0, 1], [999, 0]]), // lng di luar [-180, 180]
      polyFeat([[0, 95], [0, 0], [1, 0], [0, 95]]), // lat di luar [-90, 90]
      polyFeat([['x', 0], [0, 0], [0, 1], ['x', 0]]), // bukan angka finite
      polyFeat(closed(IN_A), 'Valid'),
    ]))
    expect(r.rooms).toEqual([{ pts: IN_A, name: 'Valid' }])
    expect(r.skipped).toBe(6)
  })

  it('melewati ring di luar denah atau menimpa halaman dalam saat building diberikan', () => {
    const b = { outline: OUT, holes: [HOLE] }
    const r = parseRoomsGeoJSON(fc([
      polyFeat(closed(IN_A), 'Dalam'),
      polyFeat(closed(OUTSIDE), 'Luar'),
      polyFeat(closed(IN_HOLE), 'Lubang'),
    ]), { building: b })
    expect(r.rooms).toEqual([{ pts: IN_A, name: 'Dalam' }])
    expect(r.skipped).toBe(2)
  })

  it('menolak JSON rusak, bukan FeatureCollection, ukuran berlebih, dan fitur berlebih', () => {
    expect(() => parseRoomsGeoJSON('{rusak')).toThrow(/JSON tidak valid/)
    expect(() => parseRoomsGeoJSON(JSON.stringify({ type: 'Feature', properties: {}, geometry: null }))).toThrow(/FeatureCollection/)
    expect(() => parseRoomsGeoJSON(fc([polyFeat(closed(IN_A))]), { maxBytes: 10 })).toThrow(/terlalu besar/i)
    const many = Array.from({ length: MAX_GEOJSON_FEATURES + 1 }, () => polyFeat(closed(IN_A)))
    expect(() => parseRoomsGeoJSON(fc(many))).toThrow(/Terlalu banyak fitur/)
    const bigMulti = fc([{
      type: 'Feature',
      properties: {},
      geometry: { type: 'MultiPolygon', coordinates: Array.from({ length: 5 }, () => [closed(IN_A)]) },
    }])
    expect(() => parseRoomsGeoJSON(bigMulti, { maxFeatures: 3 })).toThrow(/Terlalu banyak fitur/)
  })
})

describe('impor ruangan lewat useDataStore.addRooms', () => {
  it('melewati ruangan di luar gedung dan bisa di-undo dalam satu langkah', async () => {
    vi.stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
    const { useDataStore } = await import('../src/dataStore')
    const { maps, ydoc, provider, undoManager } = await import('../src/collab')

    provider.synced = true
    provider.disconnect()
    ydoc.transact(() => {
      ;(maps.buildings as never as Map<string, unknown>).clear()
      ;(maps.buildings as never as Map<string, unknown>).set('b1', {
        id: 'b1',
        name: 'G',
        center: [0.001, 0.001],
        outline: OUT,
        holes: [HOLE],
        zoom: 19,
        floors: [{ level: 0, name: 'L1' }],
      })
      ;(maps.rooms as never as Map<string, unknown>).clear()
      ;(maps.devices as never as Map<string, unknown>).clear()
      ;(maps.links as never as Map<string, unknown>).clear()
      ;(maps.doors as never as Map<string, unknown>).clear()
    }, 'seed')
    await useDataStore.getState().load()
    undoManager.clear()

    const parsed = parseRoomsGeoJSON(fc([
      polyFeat(closed(IN_A), 'Ruang A'),
      polyFeat(closed(IN_B), 'Ruang B'),
      polyFeat(closed(OUTSIDE), 'Luar'),
      polyFeat(closed(IN_HOLE), 'Lubang'),
      { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [0, 0] } },
    ]))

    const added = useDataStore.getState().addRooms('b1', 0, parsed.rooms)
    const skipped = parsed.skipped + (parsed.rooms.length - added.length)

    expect(added).toHaveLength(2)
    expect(skipped).toBe(3)
    expect(useDataStore.getState().data!.rooms.features.map((f) => f.properties.name)).toEqual(['Ruang A', 'Ruang B'])

    // Satu kali undo membatalkan seluruh impor
    undoManager.undo()
    expect(useDataStore.getState().data!.rooms.features).toHaveLength(0)
  })
})
