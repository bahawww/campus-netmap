import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { stubGlobal } from '../helpers/jestCompat'
import { dedupRing, fitsBuilding, isSimpleRing, mPerDeg, open, rectRing, type Pt } from '../../src/geo'

stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { useDataStore } = require('../../src/dataStore')
const { maps, provider, undoManager, ydoc } = require('../../src/collab')

const m = mPerDeg(-7.05)
const P = (x: number, y: number): Pt => [110.43 + x / m.x, -7.05 + y / m.y]

// Denah gedung berbentuk U (cekung): dua lengan lebar 4 m di kiri (0..4) dan kanan (12..16), dasar (0..16, 0..4), takik terbuka di (4..12, 4..12)
const U_OUTLINE: Pt[] = [
  P(0, 0),
  P(16, 0),
  P(16, 12),
  P(12, 12),
  P(12, 4),
  P(4, 4),
  P(4, 12),
  P(0, 12),
]

const BOWTIE: Pt[] = [P(0, 0), P(6, 6), P(6, 0), P(0, 6)]

function seed(outline: Pt[] = U_OUTLINE) {
  ydoc.transact(() => {
    ;(maps.buildings as never as Map<string, unknown>).clear()
    ;(maps.rooms as never as Map<string, unknown>).clear()
    ;(maps.devices as never as Map<string, unknown>).clear()
    ;(maps.links as never as Map<string, unknown>).clear()
    ;(maps.doors as never as Map<string, unknown>).clear()
    ;(maps.views as never as Map<string, unknown>).clear()
    ;(maps.buildings as never as Map<string, unknown>).set('b1', {
      id: 'b1',
      name: 'Gedung U',
      center: P(8, 6),
      outline,
      zoom: 19,
      floors: [{ level: 0, name: 'L1' }],
    })
  }, 'seed')
  undoManager.clear()
}

provider.synced = true
provider.disconnect()

beforeAll(async () => {
  seed()
  await useDataStore.getState().load()
})

const S = () => useDataStore.getState()

