import { stubGlobal } from '../helpers/jestCompat'
import fc from 'fast-check'
import { MercatorCoordinate } from 'maplibre-gl'
import { distM, mPerDeg, rectAround, rectRing, type Pt } from '../../src/geo'
import { fromLocal, localFrame } from '../../src/components/twin3dGeom'
import { migrateStairs, needsStairMigration, stairIndex } from '../../src/stairs'
import { belowRoomsOf, categoryOf, voidRingsOf, type LayerCat } from '../../src/editorLayers'
import type { Building, Rooms } from '../../src/types'

// collab.ts membuka WebSocket saat diimpor: arahkan ke port mati, store tetap jalan lokal di Y.Doc
stubGlobal('location', { protocol: 'http:', host: '127.0.0.1:1' })
const { useDataStore } = require('../../src/dataStore')
const { useEditor, roomsHere, devicesHere, view } = require('../../src/editorStore')
const { coreActions } = require('../../src/editorCoreActions')
const { useMapStore } = require('../../src/store')
const { maps, provider, undoManager, ydoc } = require('../../src/collab')
provider.synced = true
provider.disconnect()

type Room = Rooms['features'][number]
const RUNS = 120
const close = (pts: Pt[]): Pt[] => [...pts, pts[0]]
const put = (items: { id: string; v: unknown }[], m: Map<string, unknown>) => {
  m.clear()
  items.forEach((i) => m.set(i.id, i.v))
}

const mkRoom = (id: string, building: string, level: number, ring: Pt[], props: Record<string, unknown> = {}): Room => ({
  type: 'Feature',
  geometry: { type: 'Polygon', coordinates: [close(ring)] },
  properties: { id, building, level, kind: 'room', name: id, ...props } as Room['properties'],
})

const mkDev = (id: string, building: string, level: number, pt: Pt) => ({
  type: 'Feature' as const,
  geometry: { type: 'Point' as const, coordinates: pt },
  properties: { id, building, level, type: 'switch' as const, name: id, ip: '10.0.0.1', status: 'up' as const, room: '' },
})

async function seedBase(rooms: Room[] = [], devices: ReturnType<typeof mkDev>[] = []) {
  const outline = rectAround([110.43, -7.05], 60, 60)
  const b1: Building = {
    id: 'b1',
    name: 'Gedung 1',
    center: [110.43, -7.05],
    outline,
    zoom: 19,
    floors: [{ level: 0, name: 'L1' }, { level: 1, name: 'L2' }],
  }
  const b2: Building = {
    id: 'b2',
    name: 'Gedung 2',
    center: [110.432, -7.05],
    outline: rectAround([110.432, -7.05], 40, 40),
    zoom: 19,
    floors: [{ level: 0, name: 'L1' }, { level: 1, name: 'L2' }],
  }
  ydoc.transact(() => {
    put([{ id: 'b1', v: b1 }, { id: 'b2', v: b2 }], maps.buildings as never)
    put(rooms.map((v) => ({ id: v.properties.id, v })), maps.rooms as never)
    put(devices.map((v) => ({ id: v.properties.id, v })), maps.devices as never)
    ;(maps.links as never as Map<string, unknown>).clear()
    ;(maps.doors as never as Map<string, unknown>).clear()
    ;(maps.pins as never as Map<string, unknown>).clear()
    ;(maps.views as never as Map<string, unknown>).clear()
  }, 'seed')
  await useDataStore.getState().load()
  useMapStore.setState({ buildingId: 'b1', level: 0 })
  undoManager.clear()
}

beforeAll(async () => {
  await seedBase()
})