describe('validitas poligon', () => {
  beforeEach(() => {
    seed()
  })

  it('fitsBuilding menolak ruangan yang sudutnya di dalam gedung U tetapi sisinya melintasi takik cekung', () => {
    const bridging = rectRing(P(2, 6), P(14, 10))
    expect(fitsBuilding(bridging, { outline: U_OUTLINE })).toBe(false)

    const insideLeftArm = rectRing(P(0.5, 5), P(3.5, 11))
    expect(fitsBuilding(insideLeftArm, { outline: U_OUTLINE })).toBe(true)

    const added = S().addRooms('b1', 0, [{ pts: bridging, name: 'Bridging' }])
    expect(added).toEqual([])
    const valid = S().addRooms('b1', 0, [{ pts: insideLeftArm, name: 'Left Arm' }])
    expect(valid).toHaveLength(1)
    expect(S().canPlace([[valid[0], bridging]])).toBe(false)
    expect(S().canPlace([[valid[0], insideLeftArm]])).toBe(true)
  })

  it('poligon dasi kupu-kupu (self-intersecting) ditolak oleh isSimpleRing, addBuilding, canPlace, setOutline, addHole, dan addRooms', () => {
    expect(isSimpleRing(BOWTIE)).toBe(false)
    expect(S().addBuilding('Bowtie', BOWTIE)).toBeNull()
    expect(S().addRooms('b1', 0, [{ pts: BOWTIE, name: 'Bad' }])).toEqual([])
    expect(S().addHole('b1', BOWTIE)).toBe(false)
    expect(S().setOutline('b1', BOWTIE)).toBe(false)

    const [rid] = S().addRooms('b1', 0, [{ pts: rectRing(P(1, 1), P(3, 3)), name: 'Ok' }])
    expect(S().canPlace([[rid, BOWTIE]])).toBe(false)
  })

  it('setOutline tanpa carry menegakkan ringInRing untuk ruangan dan lubang', () => {
    const bOutline = rectRing(P(0, 0), P(20, 20))
    seed(bOutline)
    const [rid] = S().addRooms('b1', 0, [{ pts: rectRing(P(2, 6), P(14, 10)), name: 'Span' }])
    expect(rid).toBeTruthy()
    // Takik U memotong ruangan Span meski keempat sudut Span berada di dalam U
    expect(S().setOutline('b1', U_OUTLINE)).toBe(false)

    // Lubang di area (5..11, 5..11) yang sudutnya tetap di dalam tetapi terpotong oleh U
    seed(bOutline)
    expect(S().addHole('b1', rectRing(P(5, 5), P(11, 11)))).toBe(true)
    expect(S().setOutline('b1', U_OUTLINE)).toBe(false)
  })

  it('ruangan warisan public/data/rooms.geojson dengan simpul berurutan ganda tetap dianggap valid', () => {
    const raw = JSON.parse(readFileSync(resolve(__dirname, '../../public/data/rooms.geojson'), 'utf8')) as {
      features: { properties: { id: string; name: string }; geometry: { coordinates: Pt[][] } }[]
    }
    const legacyDupIds = ['r-mv5797af46wd0', 'r-mv57qxpravlf0', 'r-mv58c5aqaj8r0', 'r-mv58eaytdv7i0']
    for (const id of legacyDupIds) {
      const f = raw.features.find((x) => x.properties.id === id)
      expect(f).toBeDefined()
      const ring = open(f!.geometry.coordinates[0])
      expect(dedupRing(ring).length).toBeLessThan(ring.length)
      expect(isSimpleRing(ring)).toBe(true)
    }
  })

  it('importAll membuang ruangan/gedung tidak sederhana dan memangkas kabel/pintu yatim', () => {
    const goodOutline = rectRing(P(0, 0), P(20, 20))
    const goodRoom = rectRing(P(1, 1), P(5, 5))
    S().importAll({
      buildings: [
        { id: 'b1', name: 'Good', center: P(10, 10), outline: goodOutline, zoom: 19, floors: [{ level: 0, name: 'L1' }] },
        { id: 'bBad', name: 'Bowtie', center: P(10, 10), outline: BOWTIE, zoom: 19, floors: [{ level: 0, name: 'L1' }] },
      ],
      rooms: {
        type: 'FeatureCollection',
        features: [
          { type: 'Feature', properties: { id: 'rOk', building: 'b1', level: 0, kind: 'room', name: 'Ok' }, geometry: { type: 'Polygon', coordinates: [[...goodRoom, goodRoom[0]]] } },
          { type: 'Feature', properties: { id: 'rBow', building: 'b1', level: 0, kind: 'room', name: 'Bad' }, geometry: { type: 'Polygon', coordinates: [[...BOWTIE, BOWTIE[0]]] } },
          { type: 'Feature', properties: { id: 'rOrphan', building: 'bBad', level: 0, kind: 'room', name: 'Orphan' }, geometry: { type: 'Polygon', coordinates: [[...goodRoom, goodRoom[0]]] } },
        ],
      },
      devices: {
        type: 'FeatureCollection',
        features: [
          { type: 'Feature', properties: { id: 'd1', building: 'b1', level: 0, type: 'ap', name: 'AP1', ip: '10.0.1.10', status: 'up', room: 'Ok' }, geometry: { type: 'Point', coordinates: P(2, 2) } },
          { type: 'Feature', properties: { id: 'd2', building: 'bBad', level: 0, type: 'ap', name: 'AP2', ip: '10.0.1.11', status: 'up', room: '' }, geometry: { type: 'Point', coordinates: P(3, 3) } },
        ],
      },
      links: [{ id: 'lBad', a: 'd1', b: 'd2', kind: 'utp' }, { id: 'lSelf', a: 'd1', b: 'd1', kind: 'utp' }],
      doors: {
        type: 'FeatureCollection',
        features: [
          { type: 'Feature', properties: { id: 'drOk', building: 'b1', level: 0, room: 'rOk', width: 0.9 }, geometry: { type: 'LineString', coordinates: [P(1, 2), P(1, 2.9)] } },
          { type: 'Feature', properties: { id: 'drBad', building: 'b1', level: 0, room: 'rBow', width: 0.9 }, geometry: { type: 'LineString', coordinates: [P(1, 2), P(1, 2.9)] } },
        ],
      },
      views: [],
    })
    const d = S().data!
    expect(d.buildings.map((b) => b.id)).toEqual(['b1'])
    expect(d.rooms.features.map((r) => r.properties.id)).toEqual(['rOk'])
    expect(d.devices.features.map((dv) => dv.properties.id)).toEqual(['d1'])
    expect(d.doors.features.map((dr) => dr.properties.id)).toEqual(['drOk'])
    expect(d.links).toEqual([])
  })
})