describe('regresi bug terdahulu (properti)', () => {
  it('17a076e: round-trip building->local->lngLat meleset < 1 cm untuk koordinat acak di Indonesia (lat -11..6)', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 95, max: 141, noNaN: true }),
        fc.double({ min: -11, max: 6, noNaN: true }),
        fc.double({ min: -250, max: 250, noNaN: true }),
        fc.double({ min: -250, max: 250, noNaN: true }),
        (lng, lat, mx, my) => {
          const anchor: Pt = [lng, lat]
          const m = mPerDeg(lat)
          const p: Pt = [lng + mx / m.x, lat + my / m.y]
          const local = localFrame(anchor)(p)
          const roundTrip = fromLocal(anchor)(local)
          expect(distM(p, roundTrip)).toBeLessThan(0.01)
        },
      ),
      { numRuns: RUNS },
    )
  })

  it('17a076e: localFrame mendarat persis di koordinat Mercator peta (meleset < 1 cm, gedung 250 m)', () => {
    // kontrak render: model = translate(jangkar)·scale(s, −s, s); mPerDeg lama meleset ~0,7 m per 100 m utara-selatan
    fc.assert(
      fc.property(
        fc.double({ min: 95, max: 141, noNaN: true }),
        fc.double({ min: -11, max: 6, noNaN: true }),
        fc.double({ min: -250, max: 250, noNaN: true }),
        fc.double({ min: -250, max: 250, noNaN: true }),
        (lng, lat, mx, my) => {
          const anchor: Pt = [lng, lat]
          const m = mPerDeg(lat)
          const p: Pt = [lng + mx / m.x, lat + my / m.y]
          const [x, y] = localFrame(anchor)(p)
          const o = MercatorCoordinate.fromLngLat(anchor, 0), s = o.meterInMercatorCoordinateUnits()
          const q = MercatorCoordinate.fromLngLat(p, 0)
          expect(Math.abs(o.x + x * s - q.x) / s).toBeLessThan(0.01)
          expect(Math.abs(o.y - y * s - q.y) / s).toBeLessThan(0.01)
        },
      ),
      { numRuns: RUNS },
    )
  })

  it('081475f: migrasi tangga memperlakukan salinan antar lantai yang bertumpuk >= 50% (selisih beberapa cm) sebagai satu tangga lurus', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 95, max: 141, noNaN: true }),
        fc.double({ min: -11, max: 6, noNaN: true }),
        fc.double({ min: 1.5, max: 4, noNaN: true }),
        fc.double({ min: 3, max: 8, noNaN: true }),
        fc.integer({ min: 2, max: 4 }),
        fc.array(
          fc.tuple(
            fc.double({ min: -0.25, max: 0.25, noNaN: true }),
            fc.double({ min: -0.25, max: 0.25, noNaN: true }),
          ),
          { minLength: 4, maxLength: 4 },
        ),
        (lng, lat, wM, hM, nFloors, jitters) => {
          const m = mPerDeg(lat)
          const b: Building = {
            id: 'b1',
            name: 'G',
            center: [lng, lat],
            outline: rectAround([lng, lat], 40, 40),
            zoom: 19,
            floors: Array.from({ length: nFloors }, (_, i) => ({ level: i, name: `L${i + 1}` })),
          }
          const rooms: Room[] = Array.from({ length: nFloors }, (_, lv) => {
            const [dxM, dyM] = jitters[lv]
            // Geser mulai lantai 1; lantai 0 pakai titik dasar supaya salinan tetap bertumpuk >= 50%
            const ox = lv === 0 ? 0 : dxM / m.x
            const oy = lv === 0 ? 0 : dyM / m.y
            const ring = rectRing([lng + ox, lat + oy], [lng + ox + wM / m.x, lat + oy + hM / m.y])
            return mkRoom(`s-${lv}`, 'b1', lv, ring, { kind: 'stair', stair: 'st-1', seq: lv })
          })
          const out = migrateStairs(rooms, [b])
          expect(needsStairMigration(out)).toBe(false)
          const idx = stairIndex(out)
          expect(idx.size).toBe(1)
          const copies = [...idx.values()][0]
          expect(copies).toHaveLength(nFloors)
          expect(copies.every((f) => f.properties.shape === undefined)).toBe(true)
        },
      ),
      { numRuns: RUNS },
    )
  })

  it('081475f: migrasi tangga memperlakukan lajur berdampingan (irisan < 50%) sebagai tangga U', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 110.4, max: 110.46, noNaN: true }),
        fc.double({ min: -7.08, max: -7.02, noNaN: true }),
        fc.double({ min: 1.5, max: 3, noNaN: true }),
        fc.double({ min: 3, max: 6, noNaN: true }),
        (lng, lat, wM, hM) => {
          const m = mPerDeg(lat)
          const b: Building = {
            id: 'b1',
            name: 'G',
            center: [lng, lat],
            outline: rectAround([lng, lat], 40, 40),
            zoom: 19,
            floors: [{ level: 0, name: 'L1' }, { level: 1, name: 'L2' }],
          }
          const r0 = rectRing([lng, lat], [lng + wM / m.x, lat + hM / m.y])
          const r1 = rectRing([lng + wM / m.x, lat], [lng + (2 * wM) / m.x, lat + hM / m.y])
          const out = migrateStairs(
            [
              mkRoom('s0', 'b1', 0, r0, { kind: 'stair', stair: 'st-u', seq: 0 }),
              mkRoom('s1', 'b1', 1, r1, { kind: 'stair', stair: 'st-u', seq: 1 }),
            ],
            [b],
          )
          const copies = [...stairIndex(out).values()][0]
          expect(copies.every((f) => f.properties.shape === 'u')).toBe(true)
        },
      ),
      { numRuns: 50 },
    )
  })

  it('importAll kampus kosong (tanpa gedung) tidak melempar dan menghasilkan 0 gedung', () => {
    const empty = { buildings: [], rooms: { type: 'FeatureCollection', features: [] }, devices: { type: 'FeatureCollection', features: [] }, links: [] }
    expect(() => useDataStore.getState().importAll(empty as never)).not.toThrow()
    expect(useDataStore.getState().data!.buildings).toHaveLength(0)
  })

  it('81d712c: importAll dengan JSON parsial/lama acak tidak pernah melempar dan selalu menghasilkan bentuk data valid', () => {
    const arbFloorLevels = fc.uniqueArray(fc.integer({ min: 0, max: 6 }), { minLength: 1, maxLength: 4 })
    const arbPartialBuilding = fc.record({
      id: fc.stringMatching(/^[a-z][a-z0-9]{1,5}$/),
      name: fc.string({ minLength: 1, maxLength: 12 }),
      center: fc.tuple(fc.double({ min: 110.4, max: 110.46, noNaN: true }), fc.double({ min: -7.08, max: -7.02, noNaN: true })),
      hasOutline: fc.boolean(),
      levels: arbFloorLevels,
      shuffleFloors: fc.boolean(),
    })

    const arbPartialData = fc
      .tuple(
        fc.array(arbPartialBuilding, { minLength: 1, maxLength: 3 }),
        fc.boolean(), // legacy single building vs array
        fc.array(
          fc.record({
            omitId: fc.boolean(),
            omitBuilding: fc.boolean(),
            bIdx: fc.integer({ min: 0, max: 2 }),
            lIdx: fc.integer({ min: 0, max: 3 }),
            legacyStair: fc.boolean(),
          }),
          { maxLength: 5 },
        ),
        fc.array(
          fc.record({
            id: fc.stringMatching(/^d-[a-z0-9]{1,5}$/),
            omitBuilding: fc.boolean(),
            bIdx: fc.integer({ min: 0, max: 2 }),
            lIdx: fc.integer({ min: 0, max: 3 }),
          }),
          { maxLength: 4 },
        ),
        fc.boolean(), // omit links
        fc.boolean(), // omit doors
        fc.boolean(), // omit pins
        fc.boolean(), // include views with stale bid
      )
      .map(([rawBuildings, singleBuilding, rawRooms, rawDevices, omitLinks, omitDoors, omitPins, hasViews]) => {
        // Pastikan id gedung unik
        const seen = new Set<string>()
        const buildings = rawBuildings
          .map((rb, idx) => {
            let id = rb.id
            while (seen.has(id)) id = `${rb.id}${idx}`
            seen.add(id)
            const sorted = [...rb.levels].sort((a, b) => a - b)
            const levels = rb.shuffleFloors ? [...sorted].reverse() : sorted
            const floors = levels.map((lv, i) => ({ level: lv, name: `L${i + 1}` }))
            const b: Record<string, unknown> = {
              id,
              name: rb.name,
              center: rb.center,
              zoom: 19,
              floors,
            }
            if (rb.hasOutline) b.outline = rectAround(rb.center as Pt, 30, 30)
            return b
          })
          .slice(0, singleBuilding ? 1 : rawBuildings.length)

        const rooms = rawRooms.map((rr, i) => {
          const b = buildings[rr.bIdx % buildings.length]
          const fls = b.floors as { level: number }[]
          const lv = fls[rr.lIdx % fls.length].level
          const c = b.center as Pt
          const props: Record<string, unknown> = {
            level: lv,
            kind: rr.legacyStair ? 'stair' : 'room',
            name: `R${i}`,
          }
          if (!rr.omitId) props.id = `room-${i}`
          if (!rr.omitBuilding) props.building = b.id
          if (rr.legacyStair) {
            props.stair = `st-${i}`
            props.seq = 0
          }
          return {
            type: 'Feature',
            geometry: { type: 'Polygon', coordinates: [close(rectAround(c, 4, 4))] },
            properties: props,
          }
        })

        const devices = rawDevices.map((rd, i) => {
          const b = buildings[rd.bIdx % buildings.length]
          const fls = b.floors as { level: number }[]
          const lv = fls[rd.lIdx % fls.length].level
          const props: Record<string, unknown> = {
            id: `${rd.id}-${i}`,
            level: lv,
            type: 'switch',
            name: `SW-${i}`,
            ip: `10.0.0.${i + 1}`,
            status: 'up',
            room: '',
          }
          if (!rd.omitBuilding) props.building = b.id
          return {
            type: 'Feature',
            geometry: { type: 'Point', coordinates: b.center as Pt },
            properties: props,
          }
        })

        const payload: Record<string, unknown> = {
          buildings: singleBuilding ? buildings[0] : buildings,
          rooms: { type: 'FeatureCollection', features: rooms },
          devices: { type: 'FeatureCollection', features: devices },
        }
        if (!omitLinks) payload.links = []
        if (!omitDoors) payload.doors = { type: 'FeatureCollection', features: [] }
        if (!omitPins) payload.pins = []
        if (hasViews) {
          payload.views = [
            { id: 'v-ok', name: 'OK', bid: buildings[0].id, center: buildings[0].center, zoom: 18, pitch: 45, bearing: 0, explode: 1, mode: 'terurai' },
            { id: 'v-stale', name: 'Basi', bid: 'tidak-ada', center: [110.43, -7.05], zoom: 18, pitch: 45, bearing: 0, explode: 1, mode: 'terurai' },
          ]
        }
        return payload
      })

    fc.assert(
      fc.property(arbPartialData, (partial) => {
        expect(() => useDataStore.getState().importAll(partial as never)).not.toThrow()
        const out = useDataStore.getState().data!
        expect(Array.isArray(out.buildings)).toBe(true)
        expect(out.buildings.length).toBeGreaterThanOrEqual(1)
        const bids = new Set(out.buildings.map((b) => b.id))
        for (const b of out.buildings) {
          expect(Array.isArray(b.outline)).toBe(true)
          expect(b.outline.length).toBeGreaterThanOrEqual(4)
          expect(b.floors.map((f) => f.level)).toEqual(b.floors.map((_, i) => i))
        }
        expect(out.rooms.type).toBe('FeatureCollection')
        for (const r of out.rooms.features) {
          expect(typeof r.properties.id).toBe('string')
          expect(r.properties.id.length).toBeGreaterThan(0)
          expect(bids.has(r.properties.building)).toBe(true)
        }
        expect(needsStairMigration(out.rooms.features)).toBe(false)
        expect(out.devices.type).toBe('FeatureCollection')
        for (const d of out.devices.features) {
          expect(bids.has(d.properties.building)).toBe(true)
        }
        expect(Array.isArray(out.links)).toBe(true)
        expect(out.doors.type).toBe('FeatureCollection')
        expect(Array.isArray(out.doors.features)).toBe(true)
        for (const v of out.views ?? []) {
          expect(!v.bid || bids.has(v.bid)).toBe(true)
        }
      }),
      { numRuns: 80 },
    )
  })

  it('81d712c: nudge n kali menggeser ruangan dan perangkat di dalamnya tepat n x step', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 1, max: 6 }),
        fc.double({ min: -1.5, max: 1.5, noNaN: true }).filter((v) => Math.abs(v) > 0.05),
        fc.double({ min: -1.5, max: 1.5, noNaN: true }).filter((v) => Math.abs(v) > 0.05),
        async (n, dxM, dyM) => {
          const o: Pt = [110.43, -7.05]
          const m = mPerDeg(o[1])
          const P = (x: number, y: number): Pt => [o[0] + x / m.x, o[1] + y / m.y]
          await seedBase(
            [mkRoom('r1', 'b1', 0, rectRing(P(-12, -12), P(-2, -2)))],
            [mkDev('in', 'b1', 0, P(-7, -7)), mkDev('out', 'b1', 0, P(10, 10))],
          )
          view.center = o
          useEditor.setState({ editing: true, mode: 'rooms', selectedIds: ['r1', 'in', 'out'] })

          const D = () => useDataStore.getState().data!
          const roomPt = () => D().rooms.features.find((f) => f.properties.id === 'r1')!.geometry.coordinates[0][0] as Pt
          const devPt = (id: string) => D().devices.features.find((f) => f.properties.id === id)!.geometry.coordinates as Pt

          const r0 = roomPt()
          const i0 = devPt('in')
          const o0 = devPt('out')

          for (let k = 0; k < n; k++) useEditor.getState().nudge(dxM, dyM)

          const stepX = dxM / m.x
          const stepY = dyM / m.y
          const rN = roomPt()
          const iN = devPt('in')
          const oN = devPt('out')

          expect(rN[0] - r0[0]).toBeCloseTo(n * stepX, 11)
          expect(rN[1] - r0[1]).toBeCloseTo(n * stepY, 11)
          expect(iN[0] - i0[0]).toBeCloseTo(n * stepX, 11)
          expect(iN[1] - i0[1]).toBeCloseTo(n * stepY, 11)
          expect(oN[0] - o0[0]).toBeCloseTo(n * stepX, 11)
          expect(oN[1] - o0[1]).toBeCloseTo(n * stepY, 11)
        },
      ),
      { numRuns: 40 },
    )
  })

  it('7b6d8bb: voidRingsOf dan belowRoomsOf memastikan Void tersembunyi tidak melubangi lantai dan bayangan lantai bawah ikut layer', () => {
    const arbKind = fc.constantFrom<'room' | 'corridor' | 'stair' | 'void'>('room', 'corridor', 'stair', 'void')
    const arbBid = fc.constantFrom('b1', 'b2')
    const arbRooms = fc.array(
      fc.record({
        id: fc.stringMatching(/^r[0-9]{1,3}$/),
        building: arbBid,
        level: fc.integer({ min: 0, max: 2 }),
        kind: arbKind,
        x: fc.double({ min: 0, max: 1, noNaN: true }),
      }),
      { maxLength: 16 },
    )
    const arbHidden = fc.subarray(['room', 'corridor', 'stair', 'void'] as LayerCat[])

    fc.assert(
      fc.property(arbRooms, arbBid, fc.integer({ min: 0, max: 2 }), arbHidden, (list, bid, lv, hiddenCats) => {
        const rooms = list.map((x, idx) =>
          mkRoom(`${x.id}-${idx}`, x.building, x.level, [
            [x.x, 0],
            [x.x + 1, 0],
            [x.x + 1, 1],
            [x.x, 1],
          ], { kind: x.kind }),
        )
        const hid = (c: LayerCat) => hiddenCats.includes(c)
        const voidHidden = hid('void')

        const holes = voidRingsOf(rooms, bid, lv, voidHidden)
        const expectedVoids = rooms.filter((f) => f.properties.kind === 'void' && f.properties.building === bid && f.properties.level === lv)
        if (voidHidden) {
          expect(holes).toEqual([])
        } else {
          expect(holes).toEqual(expectedVoids.map((f) => [...f.geometry.coordinates[0]].reverse()))
        }

        const below = belowRoomsOf(rooms, bid, lv, hid)
        if (voidHidden || expectedVoids.length === 0) {
          expect(below).toEqual([])
        } else {
          const expectedBelow = rooms.filter(
            (f) => f.properties.building === bid && f.properties.level === lv - 1 && f.properties.kind !== 'void' && !hid(categoryOf(f)),
          )
          expect(below).toEqual(expectedBelow)
        }
      }),
      { numRuns: RUNS },
    )
  })

  it('7b6d8bb: roomsHere, devicesHere, dan coreActions hanya memproses lantai dan gedung aktif', async () => {
    await seedBase(
      [
        mkRoom('r-b1-0', 'b1', 0, rectRing([110.43, -7.05], [110.4301, -7.0499])),
        mkRoom('r-b1-1', 'b1', 1, rectRing([110.43, -7.05], [110.4301, -7.0499])),
        mkRoom('r-b2-0', 'b2', 0, rectRing([110.432, -7.05], [110.4321, -7.0499])),
      ],
      [
        mkDev('d-b1-0', 'b1', 0, [110.43, -7.05]),
        mkDev('d-b1-1', 'b1', 1, [110.43, -7.05]),
        mkDev('d-b2-0', 'b2', 0, [110.432, -7.05]),
      ],
    )
    const copyAction = coreActions.find((a) => a.id === 'copy')!
    const rotateAction = coreActions.find((a) => a.id === 'rotate-cw')!

    fc.assert(
      fc.property(fc.constantFrom('b1', 'b2'), fc.constantFrom(0, 1), fc.boolean(), (bid, lv, selectOtherFloor) => {
        useMapStore.setState({ buildingId: bid, level: lv })
        const rIds = roomsHere().map((f) => f.properties.id)
        const dIds = devicesHere().map((f) => f.properties.id)
        expect(rIds).toEqual(
          useDataStore.getState().data!.rooms.features.filter((f) => f.properties.building === bid && f.properties.level === lv).map((f) => f.properties.id),
        )
        expect(dIds).toEqual(
          useDataStore.getState().data!.devices.features.filter((f) => f.properties.building === bid && f.properties.level === lv).map((f) => f.properties.id),
        )

        const foreignId = bid === 'b1' ? (lv === 0 ? 'r-b1-1' : 'r-b1-0') : 'r-b1-0'
        useEditor.setState({
          editing: true,
          selectedIds: selectOtherFloor ? [foreignId] : rIds,
        })
        if (selectOtherFloor) {
          expect(copyAction.enabled()).toBe(false)
          expect(rotateAction.enabled()).toBe(false)
        } else {
          expect(copyAction.enabled()).toBe(rIds.length > 0)
        }
      }),
      { numRuns: 30 },
    )
  })
})
